"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BOT_CALLSIGNS,
  BOT_REACTION_GRACE_MS,
  calcRationsForDay,
  calcTotalFloors,
  CHOSEN_PLATES,
  CELL_WORLD,
  clampToCellWalkable,
  dishNormToWorld,
  formatDayCode,
  formatFloorCode,
  GAME_CONFIG,
  generateDailyTableDishes,
  getTablePerimeterSpot,
  LOADOUT_ITEMS,
  QUICK_PINGS,
  RANK_THRESHOLDS,
  SLAB_DISH_CATALOG,
  type CommsMode,
  type DishKind,
  MAX_DAYS_OPTIONS,
  type GeneratedTableDish,
  type ItemId,
  type LobbyPreset,
  type PlateId,
  type QuickPingText,
  type RankGrade,
  type ScarKind,
  type TableDishOwner,
  type ThermalMode,
} from "@/config/game";
import type {
  ClientCctvView,
  ClientDossierRow,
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
  ThermalChoice,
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

interface LocalManifestEntry {
  slot: number;
  plateId: PlateId;
  ownerId?: string;
  ownerLabel: string;
  status: "ON_SLAB" | "TAKEN" | "GHOST";
  takenOnFloor?: number;
}

interface LocalPlayerStats {
  daysSurvived: number;
  damageDealt: number;
  rationsShared: number;
  hoardsTriggered: number;
  traysBreached: number;
  scrapsTaken: number;
  cctvScans: number;
}

type LocalTableDish = GeneratedTableDish<string> & {
  poisonedByPlayerId?: string | null;
};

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
  poisonedLingering: boolean;
  lastAction: string;
  deathReason?: string;
  posX: number;
  posY: number;
  facing: PlayerFacing;
  pose: PlayerPose;
  poseUntil: number;
  joinedAt: number;
  chosenPlate: PlateId;
  preferredDish: DishKind;
  scar: ScarKind | null;
  bloodStained: boolean;
  codeBroken: boolean;
  gluttonQuota: number;
  weightPenalty: boolean;
  attackedByIdsToday: string[];
  prevFloor?: number;
  pendingThermal: boolean;
  shovedUntil: number;
  shoveUsedThisDrop: boolean;
  brawlUsedThisLockdown: boolean;
  lockdownReady: boolean;
  score: number;
  stats: LocalPlayerStats;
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
  lobbyPreset: LobbyPreset;
  commsMode: CommsMode;
  totalFloors: number;
  slabFloor: number;
  rationsTotal: number;
  rationsRemaining: number;
  tableDishes: LocalTableDish[];
  poisonedNextRation: boolean;
  poisonedByPlayerId: string | null;
  contrabandIntact: boolean;
  contrabandBreachedFloor: number | null;
  contrabandBreachedBy: string | null;
  smugglerDeliveries: number;
  weightAlarmFloor: number | null;
  weightAlarmAt: number | null;
  scrapedFloor: number | null;
  hoistLockedFloor: number | null;
  bloodyFloors: number[];
  manifest: LocalManifestEntry[];
  thermalEndsAt: number | null;
  lockdownOriginalEndsAt: number | null;
  readyPlayerIds: string[];
  winnerType: WinnerType | null;
  winnerTags: string[];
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

function getDropDurationMs(
  rationsRemaining: number,
  contrabandIntact: boolean
): number {
  return rationsRemaining === 0 && !contrabandIntact
    ? GAME_CONFIG.DROP_EMPTY_FLOOR_MS
    : GAME_CONFIG.DROP_FLOOR_MS;
}

function getDropBotTickDelays(
  hasLiveHumanOnFloor: boolean,
  durationMs: number
): [number, number] {
  if (durationMs <= GAME_CONFIG.DROP_EMPTY_FLOOR_MS) {
    if (!hasLiveHumanOnFloor) {
      return [1000, 2600];
    }
    const first = Math.min(BOT_REACTION_GRACE_MS + 300, durationMs - 1400);
    const second = Math.min(durationMs - 600, first + 1000);
    return [Math.max(800, first), Math.max(first + 400, second)];
  }
  if (!hasLiveHumanOnFloor) {
    return [1800, 5600];
  }
  const firstDelay = Math.min(
    1500 + BOT_REACTION_GRACE_MS,
    Math.max(BOT_REACTION_GRACE_MS, durationMs - 2500)
  );
  const secondDelay = Math.min(
    5800,
    Math.max(firstDelay + 1200, durationMs - 1400)
  );
  return [firstDelay, secondDelay];
}

function defaultDishKindForIndex(idx: number): DishKind {
  return SLAB_DISH_CATALOG[Math.abs(idx) % SLAB_DISH_CATALOG.length].kind;
}

function isValidDishKind(kind: string): kind is DishKind {
  return SLAB_DISH_CATALOG.some((d) => d.kind === kind);
}

function resolveLocalDishKind(player: LocalPlayer, fallbackIdx: number): DishKind {
  if (player.preferredDish && isValidDishKind(player.preferredDish)) {
    return player.preferredDish;
  }
  return defaultDishKindForIndex(fallbackIdx);
}

function computeShoveKnockback(victim: LocalPlayer): {
  x: number;
  y: number;
  facing: PlayerFacing;
} {
  const vx = victim.posX;
  const vy = victim.posY;
  const len = Math.hypot(vx, vy);
  const dirX = len > 1 ? vx / len : 0;
  const dirY = len > 1 ? vy / len : 1;
  const clamped = clampToCellWalkable(vx + dirX * 58, vy + dirY * 58);
  const facing: PlayerFacing =
    Math.abs(dirY) >= Math.abs(dirX)
      ? dirY >= 0
        ? "UP"
        : "DOWN"
      : dirX >= 0
      ? "LEFT"
      : "RIGHT";
  return { x: clamped.x, y: clamped.y, facing };
}

function pickLocalTableDishWithIndex(
  room: LocalRoomData,
  player: LocalPlayer,
  dishId?: string
): { dish: LocalTableDish; index: number } | null {
  if (room.tableDishes.length === 0) return null;
  if (dishId) {
    const exactIdx = room.tableDishes.findIndex((d) => d.id === dishId && !d.eaten);
    if (exactIdx !== -1) {
      return { dish: room.tableDishes[exactIdx], index: exactIdx };
    }
  }
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < room.tableDishes.length; i++) {
    const d = room.tableDishes[i];
    if (d.eaten) continue;
    const pos = dishNormToWorld(d.normX, d.normY);
    const dist = Math.hypot(pos.x - player.posX, pos.y - player.posY);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return null;
  return { dish: room.tableDishes[bestIdx], index: bestIdx };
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

function consumeLocalBotTableDish(
  room: LocalRoomData,
  bot: LocalPlayer,
  preferOwn: boolean
): { dish: LocalTableDish | null; index: number; dishPoisoned: boolean } {
  if (room.tableDishes.length === 0) {
    return { dish: null, index: -1, dishPoisoned: false };
  }
  const available = room.tableDishes
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => !d.eaten);
  if (available.length === 0) {
    return { dish: null, index: -1, dishPoisoned: false };
  }
  const safeAvailable = available.filter(
    ({ d }) => d.poisonedByPlayerId !== bot.id
  );
  const pool = safeAvailable.length > 0 ? safeAvailable : available;

  let chosen: { d: LocalTableDish; idx: number } | undefined;
  if (preferOwn) {
    chosen = pool.find(({ d }) => d.ownerId === bot.id);
  } else {
    chosen = pool.find(({ d }) => d.ownerId && d.ownerId !== bot.id);
  }
  if (!chosen) {
    chosen = pick(pool);
  }
  const dishPoisoned = Boolean(chosen.d.poisoned);
  chosen.d.eaten = true;
  chosen.d.eatenBy = bot.nickname;
  chosen.d.eatenFloor = bot.floor;
  chosen.d.poisoned = false;
  chosen.d.poisonedByPlayerId = null;
  return { dish: chosen.d, index: chosen.idx, dishPoisoned };
}

function laceLocalBotTableDish(
  room: LocalRoomData,
  bot: LocalPlayer
): LocalTableDish | null {
  const available = room.tableDishes.filter((d) => !d.eaten && !d.poisoned);
  if (available.length === 0) return null;
  const rivalPool = available.filter((d) => d.ownerId && d.ownerId !== bot.id);
  const chosen = rivalPool.length > 0 ? pick(rivalPool) : pick(available);
  chosen.poisoned = true;
  chosen.poisonedByPlayerId = bot.id;
  return chosen;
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
  "WE HEARD THE ALARM. YOU'RE BLEEDING US DRY.",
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
  "SPLIT IT CLEAN. NO THERMAL ALARM.",
  "WATCH THE CAMERA TALLY. SOMEONE'S PEEPING THIS LEVEL.",
  "EAT YOUR OWN PLATE. DON'T BREAK THE CODE.",
  "KEEP YOUR DISTANCE UNTIL LOCKDOWN CLEARS.",
  "IF THAT CONTRABAND TRAY REACHES THE BOTTOM AGAIN, WE ALL LOSE.",
  "HEAR THE HYDRAULICS? SLAB IS DROPPING FAST.",
] as const;

const CHATTER_LOCKDOWN = [
  "VENTILATION JUST HUMMED. BLACKOUT IN SECONDS.",
  "WHOEVER TRIGGERED THAT ALARM BETTER PRAY FOR A GOOD RESHUFFLE.",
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

function getInitialItemCharges(item: ItemId): number {
  if (item === "PILLS") return GAME_CONFIG.PILLS_USES;
  if (item === "ZIP_TIES") return GAME_CONFIG.ZIP_TIES_USES;
  return 1;
}

function getThermalMode(day: number): ThermalMode {
  return day % 2 === 0 ? "SCORCH" : "CRYO_FREEZE";
}

function getScarForDay(day: number): ScarKind {
  return getThermalMode(day) === "SCORCH" ? "SCORCHED" : "FROSTBIT";
}

function getPlateLabel(plateId: PlateId): string {
  return CHOSEN_PLATES.find((p) => p.id === plateId)?.label ?? plateId;
}

function defaultStats(): LocalPlayerStats {
  return {
    daysSurvived: 0,
    damageDealt: 0,
    rationsShared: 0,
    hoardsTriggered: 0,
    traysBreached: 0,
    scrapsTaken: 0,
    cctvScans: 0,
  };
}

function gradeFromScore(score: number): RankGrade {
  for (const def of RANK_THRESHOLDS) {
    if (score >= def.minScore) return def.grade;
  }
  return "F";
}

function createFreshPlayer(
  base: Pick<
    LocalPlayer,
    "id" | "nickname" | "isBot" | "isHost" | "item" | "chosenPlate" | "preferredDish" | "joinedAt"
  >
): LocalPlayer {
  return {
    ...base,
    role: "INMATE",
    alive: true,
    floor: 0,
    slotIndex: 0,
    hp: GAME_CONFIG.START_HP,
    hunger: GAME_CONFIG.START_HUNGER,
    panic: GAME_CONFIG.START_PANIC,
    itemChargesLeft: getInitialItemCharges(base.item),
    pocketRations: 0,
    cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
    cctvUsedThisDrop: false,
    restrainedUntil: 0,
    intimidatedUntil: 0,
    poisonedPending: false,
    poisonedLingering: false,
    lastAction: "AWAITING DROP",
    deathReason: undefined,
    posX: CELL_WORLD.LOBBY_SLOTS[0].x,
    posY: CELL_WORLD.LOBBY_SLOTS[0].y,
    facing: CELL_WORLD.LOBBY_SLOTS[0].facing,
    pose: "IDLE",
    poseUntil: 0,
    scar: null,
    bloodStained: false,
    codeBroken: false,
    gluttonQuota: 0,
    weightPenalty: false,
    attackedByIdsToday: [],
    prevFloor: undefined,
    pendingThermal: false,
    shovedUntil: 0,
    shoveUsedThisDrop: false,
    brawlUsedThisLockdown: false,
    lockdownReady: false,
    score: 0,
    stats: defaultStats(),
  };
}

function appendUnique(list: string[], id: string): string[] {
  return list.includes(id) ? list : [...list, id];
}

function addBloodyFloor(room: LocalRoomData, floor: number): void {
  if (!room.bloodyFloors.includes(floor)) {
    room.bloodyFloors = [...room.bloodyFloors, floor].sort((a, b) => a - b);
  }
}

function isSelfDefenseAction(attacker: LocalPlayer, victim: LocalPlayer): boolean {
  return (
    attacker.attackedByIdsToday.includes(victim.id) ||
    victim.bloodStained ||
    Boolean(victim.scar)
  );
}

function buildOrderedDishOwners(alive: LocalPlayer[]): LocalPlayer[] {
  const grouped = new Map<number, LocalPlayer[]>();
  for (const p of alive) {
    const list = grouped.get(p.floor) ?? [];
    list.push(p);
    grouped.set(p.floor, list);
  }
  const floorsDesc = [...grouped.keys()].sort((a, b) => b - a);
  const ordered: LocalPlayer[] = [];
  for (const f of floorsDesc) {
    ordered.push(...shuffleInPlace([...(grouped.get(f) ?? [])]));
  }
  return ordered;
}

function deriveManifestFromDishes(
  dishes: LocalTableDish[],
  players: LocalPlayer[]
): LocalManifestEntry[] {
  const byId = new Map<string, LocalPlayer>();
  for (const p of players) byId.set(p.id, p);
  return dishes.map((d, idx) => {
    const owner = d.ownerId ? byId.get(d.ownerId) : undefined;
    const isGhost = !d.eaten && !d.ownerId;
    return {
      slot: idx,
      plateId: owner?.chosenPlate ?? CHOSEN_PLATES[idx % CHOSEN_PLATES.length].id,
      ownerId: d.ownerId,
      ownerLabel: d.ownerLabel ?? "PIT RATION",
      status: d.eaten ? "TAKEN" : isGhost ? "GHOST" : "ON_SLAB",
      takenOnFloor: d.eatenFloor,
    };
  });
}

function syncManifestForDish(
  room: LocalRoomData,
  dishIndex: number,
  floor: number
): void {
  room.manifest = room.manifest.map((m, idx) =>
    idx === dishIndex || m.slot === dishIndex
      ? { ...m, status: "TAKEN", takenOnFloor: floor }
      : m
  );
}

function buildDailyDishesAndManifest(
  day: number,
  alive: LocalPlayer[],
  rationsTotal: number
): { tableDishes: LocalTableDish[]; manifest: LocalManifestEntry[] } {
  const ordered = buildOrderedDishOwners(alive);
  const owners: TableDishOwner<string>[] = ordered.slice(0, rationsTotal).map((p, i) => ({
    id: p.id,
    label: p.nickname,
    dishKind: resolveLocalDishKind(p, i),
  }));
  const generated = generateDailyTableDishes(day, rationsTotal, owners);
  const tableDishes: LocalTableDish[] = generated.map((d) => ({
    ...d,
    poisonedByPlayerId: null,
  }));
  const manifest = deriveManifestFromDishes(tableDishes, alive);
  return { tableDishes, manifest };
}

function markVictimManifestGhost(room: LocalRoomData, victim: LocalPlayer): void {
  room.manifest = room.manifest.map((m) =>
    m.status === "ON_SLAB" && m.ownerId === victim.id
      ? {
          slot: m.slot,
          plateId: m.plateId,
          ownerId: undefined,
          ownerLabel: `EMPTY SEAT // ${victim.nickname}`,
          status: "GHOST",
          takenOnFloor: m.takenOnFloor,
        }
      : m
  );
  room.tableDishes = room.tableDishes.map((d) =>
    !d.eaten && d.ownerId === victim.id
      ? {
          ...d,
          ownerId: undefined,
          ownerLabel: `EMPTY SEAT // ${victim.nickname}`,
        }
      : d
  );
}

function consumeManifestPlate(
  room: LocalRoomData,
  actor: LocalPlayer,
  preferOwn: boolean
): {
  plate: LocalManifestEntry | null;
  isOwnPlate: boolean;
  isRivalPlate: boolean;
  isGhostPlate: boolean;
} {
  const available = room.manifest.filter(
    (m) => m.status === "ON_SLAB" || m.status === "GHOST"
  );
  if (available.length === 0) {
    return {
      plate: null,
      isOwnPlate: false,
      isRivalPlate: false,
      isGhostPlate: false,
    };
  }

  let chosen: LocalManifestEntry | undefined;
  if (preferOwn) {
    chosen = available.find(
      (m) => m.status === "ON_SLAB" && m.ownerId === actor.id
    );
  } else {
    chosen = available.find(
      (m) => m.status === "ON_SLAB" && m.ownerId && m.ownerId !== actor.id
    );
  }
  if (!chosen) {
    chosen = available.find((m) => m.status === "ON_SLAB") ?? available[0];
  }

  const isGhostPlate = chosen.status === "GHOST" || !chosen.ownerId;
  const isOwnPlate = !isGhostPlate && chosen.ownerId === actor.id;
  const isRivalPlate = !isGhostPlate && !isOwnPlate;

  chosen.status = "TAKEN";
  chosen.takenOnFloor = actor.floor;

  return {
    plate: chosen,
    isOwnPlate,
    isRivalPlate,
    isGhostPlate,
  };
}

function seedRolesForPlayers(players: LocalPlayer[], preset: LobbyPreset): void {
  const shuffled = shuffleInPlace([...players]);
  for (const p of shuffled) p.role = "INMATE";
  if (shuffled.length === 0) return;

  shuffled[0].role = "SMUGGLER";
  if (preset === "HYBRID" && shuffled.length >= 8) {
    shuffled[1].role = "GLUTTON";
  }
  if (preset === "HYBRID" && shuffled.length >= 9) {
    shuffled[2].role = "KEEPER";
  }
}

function assignFloorsInPlace(
  room: LocalRoomData,
  options: { isDay1: boolean; prevTotalFloors: number }
): number {
  const alive = room.players.filter((p) => p.alive);
  const dead = room.players.filter((p) => !p.alive);
  const totalFloors = calcTotalFloors(alive.length);
  const hasSolo = alive.length % 2 === 1;
  const lowerHalfMin = Math.max(
    1,
    Math.ceil(totalFloors / 2) + (totalFloors >= 4 ? 1 : 0)
  );

  let bestAssignment: { floor: number; slotIndex: number; player: LocalPlayer }[] =
    [];
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = shuffleInPlace([...alive]);
    const soloFloor = hasSolo ? 1 + Math.floor(Math.random() * totalFloors) : -1;

    const assigned: { floor: number; slotIndex: number; player: LocalPlayer }[] =
      [];
    let cursor = 0;
    for (let floor = 1; floor <= totalFloors; floor++) {
      const seats = floor === soloFloor ? 1 : 2;
      for (
        let slotIndex = 0;
        slotIndex < seats && cursor < candidate.length;
        slotIndex++
      ) {
        assigned.push({ floor, slotIndex, player: candidate[cursor++] });
      }
    }

    let penalty = 0;
    const byFloor = new Map<number, LocalPlayer[]>();
    for (const a of assigned) {
      const list = byFloor.get(a.floor) ?? [];
      list.push(a.player);
      byFloor.set(a.floor, list);
    }

    if (options.isDay1) {
      for (const a of assigned) {
        const isSoloSeat = (byFloor.get(a.floor)?.length ?? 0) === 1;
        if (
          isSoloSeat &&
          (a.player.role === "SMUGGLER" || a.player.role === "GLUTTON")
        ) {
          penalty += 500;
        }
        if (totalFloors >= 3) {
          if (
            a.player.role === "SMUGGLER" &&
            (a.floor === 1 || a.floor === totalFloors)
          ) {
            penalty += 200;
          }
          if (a.player.role === "GLUTTON" && a.floor === totalFloors) {
            penalty += 200;
          }
          if (
            a.player.role === "KEEPER" &&
            (a.floor === 1 || a.floor === totalFloors)
          ) {
            penalty += 150;
          }
        } else if (totalFloors >= 2) {
          if (a.player.role === "SMUGGLER" && a.floor === 1) penalty += 100;
          if (a.player.role === "GLUTTON" && a.floor === totalFloors) {
            penalty += 100;
          }
        }
      }
      if (totalFloors >= 3) {
        for (const occupants of byFloor.values()) {
          if (
            occupants.some((p) => p.role === "GLUTTON") &&
            occupants.some((p) => p.role === "KEEPER")
          ) {
            penalty += 250;
          }
        }
      }
    } else {
      for (const a of assigned) {
        const prevFloor = a.player.floor;
        if (totalFloors >= 3) {
          if (prevFloor === 1 && a.floor === 1) penalty += 300;
          if (prevFloor === options.prevTotalFloors && a.floor === totalFloors) {
            penalty += 300;
          }
        }
        if (a.player.weightPenalty && a.floor < lowerHalfMin) {
          penalty += 40;
        }
      }
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestAssignment = assigned;
      if (penalty === 0) break;
    }
  }

  for (const a of bestAssignment) {
    a.player.prevFloor = options.isDay1 ? undefined : a.player.floor;
    a.player.floor = a.floor;
    a.player.slotIndex = a.slotIndex;
    a.player.restrainedUntil = 0;
    a.player.intimidatedUntil = 0;
    a.player.shovedUntil = 0;
    a.player.posX = CELL_WORLD.SPAWN_SLOTS[a.slotIndex].x;
    a.player.posY = CELL_WORLD.SPAWN_SLOTS[a.slotIndex].y;
    a.player.facing = CELL_WORLD.SPAWN_SLOTS[a.slotIndex].facing;
    a.player.pose = "IDLE";
    a.player.poseUntil = 0;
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
  // Retain enough history for 1-day receipt expiration checks on 12p lobbies
  if (room.events.length > 200) {
    room.events = room.events.slice(-200);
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

interface ComputedDossier {
  score: number;
  rank: RankGrade;
  isWinner: boolean;
  statusLabel: string;
}

function evaluateEndOutcomes(
  room: LocalRoomData,
  winnerType: WinnerType
): {
  winnerType: WinnerType;
  winnerTags: string[];
  summary: string;
  outcomes: Map<string, ComputedDossier>;
} {
  const players = room.players;
  const totalPlayers = players.length;
  const alivePlayers = players.filter((p) => p.alive);
  const livingWildcards = alivePlayers.filter(
    (p) => p.role === "SMUGGLER" || p.role === "GLUTTON"
  ).length;
  const winnerTags: string[] = [];
  let finalWinnerType: WinnerType = winnerType;

  if (winnerType === "SURVIVORS") {
    const gluttonHit = alivePlayers.some(
      (p) => p.role === "GLUTTON" && p.gluttonQuota >= GAME_CONFIG.GLUTTON_QUOTA
    );
    if (gluttonHit) {
      winnerTags.push("GLUTTON_FED");
      if (alivePlayers.length < Math.ceil(totalPlayers * 0.4)) {
        finalWinnerType = "GLUTTON_DOMINANT";
        winnerTags.push("GLUTTON_DOMINANT");
      }
    }
  }

  const outcomes = new Map<string, ComputedDossier>();
  for (const p of players) {
    const st = p.stats;
    let bonus = 0;
    let isWinner = false;
    let statusLabel = p.alive ? "SURVIVED" : "ELIMINATED";

    if (finalWinnerType === "SMUGGLER") {
      if (p.role === "SMUGGLER" && p.alive) {
        bonus = 600;
        isWinner = true;
        statusLabel = "HEIST COMPLETE";
      } else {
        statusLabel = p.alive ? "OUTPLAYED" : "ELIMINATED";
      }
    } else if (finalWinnerType === "ALL_DEAD") {
      isWinner = false;
      statusLabel = "ELIMINATED";
    } else if (finalWinnerType === "LAST_ALIVE") {
      if (p.alive) {
        isWinner = true;
        if (p.role === "GLUTTON" && p.gluttonQuota >= GAME_CONFIG.GLUTTON_QUOTA) {
          bonus = 500;
          winnerTags.push("GLUTTON_FED");
          statusLabel = "LAST ALIVE // GLUTTON FED";
        } else {
          bonus = 400;
          statusLabel = "LAST ALIVE";
        }
      }
    } else {
      if (!p.alive) {
        isWinner = false;
        statusLabel = "ELIMINATED";
      } else if (p.role === "INMATE") {
        bonus = 250;
        isWinner = true;
        statusLabel = !p.codeBroken ? "SURVIVED // CODE-KEPT" : "SURVIVED";
      } else if (p.role === "KEEPER") {
        const keeperWon =
          !p.codeBroken &&
          (alivePlayers.length >= Math.ceil(totalPlayers / 2) ||
            livingWildcards === 0);
        if (keeperWon) {
          bonus = 350;
          isWinner = true;
          statusLabel = "OATH KEPT";
        } else {
          bonus = 100;
          isWinner = false;
          statusLabel = p.codeBroken ? "OATH BROKEN" : "FAILED OATH";
        }
      } else if (p.role === "GLUTTON") {
        if (p.gluttonQuota >= GAME_CONFIG.GLUTTON_QUOTA) {
          bonus = 400;
          isWinner = true;
          statusLabel =
            finalWinnerType === "GLUTTON_DOMINANT"
              ? "GLUTTON DOMINANT"
              : "GLUTTON FED";
        } else {
          bonus = 50 * p.gluttonQuota;
          isWinner = false;
          statusLabel = "QUOTA MISSED";
        }
      } else if (p.role === "SMUGGLER") {
        bonus = 150 * room.smugglerDeliveries;
        isWinner = false;
        statusLabel = "HEIST FAILED";
      }
    }

    const survivalBase = st.daysSurvived * 100;
    const vitalsBonus = p.alive ? p.hp * 2 + Math.floor(p.hunger * 1.5) : 0;
    const actionBonus =
      st.rationsShared * 100 +
      st.scrapsTaken * 30 +
      st.cctvScans * 45 +
      Math.min(200, st.damageDealt * 3) +
      st.traysBreached * 40 +
      (p.alive && !p.codeBroken ? 150 : 0) -
      (p.role === "GLUTTON" ? 0 : st.hoardsTriggered * 25);

    const score = Math.max(
      0,
      Math.round(survivalBase + vitalsBonus + actionBonus + bonus)
    );
    outcomes.set(p.id, {
      score,
      rank: gradeFromScore(score),
      isWinner,
      statusLabel,
    });
  }

  if (finalWinnerType === "ALL_DEAD" && players.length > 0) {
    let top = players[0];
    let topScore = outcomes.get(top.id)?.score ?? -1;
    for (const p of players) {
      const s = outcomes.get(p.id)?.score ?? -1;
      if (s > topScore) {
        top = p;
        topScore = s;
      }
    }
    const prev = outcomes.get(top.id)!;
    outcomes.set(top.id, { ...prev, statusLabel: "TOP CORPSE" });
  }

  let summary = "";
  if (finalWinnerType === "SMUGGLER") {
    const smuggler = players.find((p) => p.role === "SMUGGLER");
    summary = `${smuggler?.nickname ?? "UNKNOWN"} SMUGGLED THE CONTRABAND TRAY UNTOUCHED TO THE PIT FLOOR (${formatDayCode(room.day)}).`;
  } else if (finalWinnerType === "ALL_DEAD") {
    summary = "PIT CONSUMED ALL. ZERO INMATES REMAIN.";
  } else if (finalWinnerType === "LAST_ALIVE") {
    const lone = alivePlayers[0];
    summary = `${lone?.nickname ?? "UNKNOWN"} IS THE LAST INMATE BREATHING IN THE CONCRETE PIT.`;
  } else {
    const names = alivePlayers.map((p) => p.nickname).join(", ");
    summary = `${alivePlayers.length} INMATES SURVIVED ALL ${room.maxDays ?? GAME_CONFIG.MAX_DAYS} DAYS: ${names}.`;
    if (winnerTags.includes("GLUTTON_DOMINANT")) {
      summary += " // GLUTTON DOMINANT";
    } else if (winnerTags.includes("GLUTTON_FED")) {
      summary += " // GLUTTON FED";
    }
  }

  return {
    winnerType: finalWinnerType,
    winnerTags,
    summary,
    outcomes,
  };
}

function finalizeMatch(
  room: LocalRoomData,
  winnerType: WinnerType,
  now: number,
  overrideToken?: number
): void {
  const result = evaluateEndOutcomes(room, winnerType);
  for (const p of room.players) {
    const o = result.outcomes.get(p.id);
    if (o) {
      p.score = o.score;
      p.pendingThermal = false;
      p.lockdownReady = false;
    }
  }
  room.phase = "ENDED";
  room.phaseToken = overrideToken ?? room.phaseToken + 1;
  room.phaseEndsAt = 0;
  room.thermalEndsAt = null;
  room.lockdownOriginalEndsAt = null;
  room.readyPlayerIds = [];
  room.winnerType = result.winnerType;
  room.winnerTags = result.winnerTags;
  room.winnerSummary = result.summary;

  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text:
      result.winnerType === "SMUGGLER"
        ? `SMUGGLER VICTORY // ${result.summary}`
        : `MATCH CONCLUDED // ${result.summary}`,
    createdAt: now,
  });
}

function maybeFinalizeOnAliveCount(
  room: LocalRoomData,
  now: number,
  overrideToken?: number
): boolean {
  const alive = room.players.filter((p) => p.alive);
  if (alive.length === 0) {
    finalizeMatch(room, "ALL_DEAD", now, overrideToken);
    return true;
  }
  if (alive.length === 1) {
    finalizeMatch(room, "LAST_ALIVE", now, overrideToken);
    return true;
  }
  return false;
}

function handleKillAndLoot(
  room: LocalRoomData,
  attacker: LocalPlayer,
  victim: LocalPlayer,
  deathReason: string,
  now: number
): void {
  markVictimManifestGhost(room, victim);
  addBloodyFloor(room, victim.floor);

  const lootedRations = victim.pocketRations;
  let lootNote = "";

  if (victim.itemChargesLeft > 0) {
    if (
      victim.item === "PILLS" ||
      victim.item === "ZIP_TIES" ||
      victim.item === "WINCH_CABLE"
    ) {
      if (attacker.item === victim.item) {
        attacker.itemChargesLeft += 1;
        lootNote = ` + 1 ${victim.item} CHARGE`;
      } else if (attacker.itemChargesLeft <= 0) {
        attacker.item = victim.item;
        attacker.itemChargesLeft = 1;
        lootNote = ` + ${victim.item} (1 CHARGE)`;
      } else {
        lootNote = ` (${victim.item} LEFT BEHIND — SLOT FULL)`;
      }
    } else if (victim.item === "TAINTED_CAN") {
      lootNote = " (TAINTED CAN DESTROYED)";
    }
  }

  victim.hp = 0;
  victim.alive = false;
  victim.pocketRations = 0;
  victim.itemChargesLeft = 0;
  victim.pendingThermal = false;
  victim.lockdownReady = false;
  victim.lastAction = "KILLED";
  victim.deathReason = deathReason;

  attacker.pocketRations += lootedRations;
  attacker.panic = clamp(
    attacker.panic + GAME_CONFIG.KILL_PANIC_SHOCK,
    0,
    GAME_CONFIG.MAX_PANIC
  );
  attacker.bloodStained = true;
  attacker.weightPenalty = true;

  pushEvent(room, {
    day: room.day,
    type: "DEATH",
    text: `FLATLINE DETECTED — ${formatFloorCode(victim.floor)} // ${victim.nickname} ELIMINATED.`,
    floor: victim.floor,
    createdAt: now,
  });

  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text: `RECEIPT // HANDS BLOOD-STAINED (ELIMINATION). LOOTED ${lootedRations} POCKET RATION(S)${lootNote}. +${GAME_CONFIG.KILL_PANIC_SHOCK} PANIC.`,
    floor: victim.floor,
    visibleOnlyTo: attacker.id,
    createdAt: now + 1,
  });
}

