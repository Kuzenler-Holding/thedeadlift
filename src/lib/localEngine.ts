"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BOT_CALLSIGNS,
  CELL_WORLD,
  calcRationsForDay,
  calcTotalFloors,
  clampToCellWalkable,
  dishNormToWorld,
  formatDayCode,
  formatFloorCode,
  GAME_CONFIG,
  generateDailyTableDishes,
  getTablePerimeterSpot,
  LOADOUT_ITEMS,
  MAX_DAYS_OPTIONS,
  type GeneratedTableDish,
  type ItemId,
} from "@/config/game";
import type {
  ClientCctvView,
  ClientEventView,
  ClientFloorView,
  ClientMessageView,
  ClientPlayerView,
  ClientRoomState,
  GameActions,
  GamePhase,
  IntercomChannel,
  ItemUseMode,
  PlayerFacing,
  PlayerPose,
  RoleId,
  WinnerType,
} from "@/types/game";

export interface UseGameSessionResult {
  mode: "CONVEX" | "LOCAL_SIM";
  room: ClientRoomState | null;
  error: string | null;
  busy: boolean;
  createRoom: (nickname: string, fillWithBots: boolean) => Promise<void>;
  joinRoom: (code: string, nickname: string) => Promise<void>;
  actions: GameActions;
}

interface LocalPlayer {
  id: string;
  nickname: string;
  isBot: boolean;
  isHost: boolean;
  role: RoleId;
  alive: boolean;
  floor: number;
  slotIndex: number;
  hp: number;
  hunger: number;
  panic: number;
  item: ItemId;
  itemChargesLeft: number;
  pocketRations: number;
  cctvChargesLeft: number;
  cctvUsedThisDrop: boolean;
  restrainedUntil: number;
  intimidatedUntil: number;
  poisonedPending: boolean;
  lastAction: string;
  deathReason?: string;
  posX: number;
  posY: number;
  facing: PlayerFacing;
  pose: PlayerPose;
  poseUntil: number;
  joinedAt: number;
}

interface LocalEvent {
  id: string;
  day: number;
  type: "SYSTEM" | "ALARM" | "BREACH" | "VIOLENCE" | "DEATH";
  text: string;
  floor?: number;
  visibleOnlyTo?: string;
  createdAt: number;
}

interface LocalMessage {
  id: string;
  day: number;
  floor: number;
  isDeadChannel: boolean;
  senderName: string;
  senderFloor: number;
  text: string;
  createdAt: number;
}

interface LocalCctvPeek {
  viewerId: string;
  targetFloor: number;
  expiresAt: number;
}

interface LocalHallucination {
  id: string;
  targetPlayerId: string;
  day: number;
  kind: "ALARM" | "INTERCOM";
  channel?: "ABOVE" | "CELL" | "BELOW";
  senderName?: string;
  text: string;
  floor?: number;
  createdAt: number;
}

interface LocalRoomData {
  roomId: string;
  code: string;
  phase: GamePhase;
  phaseToken: number;
  day: number;
  phaseEndsAt: number;
  fillWithBots: boolean;
  totalFloors: number;
  slabFloor: number;
  rationsTotal: number;
  rationsRemaining: number;
  tableDishes: GeneratedTableDish[];
  poisonedNextRation: boolean;
  contrabandIntact: boolean;
  contrabandBreachedFloor: number | null;
  contrabandBreachedBy: string | null;
  smugglerDeliveries: number;
  weightAlarmFloor: number | null;
  weightAlarmAt: number | null;
  winnerType: WinnerType | null;
  winnerSummary: string | null;
  maxDays: number;
  selfId: string;
  players: LocalPlayer[];
  events: LocalEvent[];
  messages: LocalMessage[];
  cctvPeeks: LocalCctvPeek[];
  hallucinations: LocalHallucination[];
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const HUMAN_FLOOR_BOT_GRACE_MS = 2200;

function getDropBotTickDelays(hasLiveHumanOnFloor: boolean): [number, number] {
  if (!hasLiveHumanOnFloor) {
    return [1800, 5600];
  }
  const firstDelay = Math.min(
    1800 + HUMAN_FLOOR_BOT_GRACE_MS,
    Math.max(HUMAN_FLOOR_BOT_GRACE_MS, GAME_CONFIG.DROP_FLOOR_MS - 4000)
  );
  const secondDelay = Math.min(
    7800,
    Math.max(firstDelay + 1600, GAME_CONFIG.DROP_FLOOR_MS - 2000)
  );
  return [firstDelay, secondDelay];
}

function pickLocalTableDish(
  room: LocalRoomData,
  player: LocalPlayer,
  dishId?: string
): GeneratedTableDish | null {
  if (room.tableDishes.length === 0) return null;
  if (dishId) {
    const exact = room.tableDishes.find((d) => d.id === dishId && !d.eaten);
    if (exact) return exact;
  }
  let best: GeneratedTableDish | null = null;
  let bestDist = Infinity;
  for (const d of room.tableDishes) {
    if (d.eaten) continue;
    const pos = dishNormToWorld(d.normX, d.normY);
    const dist = Math.hypot(pos.x - player.posX, pos.y - player.posY);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

function pickLocalMeleeSpot(target: LocalPlayer): {
  x: number;
  y: number;
  facing: PlayerFacing;
} {
  const side = target.posX >= 0 ? -34 : 34;
  const clamped = clampToCellWalkable(target.posX + side, target.posY);
  return { x: clamped.x, y: clamped.y, facing: side < 0 ? "RIGHT" : "LEFT" };
}

const HALLUCINATION_ALARMS = [
  "WEIGHT-SENSOR OVERRIDE // OXYGEN VENT SEALED ON YOUR LEVEL.",
  "UNSCHEDULED SLAB REVERSAL DETECTED IN CENTRAL SHAFT.",
  "CELLMATE MOTION SPIKE — METAL IMPACT IMMINENT.",
  "GAS VALVE PRESSURE LEAK REGISTERED BEHIND FLOOR GRATE.",
] as const;

const HALLUCINATION_INTERCOMS = [
  "THEY'RE GOING TO JUMP YOU WHEN THE SLAB LOCKS.",
  "YOUR CELLMATE LACED THE TOP RATION PLATE.",
  "DON'T CLOSE YOUR EYES DURING BLACKOUT. WATCH THEIR HANDS.",
  "I HEARD THEM SCRAPING A CROWBAR BEHIND THE DRAIN.",
  "NOTHING LEFT ON THE SLAB. STOP WAITING.",
] as const;

const CHATTER_ABOVE = [
  "STOP HOARDING UP THERE. LEAVE SOMETHING ON THE SLAB.",
  "WE HEARD THE WEIGHT ALARM. YOU'RE BLEEDING US DRY.",
  "ONE PLATE EACH. THAT'S ALL IT TAKES.",
  "KEEP TAKING EXTRA AND SOMEONE'S WINCHING UP TO YOUR CELL.",
  "ANYTHING LEFT ON THE SLAB OR DID YOU SCRAPE IT CLEAN?",
] as const;

const CHATTER_BELOW = [
  "DON'T BLAME US — THE TOP LEVELS ALREADY STRIPPED IT.",
  "KEEP YOUR HANDS OFF THE CONTRABAND TRAY.",
  "WE LEFT A RATION. DON'T WASTE IT.",
  "SAVE YOUR STRENGTH. GAS BLACKOUT HITS HARDER THAN HUNGER.",
  "STOP POUNDING THE PIPES. NOTHING LEFT TO SEND DOWN.",
] as const;

const CHATTER_CELL = [
  "SPLIT IT CLEAN WHEN THE SLAB LOCKS. NO WEIGHT ALARM.",
  "WATCH THE CAMERA TALLY. SOMEONE'S PEEPING THIS LEVEL.",
  "DON'T GET GREEDY. MY LUNGS CAN'T TAKE ANOTHER OXYGEN DROP.",
  "KEEP YOUR DISTANCE UNTIL LOCKDOWN CLEARS.",
  "IF THAT CONTRABAND TRAY REACHES THE BOTTOM AGAIN, WE ALL LOSE.",
  "HEAR THE HYDRAULICS? SLAB IS DROPPING FAST.",
] as const;

const CHATTER_LOCKDOWN = [
  "VENTILATION JUST HUMMED. BLACKOUT IN SECONDS.",
  "WHOEVER SET OFF THAT WEIGHT SENSOR BETTER PRAY FOR A GOOD RESHUFFLE.",
  "STOMACH'S EMPTY. NEXT FLOOR BETTER BE TOP HALF.",
  "CHECK YOUR POCKETS. GAS DOESN'T CARE WHO ATE YESTERDAY.",
  "SOMEBODY'S RIGGING A WINCH CABLE IN THE SHAFT.",
] as const;

let idSeq = 1;
function nextId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${idSeq}-${Math.random().toString(36).slice(2, 6)}`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sanitizeNickname(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, "")
    .slice(0, 16)
    .trim();
  return cleaned || "INMATE";
}

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function assignFloorsInPlace(room: LocalRoomData): number {
  const alive = shuffleInPlace(room.players.filter((p) => p.alive));
  const dead = room.players.filter((p) => !p.alive);
  const totalFloors = calcTotalFloors(alive.length);
  const soloFloor =
    alive.length % 2 === 1
      ? 1 + Math.floor(Math.random() * totalFloors)
      : -1;

  let cursor = 0;
  for (let floor = 1; floor <= totalFloors; floor++) {
    const seats = floor === soloFloor ? 1 : 2;
    for (let slotIndex = 0; slotIndex < seats && cursor < alive.length; slotIndex++) {
      const inmate = alive[cursor++];
      const spawn = CELL_WORLD.SPAWN_SLOTS[slotIndex] ?? CELL_WORLD.SPAWN_SLOTS[0];
      inmate.floor = floor;
      inmate.slotIndex = slotIndex;
      inmate.restrainedUntil = 0;
      inmate.intimidatedUntil = 0;
      inmate.posX = spawn.x;
      inmate.posY = spawn.y;
      inmate.facing = spawn.facing;
      inmate.pose = "IDLE";
      inmate.poseUntil = 0;
    }
  }

  for (const corpse of dead) {
    corpse.floor = 0;
    corpse.slotIndex = 0;
  }

  return totalFloors;
}

function pushEvent(
  room: LocalRoomData,
  entry: Omit<LocalEvent, "id">
): void {
  room.events.push({ id: nextId("ev"), ...entry });
  if (room.events.length > 80) {
    room.events = room.events.slice(-80);
  }
}

function spawnHallucination(
  room: LocalRoomData,
  player: LocalPlayer,
  now: number
): void {
  const isAlarm = Math.random() < 0.45;
  if (isAlarm) {
    room.hallucinations.push({
      id: nextId("hall"),
      targetPlayerId: player.id,
      day: room.day,
      kind: "ALARM",
      text: pick(HALLUCINATION_ALARMS),
      floor: player.floor,
      createdAt: now,
    });
    return;
  }

  const validChannels: ("ABOVE" | "CELL" | "BELOW")[] = ["CELL"];
  if (player.floor > 1) validChannels.push("ABOVE");
  if (player.floor < room.totalFloors) validChannels.push("BELOW");
  const channel = pick(validChannels);
  const others = room.players.filter((p) => p.id !== player.id && p.alive);
  const fakeSender = others.length > 0 ? pick(others).nickname : "STATIC";

  room.hallucinations.push({
    id: nextId("hall"),
    targetPlayerId: player.id,
    day: room.day,
    kind: "INTERCOM",
    channel,
    senderName: fakeSender,
    text: pick(HALLUCINATION_INTERCOMS),
    floor: player.floor,
    createdAt: now,
  });
}

function checkLastAlive(room: LocalRoomData, now: number): boolean {
  const alive = room.players.filter((p) => p.alive);
  if (alive.length > 1) return false;

  const summary =
    alive.length === 1
      ? `${alive[0].nickname} IS THE LAST INMATE BREATHING IN THE CONCRETE PIT.`
      : "NO SURVIVORS REMAIN IN THE CONCRETE PIT.";

  room.phase = "ENDED";
  room.phaseToken += 1;
  room.phaseEndsAt = 0;
  room.winnerType = "LAST_ALIVE";
  room.winnerSummary = summary;

  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text: `MATCH CONCLUDED // ${summary}`,
    createdAt: now,
  });

  return true;
}

function projectClientRoomState(
  room: LocalRoomData | null,
  now: number
): ClientRoomState | null {
  if (!room) return null;

  const selfDoc = room.players.find((p) => p.id === room.selfId);
  if (!selfDoc) return null;

  const revealAllRoles = room.phase === "ENDED";
  const sortedPlayers = [...room.players].sort(
    (a, b) => a.joinedAt - b.joinedAt
  );

  const toClientPlayer = (p: LocalPlayer): ClientPlayerView => ({
    id: p.id,
    nickname: p.nickname,
    isBot: p.isBot,
    isHost: p.isHost,
    isSelf: p.id === selfDoc.id,
    alive: p.alive,
    floor: p.floor,
    slotIndex: p.slotIndex,
    hp: p.hp,
    hunger: p.hunger,
    panic: p.panic,
    item: p.item,
    itemChargesLeft: p.itemChargesLeft,
    pocketRations: p.pocketRations,
    cctvChargesLeft: p.cctvChargesLeft,
    cctvUsedThisDrop: p.cctvUsedThisDrop,
    restrainedUntil: p.restrainedUntil,
    intimidatedUntil: p.intimidatedUntil,
    role: p.id === selfDoc.id || revealAllRoles ? p.role : null,
    deathReason: p.deathReason,
    posX: p.posX,
    posY: p.posY,
    facing: p.facing,
    pose: !p.alive
      ? "DEAD"
      : now < p.restrainedUntil
        ? "RESTRAINED"
        : now < p.poseUntil
          ? p.pose
          : "IDLE",
    poseUntil: p.poseUntil,
    lastAction: p.lastAction,
  });

  const clientPlayers = sortedPlayers.map(toClientPlayer);
  const selfView = clientPlayers.find((p) => p.isSelf)!;

  const activePeeks = room.cctvPeeks.filter(
    (peek) =>
      room.phase === "DROP" &&
      peek.targetFloor === room.slabFloor &&
      peek.expiresAt > now
  );
  const watchedFloors = new Set(activePeeks.map((peek) => peek.targetFloor));

  const floors: ClientFloorView[] = [];
  for (let f = 1; f <= room.totalFloors; f++) {
    const floorPlayers = sortedPlayers
      .filter((p) => p.floor === f)
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map(toClientPlayer);
    const aliveOnFloor = floorPlayers.filter((p) => p.alive).length;
    floors.push({
      floor: f,
      inmates: floorPlayers,
      isSoloCell: aliveOnFloor === 1,
      hasWeightAlarm:
        room.weightAlarmFloor === f &&
        room.weightAlarmAt !== null &&
        now - room.weightAlarmAt < 8000,
      isCctvWatched: watchedFloors.has(f),
    });
  }

  const cellmate =
    selfDoc.floor > 0
      ? clientPlayers.find((p) => !p.isSelf && p.floor === selfDoc.floor) ?? null
      : null;

  const events: ClientEventView[] = room.events
    .filter((e) => !e.visibleOnlyTo || e.visibleOnlyTo === selfDoc.id)
    .map((e) => ({
      id: e.id,
      day: e.day,
      type: e.type,
      text: e.text,
      floor: e.floor,
      createdAt: e.createdAt,
    }));

  const messages: Record<IntercomChannel, ClientMessageView[]> = {
    ABOVE: [],
    CELL: [],
    BELOW: [],
    DEAD: [],
  };

  for (const m of room.messages) {
    if (!selfDoc.alive) {
      if (m.isDeadChannel) {
        messages.DEAD.push({
          id: m.id,
          channel: "DEAD",
          senderName: m.senderName,
          senderFloor: m.senderFloor,
          text: m.text,
          createdAt: m.createdAt,
        });
      }
      continue;
    }

    if (m.isDeadChannel) continue;

    if (room.phase === "LOBBY") {
      if (m.floor === 0 && m.senderFloor === 0) {
        messages.CELL.push({
          id: m.id,
          channel: "CELL",
          senderName: m.senderName,
          senderFloor: 0,
          text: m.text,
          createdAt: m.createdAt,
        });
      }
      continue;
    }

    if (m.day !== room.day) continue;

    const myFloor = selfDoc.floor;
    if (m.senderFloor === myFloor && m.floor === myFloor) {
      messages.CELL.push({
        id: m.id,
        channel: "CELL",
        senderName: m.senderName,
        senderFloor: m.senderFloor,
        text: m.text,
        createdAt: m.createdAt,
      });
    } else if (
      myFloor > 1 &&
      ((m.senderFloor === myFloor && m.floor === myFloor - 1) ||
        (m.senderFloor === myFloor - 1 && m.floor === myFloor))
    ) {
      messages.ABOVE.push({
        id: m.id,
        channel: "ABOVE",
        senderName: m.senderName,
        senderFloor: m.senderFloor,
        text: m.text,
        createdAt: m.createdAt,
      });
    } else if (
      myFloor < room.totalFloors &&
      ((m.senderFloor === myFloor && m.floor === myFloor + 1) ||
        (m.senderFloor === myFloor + 1 && m.floor === myFloor))
    ) {
      messages.BELOW.push({
        id: m.id,
        channel: "BELOW",
        senderName: m.senderName,
        senderFloor: m.senderFloor,
        text: m.text,
        createdAt: m.createdAt,
      });
    }
  }

  if (selfDoc.alive && selfDoc.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
    for (const h of room.hallucinations) {
      if (h.targetPlayerId !== selfDoc.id) continue;
      if (h.kind === "ALARM") {
        events.push({
          id: h.id,
          day: h.day,
          type: "HALLUCINATION",
          text: h.text,
          floor: h.floor,
          createdAt: h.createdAt,
          isHallucination: true,
        });
      } else if (h.kind === "INTERCOM" && h.channel) {
        messages[h.channel].push({
          id: h.id,
          channel: h.channel,
          senderName: h.senderName ?? "STATIC",
          senderFloor:
            h.channel === "ABOVE"
              ? Math.max(1, selfDoc.floor - 1)
              : h.channel === "BELOW"
              ? Math.min(room.totalFloors, selfDoc.floor + 1)
              : selfDoc.floor,
          text: h.text,
          createdAt: h.createdAt,
          isHallucination: true,
        });
      }
    }
  }

  events.sort((a, b) => a.createdAt - b.createdAt);
  for (const ch of ["ABOVE", "CELL", "BELOW", "DEAD"] as const) {
    messages[ch].sort((a, b) => a.createdAt - b.createdAt);
    if (messages[ch].length > 40) {
      messages[ch] = messages[ch].slice(-40);
    }
  }

  const latestPeek =
    activePeeks
      .filter((peek) => peek.viewerId === selfDoc.id)
      .sort((a, b) => b.expiresAt - a.expiresAt)[0] ?? null;

  const activeCctv: ClientCctvView | null = latestPeek
    ? {
        targetFloor: latestPeek.targetFloor,
        expiresAt: latestPeek.expiresAt,
        inmates: sortedPlayers
          .filter((p) => p.floor === latestPeek.targetFloor)
          .sort((a, b) => a.slotIndex - b.slotIndex)
          .map((p) => ({
            id: p.id,
            nickname: p.nickname,
            hp: p.hp,
            alive: p.alive,
            lastAction: p.lastAction,
          })),
        rationsRemaining: room.rationsRemaining,
        contrabandIntact: room.contrabandIntact,
      }
    : null;

  const aliveCount = sortedPlayers.filter((p) => p.alive).length;

  return {
    mode: "LOCAL_SIM",
    roomId: room.roomId,
    code: room.code,
    phase: room.phase,
    day: room.day,
    maxDays: room.maxDays,
    phaseEndsAt: room.phaseEndsAt,
    serverNow: now,
    fillWithBots: room.fillWithBots,
    totalFloors: room.totalFloors,
    aliveCount,
    totalCount: sortedPlayers.length,
    smugglerDeliveries: room.smugglerDeliveries,
    winnerType: room.winnerType,
    winnerSummary: room.winnerSummary,
    self: selfView,
    cellmate,
    floors,
    players: clientPlayers,
    slab: {
      currentFloor: room.slabFloor,
      rationsTotal: room.rationsTotal,
      rationsRemaining: room.rationsRemaining,
      contrabandIntact: room.contrabandIntact,
      contrabandBreachedFloor: room.contrabandBreachedFloor,
      contrabandBreachedBy: room.contrabandBreachedBy,
      weightAlarmFloor: room.weightAlarmFloor,
      weightAlarmAt: room.weightAlarmAt,
      tableDishes: room.tableDishes.map((d) => ({
        id: d.id,
        kind: d.kind,
        label: d.label,
        normX: d.normX,
        normY: d.normY,
        hungerGain: d.hungerGain,
        hpGain: d.hpGain,
        panicDelta: d.panicDelta,
        eaten: d.eaten,
        eatenBy: d.eatenBy,
        eatenFloor: d.eatenFloor,
      })),
    },
    events: events.slice(-40),
    messages,
    activeCctv,
  };
}