function executePassRationDownCore(
  room: LocalRoomData,
  player: LocalPlayer,
  now: number
): LocalPlayer {
  if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
    throw new Error("CAN ONLY PASS RATIONS DURING DROP OR LOCKDOWN");
  }
  if (!player.alive) throw new Error("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (player.floor >= room.totalFloors) {
    throw new Error("NO LEVEL BELOW YOUR CELL");
  }
  if (player.pocketRations <= 0) {
    throw new Error("NEED AT LEAST 1 POCKET RATION TO PASS DOWN");
  }

  const below = room.players
    .filter((p) => p.alive && p.floor === player.floor + 1)
    .sort((a, b) => a.hunger - b.hunger);
  if (below.length === 0) {
    throw new Error("NO LIVING INMATES ON LEVEL BELOW");
  }
  const recipient = below[0];
  player.pocketRations -= 1;
  player.panic = clamp(
    player.panic - GAME_CONFIG.PASS_RATION_PANIC_RELIEF,
    0,
    GAME_CONFIG.MAX_PANIC
  );
  player.lastAction = `PASSED RATION TO ${formatFloorCode(recipient.floor)}`;
  player.pose = "EAT";
  player.poseUntil = now + 700;
  if (player.isBot) {
    const spot = getTablePerimeterSpot(0, 0.55);
    player.posX = spot.x;
    player.posY = spot.y;
    player.facing = spot.facing;
  }
  player.stats.rationsShared += 1;
  recipient.pocketRations += 1;

  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text: `RATION PASSED // ${player.nickname} LOWERED 1 POCKET RATION FROM ${formatFloorCode(player.floor)} TO ${formatFloorCode(recipient.floor)}.`,
    floor: recipient.floor,
    createdAt: now,
  });
  return recipient;
}

function executeQuickPingCore(
  room: LocalRoomData,
  player: LocalPlayer,
  ping: QuickPingText,
  now: number
): void {
  if (
    room.phase !== "PRE_DROP" &&
    room.phase !== "DROP" &&
    room.phase !== "LOCKDOWN"
  ) {
    throw new Error("QUICK PINGS ONLY AVAILABLE DURING ACTIVE PLAY");
  }
  if (!player.alive || player.floor <= 0) {
    throw new Error("INMATE CANNOT PING");
  }

  const text = `[PING] ${ping}`;
  if (player.floor > 1) {
    room.messages.push({
      id: nextId("msg"),
      day: room.day,
      floor: player.floor - 1,
      isDeadChannel: false,
      senderName: player.nickname,
      senderFloor: player.floor,
      text,
      createdAt: now,
    });
  }
  if (player.floor < room.totalFloors) {
    room.messages.push({
      id: nextId("msg"),
      day: room.day,
      floor: player.floor + 1,
      isDeadChannel: false,
      senderName: player.nickname,
      senderFloor: player.floor,
      text,
      createdAt: now + 1,
    });
  }
  if (room.totalFloors <= 1) {
    room.messages.push({
      id: nextId("msg"),
      day: room.day,
      floor: player.floor,
      isDeadChannel: false,
      senderName: player.nickname,
      senderFloor: player.floor,
      text,
      createdAt: now,
    });
  }
}

function resolveThermalForPlayer(
  room: LocalRoomData,
  player: LocalPlayer,
  choice: ThermalChoice,
  now: number,
  isAutoTimeout = false
): void {
  if (!player.alive || !player.pendingThermal) return;
  const thermalMode = getThermalMode(room.day);
  const scar = getScarForDay(room.day);
  player.pendingThermal = false;

  if (choice === "DUMP") {
    player.panic = clamp(
      player.panic - GAME_CONFIG.THERMAL_DUMP_PANIC_RELIEF,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const below =
      player.floor < room.totalFloors
        ? room.players
            .filter((p) => p.alive && p.floor === player.floor + 1)
            .sort((a, b) => a.hunger - b.hunger)
        : [];
    const recipient = below[0];
    player.lastAction = isAutoTimeout ? "AUTO-DUMPED PLATE" : "DUMPED PLATE";
    if (recipient) {
      recipient.pocketRations += 1;
      player.stats.rationsShared += 1;
      pushEvent(room, {
        day: room.day,
        type: "SYSTEM",
        text: `THERMAL ${isAutoTimeout ? "AUTO-DUMP" : "DUMP"} // ${player.nickname} DROPPED AN UNSEALED PLATE TO ${formatFloorCode(recipient.floor)}.`,
        floor: recipient.floor,
        createdAt: now,
      });
    } else {
      pushEvent(room, {
        day: room.day,
        type: "SYSTEM",
        text: `THERMAL ${isAutoTimeout ? "AUTO-DUMP" : "DUMP"} // ${player.nickname} JETTISONED AN UNSEALED PLATE INTO THE PIT VOID.`,
        floor: player.floor,
        createdAt: now,
      });
    }
  } else if (choice === "FORCE_EAT") {
    player.hp = clamp(
      player.hp - GAME_CONFIG.THERMAL_FORCE_EAT_HP,
      0,
      GAME_CONFIG.MAX_TEMP_HP
    );
    player.hunger = clamp(
      player.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
      0,
      GAME_CONFIG.MAX_HUNGER
    );
    if (player.hp <= 0) {
      player.alive = false;
      player.lockdownReady = false;
      player.lastAction = "THERMAL COLLAPSE";
      player.deathReason =
        thermalMode === "SCORCH" ? "THERMAL SINGE" : "CRYO-FREEZE SHOCK";
      pushEvent(room, {
        day: room.day,
        type: "DEATH",
        text: `FLATLINE DETECTED — ${formatFloorCode(player.floor)} // ${player.nickname} COLLAPSED FORCING A PLATE.`,
        floor: player.floor,
        createdAt: now,
      });
    } else {
      player.lastAction = "FORCE-ATE PLATE";
      pushEvent(room, {
        day: room.day,
        type: "SYSTEM",
        text: `THERMAL OVERRIDE // FORCE-ATE UNSEALED PLATE (+${GAME_CONFIG.RATION_HUNGER_GAIN} HGR, -${GAME_CONFIG.THERMAL_FORCE_EAT_HP} HP, NO SCAR).`,
        floor: player.floor,
        visibleOnlyTo: player.id,
        createdAt: now,
      });
    }
  } else {
    const hpLoss =
      player.role === "GLUTTON"
        ? GAME_CONFIG.GLUTTON_THERMAL_SEAL_HP
        : GAME_CONFIG.THERMAL_SEAL_HP;
    player.hp = clamp(player.hp - hpLoss, 0, GAME_CONFIG.MAX_TEMP_HP);
    player.panic = clamp(
      player.panic + GAME_CONFIG.THERMAL_SEAL_PANIC,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    player.scar = scar;
    player.codeBroken = true;
    player.weightPenalty = true;
    if (player.role === "GLUTTON") player.gluttonQuota += 1;

    room.weightAlarmFloor = player.floor;
    room.weightAlarmAt = now;

    pushEvent(room, {
      day: room.day,
      type: "ALARM",
      text: `THERMAL ALARM ON ${formatFloorCode(player.floor)} // ${thermalMode === "SCORCH" ? "THERMAL SCORCH" : "CRYO-FREEZE"} OVERRIDE SEALED.`,
      floor: player.floor,
      createdAt: now,
    });
    pushEvent(room, {
      day: room.day,
      type: "SYSTEM",
      text: `THERMAL OVERRIDE // YOU SEALED AN EXTRA PLATE (-${hpLoss} HP, +${GAME_CONFIG.THERMAL_SEAL_PANIC} PANIC, ${scar}).`,
      floor: player.floor,
      visibleOnlyTo: player.id,
      createdAt: now + 1,
    });

    if (player.hp <= 0) {
      player.alive = false;
      player.lockdownReady = false;
      player.lastAction = "THERMAL COLLAPSE";
      player.deathReason =
        thermalMode === "SCORCH"
          ? "THERMAL SCORCH OVERRIDE"
          : "CRYO-FREEZE OVERRIDE";
      pushEvent(room, {
        day: room.day,
        type: "DEATH",
        text: `FLATLINE DETECTED — ${formatFloorCode(player.floor)} // ${player.nickname} OVERHEATED.`,
        floor: player.floor,
        createdAt: now + 2,
      });
    } else {
      player.pocketRations += 1;
      player.lastAction = `SEALED PLATE (${scar})`;
      if (player.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
        spawnHallucination(room, player, now + 2);
      }
    }
  }

  if (!room.players.some((p) => p.alive && p.pendingThermal)) {
    room.thermalEndsAt = null;
  }
}

function assertSlabActionAllowed(
  room: LocalRoomData,
  player: LocalPlayer,
  now: number
): void {
  if (room.phase !== "DROP") {
    throw new Error("THE SLAB IS NOT CURRENTLY DROPPING");
  }
  if (!player.alive) {
    throw new Error("DECEASED INMATES CANNOT ACT");
  }
  if (player.floor !== room.slabFloor) {
    throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
  }
  if (now < player.restrainedUntil) {
    throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (now < player.intimidatedUntil) {
    throw new Error("YOU ARE INTIMIDATED BY A CROWBAR");
  }
  if (now < player.shovedUntil) {
    throw new Error("YOU WERE SHOVED BACK FROM THE SLAB");
  }
}

function projectClientRoomState(
  room: LocalRoomData | null,
  now: number,
  spectatedFloor: number | null
): ClientRoomState | null {
  if (!room) return null;

  const selfDoc = room.players.find((p) => p.id === room.selfId);
  if (!selfDoc) return null;

  const revealAllRoles = room.phase === "ENDED";
  const sortedPlayers = [...room.players].sort(
    (a, b) => a.joinedAt - b.joinedAt
  );
  const endEval = revealAllRoles
    ? evaluateEndOutcomes(room, room.winnerType ?? "SURVIVORS")
    : null;

  const toClientPlayer = (p: LocalPlayer): ClientPlayerView => {
    const isSelf = p.id === selfDoc.id;
    const outcome = endEval?.outcomes.get(p.id);
    return {
      id: p.id,
      nickname: p.nickname,
      isBot: p.isBot,
      isHost: p.isHost,
      isSelf,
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
      role: isSelf || revealAllRoles ? p.role : null,
      deathReason: p.deathReason,
      posX: p.posX,
      posY: p.posY,
      facing: p.facing,
      pose: !p.alive ? "DEAD" : now < p.restrainedUntil ? "RESTRAINED" : now < p.poseUntil ? p.pose : "IDLE",
      poseUntil: p.poseUntil,
      lastAction: p.lastAction,
      chosenPlate: p.chosenPlate,
      preferredDish: isValidDishKind(p.preferredDish)
        ? p.preferredDish
        : defaultDishKindForIndex(0),
      scar: p.scar,
      bloodStained: p.bloodStained,
      lockdownReady: p.lockdownReady,
      pendingThermal: isSelf ? p.pendingThermal : undefined,
      gluttonQuota: isSelf || revealAllRoles ? p.gluttonQuota : undefined,
      codeBroken: isSelf || revealAllRoles ? p.codeBroken : undefined,
      poisonedPending: isSelf ? p.poisonedPending : undefined,
      poisonedLingering: isSelf ? p.poisonedLingering : undefined,
      shovedUntil: p.shovedUntil,
      shoveUsedThisDrop: p.shoveUsedThisDrop,
      brawlUsedThisLockdown: p.brawlUsedThisLockdown,
      rank: revealAllRoles ? outcome?.rank : undefined,
      score: revealAllRoles ? (p.score ?? outcome?.score) : undefined,
    };
  };

  const clientPlayers = sortedPlayers.map(toClientPlayer);
  const selfView = clientPlayers.find((p) => p.isSelf)!;

  const activePeeks = room.cctvPeeks.filter(
    (peek) =>
      room.phase === "DROP" &&
      peek.targetFloor === room.slabFloor &&
      peek.expiresAt > now
  );
  const watchedFloors = new Set(activePeeks.map((peek) => peek.targetFloor));
  const bloodySet = new Set(room.bloodyFloors);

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
      hasBloodDecal: bloodySet.has(f),
      isHoistLocked: room.hoistLockedFloor === f,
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

  // Read-only dead spectator CCTV switcher (ZERO REC light leak, never writes cctvPeeks)
  let activeCctv: ClientCctvView | null = null;
  if (
    !selfDoc.alive &&
    spectatedFloor !== null &&
    spectatedFloor >= 1 &&
    spectatedFloor <= room.totalFloors
  ) {
    const watchedDocs = sortedPlayers
      .filter((p) => p.floor === spectatedFloor)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    activeCctv = {
      targetFloor: spectatedFloor,
      expiresAt: now + 60000,
      inmates: watchedDocs.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        hp: p.hp,
        alive: p.alive,
        lastAction: p.lastAction,
      })),
      rationsRemaining: room.rationsRemaining,
      contrabandIntact: room.contrabandIntact,
    };
  } else {
    const latestPeek =
      activePeeks
        .filter((peek) => peek.viewerId === selfDoc.id)
        .sort((a, b) => b.expiresAt - a.expiresAt)[0] ?? null;

    if (latestPeek) {
      const watchedDocs = sortedPlayers
        .filter((p) => p.floor === latestPeek.targetFloor)
        .sort((a, b) => a.slotIndex - b.slotIndex);
      activeCctv = {
        targetFloor: latestPeek.targetFloor,
        expiresAt: latestPeek.expiresAt,
        inmates: watchedDocs.map((p) => ({
          id: p.id,
          nickname: p.nickname,
          hp: p.hp,
          alive: p.alive,
          lastAction: p.lastAction,
        })),
        rationsRemaining: room.rationsRemaining,
        contrabandIntact: room.contrabandIntact,
        codeStatus:
          selfDoc.role === "KEEPER"
            ? watchedDocs.some((p) => p.codeBroken)
              ? "FLAGGED"
              : "CLEAN"
            : undefined,
      };
    }
  }

  const aliveCount = sortedPlayers.filter((p) => p.alive).length;
  const aliveHumans = sortedPlayers.filter((p) => !p.isBot && p.alive);
  const readyCount = aliveHumans.filter((p) => p.lockdownReady).length;

  const dossier: ClientDossierRow[] | undefined =
    revealAllRoles && endEval
      ? sortedPlayers
          .map((p) => {
            const o = endEval.outcomes.get(p.id)!;
            return {
              playerId: p.id,
              nickname: p.nickname,
              role: p.role,
              alive: p.alive,
              isWinner: o.isWinner,
              rank: o.rank,
              score: p.score ?? o.score,
              daysSurvived: p.stats.daysSurvived,
              finalHp: p.hp,
              finalHunger: p.hunger,
              finalPanic: p.panic,
              damageDealt: p.stats.damageDealt,
              rationsShared: p.stats.rationsShared,
              hoardsTriggered: p.stats.hoardsTriggered,
              traysBreached: p.stats.traysBreached,
              scrapsTaken: p.stats.scrapsTaken,
              cctvScans: p.stats.cctvScans,
              deathReason: p.deathReason,
              statusLabel: o.statusLabel,
            };
          })
          .sort((a, b) => {
            if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
            return b.score - a.score;
          })
      : undefined;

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
      manifest: room.manifest.map((m) => ({
        slot: m.slot,
        plateId: m.plateId,
        ownerLabel: m.ownerLabel,
        status: m.status,
        takenOnFloor: m.takenOnFloor,
      })),
      scrapedThisDrop: room.scrapedFloor === room.slabFloor,
      poisonedBySelf: Boolean(
        (room.poisonedNextRation && room.poisonedByPlayerId === selfDoc.id) ||
          room.tableDishes.some(
            (d) => !d.eaten && d.poisoned && d.poisonedByPlayerId === selfDoc.id
          )
      ),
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
        ownerLabel: d.ownerLabel,
        isOwnDish: Boolean(d.ownerId && d.ownerId === selfDoc.id),
        poisonedBySelf: Boolean(
          d.poisoned && d.poisonedByPlayerId === selfDoc.id
        ),
      })),
    },
    events: events.slice(-40),
    messages,
    activeCctv,
    lobbyPreset: room.lobbyPreset,
    commsMode: room.commsMode,
    readyCount,
    readyTotal: aliveHumans.length,
    thermalMode: getThermalMode(room.day || 1),
    winnerTags: revealAllRoles ? room.winnerTags : undefined,
    dossier,
  };
}