export function useLocalGameSession(): UseGameSessionResult {
  const roomRef = useRef<LocalRoomData | null>(null);
  const timersRef = useRef<number[]>([]);
  const [snapshot, setSnapshot] = useState<ClientRoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const syncSnapshot = useCallback(() => {
    setSnapshot(projectClientRoomState(roomRef.current, Date.now()));
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
  }, []);

  // Periodic UI tick for CCTV / alarm / restraint expiration while room is active
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (roomRef.current && roomRef.current.phase !== "LOBBY") {
        setSnapshot(projectClientRoomState(roomRef.current, Date.now()));
      }
    }, 250);
    return () => {
      window.clearInterval(interval);
      clearScheduledTimers();
    };
  }, [clearScheduledTimers]);

  const runBotTick = useCallback(
    (expectedToken: number, isFollowUp = false) => {
      const room = roomRef.current;
      if (!room || room.phaseToken !== expectedToken) return;
      if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") return;

      const now = Date.now();
      let ended = false;

      const postBotChatter = () => {
        const aliveBots = room.players.filter(
          (p) => p.isBot && p.alive && p.floor > 0
        );
        if (aliveBots.length === 0) return;
        const speaker = pick(aliveBots);
        const options: { targetFloor: number; lines: readonly string[] }[] = [
          {
            targetFloor: speaker.floor,
            lines: room.phase === "LOCKDOWN" ? CHATTER_LOCKDOWN : CHATTER_CELL,
          },
        ];
        if (speaker.floor > 1) {
          options.push({ targetFloor: speaker.floor - 1, lines: CHATTER_ABOVE });
        }
        if (speaker.floor < room.totalFloors) {
          options.push({ targetFloor: speaker.floor + 1, lines: CHATTER_BELOW });
        }
        const chosen = pick(options);
        room.messages.push({
          id: nextId("msg"),
          day: room.day,
          floor: chosen.targetFloor,
          isDeadChannel: false,
          senderName: speaker.nickname,
          senderFloor: speaker.floor,
          text: pick(chosen.lines),
          createdAt: now + 3,
        });
      };

      if (room.phase === "DROP") {
        // Occasional bot CCTV peek so human inmates see the red REC tally light
        const watcherBots = room.players.filter(
          (p) =>
            p.isBot &&
            p.alive &&
            p.floor !== room.slabFloor &&
            p.cctvChargesLeft > 0 &&
            !p.cctvUsedThisDrop
        );
        if (watcherBots.length > 0 && Math.random() < 0.25) {
          const watcher = pick(watcherBots);
          watcher.cctvChargesLeft -= 1;
          watcher.cctvUsedThisDrop = true;
          room.cctvPeeks.push({
            viewerId: watcher.id,
            targetFloor: room.slabFloor,
            expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
          });
        }

        const hasLiveHumanOnSlabFloor = room.players.some(
          (p) => !p.isBot && p.alive && p.floor === room.slabFloor
        );
        const floorElapsedMs =
          now - (room.phaseEndsAt - GAME_CONFIG.DROP_FLOOR_MS);
        const allowBotSlabActions =
          !hasLiveHumanOnSlabFloor ||
          floorElapsedMs >= HUMAN_FLOOR_BOT_GRACE_MS;

        const floorBots = allowBotSlabActions
          ? room.players.filter(
              (p) =>
                p.isBot &&
                p.alive &&
                p.floor === room.slabFloor &&
                now >= p.restrainedUntil &&
                now >= p.intimidatedUntil &&
                (!isFollowUp ||
                  (p.intimidatedUntil > 0 && p.lastAction === "INTIMIDATED"))
            )
          : [];

        for (const bot of floorBots) {
          if (ended || !bot.alive) break;
          if (now < bot.restrainedUntil || now < bot.intimidatedUntil) continue;

          const cellmate = room.players.find(
            (p) => p.id !== bot.id && p.alive && p.floor === bot.floor
          );

          // Tactical item use
          if (bot.itemChargesLeft > 0) {
            if (bot.item === "PILLS" && (bot.panic >= 60 || bot.hp <= 55)) {
              bot.itemChargesLeft = 0;
              bot.panic = 0;
              bot.hp = clamp(
                bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
                0,
                GAME_CONFIG.MAX_TEMP_HP
              );
              bot.lastAction = "TOOK PILLS";
            } else if (
              bot.item === "ZIP_TIES" &&
              cellmate &&
              room.rationsRemaining <= 1 &&
              bot.hunger < 65 &&
              Math.random() < 0.6
            ) {
              const melee = pickLocalMeleeSpot(cellmate);
              bot.itemChargesLeft = 0;
              bot.lastAction = "ZIP-TIED CELLMATE";
              bot.posX = melee.x;
              bot.posY = melee.y;
              bot.facing = melee.facing;
              bot.pose = "STRIKE";
              bot.poseUntil = now + 900;
              cellmate.restrainedUntil = Math.max(
                room.phaseEndsAt,
                now + GAME_CONFIG.DROP_FLOOR_MS
              );
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.lastAction = "RESTRAINED";
              cellmate.pose = "RESTRAINED";
              cellmate.poseUntil = cellmate.restrainedUntil;
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `${bot.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(bot.floor)}.`,
                floor: bot.floor,
                createdAt: now,
              });
            } else if (
              bot.item === "CROWBAR" &&
              cellmate &&
              room.rationsRemaining <= 1 &&
              bot.hunger < 55 &&
              Math.random() < 0.4
            ) {
              const melee = pickLocalMeleeSpot(cellmate);
              bot.itemChargesLeft = 0;
              bot.lastAction = "INTIMIDATED CELLMATE";
              bot.posX = melee.x;
              bot.posY = melee.y;
              bot.facing = melee.facing;
              bot.pose = "STRIKE";
              bot.poseUntil = now + 900;
              cellmate.intimidatedUntil =
                now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS;
              cellmate.panic = clamp(
                cellmate.panic + 15,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.lastAction = "INTIMIDATED";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `${bot.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(bot.floor)} (4S).`,
                floor: bot.floor,
                createdAt: now,
              });
            } else if (
              bot.item === "TAINTED_CAN" &&
              room.rationsRemaining >= 2 &&
              room.slabFloor < room.totalFloors &&
              !room.poisonedNextRation &&
              Math.random() < 0.45
            ) {
              bot.itemChargesLeft = 0;
              bot.lastAction = "LACED THE SLAB";
              bot.pose = "EAT";
              bot.poseUntil = now + 800;
              const targetDish = room.tableDishes.find((d) => !d.eaten);
              if (targetDish) {
                targetDish.poisoned = true;
              } else {
                room.poisonedNextRation = true;
              }
            }
          }

          // Ration decision
          const wantsRation =
            bot.hunger < 75 || (bot.hunger < 90 && Math.random() < 0.35);
          if (room.rationsRemaining > 0 && wantsRation) {
            const dish = pickLocalTableDish(room, bot);
            const dishPoisoned = dish?.poisoned ?? false;
            room.rationsRemaining -= 1;
            if (dish) {
              dish.eaten = true;
              dish.eatenBy = bot.nickname;
              dish.eatenFloor = bot.floor;
              dish.poisoned = false;
              const spot = getTablePerimeterSpot(dish.normX, dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
            }
            if (dishPoisoned) {
              bot.poisonedPending = true;
            } else if (room.poisonedNextRation) {
              room.poisonedNextRation = false;
              bot.poisonedPending = true;
            }
            bot.hunger = clamp(
              bot.hunger + (dish?.hungerGain ?? GAME_CONFIG.RATION_HUNGER_GAIN),
              0,
              GAME_CONFIG.MAX_HUNGER
            );
            if (dish && dish.hpGain > 0) {
              bot.hp = clamp(
                bot.hp + dish.hpGain,
                0,
                Math.max(GAME_CONFIG.MAX_HP, bot.hp)
              );
            }
            if (dish && dish.panicDelta !== 0) {
              bot.panic = clamp(
                bot.panic + dish.panicDelta,
                0,
                GAME_CONFIG.MAX_PANIC
              );
            }
            bot.lastAction = dish ? `ATE ${dish.label}` : "ATE RATION";
            bot.pose = "EAT";
            bot.poseUntil = now + 1400;
          } else if (
            room.rationsRemaining > 1 &&
            bot.pocketRations === 0 &&
            bot.hp > 25 &&
            Math.random() < 0.16
          ) {
            const dish = pickLocalTableDish(room, bot);
            const dishPoisoned = dish?.poisoned ?? false;
            room.rationsRemaining -= 1;
            if (dish) {
              dish.eaten = true;
              dish.eatenBy = bot.nickname;
              dish.eatenFloor = bot.floor;
              dish.poisoned = false;
              const spot = getTablePerimeterSpot(dish.normX, dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
            }
            if (dishPoisoned) {
              bot.poisonedPending = true;
            } else if (room.poisonedNextRation) {
              room.poisonedNextRation = false;
              bot.poisonedPending = true;
            }
            bot.pocketRations += 1;
            bot.lastAction = dish ? `POCKETED ${dish.label}` : "HOARDED RATION";
            bot.pose = "EAT";
            bot.poseUntil = now + 1100;
            room.weightAlarmFloor = bot.floor;
            room.weightAlarmAt = now;

            for (const p of room.players) {
              if (!p.alive) continue;
              const prevPanic = p.panic;
              if (p.floor === bot.floor) {
                p.hp = clamp(
                  p.hp - GAME_CONFIG.HOARD_OXYGEN_DAMAGE,
                  0,
                  GAME_CONFIG.MAX_TEMP_HP
                );
              }
              p.panic = clamp(
                p.panic + GAME_CONFIG.PANIC_ALARM_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              if (p.hp <= 0) {
                p.alive = false;
                p.lastAction = "SUFFOCATED";
                p.deathReason = "OXYGEN DROP (WEIGHT-SENSOR ALARM)";
                pushEvent(room, {
                  day: room.day,
                  type: "DEATH",
                  text: `${p.nickname} COLLAPSED ON ${formatFloorCode(p.floor)} — OXYGEN DROP.`,
                  floor: p.floor,
                  createdAt: now + 1,
                });
              } else if (
                p.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD &&
                prevPanic < GAME_CONFIG.HIGH_PANIC_THRESHOLD
              ) {
                spawnHallucination(room, p, now + 2);
              }
            }

            pushEvent(room, {
              day: room.day,
              type: "ALARM",
              text: `WEIGHT-SENSOR ALARM ON ${formatFloorCode(bot.floor)} // OXYGEN DROP (-${GAME_CONFIG.HOARD_OXYGEN_DAMAGE} HP ON LEVEL, +${GAME_CONFIG.PANIC_ALARM_GAIN} PANIC PIT-WIDE).`,
              floor: bot.floor,
              createdAt: now,
            });

            ended = checkLastAlive(room, now + 3);
            if (ended) {
              clearScheduledTimers();
              syncSnapshot();
              return;
            }
          }

          // Contraband Tray (non-Smugglers only)
          const contrabandBreachChance =
            bot.hp < 70 || bot.hunger < 40 ? 0.4 : 0.2;
          if (
            room.contrabandIntact &&
            bot.alive &&
            bot.role !== "SMUGGLER" &&
            Math.random() < contrabandBreachChance
          ) {
            room.contrabandIntact = false;
            room.contrabandBreachedFloor = bot.floor;
            room.contrabandBreachedBy = bot.nickname;
            if (bot.hp < GAME_CONFIG.MAX_HP) {
              bot.hp = Math.min(
                GAME_CONFIG.MAX_HP,
                bot.hp + GAME_CONFIG.CONTRA_BREACH_HP
              );
            }
            bot.pocketRations += 1;
            bot.lastAction = "BREACHED CONTRABAND";
            const clocheSpot = getTablePerimeterSpot(0, 0.25);
            bot.posX = clocheSpot.x;
            bot.posY = clocheSpot.y;
            bot.facing = clocheSpot.facing;
            bot.pose = "EAT";
            bot.poseUntil = now + 1100;
            pushEvent(room, {
              day: room.day,
              type: "BREACH",
              text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(bot.floor)} BY ${bot.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 POCKET RATION).`,
              floor: bot.floor,
              createdAt: now + 2,
            });
          }
        }

        if (Math.random() < 0.5) postBotChatter();
        syncSnapshot();
        return;
      }

      // LOCKDOWN bot behavior
      for (const bot of room.players) {
        if (ended) break;
        if (!bot.isBot || !bot.alive) continue;

        if (bot.pocketRations > 0 && bot.hunger <= 55) {
          bot.pocketRations -= 1;
          bot.hunger = clamp(
            bot.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          bot.lastAction = "ATE POCKET RATION";
        }

        if (
          bot.item === "PILLS" &&
          bot.itemChargesLeft > 0 &&
          (bot.panic >= 60 || bot.hp <= 55)
        ) {
          bot.itemChargesLeft = 0;
          bot.panic = 0;
          bot.hp = clamp(
            bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          bot.lastAction = "TOOK PILLS";
        }

        if (bot.item === "WINCH_CABLE" && bot.itemChargesLeft > 0) {
          if (
            bot.floor > 1 &&
            (bot.floor >= room.totalFloors || bot.hunger < 45) &&
            Math.random() < 0.5
          ) {
            const above = room.players.filter(
              (p) => p.alive && p.floor === bot.floor - 1
            );
            if (above.length > 0) {
              const target = pick(above);
              const oldFloor = bot.floor;
              const oldSlot = bot.slotIndex;
              bot.itemChargesLeft = 0;
              bot.floor = target.floor;
              bot.slotIndex = target.slotIndex;
              bot.lastAction = `WINCH RAIDED ${formatFloorCode(bot.floor)}`;

              target.floor = oldFloor;
              target.slotIndex = oldSlot;
              target.panic = clamp(
                target.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              target.lastAction = `DRAGGED TO ${formatFloorCode(oldFloor)}`;

              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `WINCH RAID // ${bot.nickname} ASCENDED TO ${formatFloorCode(bot.floor)} — SWAPPED WITH ${target.nickname}.`,
                floor: bot.floor,
                createdAt: now + 1,
              });
            }
          } else if (
            bot.floor < room.totalFloors &&
            bot.pocketRations > 0 &&
            bot.hunger >= 75 &&
            Math.random() < 0.35
          ) {
            const below = room.players
              .filter((p) => p.alive && p.floor === bot.floor + 1)
              .sort((a, b) => a.hunger - b.hunger);
            if (below.length > 0) {
              const recipient = below[0];
              bot.itemChargesLeft = 0;
              bot.pocketRations -= 1;
              bot.lastAction = "WINCH DROPPED RATION";
              recipient.pocketRations += 1;
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: `WINCH DROP // ${bot.nickname} LOWERED 1 POCKET RATION TO ${formatFloorCode(recipient.floor)}.`,
                floor: recipient.floor,
                createdAt: now + 1,
              });
            }
          }
        }

        if (
          bot.item === "CROWBAR" &&
          bot.itemChargesLeft > 0 &&
          (bot.panic >= 55 || bot.hunger < 30) &&
          Math.random() < 0.22
        ) {
          const cellmate = room.players.find(
            (p) => p.id !== bot.id && p.alive && p.floor === bot.floor
          );
          if (cellmate) {
            const melee = pickLocalMeleeSpot(cellmate);
            bot.itemChargesLeft = 0;
            bot.lastAction = "CROWBAR STRIKE";
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;
            bot.pose = "STRIKE";
            bot.poseUntil = now + 900;
            cellmate.hp = clamp(
              cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (cellmate.hp <= 0) {
              cellmate.alive = false;
              cellmate.lastAction = "KILLED";
              cellmate.deathReason = `BLUNT TRAUMA (CROWBAR — ${bot.nickname})`;
              pushEvent(room, {
                day: room.day,
                type: "DEATH",
                text: `${bot.nickname} KILLED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(bot.floor)}.`,
                floor: bot.floor,
                createdAt: now + 2,
              });
              ended = checkLastAlive(room, now + 3);
              if (ended) {
                clearScheduledTimers();
                syncSnapshot();
                return;
              }
            } else {
              cellmate.lastAction = "STRUCK (-35 HP)";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `METALLIC IMPACT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
                floor: bot.floor,
                createdAt: now + 2,
              });
            }
          }
        }
      }

      if (Math.random() < 0.6) postBotChatter();
      syncSnapshot();
    },
    [clearScheduledTimers, syncSnapshot]
  );

  const advancePhaseRef = useRef<(expectedToken: number) => void>(() => {});

  const advancePhase = useCallback(
    (expectedToken: number) => {
      const room = roomRef.current;
      if (!room || room.phaseToken !== expectedToken) return;
      if (room.phase === "LOBBY" || room.phase === "ENDED") return;

      const now = Date.now();
      const nextToken = room.phaseToken + 1;

      if (room.phase === "CHAPTER_CARD") {
        const alive = room.players.filter((p) => p.alive);
        if (alive.length <= 1) {
          checkLastAlive(room, now);
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        const rationsTotal = calcRationsForDay(alive.length);
        for (const p of alive) {
          p.cctvUsedThisDrop = false;
          p.restrainedUntil = 0;
          p.intimidatedUntil = 0;
        }

        room.phase = "DROP";
        room.phaseToken = nextToken;
        room.slabFloor = 1;
        room.rationsTotal = rationsTotal;
        room.rationsRemaining = rationsTotal;
        if (room.tableDishes.length === 0) {
          room.tableDishes = generateDailyTableDishes(room.day, rationsTotal);
        }
        room.poisonedNextRation = false;
        room.contrabandIntact = true;
        room.contrabandBreachedFloor = null;
        room.contrabandBreachedBy = null;
        room.weightAlarmFloor = null;
        room.weightAlarmAt = null;
        room.phaseEndsAt = now + GAME_CONFIG.DROP_FLOOR_MS;

        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `THE SLAB DESCENDS TO ${formatFloorCode(1)}. ${rationsTotal} RATIONS + SEALED CONTRABAND TRAY.`,
          floor: 1,
          createdAt: now,
        });

        const hasHumanOnFloor1 = alive.some((p) => !p.isBot && p.floor === 1);
        const [firstTickMs, secondTickMs] =
          getDropBotTickDelays(hasHumanOnFloor1);
        scheduleTimeout(() => runBotTick(nextToken, false), firstTickMs);
        scheduleTimeout(() => runBotTick(nextToken, true), secondTickMs);
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          GAME_CONFIG.DROP_FLOOR_MS
        );
        syncSnapshot();
        return;
      }

      if (room.phase === "DROP") {
        // Expire stale CCTV peeks whenever The Slab leaves the current floor or transitions to LOCKDOWN
        room.cctvPeeks = [];

        if (room.slabFloor < room.totalFloors) {
          const nextFloor = room.slabFloor + 1;
          room.phaseToken = nextToken;
          room.slabFloor = nextFloor;
          room.phaseEndsAt = now + GAME_CONFIG.DROP_FLOOR_MS;

          const hasHumanOnNextFloor = room.players.some(
            (p) => !p.isBot && p.alive && p.floor === nextFloor
          );
          const [firstTickMs, secondTickMs] =
            getDropBotTickDelays(hasHumanOnNextFloor);
          scheduleTimeout(() => runBotTick(nextToken, false), firstTickMs);
          scheduleTimeout(() => runBotTick(nextToken, true), secondTickMs);
          scheduleTimeout(
            () => advancePhaseRef.current(nextToken),
            GAME_CONFIG.DROP_FLOOR_MS
          );
          syncSnapshot();
          return;
        }

        // Bottom floor arrival: CONTRABAND TRAY check
        const smuggler = room.players.find((p) => p.role === "SMUGGLER");
        if (room.contrabandIntact) {
          room.smugglerDeliveries += 1;
          if (smuggler && smuggler.alive) {
            pushEvent(room, {
              day: room.day,
              type: "BREACH",
              text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED (${room.smugglerDeliveries}/${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}).`,
              floor: room.totalFloors,
              createdAt: now,
            });
            if (
              room.smugglerDeliveries >=
                GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED ||
              room.day >= GAME_CONFIG.SMUGGLER_LATE_DAY_THRESHOLD
            ) {
              const summary = `${smuggler.nickname} SMUGGLED THE CONTRABAND TRAY UNTOUCHED TO THE PIT FLOOR (${formatDayCode(room.day)}).`;
              room.phase = "ENDED";
              room.phaseToken = nextToken;
              room.phaseEndsAt = 0;
              room.winnerType = "SMUGGLER";
              room.winnerSummary = summary;
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: `SMUGGLER VICTORY // ${summary}`,
                createdAt: now + 1,
              });
              clearScheduledTimers();
              syncSnapshot();
              return;
            }
          } else {
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED — SMUGGLER ALREADY DECEASED.`,
              floor: room.totalFloors,
              createdAt: now,
            });
          }
        }

        // Resolve delayed TAINTED CAN poison
        for (const p of room.players) {
          if (!p.alive || !p.poisonedPending) continue;
          p.poisonedPending = false;
          p.hp = clamp(
            p.hp - GAME_CONFIG.TAINTED_CAN_DAMAGE,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          p.panic = clamp(
            p.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          if (p.hp <= 0) {
            p.alive = false;
            p.lastAction = "POISONED";
            p.deathReason = "TAINTED RATION POISONING";
            pushEvent(room, {
              day: room.day,
              type: "DEATH",
              text: `${p.nickname} COLLAPSED ON ${formatFloorCode(p.floor)} — TAINTED RATION.`,
              floor: p.floor,
              createdAt: now + 2,
            });
          } else {
            p.lastAction = "POISONED (-30 HP)";
            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `STOMACH SEIZES — YOU ATE A TAINTED RATION (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP).`,
              floor: p.floor,
              visibleOnlyTo: p.id,
              createdAt: now + 2,
            });
            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `VIOLENT RETCHING ECHOES FROM ${formatFloorCode(p.floor)}.`,
              floor: p.floor,
              createdAt: now + 3,
            });
          }
        }

        room.phaseToken = nextToken;
        if (checkLastAlive(room, now + 4)) {
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        room.phase = "LOCKDOWN";
        room.poisonedNextRation = false;
        room.phaseEndsAt = now + GAME_CONFIG.LOCKDOWN_MS;
        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: "LOCKDOWN INITIATED (25S). THE SLAB HAS CLEARED THE SHAFT.",
          createdAt: now + 4,
        });

        scheduleTimeout(() => runBotTick(nextToken), 3500);
        scheduleTimeout(() => runBotTick(nextToken), 12000);
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          GAME_CONFIG.LOCKDOWN_MS
        );
        syncSnapshot();
        return;
      }

      if (room.phase === "LOCKDOWN") {
        const alivePlayers = room.players.filter((p) => p.alive);
        const floorCounts = new Map<number, number>();
        for (const p of alivePlayers) {
          floorCounts.set(p.floor, (floorCounts.get(p.floor) ?? 0) + 1);
        }

        for (const p of alivePlayers) {
          const isSolo = (floorCounts.get(p.floor) ?? 0) === 1;
          p.hunger = clamp(
            p.hunger - GAME_CONFIG.PURGE_HUNGER_DRAIN,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          if (p.hunger === 0) {
            p.hp = clamp(
              p.hp - GAME_CONFIG.STARVATION_HP_DAMAGE,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
          }
          if (p.hunger < GAME_CONFIG.PANIC_STARVE_HUNGER_THRESHOLD) {
            p.panic = clamp(
              p.panic + GAME_CONFIG.PANIC_STARVE_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
          }
          if (isSolo) {
            p.panic = clamp(
              p.panic + GAME_CONFIG.PANIC_SOLO_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
          }

          if (p.hp <= 0) {
            p.alive = false;
            p.lastAction = "STARVED";
            p.deathReason = "STARVATION DURING GAS BLACKOUT";
            pushEvent(room, {
              day: room.day,
              type: "DEATH",
              text: `${p.nickname} EXPIRED ON ${formatFloorCode(p.floor)} — STARVATION.`,
              floor: p.floor,
              createdAt: now + 1,
            });
          } else if (p.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
            spawnHallucination(room, p, now + 2);
          }
        }

        room.phase = "PURGE";
        room.phaseToken = nextToken;
        room.phaseEndsAt = now + GAME_CONFIG.PURGE_MS;
        pushEvent(room, {
          day: room.day,
          type: "ALARM",
          text: `GAS BLACKOUT // VENTILATION FLOODED. ALL INMATES SUFFER -${GAME_CONFIG.PURGE_HUNGER_DRAIN} HUNGER.`,
          createdAt: now,
        });

        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          GAME_CONFIG.PURGE_MS
        );
        syncSnapshot();
        return;
      }

      if (room.phase === "PURGE") {
        const alive = room.players.filter((p) => p.alive);
        if (alive.length <= 1) {
          checkLastAlive(room, now);
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        if (room.day >= room.maxDays) {
          const names = alive.map((p) => p.nickname).join(", ");
          const summary = `${alive.length} INMATES SURVIVED ALL ${room.maxDays} DAYS: ${names}.`;
          room.phase = "ENDED";
          room.phaseToken = nextToken;
          room.phaseEndsAt = 0;
          room.winnerType = "SURVIVORS";
          room.winnerSummary = summary;
          pushEvent(room, {
            day: room.day,
            type: "SYSTEM",
            text: `MATCH CONCLUDED // ${summary}`,
            createdAt: now,
          });
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        room.day += 1;
        room.totalFloors = assignFloorsInPlace(room);
        for (const p of alive) {
          if (p.item === "CROWBAR" && p.itemChargesLeft < 1) {
            p.itemChargesLeft = 1;
          }
        }
        const rations = calcRationsForDay(alive.length);
        room.phase = "CHAPTER_CARD";
        room.phaseToken = nextToken;
        room.slabFloor = 1;
        room.rationsTotal = rations;
        room.rationsRemaining = rations;
        room.tableDishes = generateDailyTableDishes(room.day, rations);
        room.poisonedNextRation = false;
        room.contrabandIntact = true;
        room.contrabandBreachedFloor = null;
        room.contrabandBreachedBy = null;
        room.weightAlarmFloor = null;
        room.weightAlarmAt = null;
        room.phaseEndsAt = now + GAME_CONFIG.CHAPTER_CARD_MS;

        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `${formatDayCode(room.day)} // GAS CLEARED. ${alive.length} INMATES RESHUFFLED ACROSS ${room.totalFloors} LEVELS.`,
          createdAt: now,
        });

        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          GAME_CONFIG.CHAPTER_CARD_MS
        );
        syncSnapshot();
      }
    },
    [clearScheduledTimers, runBotTick, scheduleTimeout, syncSnapshot]
  );

  advancePhaseRef.current = advancePhase;

  const runAction = useCallback(
    async (fn: () => void): Promise<void> => {
      setError(null);
      setBusy(true);
      try {
        fn();
        syncSnapshot();
      } catch (err) {
        setError(err instanceof Error ? err.message : "ACTION FAILED");
      } finally {
        setBusy(false);
      }
    },
    [syncSnapshot]
  );

  const createRoom = useCallback(
    async (nickname: string, fillWithBots: boolean) => {
      await runAction(() => {
        clearScheduledTimers();
        const now = Date.now();
        const selfId = nextId("player");
        const code = generateRoomCode();
        const host: LocalPlayer = {
          id: selfId,
          nickname: sanitizeNickname(nickname),
          isBot: false,
          isHost: true,
          role: "INMATE",
          alive: true,
          floor: 0,
          slotIndex: 0,
          hp: GAME_CONFIG.START_HP,
          hunger: GAME_CONFIG.START_HUNGER,
          panic: GAME_CONFIG.START_PANIC,
          item: "CROWBAR",
          itemChargesLeft: 1,
          pocketRations: 0,
          cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
          cctvUsedThisDrop: false,
          restrainedUntil: 0,
          intimidatedUntil: 0,
          poisonedPending: false,
          lastAction: "AWAITING DROP",
          posX: CELL_WORLD.LOBBY_SLOTS[0].x,
          posY: CELL_WORLD.LOBBY_SLOTS[0].y,
          facing: CELL_WORLD.LOBBY_SLOTS[0].facing,
          pose: "IDLE",
          poseUntil: 0,
          joinedAt: now,
        };

        roomRef.current = {
          roomId: nextId("local-room"),
          code,
          phase: "LOBBY",
          phaseToken: 0,
          day: 0,
          phaseEndsAt: 0,
          fillWithBots,
          totalFloors: 0,
          slabFloor: 0,
          rationsTotal: 0,
          rationsRemaining: 0,
          tableDishes: [],
          poisonedNextRation: false,
          contrabandIntact: true,
          contrabandBreachedFloor: null,
          contrabandBreachedBy: null,
          smugglerDeliveries: 0,
          weightAlarmFloor: null,
          weightAlarmAt: null,
          winnerType: null,
          winnerSummary: null,
          maxDays: GAME_CONFIG.MAX_DAYS,
          selfId,
          players: [host],
          events: [],
          messages: [],
          cctvPeeks: [],
          hallucinations: [],
        };
      });
    },
    [clearScheduledTimers, runAction]
  );

  const joinRoom = useCallback(
    async (code: string, nickname: string) => {
      await runAction(() => {
        const cleaned = code.trim().toUpperCase();
        if (roomRef.current && roomRef.current.code === cleaned) {
          const self = roomRef.current.players.find(
            (p) => p.id === roomRef.current?.selfId
          );
          if (self && roomRef.current.phase === "LOBBY") {
            self.nickname = sanitizeNickname(nickname);
          }
          return;
        }
        throw new Error(
          "LOCAL BOT SIM MODE — USE CREATE CONCRETE PIT (SET NEXT_PUBLIC_CONVEX_URL FOR LIVE MULTIPLAYER ROOMS)"
        );
      });
    },
    [runAction]
  );

  const actions: GameActions = useMemo(
    () => ({
      setLoadout: async (item: ItemId) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("LOADOUT CAN ONLY BE CHANGED IN LOBBY");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE RECORD NOT FOUND");
          self.item = item;
          self.itemChargesLeft = 1;
        });
      },

      setFillWithBots: async (fill: boolean) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("BOT FILL CAN ONLY BE CHANGED IN LOBBY");
          }
          room.fillWithBots = fill;
        });
      },

      setMaxDays: async (maxDays: number) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("FIXED DAYS CAN ONLY BE CHANGED IN LOBBY");
          }
          if (!MAX_DAYS_OPTIONS.includes(maxDays as (typeof MAX_DAYS_OPTIONS)[number])) {
            throw new Error("INVALID FIXED DAYS OPTION (USE 5, 7, OR 10)");
          }
          room.maxDays = maxDays;
        });
      },

      moveSelf: (x: number, y: number, facing: PlayerFacing) => {
        const room = roomRef.current;
        if (!room || room.phase === "ENDED") return;
        const self = room.players.find((p) => p.id === room.selfId);
        if (!self || !self.alive) return;
        if (Date.now() < self.restrainedUntil) return;
        const clamped = clampToCellWalkable(x, y);
        self.posX = clamped.x;
        self.posY = clamped.y;
        self.facing = facing;
        // Intentionally do NOT call setBusy or syncSnapshot on every frame — canvas renders self locally at 60 FPS
      },

      startMatch: async () => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("MATCH ALREADY STARTED");
          }

          clearScheduledTimers();
          const now = Date.now();
          const humans = room.players.filter((p) => !p.isBot);
          const usedNames = new Set(humans.map((h) => h.nickname));
          const players: LocalPlayer[] = [...humans];

          if (room.fillWithBots) {
            const targetCount = Math.min(
              GAME_CONFIG.MAX_PLAYERS,
              Math.max(humans.length, GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)
            );
            const botsNeeded = Math.max(0, targetCount - humans.length);
            const available = shuffleInPlace([...BOT_CALLSIGNS]).filter(
              (n) => !usedNames.has(n)
            );
            const itemPool = LOADOUT_ITEMS.map((d) => d.id);
            for (let i = 0; i < botsNeeded; i++) {
              players.push({
                id: nextId("bot"),
                nickname: available[i] ?? `UNIT-${i + 1}`,
                isBot: true,
                isHost: false,
                role: "INMATE",
                alive: true,
                floor: 0,
                slotIndex: 0,
                hp: GAME_CONFIG.START_HP,
                hunger: GAME_CONFIG.START_HUNGER,
                panic: GAME_CONFIG.START_PANIC,
                item: itemPool[i % itemPool.length],
                itemChargesLeft: 1,
                pocketRations: 0,
                cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
                cctvUsedThisDrop: false,
                restrainedUntil: 0,
                intimidatedUntil: 0,
                poisonedPending: false,
                lastAction: "ASSIGNED TO CELL",
                posX: 0,
                posY: 148,
                facing: "UP",
                pose: "IDLE",
                poseUntil: 0,
                joinedAt: now + i + 1,
              });
            }
          }

          if (players.length < GAME_CONFIG.MIN_PLAYERS) {
            throw new Error(
              `NEED AT LEAST ${GAME_CONFIG.MIN_PLAYERS} INMATES (ENABLE BOT FILL TO START SOLO)`
            );
          }

          const smugglerIdx = Math.floor(Math.random() * players.length);
          for (let i = 0; i < players.length; i++) {
            const p = players[i];
            p.role = i === smugglerIdx ? "SMUGGLER" : "INMATE";
            p.alive = true;
            p.hp = GAME_CONFIG.START_HP;
            p.hunger = GAME_CONFIG.START_HUNGER;
            p.panic = GAME_CONFIG.START_PANIC;
            p.itemChargesLeft = 1;
            p.pocketRations = 0;
            p.cctvChargesLeft = GAME_CONFIG.CCTV_MAX_CHARGES;
            p.cctvUsedThisDrop = false;
            p.restrainedUntil = 0;
            p.intimidatedUntil = 0;
            p.poisonedPending = false;
            p.lastAction = "ASSIGNED TO CELL";
            p.deathReason = undefined;
          }

          room.players = players;
          room.events = [];
          room.messages = [];
          room.cctvPeeks = [];
          room.hallucinations = [];

          const totalFloors = assignFloorsInPlace(room);
          const rations = calcRationsForDay(players.length);
          const nextToken = room.phaseToken + 1;

          room.phase = "CHAPTER_CARD";
          room.phaseToken = nextToken;
          room.day = 1;
          room.phaseEndsAt = now + GAME_CONFIG.CHAPTER_CARD_MS;
          room.totalFloors = totalFloors;
          room.slabFloor = 1;
          room.rationsTotal = rations;
          room.rationsRemaining = rations;
          room.tableDishes = generateDailyTableDishes(1, rations);
          room.poisonedNextRation = false;
          room.contrabandIntact = true;
          room.contrabandBreachedFloor = null;
          room.contrabandBreachedBy = null;
          room.smugglerDeliveries = 0;
          room.weightAlarmFloor = null;
          room.weightAlarmAt = null;
          room.winnerType = null;
          room.winnerSummary = null;

          pushEvent(room, {
            day: 1,
            type: "SYSTEM",
            text: `${formatDayCode(1)} // CONCRETE PIT SEALED. ${players.length} INMATES ACROSS ${totalFloors} LEVELS.`,
            createdAt: now,
          });

          const smuggler = players[smugglerIdx];
          pushEvent(room, {
            day: 1,
            type: "SYSTEM",
            text: "COVERT DIRECTIVE: YOU ARE THE SMUGGLER. LET THE CONTRABAND TRAY REACH THE BOTTOM UNTOUCHED (2X OR 1X ON DAY 3+).",
            visibleOnlyTo: smuggler.id,
            createdAt: now + 1,
          });

          scheduleTimeout(
            () => advancePhaseRef.current(nextToken),
            GAME_CONFIG.CHAPTER_CARD_MS
          );
        });
      },

      takeRation: async (dishId?: string) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("DECEASED INMATES CANNOT ACT");
          if (room.phase !== "DROP" || self.floor !== room.slabFloor) {
            throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
          }
          if (now < self.restrainedUntil) {
            throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
          }
          if (now < self.intimidatedUntil) {
            throw new Error("YOU ARE INTIMIDATED BY A CROWBAR");
          }
          if (room.rationsRemaining <= 0) {
            throw new Error("NO RATIONS REMAINING ON THE SLAB");
          }
          if (self.hunger >= GAME_CONFIG.MAX_HUNGER) {
            throw new Error("STOMACH FULL — HOARD TO POCKET");
          }

          const dish = pickLocalTableDish(room, self, dishId);
          const dishPoisoned = dish?.poisoned ?? false;
          room.rationsRemaining -= 1;
          if (dish) {
            dish.eaten = true;
            dish.eatenBy = self.nickname;
            dish.eatenFloor = self.floor;
            dish.poisoned = false;
          }
          if (dishPoisoned) {
            self.poisonedPending = true;
          } else if (room.poisonedNextRation) {
            room.poisonedNextRation = false;
            self.poisonedPending = true;
          }
          self.hunger = clamp(
            self.hunger + (dish?.hungerGain ?? GAME_CONFIG.RATION_HUNGER_GAIN),
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          if (dish && dish.hpGain > 0) {
            self.hp = clamp(
              self.hp + dish.hpGain,
              0,
              Math.max(GAME_CONFIG.MAX_HP, self.hp)
            );
          }
          if (dish && dish.panicDelta !== 0) {
            self.panic = clamp(
              self.panic + dish.panicDelta,
              0,
              GAME_CONFIG.MAX_PANIC
            );
          }
          self.lastAction = dish ? `ATE ${dish.label}` : "ATE RATION";
          self.pose = "EAT";
          self.poseUntil = now + 1200;
        });
      },

      hoardRation: async (dishId?: string) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("DECEASED INMATES CANNOT ACT");
          if (room.phase !== "DROP" || self.floor !== room.slabFloor) {
            throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
          }
          if (now < self.restrainedUntil) {
            throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
          }
          if (now < self.intimidatedUntil) {
            throw new Error("YOU ARE INTIMIDATED BY A CROWBAR");
          }
          if (room.rationsRemaining <= 0) {
            throw new Error("NO RATIONS REMAINING ON THE SLAB");
          }

          const dish = pickLocalTableDish(room, self, dishId);
          const dishPoisoned = dish?.poisoned ?? false;
          room.rationsRemaining -= 1;
          if (dish) {
            dish.eaten = true;
            dish.eatenBy = self.nickname;
            dish.eatenFloor = self.floor;
            dish.poisoned = false;
          }
          if (dishPoisoned) {
            self.poisonedPending = true;
          } else if (room.poisonedNextRation) {
            room.poisonedNextRation = false;
            self.poisonedPending = true;
          }
          self.pocketRations += 1;
          self.lastAction = dish ? `POCKETED ${dish.label}` : "HOARDED RATION";
          self.pose = "EAT";
          self.poseUntil = now + 900;
          room.weightAlarmFloor = self.floor;
          room.weightAlarmAt = now;

          for (const p of room.players) {
            if (!p.alive) continue;
            const prevPanic = p.panic;
            if (p.floor === self.floor) {
              p.hp = clamp(
                p.hp - GAME_CONFIG.HOARD_OXYGEN_DAMAGE,
                0,
                GAME_CONFIG.MAX_TEMP_HP
              );
            }
            p.panic = clamp(
              p.panic + GAME_CONFIG.PANIC_ALARM_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (p.hp <= 0) {
              p.alive = false;
              p.lastAction = "SUFFOCATED";
              p.deathReason = "OXYGEN DROP (WEIGHT-SENSOR ALARM)";
              pushEvent(room, {
                day: room.day,
                type: "DEATH",
                text: `${p.nickname} COLLAPSED ON ${formatFloorCode(p.floor)} — OXYGEN DROP.`,
                floor: p.floor,
                createdAt: now + 1,
              });
            } else if (
              p.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD &&
              prevPanic < GAME_CONFIG.HIGH_PANIC_THRESHOLD
            ) {
              spawnHallucination(room, p, now + 2);
            }
          }

          pushEvent(room, {
            day: room.day,
            type: "ALARM",
            text: `WEIGHT-SENSOR ALARM ON ${formatFloorCode(self.floor)} // OXYGEN DROP (-${GAME_CONFIG.HOARD_OXYGEN_DAMAGE} HP ON LEVEL, +${GAME_CONFIG.PANIC_ALARM_GAIN} PANIC PIT-WIDE).`,
            floor: self.floor,
            createdAt: now,
          });

          if (checkLastAlive(room, now + 3)) {
            clearScheduledTimers();
          }
        });
      },

      eatPocketRation: async () => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
            throw new Error("CAN ONLY EAT POCKET RATIONS DURING DROP OR LOCKDOWN");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("INMATE CANNOT ACT");
          if (self.pocketRations <= 0) throw new Error("NO POCKET RATIONS LEFT");
          if (self.hunger >= GAME_CONFIG.MAX_HUNGER) {
            throw new Error("ALREADY AT FULL HUNGER");
          }

          self.pocketRations -= 1;
          self.hunger = clamp(
            self.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          self.lastAction = "ATE POCKET RATION";
        });
      },

      crackContrabandTray: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("INMATE CANNOT ACT");
          if (room.phase !== "DROP" || self.floor !== room.slabFloor) {
            throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
          }
          if (now < self.restrainedUntil) {
            throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
          }
          if (now < self.intimidatedUntil) {
            throw new Error("YOU ARE INTIMIDATED BY A CROWBAR");
          }
          if (!room.contrabandIntact) {
            throw new Error("CONTRABAND TRAY ALREADY BREACHED");
          }

          room.contrabandIntact = false;
          room.contrabandBreachedFloor = self.floor;
          room.contrabandBreachedBy = self.nickname;
          if (self.hp < GAME_CONFIG.MAX_HP) {
            self.hp = Math.min(
              GAME_CONFIG.MAX_HP,
              self.hp + GAME_CONFIG.CONTRA_BREACH_HP
            );
          }
          self.pocketRations += 1;
          self.lastAction = "BREACHED CONTRABAND";
          self.pose = "EAT";
          self.poseUntil = now + 900;

          pushEvent(room, {
            day: room.day,
            type: "BREACH",
            text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(self.floor)} BY ${self.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 POCKET RATION).`,
            floor: self.floor,
            createdAt: now,
          });
        });
      },

      useItem: async (mode: ItemUseMode, dishId?: string) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
            throw new Error("ITEMS CAN ONLY BE USED DURING DROP OR LOCKDOWN");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("INMATE CANNOT ACT");
          if (self.itemChargesLeft <= 0) throw new Error("NO ITEM CHARGES LEFT");

          if (mode === "CONSUME") {
            if (self.item !== "PILLS") throw new Error("PILLS NOT EQUIPPED");
            self.itemChargesLeft = 0;
            self.panic = 0;
            self.hp = clamp(
              self.hp + GAME_CONFIG.PILLS_HP_GAIN,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            self.lastAction = "TOOK PILLS";
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `PILLS CONSUMED // PANIC CLEARED TO 0, +${GAME_CONFIG.PILLS_HP_GAIN} TEMP HP.`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now,
            });
            return;
          }

          if (mode === "LACE_SLAB") {
            if (self.item !== "TAINTED_CAN") {
              throw new Error("TAINTED CAN NOT EQUIPPED");
            }
            if (room.phase !== "DROP" || self.floor !== room.slabFloor) {
              throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
            }
            if (now < self.restrainedUntil || now < self.intimidatedUntil) {
              throw new Error("YOU CANNOT REACH THE SLAB RIGHT NOW");
            }
            if (room.rationsRemaining <= 0) {
              throw new Error("NO RATIONS ON THE SLAB TO LACE");
            }
            self.itemChargesLeft = 0;
            self.lastAction = "LACED THE SLAB";
            self.pose = "EAT";
            self.poseUntil = now + 800;
            const targetDish = pickLocalTableDish(room, self, dishId);
            if (targetDish) {
              targetDish.poisoned = true;
            } else {
              room.poisonedNextRation = true;
            }
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `TAINTED CAN APPLIED // NEXT RATION TAKEN FROM THE SLAB DEALS -${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP AT LOCKDOWN.`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now,
            });
            return;
          }

          if (mode === "RESTRAIN") {
            if (self.item !== "ZIP_TIES") {
              throw new Error("ZIP-TIES NOT EQUIPPED");
            }
            if (room.phase !== "DROP" || self.floor !== room.slabFloor) {
              throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
            }
            if (now < self.restrainedUntil || now < self.intimidatedUntil) {
              throw new Error("YOU CANNOT ACT RIGHT NOW");
            }
            const cellmate = room.players.find(
              (p) => p.id !== self.id && p.alive && p.floor === self.floor
            );
            if (!cellmate) throw new Error("NO LIVING CELLMATE TO RESTRAIN");

            self.itemChargesLeft = 0;
            self.lastAction = "ZIP-TIED CELLMATE";
            self.pose = "STRIKE";
            self.poseUntil = now + 800;
            cellmate.restrainedUntil = Math.max(
              room.phaseEndsAt,
              now + GAME_CONFIG.DROP_FLOOR_MS
            );
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.lastAction = "RESTRAINED";
            cellmate.pose = "RESTRAINED";
            cellmate.poseUntil = cellmate.restrainedUntil;
            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `${self.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(self.floor)}.`,
              floor: self.floor,
              createdAt: now,
            });
            return;
          }

          if (mode === "STRIKE" || mode === "INTIMIDATE") {
            if (self.item !== "CROWBAR") throw new Error("CROWBAR NOT EQUIPPED");
            const cellmate = room.players.find(
              (p) => p.id !== self.id && p.alive && p.floor === self.floor
            );
            if (!cellmate) throw new Error("NO LIVING CELLMATE ON YOUR LEVEL");

            if (mode === "INTIMIDATE") {
              if (room.phase !== "DROP" || self.floor !== room.slabFloor) {
                throw new Error("INTIMIDATE REQUIRES THE SLAB ON YOUR LEVEL");
              }
              if (now < self.restrainedUntil || now < self.intimidatedUntil) {
                throw new Error("YOU CANNOT ACT RIGHT NOW");
              }
              self.itemChargesLeft = 0;
              self.lastAction = "INTIMIDATED CELLMATE";
              self.pose = "STRIKE";
              self.poseUntil = now + 900;
              cellmate.intimidatedUntil =
                now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS;
              cellmate.panic = clamp(
                cellmate.panic + 15,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.lastAction = "INTIMIDATED";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `${self.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(self.floor)} (4S).`,
                floor: self.floor,
                createdAt: now,
              });
              return;
            }

            if (now < self.restrainedUntil) {
              throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
            }
            self.itemChargesLeft = 0;
            self.lastAction = "CROWBAR STRIKE";
            self.pose = "STRIKE";
            self.poseUntil = now + 900;
            cellmate.hp = clamp(
              cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (cellmate.hp <= 0) {
              cellmate.alive = false;
              cellmate.lastAction = "KILLED";
              cellmate.deathReason = `BLUNT TRAUMA (CROWBAR — ${self.nickname})`;
              pushEvent(room, {
                day: room.day,
                type: "DEATH",
                text: `${self.nickname} KILLED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(self.floor)}.`,
                floor: self.floor,
                createdAt: now,
              });
              if (checkLastAlive(room, now + 1)) {
                clearScheduledTimers();
              }
            } else {
              cellmate.lastAction = "STRUCK (-35 HP)";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `METALLIC IMPACT ON ${formatFloorCode(self.floor)} — ${self.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
                floor: self.floor,
                createdAt: now,
              });
            }
            return;
          }

          if (mode === "WINCH_DROP" || mode === "WINCH_RAID") {
            if (self.item !== "WINCH_CABLE") {
              throw new Error("WINCH CABLE NOT EQUIPPED");
            }
            if (room.phase !== "LOCKDOWN") {
              throw new Error("WINCH CABLE CAN ONLY BE USED DURING LOCKDOWN");
            }

            if (mode === "WINCH_DROP") {
              if (self.floor >= room.totalFloors) {
                throw new Error("NO LEVEL BELOW YOUR CELL");
              }
              if (self.pocketRations <= 0) {
                throw new Error("NEED AT LEAST 1 POCKET RATION TO DROP");
              }
              const below = room.players
                .filter((p) => p.alive && p.floor === self.floor + 1)
                .sort((a, b) => a.hunger - b.hunger);
              if (below.length === 0) {
                throw new Error("NO LIVING INMATES ON LEVEL BELOW");
              }
              const recipient = below[0];
              self.itemChargesLeft = 0;
              self.pocketRations -= 1;
              self.lastAction = "WINCH DROPPED RATION";
              recipient.pocketRations += 1;
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: `WINCH DROP // ${self.nickname} LOWERED 1 POCKET RATION FROM ${formatFloorCode(self.floor)} TO ${formatFloorCode(recipient.floor)}.`,
                floor: recipient.floor,
                createdAt: now,
              });
              return;
            }

            if (self.floor <= 1) {
              throw new Error("WINCH RAID DISABLED ON LVL 01");
            }
            const above = room.players.filter(
              (p) => p.alive && p.floor === self.floor - 1
            );
            if (above.length === 0) {
              throw new Error("NO LIVING INMATES ON LEVEL ABOVE");
            }
            const target = pick(above);
            const oldFloor = self.floor;
            const oldSlot = self.slotIndex;
            const newSpawn = CELL_WORLD.SPAWN_SLOTS[target.slotIndex] ?? CELL_WORLD.SPAWN_SLOTS[0];
            const oldSpawn = CELL_WORLD.SPAWN_SLOTS[oldSlot] ?? CELL_WORLD.SPAWN_SLOTS[0];
            self.itemChargesLeft = 0;
            self.floor = target.floor;
            self.slotIndex = target.slotIndex;
            self.posX = newSpawn.x;
            self.posY = newSpawn.y;
            self.facing = newSpawn.facing;
            self.lastAction = `WINCH RAIDED ${formatFloorCode(self.floor)}`;

            target.floor = oldFloor;
            target.slotIndex = oldSlot;
            target.posX = oldSpawn.x;
            target.posY = oldSpawn.y;
            target.facing = oldSpawn.facing;
            target.panic = clamp(
              target.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            target.lastAction = `DRAGGED TO ${formatFloorCode(oldFloor)}`;

            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `WINCH RAID // ${self.nickname} ASCENDED TO ${formatFloorCode(self.floor)} — SWAPPED WITH ${target.nickname}.`,
              floor: self.floor,
              createdAt: now,
            });
          }
        });
      },

      peekCctv: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          if (room.phase !== "DROP") {
            throw new Error("CCTV PEEK ONLY AVAILABLE DURING THE SLAB DROP");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("INMATE CANNOT ACT");
          if (self.cctvChargesLeft <= 0) throw new Error("NO CCTV CHARGES LEFT");
          if (self.cctvUsedThisDrop) {
            throw new Error("CCTV ALREADY USED DURING THIS DROP");
          }
          if (room.slabFloor === self.floor) {
            throw new Error("THE SLAB IS ALREADY ON YOUR LEVEL");
          }

          self.cctvChargesLeft -= 1;
          self.cctvUsedThisDrop = true;
          self.lastAction = `CCTV PEEK ${formatFloorCode(room.slabFloor)}`;
          room.cctvPeeks.push({
            viewerId: self.id,
            targetFloor: room.slabFloor,
            expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
          });
        });
      },

      sendIntercom: async (channel: IntercomChannel, rawText: string) => {
        await runAction(() => {
          const text = rawText.trim().slice(0, 180);
          if (!text) return;
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");

          if (!self.alive) {
            if (channel !== "DEAD") {
              throw new Error("DECEASED INMATES CAN ONLY USE THE DEAD CHANNEL");
            }
            room.messages.push({
              id: nextId("msg"),
              day: room.day,
              floor: 0,
              isDeadChannel: true,
              senderName: self.nickname,
              senderFloor: 0,
              text,
              createdAt: now,
            });
            return;
          }

          if (channel === "DEAD") {
            throw new Error("LIVING INMATES CANNOT ACCESS THE DEAD CHANNEL");
          }

          if (room.phase === "LOBBY") {
            room.messages.push({
              id: nextId("msg"),
              day: 0,
              floor: 0,
              isDeadChannel: false,
              senderName: self.nickname,
              senderFloor: 0,
              text,
              createdAt: now,
            });
            return;
          }

          let targetFloor = self.floor;
          if (channel === "ABOVE") {
            if (self.floor <= 1) throw new Error("NO LEVEL ABOVE LVL 01");
            targetFloor = self.floor - 1;
          } else if (channel === "BELOW") {
            if (self.floor >= room.totalFloors) {
              throw new Error("NO LEVEL BELOW BOTTOM FLOOR");
            }
            targetFloor = self.floor + 1;
          }

          room.messages.push({
            id: nextId("msg"),
            day: room.day,
            floor: targetFloor,
            isDeadChannel: false,
            senderName: self.nickname,
            senderFloor: self.floor,
            text,
            createdAt: now,
          });
        });
      },

      resetMatch: async () => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room) return;
          clearScheduledTimers();

          room.players = room.players
            .filter((p) => !p.isBot)
            .map((p, idx) => {
              const slot =
                CELL_WORLD.LOBBY_SLOTS[idx % CELL_WORLD.LOBBY_SLOTS.length];
              return {
                ...p,
                role: "INMATE",
                alive: true,
                floor: 0,
                slotIndex: 0,
                hp: GAME_CONFIG.START_HP,
                hunger: GAME_CONFIG.START_HUNGER,
                panic: GAME_CONFIG.START_PANIC,
                itemChargesLeft: 1,
                pocketRations: 0,
                cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
                cctvUsedThisDrop: false,
                restrainedUntil: 0,
                intimidatedUntil: 0,
                poisonedPending: false,
                lastAction: "AWAITING DROP",
                deathReason: undefined,
                posX: slot.x,
                posY: slot.y,
                facing: slot.facing,
                pose: "IDLE" as const,
                poseUntil: 0,
              };
            });

          room.phase = "LOBBY";
          room.phaseToken += 1;
          room.day = 0;
          room.phaseEndsAt = 0;
          room.totalFloors = 0;
          room.slabFloor = 0;
          room.rationsTotal = 0;
          room.rationsRemaining = 0;
          room.tableDishes = [];
          room.poisonedNextRation = false;
          room.contrabandIntact = true;
          room.contrabandBreachedFloor = null;
          room.contrabandBreachedBy = null;
          room.smugglerDeliveries = 0;
          room.weightAlarmFloor = null;
          room.weightAlarmAt = null;
          room.winnerType = null;
          room.winnerSummary = null;
          room.events = [];
          room.messages = [];
          room.cctvPeeks = [];
          room.hallucinations = [];
        });
      },

      leaveRoom: () => {
        clearScheduledTimers();
        roomRef.current = null;
        setSnapshot(null);
        setError(null);
      },
    }),
    [clearScheduledTimers, runAction, scheduleTimeout]
  );

  return {
    mode: "LOCAL_SIM",
    room: snapshot,
    error,
    busy,
    createRoom,
    joinRoom,
    actions,
  };
}