export function useLocalGameSession(): UseGameSessionResult {
  const roomRef = useRef<LocalRoomData | null>(null);
  const spectatedFloorRef = useRef<number | null>(null);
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
    setSnapshot(
      projectClientRoomState(
        roomRef.current,
        Date.now(),
        spectatedFloorRef.current
      )
    );
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (roomRef.current && roomRef.current.phase !== "LOBBY") {
        setSnapshot(
          projectClientRoomState(
            roomRef.current,
            Date.now(),
            spectatedFloorRef.current
          )
        );
      }
    }, 250);
    return () => {
      window.clearInterval(interval);
      clearScheduledTimers();
    };
  }, [clearScheduledTimers]);

  const advancePhaseRef = useRef<(expectedToken: number) => void>(() => {});

  const resolveThermalTimeouts = useCallback(
    (expectedToken: number) => {
      const room = roomRef.current;
      if (!room || room.phaseToken !== expectedToken) return;
      if (room.phase !== "LOCKDOWN") return;

      const now = Date.now();
      for (const p of room.players) {
        if (p.alive && p.pendingThermal) {
          resolveThermalForPlayer(room, p, "DUMP", now, true);
        }
      }
      room.thermalEndsAt = null;
      syncSnapshot();
    },
    [syncSnapshot]
  );

  const reconcileLockdownReadySkip = useCallback(
    (room: LocalRoomData, now: number) => {
      if (room.phase !== "LOCKDOWN") return;
      const aliveHumans = room.players.filter((p) => !p.isBot && p.alive);
      room.readyPlayerIds = aliveHumans
        .filter((p) => p.lockdownReady)
        .map((p) => p.id);
      const allHumansReady =
        aliveHumans.length > 0 &&
        room.readyPlayerIds.length === aliveHumans.length;
      const anyPendingThermal = room.players.some(
        (p) => p.alive && p.pendingThermal
      );

      if (allHumansReady && !room.lockdownOriginalEndsAt) {
        const origEndsAt = room.phaseEndsAt;
        const nextToken = room.phaseToken + 1;
        const newEndsAt = Math.min(
          origEndsAt,
          now + GAME_CONFIG.LOCKDOWN_READY_SKIP_MS
        );
        room.phaseToken = nextToken;
        room.lockdownOriginalEndsAt = origEndsAt;
        room.phaseEndsAt = newEndsAt;
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          Math.max(50, newEndsAt - now)
        );
        if (anyPendingThermal && room.thermalEndsAt && room.thermalEndsAt > now) {
          scheduleTimeout(
            () => resolveThermalTimeouts(nextToken),
            Math.max(50, room.thermalEndsAt - now)
          );
        }
      } else if (!allHumansReady && room.lockdownOriginalEndsAt) {
        const nextToken = room.phaseToken + 1;
        const restoredEndsAt = Math.max(now + 250, room.lockdownOriginalEndsAt);
        room.phaseToken = nextToken;
        room.phaseEndsAt = restoredEndsAt;
        room.lockdownOriginalEndsAt = null;
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          Math.max(50, restoredEndsAt - now)
        );
        if (anyPendingThermal && room.thermalEndsAt && room.thermalEndsAt > now) {
          scheduleTimeout(
            () => resolveThermalTimeouts(nextToken),
            Math.max(50, room.thermalEndsAt - now)
          );
        }
      }
    },
    [resolveThermalTimeouts, scheduleTimeout]
  );

  const runBotTick = useCallback(
    (expectedToken: number, isFollowUp = false, floorStartedAt?: number) => {
      const room = roomRef.current;
      if (!room || room.phaseToken !== expectedToken) return;
      if (
        room.phase !== "PRE_DROP" &&
        room.phase !== "DROP" &&
        room.phase !== "LOCKDOWN"
      ) {
        return;
      }

      const now = Date.now();
      let ended = false;

      // PRE_DROP quick pings
      if (room.phase === "PRE_DROP") {
        const aliveBots = room.players.filter(
          (p) => p.isBot && p.alive && p.floor > 0
        );
        const anyMarked = room.players.some(
          (p) => p.alive && (p.scar || p.bloodStained)
        );
        let pinged = 0;

        for (const bot of aliveBots) {
          if (pinged >= 2) break;
          if (Math.random() > 0.35) continue;

          let chosenPing: QuickPingText | null = null;
          const ownsSlabPlate =
            room.tableDishes.length > 0
              ? room.tableDishes.some((d) => !d.eaten && d.ownerId === bot.id)
              : room.manifest.some(
                  (m) => m.status === "ON_SLAB" && m.ownerId === bot.id
                );
          if (ownsSlabPlate && bot.floor >= Math.ceil(room.totalFloors / 2)) {
            chosenPing = "SAVE MINE";
          } else if (room.smugglerDeliveries >= 1 && bot.role !== "SMUGGLER") {
            chosenPing = "CRACK TRAY";
          } else if (bot.hunger < 45) {
            chosenPing = "MERCY";
          } else if (anyMarked) {
            chosenPing = "CODE BREAKER?";
          }

          if (chosenPing) {
            executeQuickPingCore(room, bot, chosenPing, now + pinged * 2);
            pinged += 1;
          }
        }
        syncSnapshot();
        return;
      }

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
        // Smart CCTV peek (KEEPER prioritizes; Solo Cell peeks free even at 0 charges)
        const watcherBots = room.players.filter((p) => {
          if (
            !p.isBot ||
            !p.alive ||
            p.floor === room.slabFloor ||
            p.cctvUsedThisDrop
          ) {
            return false;
          }
          const isSolo =
            room.players.filter((q) => q.alive && q.floor === p.floor).length ===
            1;
          return isSolo || p.cctvChargesLeft > 0;
        });
        if (watcherBots.length > 0) {
          const keeper = watcherBots.find((p) => p.role === "KEEPER");
          const watcher =
            keeper && Math.random() < 0.65 ? keeper : pick(watcherBots);
          const peekChance = watcher.role === "KEEPER" ? 0.65 : 0.25;
          if (Math.random() < peekChance) {
            const isSolo =
              room.players.filter((q) => q.alive && q.floor === watcher.floor)
                .length === 1;
            if (!isSolo) watcher.cctvChargesLeft -= 1;
            watcher.cctvUsedThisDrop = true;
            watcher.stats.cctvScans += 1;
            room.cctvPeeks.push({
              viewerId: watcher.id,
              targetFloor: room.slabFloor,
              expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
            });
          }
        }

        const hasLiveHumanOnSlabFloor = room.players.some(
          (p) => !p.isBot && p.alive && p.floor === room.slabFloor
        );
        const floorStart =
          floorStartedAt ?? room.phaseEndsAt - GAME_CONFIG.DROP_FLOOR_MS;
        const floorElapsedMs = now - floorStart;
        const allowBotSlabActions =
          !hasLiveHumanOnSlabFloor || floorElapsedMs >= BOT_REACTION_GRACE_MS;

        const floorBots = allowBotSlabActions
          ? room.players.filter(
              (p) =>
                p.isBot &&
                p.alive &&
                p.floor === room.slabFloor &&
                now >= p.restrainedUntil &&
                now >= p.intimidatedUntil &&
                now >= p.shovedUntil &&
                (!isFollowUp ||
                  (p.intimidatedUntil > 0 && p.lastAction === "INTIMIDATED") ||
                  (p.shovedUntil > 0 && p.lastAction.startsWith("SHOVED")) ||
                  (room.rationsRemaining === 0 && room.scrapedFloor !== p.floor))
            )
          : [];

        for (const bot of floorBots) {
          if (ended || !bot.alive) break;
          if (
            now < bot.restrainedUntil ||
            now < bot.intimidatedUntil ||
            now < bot.shovedUntil
          ) {
            continue;
          }

          const cellmate = room.players.find(
            (p) => p.id !== bot.id && p.alive && p.floor === bot.floor
          );

          // Tactical item use
          if (bot.itemChargesLeft > 0) {
            if (
              bot.item === "PILLS" &&
              (bot.panic >= 50 ||
                bot.hp <= 55 ||
                bot.poisonedPending ||
                bot.poisonedLingering)
            ) {
              bot.itemChargesLeft -= 1;
              bot.panic = clamp(
                bot.panic - GAME_CONFIG.PILLS_PANIC_RELIEF,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              bot.hp = clamp(
                bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
                0,
                GAME_CONFIG.MAX_TEMP_HP
              );
              const cured = bot.poisonedPending || bot.poisonedLingering;
              bot.poisonedPending = false;
              bot.poisonedLingering = false;
              bot.lastAction = cured ? "TOOK PILLS (CURED)" : "TOOK PILLS";
            } else if (
              bot.item === "ZIP_TIES" &&
              cellmate &&
              room.rationsRemaining <= 1 &&
              bot.hunger < 65 &&
              Math.random() < 0.55
            ) {
              const melee = pickLocalMeleeSpot(cellmate);
              bot.posX = melee.x;
              bot.posY = melee.y;
              bot.facing = melee.facing;
              bot.pose = "STRIKE";
              bot.poseUntil = now + 900;
              const until = Math.max(
                room.phaseEndsAt,
                now + GAME_CONFIG.DROP_FLOOR_MS
              );
              bot.itemChargesLeft -= 1;
              bot.lastAction = "ZIP-TIED CELLMATE";
              cellmate.restrainedUntil = until;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.attackedByIdsToday = appendUnique(
                cellmate.attackedByIdsToday,
                bot.id
              );
              cellmate.lastAction = "RESTRAINED";
              cellmate.pose = "RESTRAINED";
              cellmate.poseUntil = cellmate.restrainedUntil;
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `${bot.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(bot.floor)} (${Math.round((until - now) / 1000)}S).`,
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
              bot.panic = clamp(
                bot.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_ATTACKER_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              bot.lastAction = "INTIMIDATED CELLMATE";
              bot.posX = melee.x;
              bot.posY = melee.y;
              bot.facing = melee.facing;
              bot.pose = "STRIKE";
              bot.poseUntil = now + 900;
              cellmate.intimidatedUntil =
                now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_VICTIM_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.lastAction = "INTIMIDATED";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `THREAT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR (${Math.round(GAME_CONFIG.CROWBAR_INTIMIDATE_MS / 1000)}S).`,
                floor: bot.floor,
                createdAt: now,
              });
            } else if (
              bot.item === "TAINTED_CAN" &&
              room.rationsRemaining >= 2 &&
              room.slabFloor < room.totalFloors &&
              bot.role !== "KEEPER" &&
              Math.random() < 0.45
            ) {
              const laced = laceLocalBotTableDish(room, bot);
              if (laced) {
                bot.itemChargesLeft -= 1;
                bot.lastAction = `LACED ${laced.label}`;
                const spot = getTablePerimeterSpot(laced.normX, laced.normY);
                bot.posX = spot.x;
                bot.posY = spot.y;
                bot.facing = spot.facing;
                bot.pose = "EAT";
                bot.poseUntil = now + 800;
              } else if (!room.poisonedNextRation) {
                bot.itemChargesLeft -= 1;
                bot.lastAction = "LACED THE SLAB";
                room.poisonedNextRation = true;
                room.poisonedByPlayerId = bot.id;
                bot.pose = "EAT";
                bot.poseUntil = now + 800;
              }
            }
          }

          // SHOVE over last plate
          if (
            cellmate &&
            cellmate.alive &&
            !bot.shoveUsedThisDrop &&
            room.rationsRemaining === 1 &&
            bot.hunger < 55 &&
            bot.hp > 35 &&
            bot.role !== "KEEPER" &&
            Math.random() < 0.3
          ) {
            const selfDef = isSelfDefenseAction(bot, cellmate);
            const recoil =
              now >= cellmate.restrainedUntil &&
              cellmate.hp >= GAME_CONFIG.SHOVE_HIGH_HP_THRESHOLD
                ? GAME_CONFIG.SHOVE_RECOIL_HIGH_HP
                : GAME_CONFIG.SHOVE_RECOIL_HP;
            const vicHp = clamp(
              cellmate.hp - GAME_CONFIG.SHOVE_DROP_DMG,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            const attkHp = clamp(bot.hp - recoil, 0, GAME_CONFIG.MAX_TEMP_HP);
            const melee = pickLocalMeleeSpot(cellmate);

            bot.shoveUsedThisDrop = true;
            bot.hp = attkHp;
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.codeBroken = bot.codeBroken || !selfDef;
            bot.stats.damageDealt += GAME_CONFIG.SHOVE_DROP_DMG;
            bot.lastAction = `SHOVED ${cellmate.nickname}`;
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;
            bot.pose = "STRIKE";
            bot.poseUntil = now + 700;

            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `THUD ON ${formatFloorCode(bot.floor)} — ${bot.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, 2S LOCK, -${recoil} RECOIL).`,
              floor: bot.floor,
              createdAt: now,
            });

            if (vicHp <= 0) {
              handleKillAndLoot(
                room,
                bot,
                cellmate,
                `SHOVE IMPACT (${bot.nickname})`,
                now + 1
              );
            } else {
              const kb = computeShoveKnockback(cellmate);
              const shovedUntil = now + GAME_CONFIG.SHOVE_KNOCKBACK_MS;
              cellmate.hp = vicHp;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.SHOVE_VICTIM_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.shovedUntil = shovedUntil;
              cellmate.posX = kb.x;
              cellmate.posY = kb.y;
              cellmate.facing = kb.facing;
              cellmate.pose = "RESTRAINED";
              cellmate.poseUntil = shovedUntil;
              cellmate.attackedByIdsToday = appendUnique(
                cellmate.attackedByIdsToday,
                bot.id
              );
              cellmate.lastAction = `SHOVED (-${GAME_CONFIG.SHOVE_DROP_DMG} HP)`;
            }

            if (attkHp <= 0) {
              bot.alive = false;
              bot.pendingThermal = false;
              bot.lastAction = "COLLAPSED";
              bot.deathReason = "SHOVE RECOIL COLLAPSE";
              markVictimManifestGhost(room, bot);
              pushEvent(room, {
                day: room.day,
                type: "DEATH",
                text: `FLATLINE DETECTED — ${formatFloorCode(bot.floor)} // ${bot.nickname} COLLAPSED FROM RECOIL.`,
                floor: bot.floor,
                createdAt: now + 2,
              });
            }

            ended = maybeFinalizeOnAliveCount(room, now + 3);
            if (ended) {
              clearScheduledTimers();
              syncSnapshot();
              return;
            }
            if (!bot.alive) continue;
          }

          // Smart 2D Dish Ration / Hoard / Scrape decision
          const isGlutton = bot.role === "GLUTTON";
          const isKeeper = bot.role === "KEEPER";
          const wantsRation =
            (isGlutton &&
              bot.gluttonQuota < GAME_CONFIG.GLUTTON_QUOTA &&
              bot.hunger < 100) ||
            bot.hunger < 75 ||
            (!isKeeper && bot.hunger < 90 && Math.random() < 0.35);
          const ownPlateOnSlab =
            room.tableDishes.length > 0
              ? room.tableDishes.some((d) => !d.eaten && d.ownerId === bot.id)
              : room.manifest.some(
                  (m) => m.status === "ON_SLAB" && m.ownerId === bot.id
                );
          const canEatClean = !isKeeper || ownPlateOnSlab || bot.hunger <= 35;

          if (
            room.rationsRemaining > 0 &&
            wantsRation &&
            bot.hunger < GAME_CONFIG.MAX_HUNGER &&
            canEatClean
          ) {
            const preferOwn = !isGlutton;
            const { dish, index, dishPoisoned } = consumeLocalBotTableDish(
              room,
              bot,
              preferOwn
            );
            const globalPoisoned = room.poisonedNextRation;
            const gotPoisoned = dishPoisoned || globalPoisoned;
            if (globalPoisoned) {
              room.poisonedNextRation = false;
              room.poisonedByPlayerId = null;
            }
            if (gotPoisoned) {
              bot.poisonedPending = true;
            }

            let isOwnDish = false;
            let isRivalDish = false;
            let rivalOwnerId: string | undefined;
            let dishLabel = "RATION PLATE";
            let baseHungerGain: number = GAME_CONFIG.RATION_HUNGER_GAIN;
            let hpGain = 0;
            let panicDelta = 0;

            if (dish && index !== -1) {
              syncManifestForDish(room, index, bot.floor);
              dishLabel = dish.label;
              baseHungerGain = dish.hungerGain;
              hpGain = dish.hpGain;
              panicDelta = dish.panicDelta;
              if (dish.ownerId === bot.id) {
                isOwnDish = true;
              } else if (dish.ownerId) {
                isRivalDish = true;
                rivalOwnerId = dish.ownerId;
              }
              const spot = getTablePerimeterSpot(dish.normX, dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
            } else {
              const consumed = consumeManifestPlate(room, bot, preferOwn);
              isOwnDish = consumed.isOwnPlate;
              isRivalDish = consumed.isRivalPlate;
              rivalOwnerId = consumed.plate?.ownerId;
              if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
            }

            room.rationsRemaining =
              room.tableDishes.length > 0
                ? room.tableDishes.filter((d) => !d.eaten).length
                : Math.max(0, room.rationsRemaining - 1);

            const ownPlateBonus =
              GAME_CONFIG.OWN_PLATE_HUNGER_GAIN - GAME_CONFIG.RATION_HUNGER_GAIN;
            const totalHungerGain =
              baseHungerGain + (isOwnDish ? ownPlateBonus : 0);
            bot.hunger = clamp(
              bot.hunger + totalHungerGain,
              0,
              GAME_CONFIG.MAX_HUNGER
            );
            if (hpGain > 0 && bot.hp < GAME_CONFIG.MAX_HP) {
              bot.hp = Math.min(GAME_CONFIG.MAX_HP, bot.hp + hpGain);
            }
            bot.panic = clamp(bot.panic + panicDelta, 0, GAME_CONFIG.MAX_PANIC);
            bot.pose = "EAT";
            bot.poseUntil = now + 1400;

            if (isOwnDish) {
              bot.panic = clamp(
                bot.panic - GAME_CONFIG.OWN_PLATE_PANIC_RELIEF,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              bot.lastAction = "ATE OWN DISH";
            } else if (isRivalDish && rivalOwnerId) {
              bot.codeBroken = true;
              if (isGlutton) bot.gluttonQuota += 1;
              bot.lastAction = "ATE RIVAL DISH";
              pushEvent(room, {
                day: room.day,
                type: "ALARM",
                text: `THEFT RECEIPT // YOUR ${dishLabel} WAS EATEN ON ${formatFloorCode(bot.floor)}.`,
                floor: bot.floor,
                visibleOnlyTo: rivalOwnerId,
                createdAt: now + 1,
              });
            } else {
              bot.panic = clamp(bot.panic + 10, 0, GAME_CONFIG.MAX_PANIC);
              bot.lastAction = "ATE EMPTY SEAT DISH";
            }
          } else if (
            room.rationsRemaining > 1 &&
            !bot.pendingThermal &&
            !isKeeper &&
            bot.hp > 30 &&
            ((isGlutton &&
              bot.gluttonQuota < GAME_CONFIG.GLUTTON_QUOTA &&
              Math.random() < 0.45) ||
              (bot.pocketRations === 0 && Math.random() < 0.14))
          ) {
            const { dish, index, dishPoisoned } = consumeLocalBotTableDish(
              room,
              bot,
              false
            );
            const globalPoisoned = room.poisonedNextRation;
            const gotPoisoned = dishPoisoned || globalPoisoned;
            if (globalPoisoned) {
              room.poisonedNextRation = false;
              room.poisonedByPlayerId = null;
            }
            if (gotPoisoned) {
              bot.poisonedPending = true;
            }

            let isRivalDish = false;
            let rivalOwnerId: string | undefined;
            let dishLabel = "RATION PLATE";

            if (dish && index !== -1) {
              syncManifestForDish(room, index, bot.floor);
              dishLabel = dish.label;
              if (dish.ownerId && dish.ownerId !== bot.id) {
                isRivalDish = true;
                rivalOwnerId = dish.ownerId;
              }
              const spot = getTablePerimeterSpot(dish.normX, dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
            } else {
              const consumed = consumeManifestPlate(room, bot, false);
              isRivalDish = consumed.isRivalPlate;
              rivalOwnerId = consumed.plate?.ownerId;
              if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
            }

            room.rationsRemaining =
              room.tableDishes.length > 0
                ? room.tableDishes.filter((d) => !d.eaten).length
                : Math.max(0, room.rationsRemaining - 1);

            bot.pendingThermal = true;
            bot.weightPenalty = true;
            bot.stats.hoardsTriggered += 1;
            bot.lastAction = "STASHED UNSEALED PLATE";
            bot.pose = "EAT";
            bot.poseUntil = now + 1100;
            room.weightAlarmFloor = bot.floor;
            room.weightAlarmAt = now;

            if (isRivalDish && rivalOwnerId) {
              bot.codeBroken = true;
              pushEvent(room, {
                day: room.day,
                type: "ALARM",
                text: `THEFT RECEIPT // YOUR ${dishLabel} WAS PULLED FROM ${formatFloorCode(bot.floor)}.`,
                floor: bot.floor,
                visibleOnlyTo: rivalOwnerId,
                createdAt: now + 1,
              });
            }
            pushEvent(room, {
              day: room.day,
              type: "ALARM",
              text: `WEIGHT-SENSOR SPIKE ON ${formatFloorCode(bot.floor)} // UNSEALED PLATE DETECTED — THERMAL OVERRIDE ARMED FOR LOCKDOWN.`,
              floor: bot.floor,
              createdAt: now,
            });
          } else if (
            room.rationsRemaining === 0 &&
            room.scrapedFloor !== bot.floor &&
            bot.hunger < 75
          ) {
            const crowbarBonus =
              bot.item === "CROWBAR" && bot.itemChargesLeft > 0
                ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
                : 0;
            const hungerGain = GAME_CONFIG.SCRAPE_HUNGER_GAIN + crowbarBonus;
            const scrapeSpot = getTablePerimeterSpot(0, 0.45);
            room.scrapedFloor = bot.floor;
            bot.hunger = clamp(
              bot.hunger + hungerGain,
              0,
              GAME_CONFIG.MAX_HUNGER
            );
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.SCRAPE_PANIC_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.posX = scrapeSpot.x;
            bot.posY = scrapeSpot.y;
            bot.facing = scrapeSpot.facing;
            bot.pose = "EAT";
            bot.poseUntil = now + 700;
            bot.stats.scrapsTaken += 1;
            bot.lastAction = `SCRAPED TRAY (+${hungerGain} HGR)`;
          }

          // Contraband Tray (non-Smugglers only)
          const urgency = room.smugglerDeliveries >= 1 ? 0.5 : 0;
          const contrabandBreachChance = Math.min(
            0.85,
            (bot.hp < 70 || bot.hunger < 40 ? 0.35 : 0.15) + urgency
          );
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
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.CONTRA_BREACH_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.pocketRations += 1;
            bot.weightPenalty = true;
            bot.stats.traysBreached += 1;
            bot.lastAction = "BREACHED CONTRABAND";
            for (const mate of room.players) {
              if (mate.id !== bot.id && mate.alive && mate.floor === bot.floor) {
                mate.panic = clamp(
                  mate.panic + GAME_CONFIG.CONTRA_BREACH_CELLMATE_PANIC,
                  0,
                  GAME_CONFIG.MAX_PANIC
                );
              }
            }
            const clocheSpot = getTablePerimeterSpot(0, 0.25);
            bot.posX = clocheSpot.x;
            bot.posY = clocheSpot.y;
            bot.facing = clocheSpot.facing;
            bot.pose = "EAT";
            bot.poseUntil = now + 1100;
            pushEvent(room, {
              day: room.day,
              type: "BREACH",
              text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(bot.floor)} BY ${bot.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 SEALED RATION, +${GAME_CONFIG.CONTRA_BREACH_PANIC} PANIC).`,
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
      const thermalMode = getThermalMode(room.day);
      for (const bot of room.players) {
        if (ended) break;
        if (!bot.isBot || !bot.alive) continue;

        if (bot.pendingThermal) {
          let choice: ThermalChoice = "DUMP";
          if (
            bot.role === "GLUTTON" &&
            bot.gluttonQuota < GAME_CONFIG.GLUTTON_QUOTA &&
            bot.hp > 20
          ) {
            choice = "SEAL";
          } else if (bot.hunger <= 45 && bot.hp > 15) {
            choice = "FORCE_EAT";
          } else if (
            bot.role !== "KEEPER" &&
            bot.hp > 45 &&
            bot.pocketRations === 0 &&
            Math.random() < (thermalMode === "SCORCH" ? 0.3 : 0.25)
          ) {
            choice = "SEAL";
          } else if (bot.hunger <= 65 && bot.hp > 25 && Math.random() < 0.5) {
            choice = "FORCE_EAT";
          }
          resolveThermalForPlayer(room, bot, choice, now);
          ended = maybeFinalizeOnAliveCount(room, now + 1);
          if (ended) {
            clearScheduledTimers();
            syncSnapshot();
            return;
          }
          if (!bot.alive) continue;
        }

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
          (bot.panic >= 50 || bot.hp <= 55 || bot.poisonedLingering)
        ) {
          bot.itemChargesLeft -= 1;
          bot.panic = clamp(
            bot.panic - GAME_CONFIG.PILLS_PANIC_RELIEF,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          bot.hp = clamp(
            bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          const cured = bot.poisonedPending || bot.poisonedLingering;
          bot.poisonedPending = false;
          bot.poisonedLingering = false;
          bot.lastAction = cured ? "TOOK PILLS (CURED)" : "TOOK PILLS";
        }

        if (
          bot.pocketRations > 0 &&
          bot.hunger >= 70 &&
          bot.floor < room.totalFloors &&
          now >= bot.restrainedUntil &&
          Math.random() < (bot.role === "KEEPER" ? 0.65 : 0.35)
        ) {
          if (room.players.some((p) => p.alive && p.floor === bot.floor + 1)) {
            executePassRationDownCore(room, bot, now);
          }
        }

        if (bot.item === "WINCH_CABLE" && bot.itemChargesLeft > 0) {
          if (
            bot.floor === 1 &&
            room.hoistLockedFloor !== 1 &&
            Math.random() < 0.55
          ) {
            bot.itemChargesLeft -= 1;
            room.hoistLockedFloor = 1;
            bot.lastAction = "HOIST-LOCKED LVL 01";
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: "HOIST LOCK ENGAGED // LVL 01 CABLE SHAFT SEALED FOR THIS CYCLE.",
              floor: 1,
              createdAt: now + 1,
            });
          } else if (
            bot.floor > 1 &&
            room.hoistLockedFloor !== bot.floor - 1
          ) {
            const above = room.players.filter(
              (p) => p.alive && p.floor === bot.floor - 1
            );
            const carriers = above.filter((p) => p.pocketRations > 0);
            if (carriers.length > 0 && Math.random() < 0.55) {
              const victim = pick(carriers);
              bot.itemChargesLeft -= 1;
              bot.pocketRations += 1;
              bot.lastAction = `SNAGGED ${formatFloorCode(victim.floor)}`;
              victim.pocketRations -= 1;
              victim.panic = clamp(
                victim.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              victim.attackedByIdsToday = appendUnique(
                victim.attackedByIdsToday,
                bot.id
              );
              victim.lastAction = "SNAGGED BY WINCH";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `WINCH SNAG // ${formatFloorCode(bot.floor)} HOOKED 1 POCKET RATION FROM ${formatFloorCode(victim.floor)}.`,
                floor: victim.floor,
                createdAt: now + 1,
              });
            } else if (
              above.length > 0 &&
              (bot.floor >= room.totalFloors || bot.hunger < 45) &&
              Math.random() < 0.45
            ) {
              const target = pick(above);
              const oldFloor = bot.floor;
              const oldSlot = bot.slotIndex;
              bot.itemChargesLeft -= 1;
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
              target.attackedByIdsToday = appendUnique(
                target.attackedByIdsToday,
                bot.id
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
          }
        }

        const cellmate = room.players.find(
          (p) => p.id !== bot.id && p.alive && p.floor === bot.floor
        );
        if (cellmate && now >= bot.restrainedUntil) {
          const underAttack = bot.attackedByIdsToday.includes(cellmate.id);
          const wantsViolence =
            underAttack ||
            (bot.role !== "KEEPER" &&
              (bot.panic >= 60 ||
                bot.hunger < 30 ||
                (cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD && bot.hunger < 50)));

          if (
            bot.item === "CROWBAR" &&
            bot.itemChargesLeft > 0 &&
            wantsViolence &&
            Math.random() < (underAttack ? 0.65 : 0.24)
          ) {
            const selfDef = isSelfDefenseAction(bot, cellmate);
            const melee = pickLocalMeleeSpot(cellmate);
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;
            bot.pose = "STRIKE";
            bot.poseUntil = now + 900;
            const newHp = clamp(
              cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            bot.itemChargesLeft = 0;
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.CROWBAR_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.bloodStained = true;
            bot.codeBroken = bot.codeBroken || !selfDef;
            bot.stats.damageDealt += GAME_CONFIG.CROWBAR_DAMAGE;
            bot.lastAction = "CROWBAR STRIKE";
            addBloodyFloor(room, bot.floor);

            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `METALLIC IMPACT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
              floor: bot.floor,
              createdAt: now + 2,
            });
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(bot.floor)}).`,
              floor: bot.floor,
              visibleOnlyTo: bot.id,
              createdAt: now + 2,
            });

            if (newHp <= 0) {
              handleKillAndLoot(
                room,
                bot,
                cellmate,
                `BLUNT TRAUMA (CROWBAR — ${bot.nickname})`,
                now + 2
              );
              ended = maybeFinalizeOnAliveCount(room, now + 3);
              if (ended) {
                clearScheduledTimers();
                syncSnapshot();
                return;
              }
            } else {
              cellmate.hp = newHp;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.attackedByIdsToday = appendUnique(
                cellmate.attackedByIdsToday,
                bot.id
              );
              cellmate.lastAction = `STRUCK (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
            }
          } else if (
            !bot.brawlUsedThisLockdown &&
            wantsViolence &&
            bot.hp > 25 &&
            Math.random() < (underAttack ? 0.5 : 0.2)
          ) {
            const selfDef = isSelfDefenseAction(bot, cellmate);
            const recoil =
              now < cellmate.restrainedUntil ||
              cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                ? 0
                : GAME_CONFIG.BRAWL_RECOIL_HP;
            const vicHp = clamp(
              cellmate.hp - GAME_CONFIG.BRAWL_LOCKDOWN_DMG,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            const attkHp = clamp(bot.hp - recoil, 0, GAME_CONFIG.MAX_TEMP_HP);
            const melee = pickLocalMeleeSpot(cellmate);

            bot.brawlUsedThisLockdown = true;
            bot.hp = attkHp;
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.bloodStained = true;
            bot.codeBroken = bot.codeBroken || !selfDef;
            bot.stats.damageDealt += GAME_CONFIG.BRAWL_LOCKDOWN_DMG;
            bot.lastAction = `BRAWLED ${cellmate.nickname}`;
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;
            bot.pose = "STRIKE";
            bot.poseUntil = now + 900;
            addBloodyFloor(room, bot.floor);

            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `STRUGGLE ON ${formatFloorCode(bot.floor)} — ${bot.nickname} BRAWLED ${cellmate.nickname} (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP${recoil > 0 ? `, -${recoil} RECOIL` : ""}).`,
              floor: bot.floor,
              createdAt: now + 2,
            });
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(bot.floor)}).`,
              floor: bot.floor,
              visibleOnlyTo: bot.id,
              createdAt: now + 2,
            });

            if (vicHp <= 0) {
              handleKillAndLoot(
                room,
                bot,
                cellmate,
                `BRAWL TRAUMA (${bot.nickname})`,
                now + 2
              );
            } else {
              cellmate.hp = vicHp;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.BRAWL_VICTIM_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.attackedByIdsToday = appendUnique(
                cellmate.attackedByIdsToday,
                bot.id
              );
              cellmate.lastAction = `BRAWLED (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP)`;
            }

            if (attkHp <= 0) {
              bot.alive = false;
              bot.pendingThermal = false;
              bot.lockdownReady = false;
              bot.lastAction = "COLLAPSED";
              bot.deathReason = "BRAWL COUNTER-INJURY";
              markVictimManifestGhost(room, bot);
              pushEvent(room, {
                day: room.day,
                type: "DEATH",
                text: `FLATLINE DETECTED — ${formatFloorCode(bot.floor)} // ${bot.nickname} COLLAPSED IN BRAWL.`,
                floor: bot.floor,
                createdAt: now + 2,
              });
            }

            ended = maybeFinalizeOnAliveCount(room, now + 3);
            if (ended) {
              clearScheduledTimers();
              syncSnapshot();
              return;
            }
          }
        }

        if (bot.alive && !bot.pendingThermal) {
          bot.lockdownReady = true;
        }
      }

      if (Math.random() < 0.6) postBotChatter();
      reconcileLockdownReadySkip(room, now);
      syncSnapshot();
    },
    [clearScheduledTimers, reconcileLockdownReadySkip, syncSnapshot]
  );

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
          maybeFinalizeOnAliveCount(room, now, nextToken);
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        const rationsTotal = calcRationsForDay(alive.length);
        if (room.tableDishes.length === 0) {
          const built = buildDailyDishesAndManifest(room.day, alive, rationsTotal);
          room.tableDishes = built.tableDishes;
          room.manifest = built.manifest;
        } else {
          room.manifest = deriveManifestFromDishes(room.tableDishes, room.players);
        }
        for (const p of alive) {
          p.cctvUsedThisDrop = false;
          p.restrainedUntil = 0;
          p.intimidatedUntil = 0;
          p.shovedUntil = 0;
          p.shoveUsedThisDrop = false;
          p.brawlUsedThisLockdown = false;
          p.pendingThermal = false;
          p.lockdownReady = false;
        }

        room.phase = "PRE_DROP";
        room.phaseToken = nextToken;
        room.slabFloor = 1;
        room.rationsTotal = rationsTotal;
        room.rationsRemaining = rationsTotal;
        room.poisonedNextRation = false;
        room.poisonedByPlayerId = null;
        room.contrabandIntact = true;
        room.contrabandBreachedFloor = null;
        room.contrabandBreachedBy = null;
        room.weightAlarmFloor = null;
        room.weightAlarmAt = null;
        room.scrapedFloor = null;
        room.thermalEndsAt = null;
        room.lockdownOriginalEndsAt = null;
        room.readyPlayerIds = [];
        room.phaseEndsAt = now + GAME_CONFIG.PRE_DROP_MS;

        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `PRE-DROP // MANIFEST POSTED (${rationsTotal} PLATES). ${formatFloorCode(1)} HATCH OPENS IN ${Math.round(GAME_CONFIG.PRE_DROP_MS / 1000)}S.`,
          createdAt: now,
        });

        scheduleTimeout(() => runBotTick(nextToken, false), 1400);
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          GAME_CONFIG.PRE_DROP_MS
        );
        syncSnapshot();
        return;
      }

      if (room.phase === "PRE_DROP") {
        const alive = room.players.filter((p) => p.alive);
        if (alive.length <= 1) {
          maybeFinalizeOnAliveCount(room, now, nextToken);
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        const dropDuration = getDropDurationMs(
          room.rationsRemaining,
          room.contrabandIntact
        );
        room.phase = "DROP";
        room.phaseToken = nextToken;
        room.slabFloor = 1;
        room.scrapedFloor = null;
        room.phaseEndsAt = now + dropDuration;

        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `THE SLAB DESCENDS TO ${formatFloorCode(1)}. ${room.rationsTotal} RATIONS + SEALED CONTRABAND TRAY.`,
          floor: 1,
          createdAt: now,
        });

        const hasHumanOnFloor1 = alive.some((p) => !p.isBot && p.floor === 1);
        const [firstTickMs, secondTickMs] = getDropBotTickDelays(
          hasHumanOnFloor1,
          dropDuration
        );
        scheduleTimeout(() => runBotTick(nextToken, false, now), firstTickMs);
        scheduleTimeout(() => runBotTick(nextToken, true, now), secondTickMs);
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          dropDuration
        );
        syncSnapshot();
        return;
      }

      if (room.phase === "DROP") {
        room.cctvPeeks = [];

        if (room.slabFloor < room.totalFloors) {
          const nextFloor = room.slabFloor + 1;
          const dropDuration = getDropDurationMs(
            room.rationsRemaining,
            room.contrabandIntact
          );
          room.phaseToken = nextToken;
          room.slabFloor = nextFloor;
          room.scrapedFloor = null;
          room.phaseEndsAt = now + dropDuration;

          if (dropDuration === GAME_CONFIG.DROP_EMPTY_FLOOR_MS) {
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `FAST PASS // ${formatFloorCode(nextFloor)} — SLAB EMPTY (${Math.round(dropDuration / 1000)}S SCRAPE WINDOW).`,
              floor: nextFloor,
              createdAt: now,
            });
          }

          const hasHumanOnNextFloor = room.players.some(
            (p) => !p.isBot && p.alive && p.floor === nextFloor
          );
          const [firstTickMs, secondTickMs] = getDropBotTickDelays(
            hasHumanOnNextFloor,
            dropDuration
          );
          scheduleTimeout(() => runBotTick(nextToken, false, now), firstTickMs);
          scheduleTimeout(() => runBotTick(nextToken, true, now), secondTickMs);
          scheduleTimeout(
            () => advancePhaseRef.current(nextToken),
            dropDuration
          );
          syncSnapshot();
          return;
        }

        // Priority #1: SMUGGLER_WIN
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

            const shortcutHit =
              room.players.length >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS &&
              room.day >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_DAY &&
              smuggler.floor === room.totalFloors;

            if (
              room.smugglerDeliveries >=
                GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED ||
              shortcutHit
            ) {
              finalizeMatch(room, "SMUGGLER", now + 1, nextToken);
              clearScheduledTimers();
              syncSnapshot();
              return;
            }
          } else {
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED — DELIVERY UNVERIFIED?`,
              floor: room.totalFloors,
              createdAt: now,
            });
          }
        }

        // Resolve delayed TAINTED CAN poison (+ lingering DOT)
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
            p.poisonedLingering = false;
            p.pendingThermal = false;
            p.lastAction = "POISONED";
            p.deathReason = "TAINTED RATION POISONING";
            markVictimManifestGhost(room, p);
            pushEvent(room, {
              day: room.day,
              type: "DEATH",
              text: `FLATLINE DETECTED — ${formatFloorCode(p.floor)} // ${p.nickname} COLLAPSED (TAINTED RATION).`,
              floor: p.floor,
              createdAt: now + 2,
            });
          } else {
            p.poisonedLingering = true;
            p.lastAction = `POISONED (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP)`;
            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `STOMACH SEIZES — YOU ATE A TAINTED RATION (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP, LINGERING -${GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE} HP/PURGE UNTIL CURED).`,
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

        if (maybeFinalizeOnAliveCount(room, now + 3, nextToken)) {
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        const pendingThermalPlayers = room.players.filter(
          (p) => p.alive && p.pendingThermal
        );
        const thermalMode = getThermalMode(room.day);

        for (const p of room.players) {
          if (p.alive) p.lockdownReady = false;
        }

        room.phase = "LOCKDOWN";
        room.phaseToken = nextToken;
        room.poisonedNextRation = false;
        room.poisonedByPlayerId = null;
        room.phaseEndsAt = now + GAME_CONFIG.LOCKDOWN_MS;
        room.lockdownOriginalEndsAt = null;
        room.readyPlayerIds = [];
        room.thermalEndsAt =
          pendingThermalPlayers.length > 0
            ? now + GAME_CONFIG.THERMAL_OVERRIDE_MS
            : null;

        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `LOCKDOWN INITIATED (${Math.round(GAME_CONFIG.LOCKDOWN_MS / 1000)}S). THE SLAB HAS CLEARED THE SHAFT.`,
          createdAt: now + 4,
        });

        if (pendingThermalPlayers.length > 0) {
          for (const p of pendingThermalPlayers) {
            pushEvent(room, {
              day: room.day,
              type: "ALARM",
              text: `${thermalMode === "SCORCH" ? "THERMAL SCORCH" : "CRYO-FREEZE"} OVERRIDE (${Math.round(GAME_CONFIG.THERMAL_OVERRIDE_MS / 1000)}S) // CHOOSE: DUMP, FORCE-EAT, OR SEAL.`,
              floor: p.floor,
              visibleOnlyTo: p.id,
              createdAt: now + 5,
            });
          }
          scheduleTimeout(
            () => resolveThermalTimeouts(nextToken),
            GAME_CONFIG.THERMAL_OVERRIDE_MS
          );
        }

        scheduleTimeout(() => runBotTick(nextToken, false), 3000);
        scheduleTimeout(() => runBotTick(nextToken, true), 10500);
        scheduleTimeout(
          () => advancePhaseRef.current(nextToken),
          GAME_CONFIG.LOCKDOWN_MS
        );
        syncSnapshot();
        return;
      }

      if (room.phase === "LOCKDOWN") {
        // Belt-and-suspenders auto-DUMP
        for (const p of room.players) {
          if (p.alive && p.pendingThermal) {
            resolveThermalForPlayer(room, p, "DUMP", now, true);
          }
        }

        const alivePlayers = room.players.filter((p) => p.alive);
        const floorCounts = new Map<number, number>();
        for (const p of alivePlayers) {
          floorCounts.set(p.floor, (floorCounts.get(p.floor) ?? 0) + 1);
        }

        for (const p of alivePlayers) {
          const isSolo = (floorCounts.get(p.floor) ?? 0) === 1;
          if (p.hunger >= GAME_CONFIG.WELL_FED_THRESHOLD) {
            p.panic = clamp(
              p.panic - GAME_CONFIG.WELL_FED_CALM,
              0,
              GAME_CONFIG.MAX_PANIC
            );
          }
          p.hunger = clamp(
            p.hunger - GAME_CONFIG.PURGE_HUNGER_DRAIN,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          const starved = p.hunger === 0;
          const poisonedDot = p.poisonedLingering;
          if (starved) {
            p.hp = clamp(
              p.hp - GAME_CONFIG.STARVATION_HP_DAMAGE,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
          }
          if (poisonedDot) {
            p.hp = clamp(
              p.hp - GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE,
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
            p.lockdownReady = false;
            p.pendingThermal = false;
            p.lastAction = starved ? "STARVED" : "POISONED";
            p.deathReason =
              starved && poisonedDot
                ? "STARVATION & TAINTED POISONING"
                : poisonedDot
                ? "LINGERING TAINTED RATION POISONING"
                : "STARVATION DURING GAS BLACKOUT";
            markVictimManifestGhost(room, p);
            pushEvent(room, {
              day: room.day,
              type: "DEATH",
              text: `FLATLINE DETECTED — ${formatFloorCode(p.floor)} // ${p.nickname} EXPIRED (${starved ? "STARVATION" : "POISON"}).`,
              floor: p.floor,
              createdAt: now + 1,
            });
          } else {
            p.stats.daysSurvived += 1;
            p.lockdownReady = false;
            p.pendingThermal = false;
            if (p.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
              spawnHallucination(room, p, now + 2);
            }
          }
        }

        room.phase = "PURGE";
        room.phaseToken = nextToken;
        room.thermalEndsAt = null;
        room.lockdownOriginalEndsAt = null;
        room.readyPlayerIds = [];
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
        // Win Priority #2 (ALL_DEAD) & #3 (LAST_ALIVE)
        if (maybeFinalizeOnAliveCount(room, now, nextToken)) {
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        // Win Priority #4 (DAY_5_SURVIVAL)
        if (room.day >= room.maxDays) {
          finalizeMatch(room, "SURVIVORS", now, nextToken);
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        const endedDay = room.day;
        const prevTotalFloors = room.totalFloors;
        const scarredToday = new Set<string>();
        const bloodiedToday = new Set<string>();
        const bloodyFloorsToday = new Set<number>();

        for (const ev of room.events) {
          if (ev.day !== endedDay) continue;
          if (
            ev.visibleOnlyTo &&
            ev.text.startsWith("THERMAL OVERRIDE // YOU SEALED")
          ) {
            scarredToday.add(ev.visibleOnlyTo);
          }
          if (
            ev.visibleOnlyTo &&
            ev.text.startsWith("RECEIPT // HANDS BLOOD-STAINED")
          ) {
            bloodiedToday.add(ev.visibleOnlyTo);
          }
          if (
            ev.floor !== undefined &&
            (ev.text.startsWith("STRUGGLE ON ") ||
              ev.text.startsWith("METALLIC IMPACT ON ") ||
              ev.text.startsWith("FLATLINE DETECTED — "))
          ) {
            bloodyFloorsToday.add(ev.floor);
          }
        }

        room.day += 1;
        room.totalFloors = assignFloorsInPlace(room, {
          isDay1: false,
          prevTotalFloors,
        });
        const alive = room.players.filter((p) => p.alive);
        for (const p of alive) {
          if (p.item === "CROWBAR" && p.itemChargesLeft < 1) {
            p.itemChargesLeft = 1;
          }
          if (!scarredToday.has(p.id)) p.scar = null;
          p.bloodStained = bloodiedToday.has(p.id);
          p.weightPenalty = false;
          p.attackedByIdsToday = [];
          p.shoveUsedThisDrop = false;
          p.brawlUsedThisLockdown = false;
          p.pendingThermal = false;
          p.lockdownReady = false;
          p.cctvUsedThisDrop = false;
          p.restrainedUntil = 0;
          p.intimidatedUntil = 0;
          p.shovedUntil = 0;
        }

        const rations = calcRationsForDay(alive.length);
        const { tableDishes: nextDishes, manifest: nextManifest } =
          buildDailyDishesAndManifest(room.day, alive, rations);
        room.phase = "CHAPTER_CARD";
        room.phaseToken = nextToken;
        room.slabFloor = 1;
        room.rationsTotal = rations;
        room.rationsRemaining = rations;
        room.manifest = nextManifest;
        room.tableDishes = nextDishes;
        room.poisonedNextRation = false;
        room.poisonedByPlayerId = null;
        room.contrabandIntact = true;
        room.contrabandBreachedFloor = null;
        room.contrabandBreachedBy = null;
        room.weightAlarmFloor = null;
        room.weightAlarmAt = null;
        room.scrapedFloor = null;
        room.hoistLockedFloor = null;
        room.bloodyFloors = [...bloodyFloorsToday].sort((a, b) => a - b);
        room.thermalEndsAt = null;
        room.lockdownOriginalEndsAt = null;
        room.readyPlayerIds = [];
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
    [clearScheduledTimers, resolveThermalTimeouts, runBotTick, scheduleTimeout, syncSnapshot]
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
        spectatedFloorRef.current = null;
        const now = Date.now();
        const selfId = nextId("player");
        const code = generateRoomCode();
        const host = createFreshPlayer({
          id: selfId,
          nickname: sanitizeNickname(nickname),
          isBot: false,
          isHost: true,
          item: "CROWBAR",
          chosenPlate: CHOSEN_PLATES[0].id,
          preferredDish: defaultDishKindForIndex(0),
          joinedAt: now,
        });

        roomRef.current = {
          roomId: nextId("local-room"),
          code,
          phase: "LOBBY",
          phaseToken: 0,
          day: 0,
          phaseEndsAt: 0,
          fillWithBots,
          lobbyPreset: "HYBRID",
          commsMode: "OPEN_DISCORD",
          totalFloors: 0,
          slabFloor: 0,
          rationsTotal: 0,
          rationsRemaining: 0,
          tableDishes: [],
          poisonedNextRation: false,
          poisonedByPlayerId: null,
          contrabandIntact: true,
          contrabandBreachedFloor: null,
          contrabandBreachedBy: null,
          smugglerDeliveries: 0,
          weightAlarmFloor: null,
          weightAlarmAt: null,
          scrapedFloor: null,
          hoistLockedFloor: null,
          bloodyFloors: [],
          manifest: [],
          thermalEndsAt: null,
          lockdownOriginalEndsAt: null,
          readyPlayerIds: [],
          winnerType: null,
          winnerTags: [],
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
          self.itemChargesLeft = getInitialItemCharges(item);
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

      setLobbyPreset: async (preset: LobbyPreset) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("PRESET CAN ONLY BE CHANGED IN LOBBY");
          }
          room.lobbyPreset = preset;
        });
      },

      setCommsMode: async (mode: CommsMode) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("COMMS MODE CAN ONLY BE CHANGED IN LOBBY");
          }
          room.commsMode = mode;
        });
      },

      setChosenPlate: async (plate: PlateId) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("CHOSEN PLATE CAN ONLY BE CHANGED IN LOBBY");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE RECORD NOT FOUND");
          self.chosenPlate = plate;
        });
      },

      setPreferredDish: async (kind: DishKind) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("PREFERRED DISH CAN ONLY BE CHANGED IN LOBBY");
          }
          if (!isValidDishKind(kind)) {
            throw new Error("INVALID DISH SELECTION");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE RECORD NOT FOUND");
          self.preferredDish = kind;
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
          spectatedFloorRef.current = null;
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
              players.push(
                createFreshPlayer({
                  id: nextId("bot"),
                  nickname: available[i] ?? `UNIT-${i + 1}`,
                  isBot: true,
                  isHost: false,
                  item: itemPool[i % itemPool.length],
                  chosenPlate:
                    CHOSEN_PLATES[(humans.length + i) % CHOSEN_PLATES.length].id,
                  preferredDish: defaultDishKindForIndex(humans.length + i),
                  joinedAt: now + i + 1,
                })
              );
            }
          }

          if (players.length < GAME_CONFIG.MIN_PLAYERS) {
            throw new Error(
              `NEED AT LEAST ${GAME_CONFIG.MIN_PLAYERS} INMATES (ENABLE BOT FILL TO START SOLO)`
            );
          }

          for (let i = 0; i < players.length; i++) {
            const p = players[i];
            players[i] = {
              ...createFreshPlayer({
                id: p.id,
                nickname: p.nickname,
                isBot: p.isBot,
                isHost: p.isHost,
                item: p.item,
                chosenPlate: p.chosenPlate,
                preferredDish: resolveLocalDishKind(p, i),
                joinedAt: p.joinedAt,
              }),
              lastAction: "ASSIGNED TO CELL",
            };
          }

          seedRolesForPlayers(players, room.lobbyPreset);

          room.players = players;
          room.events = [];
          room.messages = [];
          room.cctvPeeks = [];
          room.hallucinations = [];

          const totalFloors = assignFloorsInPlace(room, {
            isDay1: true,
            prevTotalFloors: 0,
          });
          const rations = calcRationsForDay(players.length);
          const { tableDishes, manifest } = buildDailyDishesAndManifest(
            1,
            players.filter((p) => p.alive),
            rations
          );
          const nextToken = room.phaseToken + 1;

          room.phase = "CHAPTER_CARD";
          room.phaseToken = nextToken;
          room.day = 1;
          room.phaseEndsAt = now + GAME_CONFIG.CHAPTER_CARD_MS;
          room.totalFloors = totalFloors;
          room.slabFloor = 1;
          room.rationsTotal = rations;
          room.rationsRemaining = rations;
          room.manifest = manifest;
          room.tableDishes = tableDishes;
          room.poisonedNextRation = false;
          room.poisonedByPlayerId = null;
          room.contrabandIntact = true;
          room.contrabandBreachedFloor = null;
          room.contrabandBreachedBy = null;
          room.smugglerDeliveries = 0;
          room.weightAlarmFloor = null;
          room.weightAlarmAt = null;
          room.scrapedFloor = null;
          room.hoistLockedFloor = null;
          room.bloodyFloors = [];
          room.thermalEndsAt = null;
          room.lockdownOriginalEndsAt = null;
          room.readyPlayerIds = [];
          room.winnerType = null;
          room.winnerTags = [];
          room.winnerSummary = null;

          pushEvent(room, {
            day: 1,
            type: "SYSTEM",
            text: `${formatDayCode(1)} // CONCRETE PIT SEALED. ${players.length} INMATES ACROSS ${totalFloors} LEVELS (${room.lobbyPreset}).`,
            createdAt: now,
          });

          for (const p of players) {
            if (p.role === "SMUGGLER") {
              pushEvent(room, {
                day: 1,
                type: "SYSTEM",
                text: `COVERT DIRECTIVE: YOU ARE THE SMUGGLER. LET THE CONTRABAND TRAY REACH THE BOTTOM UNTOUCHED (${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}X, OR 1X ON DAY ${GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_DAY}+ AT ${GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS}P+ ON BOTTOM LEVEL).`,
                visibleOnlyTo: p.id,
                createdAt: now + 1,
              });
            } else if (p.role === "GLUTTON") {
              pushEvent(room, {
                day: 1,
                type: "SYSTEM",
                text: `COVERT DIRECTIVE: YOU ARE THE GLUTTON. SURVIVE DAY ${room.maxDays ?? GAME_CONFIG.MAX_DAYS} WITH ${GAME_CONFIG.GLUTTON_QUOTA}+ RIVAL PLATES OR THERMAL SEALS (HALVED -${GAME_CONFIG.GLUTTON_THERMAL_SEAL_HP} HP SEAL COST).`,
                visibleOnlyTo: p.id,
                createdAt: now + 1,
              });
            } else if (p.role === "KEEPER") {
              pushEvent(room, {
                day: 1,
                type: "SYSTEM",
                text: "COVERT DIRECTIVE: YOU ARE THE KEEPER. KEEP THE PIT CODE & SURVIVE. YOUR CCTV PEEK DISPLAYS [CODE: CLEAN | FLAGGED].",
                visibleOnlyTo: p.id,
                createdAt: now + 1,
              });
            }
          }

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
          if (!self) throw new Error("INMATE NOT FOUND");
          assertSlabActionAllowed(room, self, now);
          if (room.rationsRemaining <= 0) {
            throw new Error("NO RATIONS REMAINING ON THE SLAB");
          }
          if (self.hunger >= GAME_CONFIG.MAX_HUNGER) {
            throw new Error("STOMACH FULL — HOARD TO POCKET");
          }

          const picked = pickLocalTableDishWithIndex(room, self, dishId);
          const dish = picked?.dish ?? null;
          const dishPoisoned = Boolean(dish?.poisoned);
          const globalPoisoned = room.poisonedNextRation;
          const gotPoisoned = dishPoisoned || globalPoisoned;
          if (dish) {
            dish.eaten = true;
            dish.eatenBy = self.nickname;
            dish.eatenFloor = self.floor;
            dish.poisoned = false;
            dish.poisonedByPlayerId = null;
          }
          if (globalPoisoned) {
            room.poisonedNextRation = false;
            room.poisonedByPlayerId = null;
          }
          if (gotPoisoned) {
            self.poisonedPending = true;
          }

          let isOwnDish = false;
          let isRivalDish = false;
          let rivalOwnerId: string | undefined;
          let dishLabel = "RATION PLATE";
          let baseHungerGain: number = GAME_CONFIG.RATION_HUNGER_GAIN;
          let hpGain = 0;
          let panicDelta = 0;

          if (picked && dish) {
            syncManifestForDish(room, picked.index, self.floor);
            dishLabel = dish.label;
            baseHungerGain = dish.hungerGain;
            hpGain = dish.hpGain;
            panicDelta = dish.panicDelta;
            if (dish.ownerId === self.id) {
              isOwnDish = true;
            } else if (dish.ownerId) {
              isRivalDish = true;
              rivalOwnerId = dish.ownerId;
            }
          } else {
            const consumed = consumeManifestPlate(room, self, true);
            isOwnDish = consumed.isOwnPlate;
            isRivalDish = consumed.isRivalPlate;
            rivalOwnerId = consumed.plate?.ownerId;
            if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
          }

          room.rationsRemaining =
            room.tableDishes.length > 0
              ? room.tableDishes.filter((d) => !d.eaten).length
              : Math.max(0, room.rationsRemaining - 1);

          const ownPlateBonus =
            GAME_CONFIG.OWN_PLATE_HUNGER_GAIN - GAME_CONFIG.RATION_HUNGER_GAIN;
          const totalHungerGain =
            baseHungerGain + (isOwnDish ? ownPlateBonus : 0);
          self.hunger = clamp(
            self.hunger + totalHungerGain,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          if (hpGain > 0 && self.hp < GAME_CONFIG.MAX_HP) {
            self.hp = Math.min(GAME_CONFIG.MAX_HP, self.hp + hpGain);
          }
          self.panic = clamp(self.panic + panicDelta, 0, GAME_CONFIG.MAX_PANIC);

          if (isOwnDish) {
            self.panic = clamp(
              self.panic - GAME_CONFIG.OWN_PLATE_PANIC_RELIEF,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            self.lastAction = "ATE OWN DISH";
          } else if (isRivalDish && rivalOwnerId) {
            self.codeBroken = true;
            if (self.role === "GLUTTON") self.gluttonQuota += 1;
            self.lastAction = "ATE RIVAL DISH";
            pushEvent(room, {
              day: room.day,
              type: "ALARM",
              text: `THEFT RECEIPT // YOUR ${dishLabel} WAS EATEN ON ${formatFloorCode(self.floor)}.`,
              floor: self.floor,
              visibleOnlyTo: rivalOwnerId,
              createdAt: now + 1,
            });
          } else {
            self.panic = clamp(self.panic + 10, 0, GAME_CONFIG.MAX_PANIC);
            self.lastAction = "ATE EMPTY SEAT DISH";
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `EMPTY SEAT DISH CONSUMED (+${totalHungerGain} HGR, +10 PANIC GUILT).`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now + 1,
            });
          }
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
          if (!self) throw new Error("INMATE NOT FOUND");
          assertSlabActionAllowed(room, self, now);
          if (room.rationsRemaining <= 0) {
            throw new Error("NO RATIONS REMAINING ON THE SLAB");
          }
          if (self.pendingThermal) {
            throw new Error(
              "ALREADY HOLDING AN UNSEALED PLATE — WAIT FOR LOCKDOWN"
            );
          }

          const picked = pickLocalTableDishWithIndex(room, self, dishId);
          const dish = picked?.dish ?? null;
          const dishPoisoned = Boolean(dish?.poisoned);
          const globalPoisoned = room.poisonedNextRation;
          const gotPoisoned = dishPoisoned || globalPoisoned;
          if (dish) {
            dish.eaten = true;
            dish.eatenBy = self.nickname;
            dish.eatenFloor = self.floor;
            dish.poisoned = false;
            dish.poisonedByPlayerId = null;
          }
          if (globalPoisoned) {
            room.poisonedNextRation = false;
            room.poisonedByPlayerId = null;
          }
          if (gotPoisoned) {
            self.poisonedPending = true;
          }

          let isRivalDish = false;
          let rivalOwnerId: string | undefined;
          let dishLabel = "RATION PLATE";

          if (picked && dish) {
            syncManifestForDish(room, picked.index, self.floor);
            dishLabel = dish.label;
            if (dish.ownerId && dish.ownerId !== self.id) {
              isRivalDish = true;
              rivalOwnerId = dish.ownerId;
            }
          } else {
            const consumed = consumeManifestPlate(room, self, false);
            isRivalDish = consumed.isRivalPlate;
            rivalOwnerId = consumed.plate?.ownerId;
            if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
          }

          room.rationsRemaining =
            room.tableDishes.length > 0
              ? room.tableDishes.filter((d) => !d.eaten).length
              : Math.max(0, room.rationsRemaining - 1);

          self.pendingThermal = true;
          self.weightPenalty = true;
          self.stats.hoardsTriggered += 1;
          self.lastAction = "STASHED UNSEALED PLATE";
          self.pose = "EAT";
          self.poseUntil = now + 900;
          room.weightAlarmFloor = self.floor;
          room.weightAlarmAt = now;

          if (isRivalDish && rivalOwnerId) {
            self.codeBroken = true;
            pushEvent(room, {
              day: room.day,
              type: "ALARM",
              text: `THEFT RECEIPT // YOUR ${dishLabel} WAS PULLED FROM ${formatFloorCode(self.floor)}.`,
              floor: self.floor,
              visibleOnlyTo: rivalOwnerId,
              createdAt: now + 1,
            });
          }

          pushEvent(room, {
            day: room.day,
            type: "ALARM",
            text: `WEIGHT-SENSOR SPIKE ON ${formatFloorCode(self.floor)} // UNSEALED PLATE DETECTED — THERMAL OVERRIDE ARMED FOR LOCKDOWN.`,
            floor: self.floor,
            createdAt: now,
          });
          pushEvent(room, {
            day: room.day,
            type: "SYSTEM",
            text: `UNSEALED PLATE STASHED // RESOLVE ${getThermalMode(room.day) === "SCORCH" ? "SCORCH" : "CRYO-FREEZE"} DILEMMA AT LOCKDOWN.`,
            floor: self.floor,
            visibleOnlyTo: self.id,
            createdAt: now + 1,
          });
        });
      },

      resolveThermal: async (choice: ThermalChoice) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room || room.phase !== "LOCKDOWN") {
            throw new Error("NO ACTIVE THERMAL OVERRIDE");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive || !self.pendingThermal) {
            throw new Error("NO ACTIVE THERMAL OVERRIDE");
          }
          if (room.thermalEndsAt && now > room.thermalEndsAt) {
            throw new Error("THERMAL OVERRIDE WINDOW EXPIRED");
          }
          resolveThermalForPlayer(room, self, choice, now);
          if (maybeFinalizeOnAliveCount(room, now + 3)) {
            clearScheduledTimers();
          } else {
            reconcileLockdownReadySkip(room, now + 3);
          }
        });
      },

      scrapeTray: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          assertSlabActionAllowed(room, self, now);
          if (room.rationsRemaining > 0) {
            throw new Error(
              "RATIONS STILL ON THE SLAB — SCRAPE ONLY WHEN EMPTY"
            );
          }
          if (room.scrapedFloor === self.floor) {
            throw new Error("TRAY ALREADY SCRAPED ON THIS LEVEL");
          }

          const crowbarBonus =
            self.item === "CROWBAR" && self.itemChargesLeft > 0
              ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
              : 0;
          const hungerGain = GAME_CONFIG.SCRAPE_HUNGER_GAIN + crowbarBonus;
          room.scrapedFloor = self.floor;
          self.hunger = clamp(
            self.hunger + hungerGain,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          self.panic = clamp(
            self.panic + GAME_CONFIG.SCRAPE_PANIC_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          self.pose = "EAT";
          self.poseUntil = now + 700;
          self.stats.scrapsTaken += 1;
          self.lastAction = `SCRAPED TRAY (+${hungerGain} HGR)`;
          pushEvent(room, {
            day: room.day,
            type: "SYSTEM",
            text: `SCRAPED EMPTY TRAY (+${hungerGain} HGR, +${GAME_CONFIG.SCRAPE_PANIC_GAIN} PANIC${crowbarBonus > 0 ? " // CROWBAR BONUS" : ""}).`,
            floor: self.floor,
            visibleOnlyTo: self.id,
            createdAt: now,
          });
        });
      },

      passRationDown: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          executePassRationDownCore(room, self, now);
        });
      },

      shoveCellmate: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          assertSlabActionAllowed(room, self, now);
          if (self.shoveUsedThisDrop) {
            throw new Error("SHOVE ALREADY USED THIS DROP");
          }
          const cellmate = room.players.find(
            (p) => p.id !== self.id && p.alive && p.floor === self.floor
          );
          if (!cellmate) throw new Error("NO LIVING CELLMATE TO SHOVE");

          const selfDef = isSelfDefenseAction(self, cellmate);
          const recoil =
            now >= cellmate.restrainedUntil &&
            cellmate.hp >= GAME_CONFIG.SHOVE_HIGH_HP_THRESHOLD
              ? GAME_CONFIG.SHOVE_RECOIL_HIGH_HP
              : GAME_CONFIG.SHOVE_RECOIL_HP;
          const vicHp = clamp(
            cellmate.hp - GAME_CONFIG.SHOVE_DROP_DMG,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          const attkHp = clamp(self.hp - recoil, 0, GAME_CONFIG.MAX_TEMP_HP);
          const melee = pickLocalMeleeSpot(cellmate);

          self.shoveUsedThisDrop = true;
          self.hp = attkHp;
          self.panic = clamp(
            self.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          self.codeBroken = self.codeBroken || !selfDef;
          self.stats.damageDealt += GAME_CONFIG.SHOVE_DROP_DMG;
          self.lastAction = `SHOVED ${cellmate.nickname}`;
          self.posX = melee.x;
          self.posY = melee.y;
          self.facing = melee.facing;
          self.pose = "STRIKE";
          self.poseUntil = now + 700;

          pushEvent(room, {
            day: room.day,
            type: "VIOLENCE",
            text: `THUD ON ${formatFloorCode(self.floor)} — ${self.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, 2S LOCK, -${recoil} RECOIL).`,
            floor: self.floor,
            createdAt: now,
          });

          if (vicHp <= 0) {
            handleKillAndLoot(
              room,
              self,
              cellmate,
              `SHOVE IMPACT (${self.nickname})`,
              now + 1
            );
          } else {
            const kb = computeShoveKnockback(cellmate);
            const shovedUntil = now + GAME_CONFIG.SHOVE_KNOCKBACK_MS;
            cellmate.hp = vicHp;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.SHOVE_VICTIM_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.shovedUntil = shovedUntil;
            cellmate.posX = kb.x;
            cellmate.posY = kb.y;
            cellmate.facing = kb.facing;
            cellmate.pose = "RESTRAINED";
            cellmate.poseUntil = shovedUntil;
            cellmate.attackedByIdsToday = appendUnique(
              cellmate.attackedByIdsToday,
              self.id
            );
            cellmate.lastAction = `SHOVED (-${GAME_CONFIG.SHOVE_DROP_DMG} HP)`;
          }

          if (attkHp <= 0) {
            self.alive = false;
            self.pendingThermal = false;
            self.lockdownReady = false;
            self.lastAction = "COLLAPSED";
            self.deathReason = "SHOVE RECOIL COLLAPSE";
            markVictimManifestGhost(room, self);
            pushEvent(room, {
              day: room.day,
              type: "DEATH",
              text: `FLATLINE DETECTED — ${formatFloorCode(self.floor)} // ${self.nickname} COLLAPSED FROM RECOIL.`,
              floor: self.floor,
              createdAt: now + 2,
            });
          }

          if (maybeFinalizeOnAliveCount(room, now + 3)) {
            clearScheduledTimers();
          }
        });
      },

      brawlCellmate: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room || room.phase !== "LOCKDOWN") {
            throw new Error("BRAWL ONLY AVAILABLE DURING LOCKDOWN");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("INMATE CANNOT ACT");
          if (now < self.restrainedUntil) {
            throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
          }
          if (self.brawlUsedThisLockdown) {
            throw new Error("BRAWL ALREADY USED THIS LOCKDOWN");
          }
          const cellmate = room.players.find(
            (p) => p.id !== self.id && p.alive && p.floor === self.floor
          );
          if (!cellmate) throw new Error("NO LIVING CELLMATE TO BRAWL");

          const selfDef = isSelfDefenseAction(self, cellmate);
          const recoil =
            now < cellmate.restrainedUntil ||
            cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
              ? 0
              : GAME_CONFIG.BRAWL_RECOIL_HP;
          const vicHp = clamp(
            cellmate.hp - GAME_CONFIG.BRAWL_LOCKDOWN_DMG,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          const attkHp = clamp(self.hp - recoil, 0, GAME_CONFIG.MAX_TEMP_HP);
          const melee = pickLocalMeleeSpot(cellmate);

          addBloodyFloor(room, self.floor);
          self.brawlUsedThisLockdown = true;
          self.hp = attkHp;
          self.panic = clamp(
            self.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          self.bloodStained = true;
          self.codeBroken = self.codeBroken || !selfDef;
          self.stats.damageDealt += GAME_CONFIG.BRAWL_LOCKDOWN_DMG;
          self.lastAction = `BRAWLED ${cellmate.nickname}`;
          self.posX = melee.x;
          self.posY = melee.y;
          self.facing = melee.facing;
          self.pose = "STRIKE";
          self.poseUntil = now + 900;

          pushEvent(room, {
            day: room.day,
            type: "VIOLENCE",
            text: `STRUGGLE ON ${formatFloorCode(self.floor)} — ${self.nickname} BRAWLED ${cellmate.nickname} (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP${recoil > 0 ? `, -${recoil} RECOIL` : ""}).`,
            floor: self.floor,
            createdAt: now,
          });
          pushEvent(room, {
            day: room.day,
            type: "SYSTEM",
            text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(self.floor)}).`,
            floor: self.floor,
            visibleOnlyTo: self.id,
            createdAt: now + 1,
          });

          if (vicHp <= 0) {
            handleKillAndLoot(
              room,
              self,
              cellmate,
              `BRAWL TRAUMA (${self.nickname})`,
              now + 2
            );
          } else {
            cellmate.hp = vicHp;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.BRAWL_VICTIM_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.attackedByIdsToday = appendUnique(
              cellmate.attackedByIdsToday,
              self.id
            );
            cellmate.lastAction = `BRAWLED (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP)`;
          }

          if (attkHp <= 0) {
            self.alive = false;
            self.pendingThermal = false;
            self.lockdownReady = false;
            self.lastAction = "COLLAPSED";
            self.deathReason = "BRAWL COUNTER-INJURY";
            markVictimManifestGhost(room, self);
            pushEvent(room, {
              day: room.day,
              type: "DEATH",
              text: `FLATLINE DETECTED — ${formatFloorCode(self.floor)} // ${self.nickname} COLLAPSED IN BRAWL.`,
              floor: self.floor,
              createdAt: now + 2,
            });
          }

          if (maybeFinalizeOnAliveCount(room, now + 3)) {
            clearScheduledTimers();
          } else {
            reconcileLockdownReadySkip(room, now + 3);
          }
        });
      },

      toggleReady: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room || room.phase !== "LOCKDOWN") {
            throw new Error("READY-SKIP ONLY AVAILABLE DURING LOCKDOWN");
          }
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || !self.alive) throw new Error("INMATE CANNOT ACT");
          if (!self.lockdownReady && self.pendingThermal) {
            throw new Error("RESOLVE THERMAL OVERRIDE FIRST");
          }
          self.lockdownReady = !self.lockdownReady;
          reconcileLockdownReadySkip(room, now);
        });
      },

      sendQuickPing: async (ping: QuickPingText) => {
        await runAction(() => {
          if (!QUICK_PINGS.includes(ping)) {
            throw new Error("INVALID QUICK PING");
          }
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          executeQuickPingCore(room, self, ping, now);
        });
      },

      spectateFloor: async (floor: number) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self || self.alive) {
            throw new Error("SPECTATOR CCTV IS ONLY FOR DECEASED INMATES");
          }
          if (floor < 1 || floor > room.totalFloors) {
            throw new Error("FLOOR OUT OF RANGE");
          }
          // Strictly read-only: NEVER pushes into room.cctvPeeks (zero REC light leak)
          spectatedFloorRef.current = floor;
        });
      },

      eatPocketRation: async () => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
            throw new Error(
              "CAN ONLY EAT POCKET RATIONS DURING DROP OR LOCKDOWN"
            );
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
          if (!self) throw new Error("INMATE NOT FOUND");
          assertSlabActionAllowed(room, self, now);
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
          self.panic = clamp(
            self.panic + GAME_CONFIG.CONTRA_BREACH_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          self.pocketRations += 1;
          self.weightPenalty = true;
          self.stats.traysBreached += 1;
          self.lastAction = "BREACHED CONTRABAND";
          self.pose = "EAT";
          self.poseUntil = now + 900;

          for (const mate of room.players) {
            if (mate.id !== self.id && mate.alive && mate.floor === self.floor) {
              mate.panic = clamp(
                mate.panic + GAME_CONFIG.CONTRA_BREACH_CELLMATE_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
            }
          }

          pushEvent(room, {
            day: room.day,
            type: "BREACH",
            text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(self.floor)} BY ${self.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 SEALED RATION, +${GAME_CONFIG.CONTRA_BREACH_PANIC} PANIC).`,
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

          // @deprecated WINCH_DROP alias routes cleanly to free passRationDown
          if (mode === "WINCH_DROP") {
            executePassRationDownCore(room, self, now);
            return;
          }

          if (self.itemChargesLeft <= 0) throw new Error("NO ITEM CHARGES LEFT");

          if (mode === "CONSUME") {
            if (self.item !== "PILLS") throw new Error("PILLS NOT EQUIPPED");
            self.itemChargesLeft -= 1;
            self.panic = clamp(
              self.panic - GAME_CONFIG.PILLS_PANIC_RELIEF,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            self.hp = clamp(
              self.hp + GAME_CONFIG.PILLS_HP_GAIN,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            const cured = self.poisonedPending || self.poisonedLingering;
            self.poisonedPending = false;
            self.poisonedLingering = false;
            self.lastAction = cured ? "TOOK PILLS (CURED)" : "TOOK PILLS";
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `PILLS CONSUMED // -${GAME_CONFIG.PILLS_PANIC_RELIEF} PANIC, +${GAME_CONFIG.PILLS_HP_GAIN} TEMP HP${cured ? ", POISON CURED" : ""} (${self.itemChargesLeft} LEFT).`,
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
            assertSlabActionAllowed(room, self, now);
            if (room.rationsRemaining <= 0) {
              throw new Error("NO RATIONS ON THE SLAB TO LACE");
            }
            const picked = pickLocalTableDishWithIndex(room, self, dishId);
            if (picked) {
              const targetDish = picked.dish;
              if (targetDish.poisoned && targetDish.poisonedByPlayerId === self.id) {
                throw new Error(`YOU ALREADY LACED ${targetDish.label}`);
              }
              targetDish.poisoned = true;
              targetDish.poisonedByPlayerId = self.id;
              self.itemChargesLeft -= 1;
              self.lastAction = `LACED ${targetDish.label}`;
              self.pose = "EAT";
              self.poseUntil = now + 800;
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: `TAINTED CAN APPLIED // LACED ${targetDish.label} (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP AT LOCKDOWN + -${GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE} HP/PURGE).`,
                floor: self.floor,
                visibleOnlyTo: self.id,
                createdAt: now,
              });
              return;
            }
            // Fallback only when tableDishes is empty
            self.itemChargesLeft -= 1;
            self.lastAction = "LACED THE SLAB";
            self.pose = "EAT";
            self.poseUntil = now + 800;
            room.poisonedNextRation = true;
            room.poisonedByPlayerId = self.id;
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `TAINTED CAN APPLIED // NEXT RATION TAKEN DEALS -${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP AT LOCKDOWN + -${GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE} HP/PURGE.`,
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
            if (room.phase === "DROP") {
              assertSlabActionAllowed(room, self, now);
            } else if (now < self.restrainedUntil) {
              throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
            }
            const cellmate = room.players.find(
              (p) => p.id !== self.id && p.alive && p.floor === self.floor
            );
            if (!cellmate) throw new Error("NO LIVING CELLMATE TO RESTRAIN");

            const until =
              room.phase === "DROP"
                ? Math.max(room.phaseEndsAt, now + GAME_CONFIG.DROP_FLOOR_MS)
                : now + GAME_CONFIG.ZIP_TIES_LOCKDOWN_MS;
            const secs = Math.round((until - now) / 1000);

            self.itemChargesLeft -= 1;
            self.lastAction = "ZIP-TIED CELLMATE";
            self.pose = "STRIKE";
            self.poseUntil = now + 800;
            cellmate.restrainedUntil = until;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.attackedByIdsToday = appendUnique(
              cellmate.attackedByIdsToday,
              self.id
            );
            cellmate.lastAction = "RESTRAINED";
            cellmate.pose = "RESTRAINED";
            cellmate.poseUntil = cellmate.restrainedUntil;
            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `${self.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(self.floor)} (${secs}S).`,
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
              assertSlabActionAllowed(room, self, now);
              self.itemChargesLeft = 0;
              self.panic = clamp(
                self.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_ATTACKER_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              self.lastAction = "INTIMIDATED CELLMATE";
              self.pose = "STRIKE";
              self.poseUntil = now + 900;
              cellmate.intimidatedUntil =
                now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_VICTIM_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.lastAction = "INTIMIDATED";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `THREAT ON ${formatFloorCode(self.floor)} — ${self.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR (${Math.round(GAME_CONFIG.CROWBAR_INTIMIDATE_MS / 1000)}S).`,
                floor: self.floor,
                createdAt: now,
              });
              return;
            }

            if (now < self.restrainedUntil) {
              throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
            }
            const melee = pickLocalMeleeSpot(cellmate);
            self.posX = melee.x;
            self.posY = melee.y;
            self.facing = melee.facing;
            self.pose = "STRIKE";
            self.poseUntil = now + 900;
            const selfDef = isSelfDefenseAction(self, cellmate);
            const newHp = clamp(
              cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            addBloodyFloor(room, self.floor);
            self.itemChargesLeft = 0;
            self.panic = clamp(
              self.panic + GAME_CONFIG.CROWBAR_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            self.bloodStained = true;
            self.codeBroken = self.codeBroken || !selfDef;
            self.stats.damageDealt += GAME_CONFIG.CROWBAR_DAMAGE;
            self.lastAction = "CROWBAR STRIKE";

            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `METALLIC IMPACT ON ${formatFloorCode(self.floor)} — ${self.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
              floor: self.floor,
              createdAt: now,
            });
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(self.floor)}).`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now + 1,
            });

            if (newHp <= 0) {
              handleKillAndLoot(
                room,
                self,
                cellmate,
                `BLUNT TRAUMA (CROWBAR — ${self.nickname})`,
                now + 2
              );
              if (maybeFinalizeOnAliveCount(room, now + 3)) {
                clearScheduledTimers();
              } else {
                reconcileLockdownReadySkip(room, now + 3);
              }
            } else {
              cellmate.hp = newHp;
              cellmate.panic = clamp(
                cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              cellmate.attackedByIdsToday = appendUnique(
                cellmate.attackedByIdsToday,
                self.id
              );
              cellmate.lastAction = `STRUCK (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
            }
            return;
          }

          if (
            mode === "WINCH_RAID" ||
            mode === "WINCH_SNAG" ||
            mode === "WINCH_LOCK"
          ) {
            if (self.item !== "WINCH_CABLE") {
              throw new Error("WINCH CABLE NOT EQUIPPED");
            }
            if (room.phase !== "LOCKDOWN") {
              throw new Error("WINCH CABLE CAN ONLY BE USED DURING LOCKDOWN");
            }

            if (mode === "WINCH_LOCK") {
              if (self.floor !== 1) {
                throw new Error("HOIST LOCK ONLY AVAILABLE ON LVL 01");
              }
              if (room.hoistLockedFloor === 1) {
                throw new Error("LVL 01 IS ALREADY HOIST-LOCKED");
              }
              self.itemChargesLeft -= 1;
              self.lastAction = "HOIST-LOCKED LVL 01";
              room.hoistLockedFloor = 1;
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: "HOIST LOCK ENGAGED // LVL 01 CABLE SHAFT SEALED FOR THIS CYCLE.",
                floor: 1,
                createdAt: now,
              });
              return;
            }

            if (self.floor <= 1) {
              throw new Error("NO LEVEL ABOVE LVL 01");
            }
            if (room.hoistLockedFloor === self.floor - 1) {
              throw new Error("TARGET LEVEL IS HOIST-LOCKED — CABLE BLOCKED");
            }
            const above = room.players.filter(
              (p) => p.alive && p.floor === self.floor - 1
            );
            if (above.length === 0) {
              throw new Error("NO LIVING INMATES ON LEVEL ABOVE");
            }

            if (mode === "WINCH_SNAG") {
              const carriers = above.filter((p) => p.pocketRations > 0);
              if (carriers.length === 0) {
                pushEvent(room, {
                  day: room.day,
                  type: "SYSTEM",
                  text: `WINCH SNAG // NO POCKET RATIONS ON ${formatFloorCode(self.floor - 1)} — CHARGE REFUNDED.`,
                  floor: self.floor,
                  visibleOnlyTo: self.id,
                  createdAt: now,
                });
                return;
              }
              const victim = pick(carriers);
              self.itemChargesLeft -= 1;
              self.pocketRations += 1;
              self.lastAction = `SNAGGED ${formatFloorCode(victim.floor)}`;
              victim.pocketRations -= 1;
              victim.panic = clamp(
                victim.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              victim.attackedByIdsToday = appendUnique(
                victim.attackedByIdsToday,
                self.id
              );
              victim.lastAction = "SNAGGED BY WINCH";
              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `WINCH SNAG // ${formatFloorCode(self.floor)} HOOKED 1 POCKET RATION FROM ${formatFloorCode(victim.floor)}.`,
                floor: victim.floor,
                createdAt: now,
              });
              return;
            }

            const target = pick(above);
            const oldFloor = self.floor;
            const oldSlot = self.slotIndex;
            const newSpawn = CELL_WORLD.SPAWN_SLOTS[target.slotIndex];
            const oldSpawn = CELL_WORLD.SPAWN_SLOTS[oldSlot];
            self.itemChargesLeft -= 1;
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
            target.attackedByIdsToday = appendUnique(
              target.attackedByIdsToday,
              self.id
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
          if (self.cctvUsedThisDrop) {
            throw new Error("CCTV ALREADY USED DURING THIS DROP");
          }
          if (room.slabFloor === self.floor) {
            throw new Error("THE SLAB IS ALREADY ON YOUR LEVEL");
          }
          const isSoloCell =
            room.players.filter((p) => p.alive && p.floor === self.floor)
              .length === 1;
          if (!isSoloCell && self.cctvChargesLeft <= 0) {
            throw new Error("NO CCTV CHARGES LEFT");
          }

          if (!isSoloCell) self.cctvChargesLeft -= 1;
          self.cctvUsedThisDrop = true;
          self.stats.cctvScans += 1;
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
              throw new Error(
                "DECEASED INMATES CAN ONLY USE THE DEAD CHANNEL"
              );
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
          spectatedFloorRef.current = null;

          room.players = room.players
            .filter((p) => !p.isBot)
            .map((p, idx) => {
              const s = CELL_WORLD.LOBBY_SLOTS[idx % CELL_WORLD.LOBBY_SLOTS.length];
              return {
                ...createFreshPlayer({
                  ...p,
                  preferredDish: resolveLocalDishKind(p, idx),
                }),
                posX: s.x,
                posY: s.y,
                facing: s.facing,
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
          room.poisonedByPlayerId = null;
          room.contrabandIntact = true;
          room.contrabandBreachedFloor = null;
          room.contrabandBreachedBy = null;
          room.smugglerDeliveries = 0;
          room.weightAlarmFloor = null;
          room.weightAlarmAt = null;
          room.scrapedFloor = null;
          room.hoistLockedFloor = null;
          room.bloodyFloors = [];
          room.manifest = [];
          room.thermalEndsAt = null;
          room.lockdownOriginalEndsAt = null;
          room.readyPlayerIds = [];
          room.winnerType = null;
          room.winnerTags = [];
          room.winnerSummary = null;
          room.events = [];
          room.messages = [];
          room.cctvPeeks = [];
          room.hallucinations = [];
        });
      },

      leaveRoom: () => {
        clearScheduledTimers();
        spectatedFloorRef.current = null;
        roomRef.current = null;
        setSnapshot(null);
        setError(null);
      },
    }),
    [clearScheduledTimers, reconcileLockdownReadySkip, runAction, scheduleTimeout]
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
