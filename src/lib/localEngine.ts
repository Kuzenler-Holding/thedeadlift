"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ACTIVITY_SPOTS,
  BOT_CALLSIGNS,
  BOT_REACTION_GRACE_MS,
  calcTotalFloors,
  CHOSEN_PLATES,
  CELL_WORLD,
  clampToCellWalkable,
  dishNormToWorld,
  formatDayCode,
  formatFloorCode,
  GAME_CONFIG,
  generateCircularBanquet,
  generateRoomCode,
  projectPublicLastAction,
  getTablePerimeterSpot,
  LOADOUT_ITEMS,
  QUICK_PINGS,
  RANK_THRESHOLDS,
  SLAB_DISH_CATALOG,
  type AlignmentId,
  type CommsMode,
  type DishKind,
  MAX_DAYS_OPTIONS,
  type GeneratedTableDish,
  type ItemId,
  type LobbyPreset,
  type PactKind,
  type PactStatus,
  type PlateId,
  type QuickPingText,
  type RankGrade,
  type RepTier,
  type ScarKind,
  type SubRoleId,
  type TableDishOwner,
  type ThermalMode,
} from "@/config/game";
import {
  accusationOutcome,
  accusationText,
  isScoringToday,
  fadedReputation,
  ledgerWinner,
  strikeHp,
  selectShorted,
  settleLedger,
  witnessedThieves,
  ACTIVITY_WORDS,
  BONES_PICKS,
  bonesWinner,
  chooseBotDowntime,
  downtimeBlocker,
  downtimeMark,
  downtimeView,
  liveWager,
  lookedFloor,
  eyewitnessText,
  freeActionBlocker,
  freeActionsLeft,
  isInterrupted,
  neighbourFloor,
  roomActivityBlocker,
  roomActivityOutcome,
  stolenPlateCounts,
  vouchTrustDelta,
  type DowntimeMark,
} from "./rules";
import type {
  BonesPick,
  LookDirection,
  FreeAction,
  RoomActivity,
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
  LiveRemotePosition,
  MovementTransport,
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
  livePositionsRef: RefObject<Map<string, LiveRemotePosition>>;
  relayConnected: boolean;
  movementTransport: MovementTransport;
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

interface LocalPact {
  id: string;
  day: number;
  kind: PactKind;
  status: PactStatus;
  fromId: string;
  fromName: string;
  fromFloor: number;
  toId: string;
  toName: string;
  toFloor: number;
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
  // Additive V3 fields
  alignment: AlignmentId;
  subRole: SubRoleId;
  energy: number;
  trust: number;
  repTier: RepTier;
  hostileActs: number;
  unprovokedStrikes: number;
  restedToday: boolean;
  grudgeTargetIds: string[];
  stolenFromCount: number;
  frameUsed: boolean;
  warrantUsedToday: boolean;
  // Rules V4 (DEC-023)
  crimeToday: boolean;
  deedToday: boolean;
  caughtToday: boolean;
  stoleToday: boolean;
  accusedToday: boolean;
  ledgerPoints: number;
  accuseChargesLeft: number;
  shortedToday: boolean;
  timesShorted: number;
  // Downtime V5 (DEC-024)
  freeActionsUsed: FreeAction[];
  activity: { id: string; kind: RoomActivity; endsAt: number; mark: DowntimeMark } | null;
  look: { direction: LookDirection; mark: DowntimeMark } | null;
  vouchedFor: string | null;
  bonesOffered: boolean;
}

interface LocalBones {
  id: string;
  day: number;
  fromId: string;
  toId: string;
  status: "OFFERED" | "PICKING" | "DONE";
  endsAt: number;
  fromPick: BonesPick | null;
  toPick: BonesPick | null;
  fromMark: DowntimeMark;
  toMark: DowntimeMark;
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
  // Additive V3 fields
  /** Pit Ledger team points, banked at blackout. */
  ledgerOrder: number;
  ledgerRavagers: number;
  bones: LocalBones[];
  smugglerEnabled: boolean;
  activePacts: LocalPact[];
}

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

function isSmugglerModeActive(room: LocalRoomData, totalPlayers: number): boolean {
  return (
    room.smugglerEnabled &&
    totalPlayers >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS
  );
}

function calcDrinkPotencyPct(slabFloor: number, totalFloors: number): number {
  const midPit = Math.ceil(Math.max(1, totalFloors) / 2);
  const stepsPastMid = Math.max(0, slabFloor - midPit);
  return Math.max(
    20,
    Math.round((1 - stepsPastMid * GAME_CONFIG.DRINK_MIDPIT_DECAY_PCT) * 100)
  );
}

function isDrinkDish(d: LocalTableDish): boolean {
  return d.itemCategory === "DRINK";
}

interface AttackGateResult {
  allowed: boolean;
  reason: string;
  energyCost: number;
  trustPenalty: number;
  isAmbush: boolean;
  isUnprovoked: boolean;
}

function evaluateAttackGate(
  room: LocalRoomData,
  attacker: LocalPlayer,
  target: LocalPlayer,
  baseEnergyCost: number,
  options?: { isWarrant?: boolean }
): AttackGateResult {
  const hasGrudge = attacker.grudgeTargetIds.includes(target.id);
  const isTargetMarked =
    target.repTier === "FLAGGED" || target.bloodStained || Boolean(target.scar);

  if (
    options?.isWarrant &&
    attacker.subRole === "ENFORCER" &&
    !attacker.warrantUsedToday &&
    target.repTier === "FLAGGED"
  ) {
    return {
      allowed: true,
      reason: "JUSTICE WARRANT",
      energyCost: 0,
      trustPenalty: 0,
      isAmbush: false,
      isUnprovoked: false,
    };
  }
  if (attacker.alignment === "ORDER" && isTargetMarked) {
    return {
      allowed: true,
      reason: "PROVEN JUSTICE",
      energyCost: baseEnergyCost,
      trustPenalty: 0,
      isAmbush: false,
      isUnprovoked: false,
    };
  }
  if (hasGrudge) {
    return {
      allowed: true,
      reason: "GRUDGE TOKEN",
      energyCost: baseEnergyCost,
      trustPenalty: 0,
      isAmbush: false,
      isUnprovoked: false,
    };
  }
  if (attacker.hunger < GAME_CONFIG.HUNGER_RAGE_THRESHOLD) {
    const isSelfDef = isSelfDefenseAction(attacker, target);
    return {
      allowed: true,
      reason: "STARVATION RAGE",
      energyCost: baseEnergyCost,
      trustPenalty: isSelfDef ? 0 : GAME_CONFIG.TRUST_UNPROVOKED_STRIKE,
      isAmbush: false,
      isUnprovoked: !isSelfDef,
    };
  }
  if (
    attacker.alignment === "RAVAGERS" &&
    room.day >= GAME_CONFIG.AMBUSH_MIN_DAY &&
    attacker.energy >= GAME_CONFIG.AMBUSH_MIN_ENERGY
  ) {
    return {
      allowed: true,
      reason: "AMBUSH",
      energyCost: GAME_CONFIG.ENERGY_COST_AMBUSH,
      trustPenalty: GAME_CONFIG.TRUST_AMBUSH_PENALTY,
      isAmbush: true,
      isUnprovoked: true,
    };
  }
  return {
    allowed: false,
    reason: "FORCE LOCKED",
    energyCost: baseEnergyCost,
    trustPenalty: 0,
    isAmbush: false,
    isUnprovoked: false,
  };
}

function pickLocalTableDishWithIndex(
  room: LocalRoomData,
  player: LocalPlayer,
  dishId?: string,
  categoryFilter?: "FOOD" | "DRINK"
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
    if (categoryFilter === "FOOD" && isDrinkDish(d)) continue;
    if (categoryFilter === "DRINK" && !isDrinkDish(d)) continue;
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
  mode: "DRINK" | "OWN" | "RIVAL" | "FOOD_ANY"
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
  if (mode === "DRINK") {
    chosen = pool.find(({ d }) => isDrinkDish(d));
    if (!chosen) return { dish: null, index: -1, dishPoisoned: false };
  } else {
    const foodPool = pool.filter(({ d }) => !isDrinkDish(d));
    if (foodPool.length === 0) {
      return { dish: null, index: -1, dishPoisoned: false };
    }
    if (mode === "OWN") {
      chosen = foodPool.find(({ d }) => d.ownerId === bot.id);
      if (!chosen) return { dish: null, index: -1, dishPoisoned: false };
    } else if (mode === "RIVAL") {
      const rivals = foodPool.filter(({ d }) => d.ownerId && d.ownerId !== bot.id);
      chosen = rivals.length > 0 ? pick(rivals) : undefined;
      if (!chosen) return { dish: null, index: -1, dishPoisoned: false };
    } else {
      chosen =
        foodPool.find(({ d }) => !d.ownerId) ??
        foodPool.find(({ d }) => d.ownerId && d.ownerId !== bot.id) ??
        pick(foodPool);
    }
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
  const rivalPool = available.filter(
    (d) => !isDrinkDish(d) && d.ownerId && d.ownerId !== bot.id
  );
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
  "KEEP YOUR HANDS OFF THE CENTER CARAFE.",
  "WE LEFT A RATION. DON'T WASTE IT.",
  "SAVE YOUR STRENGTH. GAS BLACKOUT HITS HARDER THAN HUNGER.",
  "STOP POUNDING THE PIPES. NOTHING LEFT TO SEND DOWN.",
] as const;

const CHATTER_CELL = [
  "SPLIT IT CLEAN. NO THERMAL ALARM.",
  "WATCH THE CAMERA TALLY. SOMEONE'S PEEPING THIS LEVEL.",
  "EAT YOUR OWN PLATE. DON'T BREAK THE CODE.",
  "KEEP YOUR DISTANCE UNTIL LOCKDOWN CLEARS.",
  "PROPOSE A PACT IF YOU WANT YOUR PLATE SAVED.",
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
  if (!cleaned) {
    throw new Error("ENTER YOUR NAME TO JOIN");
  }
  return cleaned;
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

/** Daily Pit Ledger flags, cleared at day start. */
function freshDayLedgerFields() {
  return {
    crimeToday: false,
    deedToday: false,
    caughtToday: false,
    stoleToday: false,
    accusedToday: false,
    freeActionsUsed: [] as FreeAction[],
    activity: null,
    look: null,
    vouchedFor: null,
    bonesOffered: false,
  };
}

/**
 * Banks one point per living inmate who scored, then clears the crime/deed
 * flags, so settling the same day twice changes nothing.
 */
function settleLedgerForRoom(room: LocalRoomData): void {
  for (const p of room.players) {
    if (!p.vouchedFor) continue;
    const target = room.players.find((q) => q.id === p.vouchedFor);
    if (target && p.alive) {
      p.trust = clamp(p.trust + vouchTrustDelta(target), 0, GAME_CONFIG.MAX_TRUST);
    }
    p.vouchedFor = null;
  }
  const settled = settleLedger(room.players);
  for (const p of settled.scorers) p.ledgerPoints += 1;
  for (const p of room.players) {
    p.crimeToday = false;
    p.deedToday = false;
  }
  room.ledgerOrder += settled.order;
  room.ledgerRavagers += settled.ravagers;
}

// ---------------------------------------------------------------------------
// Downtime V5 (specs/DOWNTIME_V5.md). Mirrors convex/downtime.ts.
// ---------------------------------------------------------------------------

function activeActivity(room: LocalRoomData, p: LocalPlayer, now: number) {
  return p.activity && !isInterrupted(p.activity.mark, room, p, now) ? p.activity : null;
}

function playerById(room: LocalRoomData, id: string): LocalPlayer {
  const found = room.players.find((p) => p.id === id);
  if (!found) throw new Error("NO SUCH INMATE");
  return found;
}

function liveBones(room: LocalRoomData, id: string, now: number): LocalBones | null {
  return liveWager(room, room.bones, id, (who) => room.players.find((p) => p.id === who), now);
}

function assertNotLooking(room: LocalRoomData, p: LocalPlayer, now: number): void {
  if (lookedFloor(room, p, now) !== null) throw new Error("LOOK BACK FIRST");
}

/** Waiting, able, and hands free. */
function assertFree(room: LocalRoomData, p: LocalPlayer, now: number): void {
  const blocked = downtimeBlocker(room, p, now);
  if (blocked) throw new Error(blocked);
  assertNotLooking(room, p, now);
  if (activeActivity(room, p, now)) throw new Error("FINISH WHAT YOU ARE DOING FIRST");
  if (liveBones(room, p.id, now)?.status === "PICKING") throw new Error("FINISH THE BONES THROW FIRST");
}

function assertBudget(p: LocalPlayer, action: FreeAction): void {
  const blocked = freeActionBlocker(p.freeActionsUsed, action);
  if (blocked) throw new Error(blocked);
}

function spend(p: LocalPlayer, action: FreeAction): void {
  p.freeActionsUsed = [...p.freeActionsUsed, action];
  if (action === "REST") p.restedToday = true;
}

function tell(room: LocalRoomData, to: LocalPlayer, text: string, now: number): void {
  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text,
    floor: to.floor,
    visibleOnlyTo: to.id,
    createdAt: now,
  });
}

function cellmateOf(room: LocalRoomData, p: LocalPlayer): LocalPlayer {
  const mate = room.players.find((q) => q.id !== p.id && q.alive && q.floor === p.floor);
  if (!mate) throw new Error("NO LIVING CELLMATE");
  return mate;
}

function startActivityCore(
  room: LocalRoomData,
  p: LocalPlayer,
  kind: RoomActivity,
  now: number
): string {
  assertFree(room, p, now);
  assertBudget(p, kind);
  const blocked = roomActivityBlocker(kind, p);
  if (blocked) throw new Error(blocked);
  const spot = ACTIVITY_SPOTS[kind];
  p.posX = spot.x;
  p.posY = spot.y;
  p.facing = spot.facing;
  p.lastAction = ACTIVITY_WORDS[kind].doing;
  p.activity = {
    id: nextId("act"),
    kind,
    endsAt: now + GAME_CONFIG.ACTIVITY_MS,
    mark: downtimeMark(room, p),
  };
  return p.activity.id;
}

function cancelActivityCore(p: LocalPlayer): void {
  if (!p.activity) return;
  p.activity = null;
  if (p.alive) p.lastAction = "WAITING";
}

/** A stale or repeated call does nothing. */
function finishActivityCore(
  room: LocalRoomData,
  p: LocalPlayer,
  activityId: string,
  now: number
): void {
  const act = p.activity;
  if (!act || act.id !== activityId) return;
  const spot = ACTIVITY_SPOTS[act.kind];
  if (
    isInterrupted(act.mark, room, p, now) ||
    Math.hypot(p.posX - spot.x, p.posY - spot.y) > GAME_CONFIG.ACTIVITY_REACH ||
    freeActionBlocker(p.freeActionsUsed, act.kind) ||
    roomActivityBlocker(act.kind, p)
  ) {
    cancelActivityCore(p);
    return;
  }
  const { changes, text } = roomActivityOutcome(
    act.kind,
    p,
    act.kind === "SEARCH" ? Math.random() : 0,
    stolenPlateCounts(room.tableDishes, p.floor)
  );
  Object.assign(p, changes);
  p.activity = null;
  p.lastAction = ACTIVITY_WORDS[act.kind].done;
  spend(p, act.kind);
  tell(room, p, text, now);
}

function lookCore(
  room: LocalRoomData,
  p: LocalPlayer,
  direction: LookDirection | null,
  now: number
): void {
  if (!direction) {
    p.look = null;
    return;
  }
  const blocked = downtimeBlocker(room, p, now);
  if (blocked) throw new Error(blocked);
  if (liveBones(room, p.id, now)?.status === "PICKING") throw new Error("FINISH THE BONES THROW FIRST");
  if (neighbourFloor(p.floor, direction, room.totalFloors) === null) {
    throw new Error("THERE IS NO LEVEL THERE");
  }
  cancelActivityCore(p);
  p.look = { direction, mark: downtimeMark(room, p) };
}

function patchUpCore(room: LocalRoomData, p: LocalPlayer, now: number): void {
  assertFree(room, p, now);
  assertBudget(p, "PATCH_UP");
  const mate = cellmateOf(room, p);
  if (mate.hp >= GAME_CONFIG.MAX_HP) throw new Error("YOUR CELLMATE IS NOT HURT");
  if (p.energy < GAME_CONFIG.PATCH_ENERGY_COST) throw new Error("TOO TIRED TO HELP");
  p.energy -= GAME_CONFIG.PATCH_ENERGY_COST;
  p.trust = clamp(p.trust + GAME_CONFIG.PATCH_TRUST_GAIN, 0, GAME_CONFIG.MAX_TRUST);
  p.lastAction = `PATCHED UP ${mate.nickname}`;
  mate.hp = Math.min(GAME_CONFIG.MAX_HP, mate.hp + GAME_CONFIG.PATCH_HP_GAIN);
  spend(p, "PATCH_UP");
  tell(room, mate, `${p.nickname} PATCHED YOU UP // +${GAME_CONFIG.PATCH_HP_GAIN} HP.`, now);
  tell(room, p, `YOU PATCHED UP ${mate.nickname} // +${GAME_CONFIG.PATCH_TRUST_GAIN} TRUST.`, now);
}

function shareFoodCore(room: LocalRoomData, p: LocalPlayer, now: number): void {
  assertFree(room, p, now);
  assertBudget(p, "SHARE_FOOD");
  const mate = cellmateOf(room, p);
  if (p.pocketRations <= 0) throw new Error("NO POCKET RATION TO SHARE");
  if (mate.hunger < GAME_CONFIG.SHARE_DEED_HUNGER) p.deedToday = true;
  p.pocketRations -= 1;
  mate.pocketRations += 1;
  p.trust = clamp(p.trust + GAME_CONFIG.SHARE_TRUST_GAIN, 0, GAME_CONFIG.MAX_TRUST);
  p.stats.rationsShared += 1;
  p.lastAction = `SHARED FOOD WITH ${mate.nickname}`;
  spend(p, "SHARE_FOOD");
  tell(room, mate, `${p.nickname} SHARED A POCKET RATION WITH YOU.`, now);
  tell(room, p, `YOU SHARED A RATION WITH ${mate.nickname} // +${GAME_CONFIG.SHARE_TRUST_GAIN} TRUST.`, now);
}

function vouchCore(
  room: LocalRoomData,
  p: LocalPlayer,
  target: LocalPlayer | undefined,
  now: number
): void {
  assertFree(room, p, now);
  assertBudget(p, "VOUCH");
  if (!target || !target.alive) throw new Error("NO SUCH INMATE");
  if (Math.abs(target.floor - p.floor) !== 1) {
    throw new Error("YOU CAN ONLY VOUCH FOR A NEIGHBOUR ABOVE OR BELOW");
  }
  if (target.repTier === "CLEAN") throw new Error("THEIR NAME IS ALREADY CLEAN");
  if (p.energy < GAME_CONFIG.VOUCH_ENERGY_COST) throw new Error("TOO TIRED TO VOUCH");
  p.energy -= GAME_CONFIG.VOUCH_ENERGY_COST;
  p.vouchedFor = target.id;
  p.lastAction = `VOUCHED FOR ${target.nickname}`;
  target.repTier = fadedReputation(target.repTier);
  spend(p, "VOUCH");
  tell(room, target, `${p.nickname} VOUCHED FOR YOU.`, now);
  tell(room, p, `YOU VOUCHED FOR ${target.nickname}. IF THEY ARE CAUGHT STEALING TODAY, IT COSTS YOU.`, now);
}

function offerBonesCore(room: LocalRoomData, p: LocalPlayer, now: number): string {
  assertFree(room, p, now);
  assertBudget(p, "BONES");
  const mate = cellmateOf(room, p);
  if (p.bonesOffered) throw new Error("ONE BONES OFFER A DAY");
  if (liveBones(room, p.id, now) || liveBones(room, mate.id, now)) {
    throw new Error("A WAGER IS ALREADY ON");
  }
  if (downtimeBlocker(room, mate, now)) throw new Error("YOUR CELLMATE CANNOT PLAY NOW");
  if (freeActionBlocker(mate.freeActionsUsed, "BONES")) throw new Error("YOUR CELLMATE IS DONE FOR TODAY");
  if (p.energy < GAME_CONFIG.BONES_STAKE || mate.energy < GAME_CONFIG.BONES_STAKE) {
    throw new Error(`BOTH NEED ${GAME_CONFIG.BONES_STAKE} ENERGY`);
  }
  const bones: LocalBones = {
    id: nextId("bones"),
    day: room.day,
    fromId: p.id,
    toId: mate.id,
    status: "OFFERED",
    endsAt: now + GAME_CONFIG.BONES_ANSWER_MS,
    fromPick: null,
    toPick: null,
    fromMark: downtimeMark(room, p),
    toMark: downtimeMark(room, mate),
  };
  p.bonesOffered = true;
  room.bones = [...room.bones.filter((b) => b.fromId !== p.id && b.toId !== p.id), bones];
  return bones.id;
}

/** Returns the wager id once it is on, so the pick timer can be armed. */
function respondBonesCore(
  room: LocalRoomData,
  p: LocalPlayer,
  accept: boolean,
  now: number
): string | null {
  const bones = liveBones(room, p.id, now);
  if (!bones || bones.status !== "OFFERED" || bones.toId !== p.id || now > bones.endsAt) {
    throw new Error("NO WAGER WAITING FOR YOU");
  }
  if (!accept) {
    room.bones = room.bones.filter((b) => b !== bones);
    tell(room, playerById(room, bones.fromId), `${p.nickname} PASSED ON THE BONES.`, now);
    return null;
  }
  assertFree(room, p, now);
  assertBudget(p, "BONES");
  const from = playerById(room, bones.fromId);
  assertBudget(from, "BONES");
  if (p.energy < GAME_CONFIG.BONES_STAKE || from.energy < GAME_CONFIG.BONES_STAKE) {
    throw new Error(`BOTH NEED ${GAME_CONFIG.BONES_STAKE} ENERGY`);
  }
  cancelActivityCore(from);
  from.look = null;
  bones.status = "PICKING";
  bones.endsAt = now + GAME_CONFIG.BONES_PICK_MS;
  return bones.id;
}

function settleBones(room: LocalRoomData, bones: LocalBones, now: number): void {
  const from = playerById(room, bones.fromId);
  const to = playerById(room, bones.toId);
  bones.status = "DONE";
  const winner = bonesWinner(bones.fromPick, bones.toPick);
  if (winner === null) return;
  if (from.energy < GAME_CONFIG.BONES_STAKE || to.energy < GAME_CONFIG.BONES_STAKE) return;
  if (winner === 0) {
    for (const p of [from, to]) {
      p.trust = clamp(p.trust + GAME_CONFIG.BONES_DRAW_TRUST, 0, GAME_CONFIG.MAX_TRUST);
    }
  } else {
    const [won, lost] = winner === 1 ? [from, to] : [to, from];
    won.energy = clamp(won.energy + GAME_CONFIG.BONES_STAKE, 0, GAME_CONFIG.MAX_ENERGY);
    lost.energy = clamp(lost.energy - GAME_CONFIG.BONES_STAKE, 0, GAME_CONFIG.MAX_ENERGY);
  }
  for (const [p, other] of [[from, to], [to, from]]) {
    spend(p, "BONES");
    p.lastAction = "THREW BONES";
    tell(
      room,
      p,
      winner === 0
        ? `BONES // DRAW WITH ${other.nickname}: +${GAME_CONFIG.BONES_DRAW_TRUST} TRUST.`
        : (winner === 1) === (p === from)
          ? `BONES // YOU BEAT ${other.nickname}: +${GAME_CONFIG.BONES_STAKE} ENR.`
          : `BONES // ${other.nickname} BEAT YOU: -${GAME_CONFIG.BONES_STAKE} ENR.`,
      now
    );
  }
}

function pickBonesCore(room: LocalRoomData, p: LocalPlayer, pickValue: BonesPick, now: number): void {
  const bones = liveBones(room, p.id, now);
  if (!bones || bones.status !== "PICKING" || now > bones.endsAt) {
    throw new Error("NO THROW TO MAKE");
  }
  const side = bones.fromId === p.id ? "fromPick" : "toPick";
  if (bones[side]) throw new Error("YOU ALREADY THREW");
  bones[side] = pickValue;
  if (bones.fromPick && bones.toPick) settleBones(room, bones, now);
}

/** Answer or pick window ran out. Does nothing if the wager has moved on. */
function expireBonesCore(
  room: LocalRoomData,
  bonesId: string,
  stage: "OFFERED" | "PICKING",
  now: number
): void {
  const bones = room.bones.find((b) => b.id === bonesId);
  if (!bones || bones.status !== stage) return;
  if (stage === "PICKING" && liveBones(room, bones.fromId, now) === bones) {
    settleBones(room, bones, now);
  } else {
    room.bones = room.bones.filter((b) => b !== bones);
  }
}

/** Bot seats answer and throw. */
function botBonesCore(room: LocalRoomData, bonesId: string, now: number): void {
  let bones = room.bones.find((b) => b.id === bonesId);
  if (!bones || bones.status === "DONE") return;
  const to = playerById(room, bones.toId);
  if (bones.status === "OFFERED" && to.isBot && liveBones(room, to.id, now) === bones) {
    const accept =
      to.energy >= 20 && !freeActionBlocker(to.freeActionsUsed, "BONES") && Math.random() < 0.6;
    if (accept) cancelActivityCore(to);
    if (accept) to.look = null;
    try {
      respondBonesCore(room, to, accept, now);
    } catch {
      return;
    }
  }
  bones = room.bones.find((b) => b.id === bonesId);
  for (const id of bones ? [bones.fromId, bones.toId] : []) {
    const p = playerById(room, id);
    if (bones!.status !== "PICKING" || !p.isBot) continue;
    try {
      pickBonesCore(room, p, pick(BONES_PICKS), now);
    } catch {
      // Already thrown or no longer playing
    }
  }
}

/** Bot seats use a quiet moment. Returns a wager to follow up, if one was offered. */
function botDowntimeCore(
  room: LocalRoomData,
  bot: LocalPlayer,
  now: number
): { activityId?: string; bonesId?: string } {
  if (downtimeBlocker(room, bot, now)) return {};
  if (activeActivity(room, bot, now) || liveBones(room, bot.id, now)) return {};
  bot.look = null;
  const seen = witnessedThieves(
    room.tableDishes,
    bot,
    room.events.filter((e) => e.day === room.day && e.visibleOnlyTo === bot.id).map((e) => e.text)
  );
  const mate = room.players.find((p) => p.id !== bot.id && p.alive && p.floor === bot.floor);
  const choice = chooseBotDowntime({
    alignment: bot.alignment,
    self: bot,
    used: bot.freeActionsUsed,
    floor: bot.floor,
    totalFloors: room.totalFloors,
    cellmate: mate ? { hp: mate.hp, hunger: mate.hunger, energy: mate.energy, used: mate.freeActionsUsed } : null,
    neighbours: room.players
      .filter((p) => p.alive && Math.abs(p.floor - bot.floor) === 1)
      .map((p) => ({ id: p.id, repTier: p.repTier, seenStealing: seen.has(p.nickname) })),
  });
  if (!choice) return {};
  try {
    switch (choice.type) {
      case "ACTIVITY":
        return { activityId: startActivityCore(room, bot, choice.kind, now) };
      case "PATCH_UP":
        patchUpCore(room, bot, now);
        break;
      case "SHARE_FOOD":
        shareFoodCore(room, bot, now);
        break;
      case "BONES":
        return { bonesId: offerBonesCore(room, bot, now) };
      case "VOUCH":
        vouchCore(room, bot, room.players.find((p) => p.id === choice.targetId), now);
        break;
      case "LOOK":
        lookCore(room, bot, choice.direction, now);
        break;
    }
  } catch {
    // The moment passed
  }
  return {};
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
    // Additive V3 defaults
    alignment: "ORDER",
    subRole: "HONEST_HAND",
    energy: GAME_CONFIG.START_ENERGY,
    trust: GAME_CONFIG.START_TRUST,
    repTier: "CLEAN",
    hostileActs: 0,
    unprovokedStrikes: 0,
    restedToday: false,
    grudgeTargetIds: [],
    stolenFromCount: 0,
    frameUsed: false,
    warrantUsedToday: false,
    ...freshDayLedgerFields(),
    ledgerPoints: 0,
    accuseChargesLeft: GAME_CONFIG.ACCUSE_CHARGES,
    shortedToday: false,
    timesShorted: 0,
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
  const result: LocalManifestEntry[] = [];
  for (let idx = 0; idx < dishes.length; idx++) {
    const d = dishes[idx];
    if (isDrinkDish(d)) continue;
    const owner = d.ownerId ? byId.get(d.ownerId) : undefined;
    const isGhost = !d.eaten && !d.ownerId;
    result.push({
      slot: idx,
      plateId: owner?.chosenPlate ?? CHOSEN_PLATES[idx % CHOSEN_PLATES.length].id,
      ownerId: d.ownerId,
      ownerLabel: d.ownerLabel ?? "PIT RATION",
      status: d.eaten ? "TAKEN" : isGhost ? "GHOST" : "ON_SLAB",
      takenOnFloor: d.eatenFloor,
    });
  }
  return result;
}

function syncManifestForDish(
  room: LocalRoomData,
  dishIndex: number,
  floor: number
): void {
  room.manifest = room.manifest.map((m) =>
    m.slot === dishIndex
      ? { ...m, status: "TAKEN", takenOnFloor: floor }
      : m
  );
}

function buildDailyDishesAndManifest(
  day: number,
  alive: LocalPlayer[]
): {
  tableDishes: LocalTableDish[];
  manifest: LocalManifestEntry[];
  rationsTotal: number;
} {
  const ordered = buildOrderedDishOwners(alive.filter((p) => !p.shortedToday));
  const owners: TableDishOwner<string>[] = ordered.map((p, i) => ({
    id: p.id,
    label: p.nickname,
    dishKind: resolveLocalDishKind(p, i),
  }));
  const drinkCount = Math.min(4, Math.max(3, Math.floor(alive.length / 2)));
  const generated = generateCircularBanquet(day, owners, drinkCount);
  const tableDishes: LocalTableDish[] = generated.map((d) => ({
    ...d,
    poisonedByPlayerId: null,
  }));
  const manifest = deriveManifestFromDishes(tableDishes, alive);
  return { tableDishes, manifest, rationsTotal: tableDishes.length };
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
    !d.eaten && !isDrinkDish(d) && d.ownerId === victim.id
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

function seedAlignmentsAndRoles(
  players: LocalPlayer[],
  smugglerEnabled: boolean
): void {
  const shuffled = shuffleInPlace([...players]);
  const n = shuffled.length;
  if (n === 0) return;

  const orderCount = Math.ceil(n / 2);
  const orderGroup = shuffled.slice(0, orderCount);
  const ravagerGroup = shuffled.slice(orderCount);

  orderGroup.forEach((p, idx) => {
    p.alignment = "ORDER";
    if (n >= 6 && idx === 0) {
      p.subRole = "WITNESS";
      p.role = "KEEPER";
    } else if (n >= 8 && idx === 1) {
      p.subRole = "ENFORCER";
      p.role = "INMATE";
    } else {
      p.subRole = "HONEST_HAND";
      p.role = "INMATE";
    }
  });

  ravagerGroup.forEach((p, idx) => {
    p.alignment = "RAVAGERS";
    if (n >= 6 && idx === 0) {
      p.subRole = "GLUTTON";
      p.role = "GLUTTON";
    } else if (n >= 8 && idx === 1) {
      p.subRole = "SABOTEUR";
      p.role = "INMATE";
    } else {
      p.subRole = "SCAVENGER";
      p.role = "INMATE";
    }
  });

  if (smugglerEnabled && n >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS) {
    const candidate =
      shuffled.find(
        (p) => p.subRole === "HONEST_HAND" || p.subRole === "SCAVENGER"
      ) ?? shuffled[shuffled.length - 1];
    candidate.subRole = "SMUGGLER";
    candidate.role = "SMUGGLER";
  }
}

function applyDishTheftSideEffects(
  room: LocalRoomData,
  thief: LocalPlayer,
  rivalOwnerId: string,
  dishLabel: string,
  now: number,
  verb: "VANISHED" | "PULLED"
): void {
  const floorOccupants = room.players.filter(
    (p) => p.alive && p.floor === thief.floor
  );
  const isSoloTheft = floorOccupants.length === 1;
  const watchers = room.cctvPeeks.filter(
    (pk) => pk.targetFloor === thief.floor && pk.expiresAt > now
  );
  const caughtOnCctv = watchers.length > 0;
  const thiefFlagged = isSoloTheft || caughtOnCctv;

  for (const viewer of room.players) {
    if (viewer.id !== thief.id && lookedFloor(room, viewer, now) === thief.floor) {
      pushEvent(room, {
        day: room.day,
        type: "ALARM",
        text: eyewitnessText(thief.nickname, dishLabel, formatFloorCode(thief.floor)),
        floor: thief.floor,
        visibleOnlyTo: viewer.id,
        createdAt: now + 2,
      });
    }
  }

  thief.stoleToday = true;
  thief.crimeToday = true;
  if (thiefFlagged) thief.caughtToday = true;
  for (const pk of watchers) {
    const viewer = room.players.find((p) => p.id === pk.viewerId);
    if (viewer) viewer.deedToday = true;
  }

  pushEvent(room, {
    day: room.day,
    type: "ALARM",
    text: `THEFT RECEIPT // YOUR ${dishLabel} ${verb} ON ${formatFloorCode(thief.floor)}.`,
    floor: thief.floor,
    visibleOnlyTo: rivalOwnerId,
    createdAt: now + 1,
  });

  const victim = room.players.find((p) => p.id === rivalOwnerId);
  if (victim) {
    victim.grudgeTargetIds = appendUnique(victim.grudgeTargetIds, thief.id);
    victim.stolenFromCount += 1;
    if (victim.alive && victim.hunger === 0 && victim.stolenFromCount >= 2) {
      victim.energy = clamp(
        victim.energy + GAME_CONFIG.GRUDGE_FURY_ENERGY,
        0,
        GAME_CONFIG.MAX_ENERGY
      );
      pushEvent(room, {
        day: room.day,
        type: "ALARM",
        text: `GRUDGE FURY // REPEATED THEFT AT 0 HGR GRANTED +${GAME_CONFIG.GRUDGE_FURY_ENERGY} ENR.`,
        floor: victim.floor,
        visibleOnlyTo: victim.id,
        createdAt: now + 2,
      });
    }
  }

  if (thiefFlagged) {
    thief.repTier = "FLAGGED";
    if (caughtOnCctv) {
      for (const pk of watchers) {
        pushEvent(room, {
          day: room.day,
          type: "ALARM",
          text: `CCTV PROOF // ${thief.nickname} STOLE ${dishLabel} ON ${formatFloorCode(thief.floor)} — FLAGGED.`,
          floor: thief.floor,
          visibleOnlyTo: pk.viewerId,
          createdAt: now + 2,
        });
      }
    }
  } else {
    for (const occ of floorOccupants) {
      if (occ.repTier === "CLEAN") {
        occ.repTier = "SUSPECT";
      }
    }
  }
}

function flagThievesCaughtOnCctv(
  room: LocalRoomData,
  targetFloor: number,
  viewerId: string,
  now: number
): number {
  const floorOccupants = room.players.filter(
    (p) => p.alive && p.floor === targetFloor
  );
  let stolenCount = 0;
  for (const d of room.tableDishes) {
    if (!d.eaten || isDrinkDish(d) || !d.ownerId) continue;
    if (d.eatenFloor !== targetFloor || !d.eatenBy) continue;
    const thief = floorOccupants.find(
      (p) => p.nickname === d.eatenBy && p.id !== d.ownerId
    );
    if (!thief) continue;
    stolenCount += 1;
    // Camera proof: the thief's day is void, the watcher has done a deed
    thief.caughtToday = true;
    const viewer = room.players.find((p) => p.id === viewerId);
    if (viewer) viewer.deedToday = true;
    if (thief.repTier !== "FLAGGED") {
      thief.repTier = "FLAGGED";
      pushEvent(room, {
        day: room.day,
        type: "ALARM",
        text: `CCTV PROOF // ${thief.nickname} CAUGHT STEALING ${d.label} ON ${formatFloorCode(targetFloor)} — FLAGGED.`,
        floor: targetFloor,
        visibleOnlyTo: viewerId,
        createdAt: now + 1,
      });
    }
  }
  return stolenCount;
}

function assignFloorsInPlace(
  room: LocalRoomData,
  options: { isDay1: boolean; prevTotalFloors: number }
): number {
  const alive = room.players.filter((p) => p.alive);
  const dead = room.players.filter((p) => !p.alive);
  const totalFloors = calcTotalFloors(alive.length);
  const hasSolo = alive.length % 2 === 1;
  const upperHalfMax = Math.max(1, Math.ceil(totalFloors / 2));
  const lowerHalfMin = Math.max(1, upperHalfMax + (totalFloors >= 4 ? 1 : 0));

  let bestAssignment: { floor: number; slotIndex: number; player: LocalPlayer }[] =
    [];
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < 200; attempt++) {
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
          (a.player.subRole === "SMUGGLER" || a.player.subRole === "GLUTTON")
        ) {
          penalty += 500;
        }
        if (totalFloors >= 3) {
          if (
            a.player.subRole === "SMUGGLER" &&
            (a.floor === 1 || a.floor === totalFloors)
          ) {
            penalty += 200;
          }
          if (a.player.subRole === "GLUTTON" && a.floor === totalFloors) {
            penalty += 200;
          }
          if (
            a.player.subRole === "WITNESS" &&
            (a.floor === 1 || a.floor === totalFloors)
          ) {
            penalty += 150;
          }
        } else if (totalFloors >= 2) {
          if (a.player.subRole === "SMUGGLER" && a.floor === 1) penalty += 100;
          if (a.player.subRole === "GLUTTON" && a.floor === totalFloors) {
            penalty += 100;
          }
        }
      }
      if (totalFloors >= 3) {
        for (const occupants of byFloor.values()) {
          if (
            occupants.some((p) => p.subRole === "GLUTTON") &&
            occupants.some((p) => p.subRole === "WITNESS")
          ) {
            penalty += 250;
          }
        }
      }
    } else {
      for (const a of assigned) {
        const prevFloor = a.player.floor;
        if (totalFloors >= 3) {
          // Hard guardrail: outweighs any sum of soft biases below
          if (prevFloor === 1 && a.floor === 1) penalty += 100_000;
          if (prevFloor === options.prevTotalFloors && a.floor === totalFloors) {
            penalty += 100_000;
          }
        }
        if (
          (a.player.weightPenalty || a.player.repTier === "FLAGGED") &&
          a.floor < lowerHalfMin
        ) {
          penalty += 40;
        }
        if (a.player.trust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD && a.floor > upperHalfMax) {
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
  const aliveOrder = alivePlayers.filter((p) => p.alignment === "ORDER").length;
  const aliveRavagers = alivePlayers.filter((p) => p.alignment === "RAVAGERS").length;
  const { ledgerOrder, ledgerRavagers } = room;
  const winnerTags: string[] = [];
  let finalWinnerType: WinnerType = winnerType;

  if (winnerType === "SURVIVORS") {
    if (alivePlayers.length === 0) {
      finalWinnerType = "ALL_DEAD";
    } else {
      finalWinnerType = ledgerWinner({
        orderPoints: ledgerOrder,
        ravagerPoints: ledgerRavagers,
        aliveRavagers,
      });
    }
  }

  if (finalWinnerType === "ORDER_WIN" || finalWinnerType === "RAVAGERS_WIN") {
    winnerTags.push(finalWinnerType);
  }

  const outcomes = new Map<string, ComputedDossier>();
  for (const p of players) {
    const st = p.stats;
    const ledgerPoints = p.ledgerPoints;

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
        if (p.subRole === "GLUTTON" && p.gluttonQuota >= GAME_CONFIG.GLUTTON_QUOTA) {
          bonus = 500;
          winnerTags.push("GLUTTON_FED");
          statusLabel = "LAST ALIVE // GLUTTON FED";
        } else {
          bonus = 400;
          statusLabel = "LAST ALIVE";
        }
      }
    } else if (finalWinnerType === "ORDER_WIN") {
      if (p.alignment === "ORDER") {
        if (p.unprovokedStrikes > 0) {
          statusLabel = p.alive ? "ORDER // UNPROVOKED" : "ELIMINATED";
        } else if (ledgerPoints < GAME_CONFIG.LEDGER_ORDER_PAYOUT_DAYS) {
          statusLabel = p.alive ? "NO DEED DONE" : "ELIMINATED";
        } else {
          bonus = p.alive ? 350 : 200;
          isWinner = true;
          statusLabel = p.alive ? "ORDER KEPT" : "FALLEN ORDER";
        }
      } else {
        bonus = 40 * ledgerPoints;
        statusLabel = p.alive ? "CONTAINED" : "ELIMINATED";
      }
    } else if (finalWinnerType === "RAVAGERS_WIN") {
      if (p.alignment === "RAVAGERS") {
        if (ledgerPoints >= GAME_CONFIG.LEDGER_RAVAGER_PAYOUT_DAYS) {
          bonus = p.alive ? 450 : 250;
          isWinner = true;
          statusLabel = p.alive ? "RAVAGER VICTORY" : "FALLEN RAVAGER";
        } else {
          bonus = 50 * ledgerPoints;
          statusLabel = p.alive ? "TOO FEW CLEAN CRIMES" : "ELIMINATED";
        }
      } else {
        statusLabel = p.alive ? "OVERRUN" : "ELIMINATED";
      }
    } else if (finalWinnerType === "GLUTTON_DOMINANT") {
      if (p.alive && p.role === "GLUTTON" && p.gluttonQuota >= GAME_CONFIG.GLUTTON_QUOTA) {
        bonus = 450;
        isWinner = true;
        statusLabel = "GLUTTON DOMINANT";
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
      (p.alignment === "RAVAGERS" ? 0 : st.hoardsTriggered * 25);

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
  } else if (finalWinnerType === "RAVAGERS_WIN") {
    summary = `THE RAVAGERS OUTPLAYED THE ORDER. LEDGER: RAVAGERS ${ledgerRavagers}, ORDER ${ledgerOrder} (${formatDayCode(room.day)}).`;
  } else if (aliveRavagers === 0) {
    summary = `THE ORDER HOLDS THE PIT. NO RAVAGER SURVIVED (${formatDayCode(room.day)}).`;
  } else {
    summary = `THE ORDER HOLDS THE PIT. LEDGER: ORDER ${ledgerOrder}, RAVAGERS ${ledgerRavagers} (${formatDayCode(room.day)}).`;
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
  // Bank the last day before the winner is judged
  settleLedgerForRoom(room);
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
  const aliveOrder = alive.filter((p) => p.alignment === "ORDER").length;
  const aliveRavagers = alive.filter((p) => p.alignment === "RAVAGERS").length;
  if (room.day >= 3 && aliveOrder === 0 && aliveRavagers > 0) {
    finalizeMatch(room, "RAVAGERS_WIN", now, overrideToken);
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
  now: number,
  isLegalJustice = false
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
      } else if (attacker.item !== "CROWBAR" && attacker.itemChargesLeft <= 0) {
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
  if (!isLegalJustice) {
    attacker.panic = clamp(
      attacker.panic + GAME_CONFIG.KILL_PANIC_SHOCK,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    attacker.bloodStained = true;
    attacker.repTier = "FLAGGED";
    attacker.weightPenalty = true;
  }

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
    text: isLegalJustice
      ? `WARRANT EXECUTED // LOOTED ${lootedRations} POCKET RATION(S)${lootNote}.`
      : `RECEIPT // HANDS BLOOD-STAINED (ELIMINATION). LOOTED ${lootedRations} POCKET RATION(S)${lootNote}. +${GAME_CONFIG.KILL_PANIC_SHOCK} PANIC.`,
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
  player.deedToday = true;
  player.panic = clamp(
    player.panic - GAME_CONFIG.PASS_RATION_PANIC_RELIEF,
    0,
    GAME_CONFIG.MAX_PANIC
  );
  player.trust = clamp(
    player.trust + GAME_CONFIG.TRUST_PASS_DOWN,
    0,
    GAME_CONFIG.MAX_TRUST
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

  const text: string = ping;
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

function executeProposePactCore(
  room: LocalRoomData,
  player: LocalPlayer,
  target: LocalPlayer,
  kind: PactKind,
  now: number
): LocalPact {
  if (
    room.phase !== "PRE_DROP" &&
    room.phase !== "DROP" &&
    room.phase !== "LOCKDOWN"
  ) {
    throw new Error("PACTS ONLY AVAILABLE DURING ACTIVE PLAY");
  }
  if (!player.alive) throw new Error("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (!target.alive || target.id === player.id) {
    throw new Error("INVALID PACT TARGET");
  }
  if (Math.abs(target.floor - player.floor) !== 1) {
    throw new Error("PACTS CAN ONLY BE PROPOSED TO ADJACENT LEVELS (ABOVE/BELOW)");
  }
  if (room.activePacts.some((p) => p.day === room.day && p.fromId === player.id)) {
    throw new Error("ALREADY PROPOSED A PACT TODAY (1×/DAY)");
  }
  if (player.energy < GAME_CONFIG.ENERGY_COST_PACT) {
    throw new Error(`NEED ${GAME_CONFIG.ENERGY_COST_PACT} ENERGY TO PROPOSE PACT`);
  }

  const pact: LocalPact = {
    id: nextId("pact"),
    day: room.day,
    kind,
    status: "PENDING",
    fromId: player.id,
    fromName: player.nickname,
    fromFloor: player.floor,
    toId: target.id,
    toName: target.nickname,
    toFloor: target.floor,
  };
  player.energy = clamp(
    player.energy - GAME_CONFIG.ENERGY_COST_PACT,
    0,
    GAME_CONFIG.MAX_ENERGY
  );
  player.lastAction = `PACT -> ${formatFloorCode(target.floor)}`;
  room.activePacts.push(pact);

  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text: `PACT PROPOSED // ${player.nickname} (${formatFloorCode(player.floor)}) -> ${target.nickname} (${formatFloorCode(target.floor)}): ${kind.replace(/_/g, " ")}.`,
    floor: target.floor,
    visibleOnlyTo: target.id,
    createdAt: now,
  });
  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text: `PACT SENT // AWAITING ${target.nickname} (${formatFloorCode(target.floor)}) — ${kind.replace(/_/g, " ")}.`,
    floor: player.floor,
    visibleOnlyTo: player.id,
    createdAt: now,
  });
  return pact;
}

function executeRespondPactCore(
  room: LocalRoomData,
  player: LocalPlayer,
  pactId: string,
  accept: boolean,
  now: number
): void {
  if (
    room.phase !== "PRE_DROP" &&
    room.phase !== "DROP" &&
    room.phase !== "LOCKDOWN"
  ) {
    throw new Error("PACTS ONLY AVAILABLE DURING ACTIVE PLAY");
  }
  if (!player.alive) throw new Error("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  const targetPact = room.activePacts.find(
    (p) => p.id === pactId && p.status === "PENDING"
  );
  if (!targetPact) throw new Error("PENDING PACT NOT FOUND");
  if (targetPact.toId !== player.id) {
    throw new Error("ONLY THE RECIPIENT CAN RESPOND TO THIS PACT");
  }

  if (accept) {
    targetPact.status = "ACTIVE";
    pushEvent(room, {
      day: room.day,
      type: "SYSTEM",
      text: `PACT SIGNED // ${player.nickname} ACCEPTED ${targetPact.fromName}'S ${targetPact.kind.replace(/_/g, " ")}.`,
      floor: player.floor,
      visibleOnlyTo: targetPact.fromId,
      createdAt: now,
    });
    pushEvent(room, {
      day: room.day,
      type: "SYSTEM",
      text: `PACT SIGNED // ${targetPact.fromName} <-> ${player.nickname} (${targetPact.kind.replace(/_/g, " ")}).`,
      floor: player.floor,
      visibleOnlyTo: player.id,
      createdAt: now,
    });
  } else {
    room.activePacts = room.activePacts.filter((p) => p.id !== pactId);
    pushEvent(room, {
      day: room.day,
      type: "SYSTEM",
      text: `PACT DECLINED // ${player.nickname} REFUSED ${targetPact.kind.replace(/_/g, " ")}.`,
      floor: targetPact.fromFloor,
      visibleOnlyTo: targetPact.fromId,
      createdAt: now,
    });
  }
}

function executeFrameDishesCore(
  room: LocalRoomData,
  player: LocalPlayer,
  dishIdA: string,
  dishIdB: string,
  now: number
): void {
  if (player.subRole !== "SABOTEUR") {
    throw new Error("ONLY THE SABOTEUR CAN USE PLATE FRAME");
  }
  if (player.frameUsed) {
    throw new Error("PLATE FRAME ALREADY USED THIS MATCH (1×/MATCH)");
  }
  assertSlabActionAllowed(room, player, now);
  if (dishIdA === dishIdB) {
    throw new Error("SELECT TWO DISTINCT DISHES TO SWAP");
  }
  if (player.energy < GAME_CONFIG.ENERGY_COST_LACE) {
    throw new Error(`NEED ${GAME_CONFIG.ENERGY_COST_LACE} ENERGY TO FRAME DISHES`);
  }

  const idxA = room.tableDishes.findIndex(
    (d) => d.id === dishIdA && !d.eaten && !isDrinkDish(d)
  );
  const idxB = room.tableDishes.findIndex(
    (d) => d.id === dishIdB && !d.eaten && !isDrinkDish(d)
  );
  if (idxA === -1 || idxB === -1) {
    throw new Error("BOTH TARGETS MUST BE UNEATEN FOOD PLATES");
  }

  const dishA = room.tableDishes[idxA];
  const dishB = room.tableDishes[idxB];
  const tmpOwnerId = dishA.ownerId;
  const tmpOwnerLabel = dishA.ownerLabel;
  dishA.ownerId = dishB.ownerId;
  dishA.ownerLabel = dishB.ownerLabel;
  dishB.ownerId = tmpOwnerId;
  dishB.ownerLabel = tmpOwnerLabel;

  room.manifest = room.manifest.map((m) => {
    if (m.slot === idxA) {
      return { ...m, ownerId: dishA.ownerId, ownerLabel: dishA.ownerLabel ?? m.ownerLabel };
    }
    if (m.slot === idxB) {
      return { ...m, ownerId: dishB.ownerId, ownerLabel: dishB.ownerLabel ?? m.ownerLabel };
    }
    return m;
  });

  player.energy = clamp(player.energy - GAME_CONFIG.ENERGY_COST_LACE, 0, GAME_CONFIG.MAX_ENERGY);
  player.frameUsed = true;
  player.hostileActs += 1;
  player.crimeToday = true;
  player.codeBroken = true;
  player.pose = "EAT";
  player.poseUntil = now + 700;
  player.lastAction = "TENDED PLATES";

  pushEvent(room, {
    day: room.day,
    type: "SYSTEM",
    text: `PLATE FRAME // SWAPPED LABELS: ${dishA.label} <-> ${dishB.label} (-${GAME_CONFIG.ENERGY_COST_LACE} ENR).`,
    floor: player.floor,
    visibleOnlyTo: player.id,
    createdAt: now,
  });
}

function executeIssueWarrantCore(
  room: LocalRoomData,
  player: LocalPlayer,
  now: number
): boolean {
  if (player.subRole !== "ENFORCER") {
    throw new Error("ONLY THE ENFORCER CAN ISSUE A JUSTICE WARRANT");
  }
  if (player.warrantUsedToday) {
    throw new Error("JUSTICE WARRANT ALREADY USED TODAY (1×/DAY)");
  }
  if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
    throw new Error("WARRANT ONLY AVAILABLE DURING DROP OR LOCKDOWN");
  }
  if (!player.alive) throw new Error("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  const cellmate = room.players.find(
    (p) => p.id !== player.id && p.alive && p.floor === player.floor
  );
  if (!cellmate) throw new Error("NO LIVING CELLMATE ON YOUR LEVEL");
  if (cellmate.repTier !== "FLAGGED") {
    throw new Error("WARRANT REQUIRES A PUBLICLY FLAGGED SUSPECT");
  }

  const newHp = strikeHp(cellmate.hp, GAME_CONFIG.CROWBAR_DAMAGE, room.day);
  const melee = pickLocalMeleeSpot(cellmate);
  addBloodyFloor(room, player.floor);
  player.warrantUsedToday = true;
  player.deedToday = true;
  player.stats.damageDealt += GAME_CONFIG.CROWBAR_DAMAGE;
  player.lastAction = "JUSTICE WARRANT";
  player.posX = melee.x;
  player.posY = melee.y;
  player.facing = melee.facing;
  player.pose = "STRIKE";
  player.poseUntil = now + 900;

  pushEvent(room, {
    day: room.day,
    type: "VIOLENCE",
    text: `JUSTICE WARRANT ON ${formatFloorCode(player.floor)} — ${player.nickname} STRUCK FLAGGED SUSPECT ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP, LEGAL).`,
    floor: player.floor,
    createdAt: now,
  });

  if (newHp <= 0) {
    handleKillAndLoot(
      room,
      player,
      cellmate,
      `JUSTICE WARRANT (${player.nickname})`,
      now + 1,
      true
    );
    return maybeFinalizeOnAliveCount(room, now + 2);
  }
  cellmate.hp = newHp;
  cellmate.attackedByIdsToday = appendUnique(
    cellmate.attackedByIdsToday,
    player.id
  );
  cellmate.lastAction = `WARRANTED (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
  return false;
}

/** Accuse an inmate of taking a plate today. */
function executeAccuseCore(
  room: LocalRoomData,
  accuser: LocalPlayer,
  target: LocalPlayer | undefined,
  now: number
): boolean {
  if (room.phase !== "LOCKDOWN") {
    throw new Error("YOU CAN ONLY ACCUSE DURING LOCKDOWN");
  }
  if (!accuser.alive) throw new Error("THE DEAD CANNOT ACCUSE");
  if (!target) throw new Error("NO SUCH INMATE");
  if (target.id === accuser.id) throw new Error("YOU CANNOT ACCUSE YOURSELF");
  if (!target.alive) throw new Error("THAT INMATE IS DEAD");
  if (now < accuser.restrainedUntil) throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  if (accuser.accusedToday) throw new Error("ONE ACCUSATION PER DAY");
  if (accuser.accuseChargesLeft <= 0) throw new Error("NO ACCUSATIONS LEFT");

  const { right, accuserTrustDelta } = accusationOutcome(target.stoleToday);
  accuser.accusedToday = true;
  accuser.accuseChargesLeft -= 1;
  accuser.trust = clamp(accuser.trust + accuserTrustDelta, 0, GAME_CONFIG.MAX_TRUST);
  if (right) {
    accuser.deedToday = true;
    target.repTier = "FLAGGED";
    target.caughtToday = true;
  } else if (accuser.repTier === "CLEAN") {
    accuser.repTier = "SUSPECT";
  }
  pushEvent(room, {
    day: room.day,
    type: "ALARM",
    text: accusationText(accuser.nickname, target.nickname, right),
    createdAt: now,
  });
  return right;
}

function evaluateActivePactsAtPurge(room: LocalRoomData, now: number): void {
  if (room.activePacts.length === 0) return;
  const byId = new Map<string, LocalPlayer>();
  for (const p of room.players) byId.set(p.id, p);

  const nextPacts: LocalPact[] = [];
  for (const pact of room.activePacts) {
    if (pact.day !== room.day || pact.status !== "ACTIVE") {
      if (pact.status === "HONORED" || pact.status === "BROKEN") {
        nextPacts.push(pact);
      }
      continue;
    }

    const fromP = byId.get(pact.fromId);
    const toP = byId.get(pact.toId);
    if (!fromP || !toP) {
      nextPacts.push(pact);
      continue;
    }

    let honored = true;
    if (pact.kind === "SAVE_MY_PLATE") {
      const stolenOnTargetFloor = room.tableDishes.some(
        (d) =>
          !isDrinkDish(d) &&
          d.ownerId === pact.fromId &&
          d.eaten &&
          d.eatenFloor === pact.toFloor
      );
      honored = !stolenOnTargetFloor;
    } else if (pact.kind === "SEND_DRINK") {
      honored = room.events.some(
        (ev) =>
          ev.day === room.day &&
          (ev.text.startsWith(`RATION PASSED // ${toP.nickname} `) ||
            ev.text.startsWith(`THERMAL DUMP // ${toP.nickname} `) ||
            ev.text.startsWith(`THERMAL AUTO-DUMP // ${toP.nickname} `))
      );
    } else if (pact.kind === "HOLD_THIEF") {
      const targetStolePlate = room.tableDishes.some(
        (d) =>
          !isDrinkDish(d) &&
          d.eaten &&
          d.eatenBy === toP.nickname &&
          d.ownerId &&
          d.ownerId !== toP.id
      );
      honored = !targetStolePlate;
    }

    if (honored) {
      nextPacts.push({ ...pact, status: "HONORED" });
      for (const participant of [fromP, toP]) {
        if (!participant.alive) continue;
        const trustBonus =
          GAME_CONFIG.TRUST_HONOR_PACT +
          (participant.subRole === "HONEST_HAND" ? 4 : 0);
        participant.trust = clamp(
          participant.trust + trustBonus,
          0,
          GAME_CONFIG.MAX_TRUST
        );
        // Only the one who kept their word did a deed; asking costs nothing
        if (participant.id === toP.id) participant.deedToday = true;
        participant.energy = clamp(
          participant.energy + 10,
          0,
          GAME_CONFIG.MAX_ENERGY
        );
      }
      for (const participantId of [pact.fromId, pact.toId]) {
        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `PACT HONORED // ${fromP.nickname} <-> ${toP.nickname} (${pact.kind.replace(/_/g, " ")}): +${GAME_CONFIG.TRUST_HONOR_PACT} TRUST, +10 ENR.`,
          visibleOnlyTo: participantId,
          createdAt: now,
        });
      }
    } else {
      nextPacts.push({ ...pact, status: "BROKEN" });
      toP.caughtToday = true;
      toP.trust = clamp(
        toP.trust - GAME_CONFIG.TRUST_BREAK_PACT,
        0,
        GAME_CONFIG.MAX_TRUST
      );
      toP.repTier = "FLAGGED";
      toP.hostileActs += 1;
      fromP.grudgeTargetIds = appendUnique(fromP.grudgeTargetIds, toP.id);
      pushEvent(room, {
        day: room.day,
        type: "ALARM",
        text: `PACT BROKEN // ${toP.nickname} BETRAYED ${fromP.nickname} (${pact.kind.replace(/_/g, " ")}) — PUBLICLY FLAGGED.`,
        floor: toP.floor,
        createdAt: now,
      });
    }
  }
  room.activePacts = nextPacts;
}

function processBotPacts(
  room: LocalRoomData,
  bots: LocalPlayer[],
  now: number,
  maxProposals = 2
): void {
  const pendingForBots = room.activePacts.filter(
    (p) => p.day === room.day && p.status === "PENDING"
  );
  for (const pact of pendingForBots) {
    const targetBot = bots.find((b) => b.id === pact.toId && b.alive);
    if (!targetBot) continue;
    // A broken promise voids a RAVAGER's day, so they rarely give one
    const acceptChance = targetBot.alignment === "ORDER" ? 0.78 : 0.3;
    try {
      executeRespondPactCore(room, targetBot, pact.id, Math.random() < acceptChance, now);
    } catch {
      // Ignore stale
    }
  }

  let proposed = 0;
  for (const bot of bots) {
    if (proposed >= maxProposals) break;
    if (!bot.alive || bot.floor <= 0 || now < bot.restrainedUntil) continue;
    if (bot.energy < 25) continue;
    if (room.activePacts.some((p) => p.day === room.day && p.fromId === bot.id)) continue;
    if (Math.random() > 0.3) continue;

    const adj = room.players.filter(
      (p) => p.alive && p.id !== bot.id && Math.abs(p.floor - bot.floor) === 1
    );
    if (adj.length === 0) continue;
    const target = pick(adj);
    const kind: PactKind =
      bot.floor > target.floor
        ? Math.random() < 0.65
          ? "SAVE_MY_PLATE"
          : "SEND_DRINK"
        : Math.random() < 0.65
        ? "HOLD_THIEF"
        : "SAVE_MY_PLATE";
    try {
      executeProposePactCore(room, bot, target, kind, now + proposed);
      proposed += 1;
    } catch {
      // Ignore edge case
    }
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
      // Lowering food by choice is a deed; a timed-out dump is not
      if (!isAutoTimeout) player.deedToday = true;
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
      player.subRole === "GLUTTON" || player.role === "GLUTTON"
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
    player.repTier = "FLAGGED";
    player.hostileActs += 1;
    player.crimeToday = true;
    if (player.subRole === "GLUTTON" || player.role === "GLUTTON") {
      player.gluttonQuota += 1;
    }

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
      text: `THERMAL OVERRIDE // YOU SEALED AN EXTRA PLATE (-${hpLoss} HP, +${GAME_CONFIG.THERMAL_SEAL_PANIC} PANIC, ${scar}, FLAGGED).`,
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

  const cellmateDoc =
    selfDoc.floor > 0
      ? sortedPlayers.find(
          (p) => p.id !== selfDoc.id && p.alive && p.floor === selfDoc.floor
        ) ?? null
      : null;
  const selfAttackGate = cellmateDoc
    ? evaluateAttackGate(
        room,
        selfDoc,
        cellmateDoc,
        GAME_CONFIG.ENERGY_COST_SHOVE,
        {
          isWarrant:
            selfDoc.subRole === "ENFORCER" &&
            !selfDoc.warrantUsedToday &&
            cellmateDoc.repTier === "FLAGGED",
        }
      )
    : null;

  const visibleLastAction = (p: LocalPlayer) =>
    p.id === selfDoc.id || revealAllRoles
      ? p.lastAction
      : projectPublicLastAction(p.lastAction, p.brawlUsedThisLockdown);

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
      // A spent TAINTED CAN would name the poisoner
      itemChargesLeft:
        isSelf || revealAllRoles || p.item !== "TAINTED_CAN"
          ? p.itemChargesLeft
          : getInitialItemCharges(p.item),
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
      lastAction: visibleLastAction(p),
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
      // Additive V3 fields (strict zero-leak for alignment/subRole/trust/hostileActs)
      energy: p.energy,
      trust: isSelf || revealAllRoles ? p.trust : null,
      repTier: p.repTier,
      alignment: isSelf || revealAllRoles ? p.alignment : null,
      subRole: isSelf || revealAllRoles ? p.subRole : null,
      hostileActs: isSelf || revealAllRoles ? p.hostileActs : undefined,
      restedToday: isSelf ? p.restedToday : undefined,
      hasGrudgeOnCellmate: isSelf
        ? Boolean(cellmateDoc && selfDoc.grudgeTargetIds.includes(cellmateDoc.id))
        : undefined,
      canAttackCellmate: isSelf ? Boolean(selfAttackGate?.allowed) : undefined,
      attackGateReason: isSelf
        ? (selfAttackGate?.reason ?? "NO TARGET")
        : undefined,
      // Rules V4: own progress only until ENDED; a short plate is public
      freeActionsLeft: isSelf ? freeActionsLeft(p.freeActionsUsed) : undefined,
      freeActionsUsed: isSelf ? p.freeActionsUsed : undefined,
      activity: isSelf
        ? (() => {
            const act = activeActivity(room, p, now);
            return act ? { kind: act.kind, endsAt: act.endsAt } : null;
          })()
        : undefined,
      accuseChargesLeft: isSelf || revealAllRoles ? p.accuseChargesLeft : undefined,
      accusedToday: isSelf || revealAllRoles ? p.accusedToday : undefined,
      scoringToday: isSelf || revealAllRoles ? isScoringToday(p) : undefined,
      ledgerPoints: isSelf || revealAllRoles ? p.ledgerPoints : undefined,
      shortedToday: p.shortedToday,
      frameUsed: isSelf || revealAllRoles ? p.frameUsed : undefined,
      warrantUsedToday: isSelf || revealAllRoles ? p.warrantUsedToday : undefined,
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
        lastAction: visibleLastAction(p),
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
      const stolenPlatesCount = room.tableDishes.filter(
        (d) =>
          d.eaten &&
          !isDrinkDish(d) &&
          d.ownerId &&
          d.eatenFloor === latestPeek.targetFloor &&
          watchedDocs.some(
            (w) => w.nickname === d.eatenBy && w.id !== d.ownerId
          )
      ).length;
      activeCctv = {
        targetFloor: latestPeek.targetFloor,
        expiresAt: latestPeek.expiresAt,
        inmates: watchedDocs.map((p) => ({
          id: p.id,
          nickname: p.nickname,
          hp: p.hp,
          alive: p.alive,
          lastAction: visibleLastAction(p),
        })),
        rationsRemaining: room.rationsRemaining,
        contrabandIntact: room.contrabandIntact,
        codeStatus:
          selfDoc.role === "KEEPER" || selfDoc.subRole === "WITNESS"
            ? watchedDocs.some((p) => p.codeBroken || p.repTier === "FLAGGED")
              ? "FLAGGED"
              : "CLEAN"
            : undefined,
        stolenPlatesCount:
          selfDoc.subRole === "WITNESS" ? stolenPlatesCount : undefined,
      };
    }
  }

  const aliveCount = sortedPlayers.filter((p) => p.alive).length;
  const aliveHumans = sortedPlayers.filter((p) => !p.isBot && p.alive);
  const readyCount = aliveHumans.filter((p) => p.lockdownReady).length;
  const drinkPotencyPct = calcDrinkPotencyPct(
    room.slabFloor || 1,
    room.totalFloors || 1
  );

  const visiblePacts = room.activePacts
    .filter(
      (pact) =>
        revealAllRoles ||
        pact.status === "BROKEN" ||
        pact.fromId === selfDoc.id ||
        pact.toId === selfDoc.id
    )
    .map((pact) => ({ ...pact }));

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
        // Thief identity: eater, their cellmates, or everyone once ENDED
        eatenBy:
          revealAllRoles ||
          d.eatenBy === selfDoc.nickname ||
          d.eatenFloor === selfDoc.floor
            ? d.eatenBy
            : undefined,
        eatenFloor: d.eatenFloor,
        ownerLabel: d.ownerLabel,
        isOwnDish: Boolean(d.ownerId && d.ownerId === selfDoc.id),
        poisonedBySelf: Boolean(
          d.poisoned && d.poisonedByPlayerId === selfDoc.id
        ),
        itemCategory: isDrinkDish(d) ? "DRINK" : "FOOD",
        energyGain: d.energyGain,
        trustDelta: d.trustDelta,
        effectivePotencyPct:
          isDrinkDish(d) && !selfDoc.shortedToday ? drinkPotencyPct : 100,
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
    ledger: { order: room.ledgerOrder, ravagers: room.ledgerRavagers },
    ...downtimeView(room, room.players, room.bones, selfDoc.id, now),
    activePacts: visiblePacts,
    smugglerEnabled: room.smugglerEnabled,
    thermalEndsAt: room.thermalEndsAt ?? null,
  };
}

/** Rule internals, exposed so tests can stage situations the UI cannot. */
export const localRulesForTests = {
  createFreshPlayer,
  applyDishTheftSideEffects,
  flagThievesCaughtOnCctv,
  executeAccuseCore,
  executePassRationDownCore,
  executeFrameDishesCore,
  executeIssueWarrantCore,
  resolveThermalForPlayer,
  evaluateActivePactsAtPurge,
  settleLedgerForRoom,
  evaluateEndOutcomes,
  finalizeMatch,
  buildDailyDishesAndManifest,
  startActivityCore,
  finishActivityCore,
  lookCore,
  patchUpCore,
  shareFoodCore,
  vouchCore,
  offerBonesCore,
  respondBonesCore,
  pickBonesCore,
  expireBonesCore,
};
export type LocalRulesRoom = LocalRoomData;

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
  const runBotTickRef = useRef<
    (expectedToken: number, isFollowUp?: boolean, floorStartedAt?: number) => void
  >(() => {});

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
      const anyHumanPendingThermal = aliveHumans.some(
        (p) => p.pendingThermal
      );

      if (allHumansReady && !anyHumanPendingThermal && !room.lockdownOriginalEndsAt) {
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
        if (restoredEndsAt - now > 2500) {
          scheduleTimeout(
            () => runBotTickRef.current(nextToken, true),
            Math.min(2000, Math.max(250, restoredEndsAt - now - 1500))
          );
        }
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

  const armActivity = useCallback(
    (playerId: string, activityId: string) => {
      scheduleTimeout(() => {
        const room = roomRef.current;
        const p = room?.players.find((q) => q.id === playerId);
        if (!room || !p) return;
        finishActivityCore(room, p, activityId, Date.now());
        syncSnapshot();
      }, GAME_CONFIG.ACTIVITY_MS);
    },
    [scheduleTimeout, syncSnapshot]
  );

  /** Arms bot answers and the timeout for a wager's current stage. */
  const followBones = useCallback(
    (bonesId: string) => {
      const follow = (id: string) => {
        const bones = roomRef.current?.bones.find((b) => b.id === id);
        if (!bones || bones.status === "DONE") return;
        const stage = bones.status;
        scheduleTimeout(() => {
          const room = roomRef.current;
          if (!room) return;
          const before = room.bones.find((b) => b.id === id)?.status;
          botBonesCore(room, id, Date.now());
          syncSnapshot();
          if (before === "OFFERED" && room.bones.find((b) => b.id === id)?.status === "PICKING") {
            follow(id);
          }
        }, stage === "OFFERED" ? 1500 : 800);
        scheduleTimeout(() => {
          const room = roomRef.current;
          if (!room) return;
          expireBonesCore(room, id, stage, Date.now());
          syncSnapshot();
        }, Math.max(0, bones.endsAt - Date.now()));
      };
      follow(bonesId);
    },
    [scheduleTimeout, syncSnapshot]
  );

  const botWaits = useCallback(
    (room: LocalRoomData, bot: LocalPlayer, now: number) => {
      const started = botDowntimeCore(room, bot, now);
      if (started.activityId) armActivity(bot.id, started.activityId);
      if (started.bonesId) followBones(started.bonesId);
    },
    [armActivity, followBones]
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

      // PRE_DROP quick pings & vertical pacts
      if (room.phase === "PRE_DROP") {
        const aliveBots = room.players.filter(
          (p) => p.isBot && p.alive && p.floor > 0
        );
        processBotPacts(room, aliveBots, now, aliveBots.length);
        const anyMarked = room.players.some(
          (p) => p.alive && (p.repTier === "FLAGGED" || p.scar || p.bloodStained)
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
          } else if (
            isSmugglerModeActive(room, room.players.length) &&
            room.smugglerDeliveries >= 1 &&
            bot.subRole !== "SMUGGLER"
          ) {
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
        // Waiting bots: pacts + REST AT BUNK when energy < 55
        const waitingBots = room.players.filter(
          (p) => p.isBot && p.alive && p.floor > 0 && p.floor !== room.slabFloor
        );
        processBotPacts(room, waitingBots, now, 0);

        for (const wb of waitingBots) botWaits(room, wb, now);

        // Smart CCTV peek (WITNESS/KEEPER prioritizes; enforces energy cost & catches thieves)
        const watcherBots = waitingBots.filter((p) => {
          if (p.cctvUsedThisDrop) return false;
          const cost =
            p.trust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
              ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
              : GAME_CONFIG.ENERGY_COST_CCTV;
          if (p.energy < cost) return false;
          const isSolo =
            room.players.filter((q) => q.alive && q.floor === p.floor).length ===
            1;
          return isSolo || p.cctvChargesLeft > 0;
        });
        if (watcherBots.length > 0) {
          const witness = watcherBots.find(
            (p) => p.subRole === "WITNESS" || p.role === "KEEPER"
          );
          const watcher =
            witness && Math.random() < 0.65 ? witness : pick(watcherBots);
          const peekChance =
            watcher.subRole === "WITNESS" || watcher.role === "KEEPER"
              ? 0.65
              : 0.25;
          if (Math.random() < peekChance) {
            const isSolo =
              room.players.filter((q) => q.alive && q.floor === watcher.floor)
                .length === 1;
            const cost =
              watcher.trust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
                ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
                : GAME_CONFIG.ENERGY_COST_CCTV;
            if (!isSolo) watcher.cctvChargesLeft -= 1;
            watcher.cctvUsedThisDrop = true;
            watcher.energy = clamp(
              watcher.energy - cost,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
            watcher.stats.cctvScans += 1;
            room.cctvPeeks.push({
              viewerId: watcher.id,
              targetFloor: room.slabFloor,
              expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
            });
            flagThievesCaughtOnCctv(room, room.slabFloor, watcher.id, now);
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

        const smugglerActive = isSmugglerModeActive(room, room.players.length);

        for (const bot of floorBots) {
          if (ended) break;
          if (!bot.alive) continue;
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

          // 0. ENFORCER Justice Warrant vs FLAGGED cellmate
          if (
            bot.subRole === "ENFORCER" &&
            !bot.warrantUsedToday &&
            cellmate &&
            cellmate.repTier === "FLAGGED"
          ) {
            try {
              ended = executeIssueWarrantCore(room, bot, now);
              if (ended) {
                clearScheduledTimers();
                syncSnapshot();
                return;
              }
            } catch {
              // Skip if warrant invalid
            }
          }

          // 0b. SABOTEUR 1x/match Plate Frame (-25 ENR)
          if (
            bot.subRole === "SABOTEUR" &&
            !bot.frameUsed &&
            bot.energy >= GAME_CONFIG.ENERGY_COST_LACE &&
            Math.random() < 0.7
          ) {
            const uneatenFood = room.tableDishes.filter(
              (d) => !d.eaten && !isDrinkDish(d)
            );
            if (uneatenFood.length >= 2) {
              const first =
                uneatenFood.find((d) => d.ownerId === bot.id) ?? uneatenFood[0];
              const second = uneatenFood.find((d) => d.id !== first.id);
              if (second) {
                try {
                  executeFrameDishesCore(room, bot, first.id, second.id, now);
                } catch {
                  // Skip
                }
              }
            }
          }

          // 1. Tactical item use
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
              bot.item === "TAINTED_CAN" &&
              room.rationsRemaining >= 2 &&
              room.slabFloor < room.totalFloors &&
              bot.alignment === "RAVAGERS" &&
              bot.energy >= GAME_CONFIG.ENERGY_COST_LACE &&
              Math.random() < 0.45
            ) {
              const laced = laceLocalBotTableDish(room, bot);
              if (laced) {
                bot.itemChargesLeft -= 1;
                bot.energy = clamp(
                  bot.energy - GAME_CONFIG.ENERGY_COST_LACE,
                  0,
                  GAME_CONFIG.MAX_ENERGY
                );
                bot.lastAction = `LACED ${laced.label}`;
                const spot = getTablePerimeterSpot(laced.normX, laced.normY);
                bot.posX = spot.x;
                bot.posY = spot.y;
                bot.facing = spot.facing;
                bot.pose = "EAT";
                bot.poseUntil = now + 800;
              }
            }
          }

          // 1b. V3 Restrained SHOVE (strictly gated by evaluateAttackGate + energy)
          if (
            cellmate &&
            cellmate.alive &&
            !bot.shoveUsedThisDrop &&
            bot.hp > 35
          ) {
            const gate = evaluateAttackGate(
              room,
              bot,
              cellmate,
              GAME_CONFIG.ENERGY_COST_SHOVE
            );
            const wantsShove =
              gate.allowed &&
              bot.energy >= gate.energyCost &&
              ((gate.reason === "PROVEN JUSTICE" && Math.random() < 0.45) ||
                (gate.reason === "GRUDGE TOKEN" && Math.random() < 0.5) ||
                (gate.reason === "STARVATION RAGE" &&
                  bot.alignment === "RAVAGERS" &&
                  room.rationsRemaining <= 2 &&
                  Math.random() < 0.35) ||
                (gate.isAmbush && Math.random() < 0.25));

            if (wantsShove) {
              const recoil =
                now >= cellmate.restrainedUntil &&
                cellmate.hp >= GAME_CONFIG.SHOVE_HIGH_HP_THRESHOLD
                  ? GAME_CONFIG.SHOVE_RECOIL_HIGH_HP
                  : GAME_CONFIG.SHOVE_RECOIL_HP;
              const vicHp = strikeHp(cellmate.hp, GAME_CONFIG.SHOVE_DROP_DMG, room.day);
              const attkHp = strikeHp(bot.hp, recoil, room.day);
              const melee = pickLocalMeleeSpot(cellmate);

              bot.shoveUsedThisDrop = true;
              bot.hp = attkHp;
              bot.energy = clamp(
                bot.energy - gate.energyCost,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
              bot.trust = clamp(
                bot.trust - gate.trustPenalty,
                0,
                GAME_CONFIG.MAX_TRUST
              );
              bot.panic = clamp(
                bot.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              if (gate.isUnprovoked) {
                bot.unprovokedStrikes += 1;
                bot.codeBroken = true;
              }
              if (gate.isAmbush) {
                bot.hostileActs += 1;
                bot.crimeToday = true;
                bot.bloodStained = true;
                bot.repTier = "FLAGGED";
                addBloodyFloor(room, bot.floor);
              }
              bot.stats.damageDealt += GAME_CONFIG.SHOVE_DROP_DMG;
              bot.lastAction = gate.isAmbush
                ? `AMBUSHED ${cellmate.nickname}`
                : `SHOVED ${cellmate.nickname}`;
              bot.posX = melee.x;
              bot.posY = melee.y;
              bot.facing = melee.facing;
              bot.pose = "STRIKE";
              bot.poseUntil = now + 700;

              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `THUD ON ${formatFloorCode(bot.floor)} — ${bot.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, -${recoil} RECOIL).`,
                floor: bot.floor,
                createdAt: now,
              });

                            if (gate.isAmbush) {
                pushEvent(room, {
                  day: room.day,
                  type: "SYSTEM",
                  text: `RECEIPT // HANDS BLOOD-STAINED (SHOVE ON ${formatFloorCode(bot.floor)}).`,
                  floor: bot.floor,
                  visibleOnlyTo: bot.id,
                  createdAt: now + 1,
                });
              }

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
                if (gate.isUnprovoked || gate.isAmbush) {
                  cellmate.grudgeTargetIds = appendUnique(
                    cellmate.grudgeTargetIds,
                    bot.id
                  );
                }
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
          }

          // 2a. Grab scarce hub Drink when energy < 55
          if (
            bot.energy < 55 &&
            room.tableDishes.some((d) => !d.eaten && isDrinkDish(d))
          ) {
            const drank = consumeLocalBotTableDish(room, bot, "DRINK");
            if (drank.dish) {
              const potency = bot.shortedToday
              ? 1
              : calcDrinkPotencyPct(room.slabFloor, room.totalFloors) / 100;
              const enrGain = Math.round((drank.dish.energyGain ?? 0) * potency);
              const hpGain = Math.round((drank.dish.hpGain ?? 0) * potency);
              const trGain = Math.round((drank.dish.trustDelta ?? 0) * potency);
              bot.energy = clamp(bot.energy + enrGain, 0, GAME_CONFIG.MAX_ENERGY);
              if (hpGain > 0) {
                bot.hp = Math.min(GAME_CONFIG.MAX_TEMP_HP, bot.hp + hpGain);
              }
              bot.trust = clamp(bot.trust + trGain, 0, GAME_CONFIG.MAX_TRUST);
              if (drank.dishPoisoned) bot.poisonedPending = true;
              bot.lastAction = `DRANK ${drank.dish.label}`;
              const spot = getTablePerimeterSpot(drank.dish.normX, drank.dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
              bot.pose = "EAT";
              bot.poseUntil = now + 900;
              room.rationsRemaining = room.tableDishes.filter((d) => !d.eaten).length;
            }
          }

          // 2b. V3 Circular Banquet plate choice
          const isGlutton = bot.subRole === "GLUTTON" || bot.role === "GLUTTON";
          const isRavager = bot.alignment === "RAVAGERS";
          // Ravagers mind their cellmates: a seen theft can be accused, a solo one is proof
          const hasCellmate = room.players.some(
            (p) => p.alive && p.id !== bot.id && p.floor === bot.floor
          );
          const someoneBelow = room.players.some(
            (p) => p.alive && p.floor === bot.floor + 1
          );
          const ownPlateOnSlab = room.tableDishes.some(
            (d) => !d.eaten && !isDrinkDish(d) && d.ownerId === bot.id
          );
          const rivalPlateOnSlab = room.tableDishes.some(
            (d) =>
              !d.eaten && !isDrinkDish(d) && d.ownerId && d.ownerId !== bot.id
          );
          const anyEmptyFood = room.tableDishes.some(
            (d) => !d.eaten && !isDrinkDish(d) && !d.ownerId
          );

          // Set a plate aside: to lower it (deed, or a RAVAGER's bluff) or to seal it
          const stashOwn =
            ownPlateOnSlab &&
            !bot.pendingThermal &&
            room.rationsRemaining > 0 &&
            (isRavager
              ? !bot.crimeToday && bot.hp > 40 && Math.random() < 0.9
              : someoneBelow && bot.hunger >= 60 && Math.random() < 0.4);
          const wantsSteal =
            isRavager &&
            !bot.crimeToday &&
            Math.random() < (!hasCellmate ? 0.1 : isGlutton ? 0.5 : 0.35);

          let eatMode: "OWN" | "RIVAL" | "FOOD_ANY" | null = null;
          if (!stashOwn && bot.hunger < GAME_CONFIG.MAX_HUNGER) {
            if (isRavager && rivalPlateOnSlab && wantsSteal) {
              eatMode = "RIVAL";
            } else if (ownPlateOnSlab) {
              eatMode = "OWN";
            } else if (anyEmptyFood && bot.hunger < 75) {
              eatMode = "FOOD_ANY";
            } else if (rivalPlateOnSlab && bot.hunger < 35) {
              eatMode = "RIVAL";
            }
          }

          if (eatMode && room.rationsRemaining > 0) {
            const { dish, index, dishPoisoned } = consumeLocalBotTableDish(
              room,
              bot,
              eatMode
            );
            if (dish && index !== -1) {
              const globalPoisoned = room.poisonedNextRation;
              const gotPoisoned = dishPoisoned || globalPoisoned;
              if (globalPoisoned) {
                room.poisonedNextRation = false;
                room.poisonedByPlayerId = null;
              }
              if (gotPoisoned) bot.poisonedPending = true;

              syncManifestForDish(room, index, bot.floor);
              const isOwnDish = dish.ownerId === bot.id;
              const isRivalDish = Boolean(dish.ownerId && dish.ownerId !== bot.id);
              const rivalOwnerId = isRivalDish ? dish.ownerId : undefined;
              room.rationsRemaining = room.tableDishes.filter(
                (d) => !d.eaten
              ).length;

              let energyGain = 0;
              let hpGain = 0;
              let trustDelta = 0;
              if (isOwnDish) {
                const honestBonus = bot.subRole === "HONEST_HAND";
                hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
                energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN + (honestBonus ? 5 : 0);
                trustDelta = GAME_CONFIG.OWN_PLATE_TRUST_GAIN + (honestBonus ? 4 : 0);
                bot.panic = clamp(
                  bot.panic - GAME_CONFIG.OWN_PLATE_PANIC_RELIEF,
                  0,
                  GAME_CONFIG.MAX_PANIC
                );
                bot.lastAction = "ATE OWN DISH";
              } else if (isRivalDish && rivalOwnerId) {
                hpGain = GAME_CONFIG.OVEREAT_HP_GAIN;
                energyGain =
                  (isRavager
                    ? GAME_CONFIG.OVEREAT_RAVAGER_ENERGY
                    : GAME_CONFIG.OVEREAT_ORDER_ENERGY) + (isGlutton ? 15 : 0);
                trustDelta = isGlutton
                  ? -GAME_CONFIG.TRUST_GLUTTON_STEAL_PENALTY
                  : -GAME_CONFIG.TRUST_STEAL_PENALTY;
                bot.codeBroken = true;
                bot.hostileActs += 1;
                if (isGlutton) bot.gluttonQuota += 1;
                bot.lastAction = "ATE RIVAL DISH";
              } else {
                hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
                energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN;
                bot.panic = clamp(bot.panic + 10, 0, GAME_CONFIG.MAX_PANIC);
                bot.lastAction = "ATE EMPTY SEAT DISH";
              }

              const hpCap = isRivalDish
                ? GAME_CONFIG.MAX_TEMP_HP
                : GAME_CONFIG.MAX_HP;
              if (hpGain > 0 && bot.hp < hpCap) {
                bot.hp = Math.min(hpCap, bot.hp + hpGain);
              }
              bot.hunger = clamp(
                bot.hunger + GAME_CONFIG.OWN_PLATE_HUNGER_GAIN,
                0,
                GAME_CONFIG.MAX_HUNGER
              );
              bot.energy = clamp(
                bot.energy + energyGain,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
              bot.trust = clamp(
                bot.trust + trustDelta,
                0,
                GAME_CONFIG.MAX_TRUST
              );
              const spot = getTablePerimeterSpot(dish.normX, dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
              bot.pose = "EAT";
              bot.poseUntil = now + 1400;

              if (isRivalDish && rivalOwnerId) {
                applyDishTheftSideEffects(
                  room,
                  bot,
                  rivalOwnerId,
                  dish.label,
                  now,
                  "VANISHED"
                );
              }
            }
          } else if (
            stashOwn ||
            (room.rationsRemaining > 1 &&
              !bot.pendingThermal &&
              isRavager &&
              bot.hp > 45 &&
              bot.pocketRations === 0 &&
              Math.random() < (isGlutton ? 0.35 : 0.1))
          ) {
            const { dish, index, dishPoisoned } = consumeLocalBotTableDish(
              room,
              bot,
              stashOwn ? "OWN" : "RIVAL"
            );
            if (dish && index !== -1) {
              const globalPoisoned = room.poisonedNextRation;
              if (globalPoisoned) {
                room.poisonedNextRation = false;
                room.poisonedByPlayerId = null;
              }
              if (dishPoisoned || globalPoisoned) bot.poisonedPending = true;
              syncManifestForDish(room, index, bot.floor);
              const rivalOwnerId =
                dish.ownerId && dish.ownerId !== bot.id ? dish.ownerId : undefined;
              room.rationsRemaining = room.tableDishes.filter(
                (d) => !d.eaten
              ).length;
              const spot = getTablePerimeterSpot(dish.normX, dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
              bot.pendingThermal = true;
              bot.weightPenalty = true;
              if (rivalOwnerId) bot.codeBroken = true;
              bot.stats.hoardsTriggered += 1;
              bot.lastAction = "STASHED UNSEALED PLATE";
              bot.pose = "EAT";
              bot.poseUntil = now + 1100;
              room.weightAlarmFloor = bot.floor;
              room.weightAlarmAt = now;

              if (rivalOwnerId) {
                applyDishTheftSideEffects(
                  room,
                  bot,
                  rivalOwnerId,
                  dish.label,
                  now,
                  "PULLED"
                );
              }
              pushEvent(room, {
                day: room.day,
                type: "ALARM",
                text: `WEIGHT-SENSOR SPIKE ON ${formatFloorCode(bot.floor)} // UNSEALED PLATE DETECTED — THERMAL OVERRIDE ARMED FOR LOCKDOWN.`,
                floor: bot.floor,
                createdAt: now,
              });
            }
          } else if (
            room.rationsRemaining === 0 &&
            room.scrapedFloor !== bot.floor &&
            bot.hunger < 75
          ) {
            const crowbarBonus =
              bot.item === "CROWBAR" && bot.itemChargesLeft > 0
                ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
                : 0;
            const hungerGain =
              GAME_CONFIG.SCRAPE_HUNGER_GAIN +
              crowbarBonus +
              (bot.shortedToday ? GAME_CONFIG.SHORT_SCRAPE_BONUS : 0);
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

          // Contraband Tray (ONLY when smugglerEnabled && N >= 10)
          if (
            smugglerActive &&
            room.contrabandIntact &&
            bot.alive &&
            bot.subRole !== "SMUGGLER"
          ) {
            const urgency = room.smugglerDeliveries >= 1 ? 0.5 : 0;
            const contrabandBreachChance = Math.min(
              0.85,
              (bot.hp < 70 || bot.hunger < 40 ? 0.35 : 0.15) + urgency
            );
            if (Math.random() < contrabandBreachChance) {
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
        }

        if (Math.random() < 0.5) postBotChatter();
        syncSnapshot();
        return;
      }

      // LOCKDOWN bot behavior
      const aliveBots = room.players.filter((p) => p.isBot && p.alive);
      processBotPacts(room, aliveBots, now, 0);
      const thermalMode = getThermalMode(room.day);

      for (const bot of aliveBots) {
        if (ended) break;
        if (!bot.alive) continue;

        if (bot.pendingThermal) {
          let choice: ThermalChoice = "DUMP";
          const canLower = room.players.some(
            (p) => p.alive && p.floor === bot.floor + 1
          );
          if (bot.alignment === "RAVAGERS" && !bot.crimeToday && bot.hp > 35) {
            choice = "SEAL";
          } else if (
            bot.alignment === "ORDER" &&
            canLower &&
            !bot.deedToday &&
            bot.hunger >= 45
          ) {
            choice = "DUMP";
          } else if (
            (bot.subRole === "GLUTTON" || bot.role === "GLUTTON") &&
            bot.gluttonQuota < GAME_CONFIG.GLUTTON_QUOTA &&
            bot.hp > 20
          ) {
            choice = "SEAL";
          } else if (bot.hunger <= 45 && bot.hp > 15) {
            choice = "FORCE_EAT";
          } else if (
            bot.alignment === "RAVAGERS" &&
            bot.hp > 45 &&
            bot.pocketRations === 0 &&
            Math.random() < (thermalMode === "SCORCH" ? 0.35 : 0.25)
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

        // Accuse a cellmate seen taking a plate (never reads anyone's side)
        if (
          !bot.accusedToday &&
          bot.accuseChargesLeft > 0 &&
          now >= bot.restrainedUntil
        ) {
          const cameraProof = room.events
            .filter((e) => e.day === room.day && e.visibleOnlyTo === bot.id)
            .map((e) => e.text);
          const seen = witnessedThieves(room.tableDishes, bot, cameraProof);
          const suspects = room.players.filter(
            (p) => p.alive && p.id !== bot.id && seen.has(p.nickname)
          );
          const chance = bot.alignment === "ORDER" ? 0.85 : 0.2;
          if (suspects.length > 0 && Math.random() < chance) {
            executeAccuseCore(room, bot, pick(suspects), now);
          }
        }

        if (bot.pocketRations > 0 && bot.hunger <= 55 && now >= bot.restrainedUntil) {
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

        const owesSendDrink = room.activePacts.some(
          (p) =>
            p.day === room.day &&
            p.status === "ACTIVE" &&
            p.kind === "SEND_DRINK" &&
            p.toId === bot.id
        );
        if (
          bot.pocketRations > 0 &&
          (bot.hunger >= 70 || (owesSendDrink && bot.alignment === "ORDER")) &&
          bot.floor < room.totalFloors &&
          now >= bot.restrainedUntil &&
          (owesSendDrink && bot.alignment === "ORDER"
            ? true
            : Math.random() < (bot.alignment === "ORDER" ? 0.6 : 0.25))
        ) {
          if (room.players.some((p) => p.alive && p.floor === bot.floor + 1)) {
            executePassRationDownCore(room, bot, now);
          }
        }

        if (
          bot.item === "WINCH_CABLE" &&
          bot.itemChargesLeft > 0 &&
          now >= bot.restrainedUntil
        ) {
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
            room.hoistLockedFloor !== bot.floor - 1 &&
            bot.energy >= GAME_CONFIG.ENERGY_COST_WINCH
          ) {
            const above = room.players.filter(
              (p) => p.alive && p.floor === bot.floor - 1
            );
            const carriers = above.filter((p) => p.pocketRations > 0);
            if (carriers.length > 0 && Math.random() < 0.55) {
              const victim = pick(carriers);
              bot.itemChargesLeft -= 1;
              bot.energy = clamp(
                bot.energy - GAME_CONFIG.ENERGY_COST_WINCH,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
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
              victim.grudgeTargetIds = appendUnique(victim.grudgeTargetIds, bot.id);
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
              bot.energy = clamp(
                bot.energy - GAME_CONFIG.ENERGY_COST_WINCH,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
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
              target.grudgeTargetIds = appendUnique(target.grudgeTargetIds, bot.id);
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
          if (
            bot.subRole === "ENFORCER" &&
            !bot.warrantUsedToday &&
            cellmate.repTier === "FLAGGED"
          ) {
            try {
              ended = executeIssueWarrantCore(room, bot, now);
              if (ended) {
                clearScheduledTimers();
                syncSnapshot();
                return;
              }
            } catch {
              // Skip
            }
          }

          if (cellmate.alive) {
            const crowbarGate = evaluateAttackGate(
              room,
              bot,
              cellmate,
              GAME_CONFIG.ENERGY_COST_LACE,
              {
                isWarrant:
                  bot.subRole === "ENFORCER" &&
                  !bot.warrantUsedToday &&
                  cellmate.repTier === "FLAGGED",
              }
            );
            const brawlGate = evaluateAttackGate(
              room,
              bot,
              cellmate,
              GAME_CONFIG.ENERGY_COST_BRAWL
            );
            const wantsStrike = (g: AttackGateResult) =>
              g.allowed &&
              bot.energy >= g.energyCost &&
              ((g.reason === "PROVEN JUSTICE" && Math.random() < 0.5) ||
                (g.reason === "GRUDGE TOKEN" && Math.random() < 0.55) ||
                (g.reason === "STARVATION RAGE" &&
                  (bot.alignment === "RAVAGERS" || bot.hp < 60) &&
                  Math.random() < 0.35) ||
                (g.isAmbush && Math.random() < 0.35));

            if (
              bot.item === "CROWBAR" &&
              bot.itemChargesLeft > 0 &&
              wantsStrike(crowbarGate)
            ) {
              const melee = pickLocalMeleeSpot(cellmate);
              const markBlood = crowbarGate.isAmbush || crowbarGate.isUnprovoked;
              bot.posX = melee.x;
              bot.posY = melee.y;
              bot.facing = melee.facing;
              bot.pose = "STRIKE";
              bot.poseUntil = now + 900;
              const newHp = strikeHp(cellmate.hp, GAME_CONFIG.CROWBAR_DAMAGE, room.day);
              bot.itemChargesLeft = 0;
              bot.energy = clamp(
                bot.energy - crowbarGate.energyCost,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
              bot.trust = clamp(
                bot.trust - crowbarGate.trustPenalty,
                0,
                GAME_CONFIG.MAX_TRUST
              );
              bot.panic = clamp(
                bot.panic + GAME_CONFIG.CROWBAR_ATTACKER_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              if (crowbarGate.isUnprovoked) {
                bot.unprovokedStrikes += 1;
                bot.codeBroken = true;
              }
              if (crowbarGate.isAmbush) {
                bot.hostileActs += 1;
                bot.crimeToday = true;
              }
              if (markBlood) {
                bot.bloodStained = true;
                bot.repTier = "FLAGGED";
              }
              bot.stats.damageDealt += GAME_CONFIG.CROWBAR_DAMAGE;
              bot.lastAction = crowbarGate.isAmbush
                ? "AMBUSH STRIKE"
                : "CROWBAR STRIKE";
              addBloodyFloor(room, bot.floor);

              pushEvent(room, {
                day: room.day,
                type: "VIOLENCE",
                text: `METALLIC IMPACT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
                floor: bot.floor,
                createdAt: now + 2,
              });
              if (markBlood) {
                pushEvent(room, {
                  day: room.day,
                  type: "SYSTEM",
                  text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(bot.floor)}).`,
                  floor: bot.floor,
                  visibleOnlyTo: bot.id,
                  createdAt: now + 2,
                });
              }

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
                if (markBlood) {
                  cellmate.grudgeTargetIds = appendUnique(
                    cellmate.grudgeTargetIds,
                    bot.id
                  );
                }
                cellmate.lastAction = `STRUCK (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
              }
            } else if (
              !bot.brawlUsedThisLockdown &&
              bot.hp > 25 &&
              wantsStrike(brawlGate)
            ) {
              const recoil =
                now < cellmate.restrainedUntil ||
                cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                  ? 0
                  : GAME_CONFIG.BRAWL_RECOIL_HP;
              const vicHp = strikeHp(cellmate.hp, GAME_CONFIG.BRAWL_LOCKDOWN_DMG, room.day);
              const attkHp = strikeHp(bot.hp, recoil, room.day);
              const markBlood = brawlGate.isAmbush || brawlGate.isUnprovoked;
              const melee = pickLocalMeleeSpot(cellmate);

              bot.brawlUsedThisLockdown = true;
              bot.hp = attkHp;
              bot.energy = clamp(
                bot.energy - brawlGate.energyCost,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
              bot.trust = clamp(
                bot.trust - brawlGate.trustPenalty,
                0,
                GAME_CONFIG.MAX_TRUST
              );
              bot.panic = clamp(
                bot.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              if (brawlGate.isUnprovoked) {
                bot.unprovokedStrikes += 1;
                bot.codeBroken = true;
              }
              if (brawlGate.isAmbush) {
                bot.hostileActs += 1;
                bot.crimeToday = true;
              }
              if (markBlood) {
                bot.bloodStained = true;
                bot.repTier = "FLAGGED";
              }
              bot.stats.damageDealt += GAME_CONFIG.BRAWL_LOCKDOWN_DMG;
              bot.lastAction = brawlGate.isAmbush
                ? `AMBUSHED ${cellmate.nickname}`
                : `BRAWLED ${cellmate.nickname}`;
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
              if (markBlood) {
                pushEvent(room, {
                  day: room.day,
                  type: "SYSTEM",
                  text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(bot.floor)}).`,
                  floor: bot.floor,
                  visibleOnlyTo: bot.id,
                  createdAt: now + 2,
                });
              }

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
                if (markBlood) {
                  cellmate.grudgeTargetIds = appendUnique(
                    cellmate.grudgeTargetIds,
                    bot.id
                  );
                }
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
        }

        if (bot.alive && !bot.pendingThermal) {
          botWaits(room, bot, now);
          bot.lockdownReady = true;
        }
      }

      if (Math.random() < 0.6) postBotChatter();
      reconcileLockdownReadySkip(room, now);
      syncSnapshot();
    },
    [clearScheduledTimers, reconcileLockdownReadySkip, syncSnapshot, botWaits]
  );
  runBotTickRef.current = runBotTick;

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

        const smugglerActive = isSmugglerModeActive(room, room.players.length);
        if (room.tableDishes.length === 0) {
          const built = buildDailyDishesAndManifest(room.day, alive);
          room.tableDishes = built.tableDishes;
          room.manifest = built.manifest;
          room.rationsTotal = built.rationsTotal;
        } else {
          room.manifest = deriveManifestFromDishes(room.tableDishes, room.players);
          room.rationsTotal = room.tableDishes.length;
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
        room.rationsRemaining = room.tableDishes.filter((d) => !d.eaten).length;
        room.poisonedNextRation = false;
        room.poisonedByPlayerId = null;
        room.contrabandIntact = smugglerActive;
        room.contrabandBreachedFloor = null;
        room.contrabandBreachedBy = null;
        room.weightAlarmFloor = null;
        room.weightAlarmAt = null;
        room.scrapedFloor = null;
        room.thermalEndsAt = null;
        room.lockdownOriginalEndsAt = null;
        room.readyPlayerIds = [];
        room.phaseEndsAt = now + GAME_CONFIG.PRE_DROP_MS;

        const foodCount = room.tableDishes.filter((d) => !isDrinkDish(d)).length;
        const drinkCount = room.tableDishes.filter((d) => isDrinkDish(d)).length;
        pushEvent(room, {
          day: room.day,
          type: "SYSTEM",
          text: `PRE-DROP // CIRCULAR SLAB POSTED (${foodCount} PLATES + ${drinkCount} DRINKS). ${formatFloorCode(1)} HATCH OPENS IN ${Math.round(GAME_CONFIG.PRE_DROP_MS / 1000)}S.`,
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
          text: `THE SLAB DESCENDS TO ${formatFloorCode(1)}. ${room.rationsTotal} ITEMS${room.contrabandIntact ? " + SEALED CONTRABAND TRAY" : " // DRINK CARAFE HUB"}.`,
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

        // Priority #1: SMUGGLER_WIN (only when toggle enabled & 10p+)
        const smuggler = room.players.find(
          (p) => p.subRole === "SMUGGLER" || p.role === "SMUGGLER"
        );
        if (isSmugglerModeActive(room, room.players.length) && room.contrabandIntact) {
          room.smugglerDeliveries += 1;
          // Same text either way: a different line would reveal that the SMUGGLER died
          pushEvent(room, {
            day: room.day,
            type: "BREACH",
            text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED (${room.smugglerDeliveries}/${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}).`,
            floor: room.totalFloors,
            createdAt: now,
          });

          if (smuggler && smuggler.alive) {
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

        // Auto-evaluate active vertical pacts at Purge
        evaluateActivePactsAtPurge(room, now);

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
            p.energy = clamp(
              p.energy + GAME_CONFIG.WELL_FED_CALM,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
          }
          p.hunger = clamp(
            p.hunger - GAME_CONFIG.PURGE_HUNGER_DRAIN,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          p.energy = clamp(
            p.energy - GAME_CONFIG.PURGE_ENERGY_DRAIN,
            0,
            GAME_CONFIG.MAX_ENERGY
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
        // Blackout: the day's points are banked (whoever just died scores none)
        settleLedgerForRoom(room);
        room.thermalEndsAt = null;
        room.lockdownOriginalEndsAt = null;
        room.readyPlayerIds = [];
        room.phaseEndsAt = now + GAME_CONFIG.PURGE_MS;
        pushEvent(room, {
          day: room.day,
          type: "ALARM",
          text: `GAS BLACKOUT // VENTILATION FLOODED. ALL INMATES SUFFER -${GAME_CONFIG.PURGE_HUNGER_DRAIN} HGR / -${GAME_CONFIG.PURGE_ENERGY_DRAIN} ENR.`,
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
        // Win Priority #2 (ALL_DEAD) & #3 (Day 3+ early wipe / LAST_ALIVE)
        if (maybeFinalizeOnAliveCount(room, now, nextToken)) {
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        // Win Priority #4 (ORDER_WIN vs RAVAGERS_WIN)
        if (room.day >= room.maxDays) {
          finalizeMatch(room, "SURVIVORS", now, nextToken);
          clearScheduledTimers();
          syncSnapshot();
          return;
        }

        const endedDay = room.day;
        const prevTotalFloors = room.totalFloors;
        const smugglerActive = isSmugglerModeActive(room, room.players.length);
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
            if (ev.floor !== undefined) bloodyFloorsToday.add(ev.floor);
          }
          if (
            ev.floor !== undefined &&
            (ev.text.startsWith("STRUGGLE ON ") ||
              ev.text.startsWith("METALLIC IMPACT ON ") ||
              ev.text.startsWith("JUSTICE WARRANT ON ") ||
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
          p.restedToday = false;
          p.warrantUsedToday = false;
          p.pendingThermal = false;
          p.lockdownReady = false;
          p.cctvUsedThisDrop = false;
          p.restrainedUntil = 0;
          p.intimidatedUntil = 0;
          p.shovedUntil = 0;
        }

        room.activePacts = room.activePacts.filter(
          (p) => p.status === "HONORED" || p.status === "BROKEN"
        );

        room.bones = [];
        const shorted = new Set(selectShorted(alive, room.day));
        for (const p of alive) {
          Object.assign(p, freshDayLedgerFields());
          p.shortedToday = shorted.has(p);
          p.repTier = fadedReputation(p.repTier);
          if (p.shortedToday) p.timesShorted += 1;
        }

        const {
          tableDishes: nextDishes,
          manifest: nextManifest,
          rationsTotal: nextRations,
        } = buildDailyDishesAndManifest(room.day, alive);
        room.phase = "CHAPTER_CARD";
        room.phaseToken = nextToken;
        room.slabFloor = 1;
        room.rationsTotal = nextRations;
        room.rationsRemaining = nextRations;
        room.manifest = nextManifest;
        room.tableDishes = nextDishes;
        room.poisonedNextRation = false;
        room.poisonedByPlayerId = null;
        room.contrabandIntact = smugglerActive;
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
          ledgerOrder: 0,
          ledgerRavagers: 0,
          bones: [],
          smugglerEnabled: false,
          activePacts: [],
        };
      });
    },
    [clearScheduledTimers, runAction]
  );

  const joinRoom = useCallback(
    async (code: string, nickname: string) => {
      await runAction(() => {
        const validNickname = sanitizeNickname(nickname);
        const cleaned = code.trim().toUpperCase();
        if (roomRef.current && roomRef.current.code === cleaned) {
          const self = roomRef.current.players.find(
            (p) => p.id === roomRef.current?.selfId
          );
          if (self && roomRef.current.phase === "LOBBY") {
            self.nickname = validNickname;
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

  const withSelf = useCallback(
    async (fn: (room: LocalRoomData, self: LocalPlayer, now: number) => void) => {
      await runAction(() => {
        const room = roomRef.current;
        if (!room) throw new Error("ROOM NOT FOUND");
        const self = room.players.find((p) => p.id === room.selfId);
        if (!self) throw new Error("INMATE NOT FOUND");
        fn(room, self, Date.now());
      });
    },
    [runAction]
  );

  const runActivity = useCallback(
    (kind: RoomActivity) => {
      const room = roomRef.current;
      const self = room?.players.find((p) => p.id === room.selfId);
      if (!room || !self) throw new Error("ROOM NOT FOUND");
      armActivity(self.id, startActivityCore(room, self, kind, Date.now()));
    },
    [armActivity]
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

      setSmugglerEnabled: async (enabled: boolean) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room || room.phase !== "LOBBY") {
            throw new Error("SMUGGLER TOGGLE CAN ONLY BE CHANGED IN LOBBY");
          }
          room.smugglerEnabled = enabled;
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

          const smugglerActive = isSmugglerModeActive(room, players.length);
          seedAlignmentsAndRoles(players, smugglerActive);

          room.players = players;
          room.events = [];
          room.messages = [];
          room.cctvPeeks = [];
          room.hallucinations = [];
          room.ledgerOrder = 0;
          room.ledgerRavagers = 0;
          room.bones = [];
          room.activePacts = [];

          const totalFloors = assignFloorsInPlace(room, {
            isDay1: true,
            prevTotalFloors: 0,
          });
          const { tableDishes, manifest, rationsTotal } =
            buildDailyDishesAndManifest(
              1,
              players.filter((p) => p.alive)
            );
          const nextToken = room.phaseToken + 1;

          room.phase = "CHAPTER_CARD";
          room.phaseToken = nextToken;
          room.day = 1;
          room.phaseEndsAt = now + GAME_CONFIG.CHAPTER_CARD_MS;
          room.totalFloors = totalFloors;
          room.slabFloor = 1;
          room.rationsTotal = rationsTotal;
          room.rationsRemaining = rationsTotal;
          room.manifest = manifest;
          room.tableDishes = tableDishes;
          room.poisonedNextRation = false;
          room.poisonedByPlayerId = null;
          room.contrabandIntact = smugglerActive;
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
            text: `${formatDayCode(1)} // CONCRETE PIT SEALED. ${players.length} INMATES ACROSS ${totalFloors} LEVELS (${room.lobbyPreset}${smugglerActive ? " // SMUGGLER" : ""}).`,
            createdAt: now,
          });

          for (const p of players) {
            const directive =
              p.subRole === "SMUGGLER"
                ? `SECRET ROLE [${p.alignment} // SMUGGLER]: LET THE CONTRABAND TRAY REACH THE BOTTOM UNTOUCHED (${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}X, OR 1X ON DAY ${GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_DAY}+ FROM BOTTOM).`
                : p.subRole === "WITNESS"
                ? "SECRET ROLE [THE ORDER // WITNESS]: YOUR CCTV PEEK ALSO REPORTS [STOLEN PLATES: 0 | 1+] ON THE WATCHED LEVEL."
                : p.subRole === "ENFORCER"
                ? "SECRET ROLE [THE ORDER // ENFORCER]: ONCE/DAY ISSUE A JUSTICE WARRANT (-30 HP, 0 TRUST LOSS) ON A FLAGGED CELLMATE."
                : p.subRole === "HONEST_HAND"
                ? "SECRET ROLE [THE ORDER // HONEST HAND]: EATING YOUR OWN PLATE OR HONORING A PACT GRANTS BONUS TRUST & ENERGY."
                : p.subRole === "GLUTTON"
                ? "SECRET ROLE [RAVAGERS // GLUTTON]: BLIND ALLIES. STEALING A RIVAL PLATE GIVES +15 EXTRA ENR & HALVED TRUST DRAIN (-11)."
                : p.subRole === "SABOTEUR"
                ? "SECRET ROLE [RAVAGERS // SABOTEUR]: BLIND ALLIES. 1×/MATCH PLATE FRAME SWAPS LABELS ON 2 UNEATEN DISHES (-25 ENR)."
                : "SECRET ROLE [RAVAGERS // SCAVENGER]: BLIND ALLIES. YOUR PAYOUT NEEDS CLEAN CRIMES (NOT CAUGHT) ON 2+ DAYS.";
            pushEvent(room, {
              day: 1,
              type: "SYSTEM",
              text: directive,
              visibleOnlyTo: p.id,
              createdAt: now + 1,
            });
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

          const picked = pickLocalTableDishWithIndex(room, self, dishId);
          const dish = picked?.dish ?? null;
          const isDrink = Boolean(dish && isDrinkDish(dish));
          if (!isDrink && self.hunger >= GAME_CONFIG.MAX_HUNGER) {
            throw new Error("STOMACH FULL — HOARD A PLATE OR GRAB A DRINK");
          }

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
          let baseHungerGain: number = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
          let hpGain = 0;
          let panicDelta = 0;
          let energyGain = 0;
          let trustDelta = 0;

          if (picked && dish && isDrink) {
            const potency = self.shortedToday
              ? 1
              : calcDrinkPotencyPct(room.slabFloor, room.totalFloors) / 100;
            dishLabel = dish.label;
            energyGain = Math.round((dish.energyGain ?? 0) * potency);
            hpGain = Math.round((dish.hpGain ?? 0) * potency);
            trustDelta = Math.round((dish.trustDelta ?? 0) * potency);
            baseHungerGain = 0;
            self.lastAction = `DRANK ${dishLabel} (${Math.round(potency * 100)}%)`;
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `DRINK CONSUMED // ${dishLabel} (${Math.round(potency * 100)}% POTENCY): +${energyGain} ENR${hpGain > 0 ? `, +${hpGain} HP` : ""}${trustDelta > 0 ? `, +${trustDelta} TRUST` : ""}.`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now + 1,
            });
          } else {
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

            if (isOwnDish) {
              const honestBonus = self.subRole === "HONEST_HAND";
              baseHungerGain = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
              hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
              energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN + (honestBonus ? 5 : 0);
              trustDelta = GAME_CONFIG.OWN_PLATE_TRUST_GAIN + (honestBonus ? 4 : 0);
              panicDelta -= GAME_CONFIG.OWN_PLATE_PANIC_RELIEF;
              self.lastAction = "ATE OWN DISH";
            } else if (isRivalDish && rivalOwnerId) {
              const isGlutton = self.subRole === "GLUTTON" || self.role === "GLUTTON";
              baseHungerGain = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
              hpGain = GAME_CONFIG.OVEREAT_HP_GAIN;
              energyGain =
                (self.alignment === "RAVAGERS"
                  ? GAME_CONFIG.OVEREAT_RAVAGER_ENERGY
                  : GAME_CONFIG.OVEREAT_ORDER_ENERGY) + (isGlutton ? 15 : 0);
              trustDelta = isGlutton
                ? -GAME_CONFIG.TRUST_GLUTTON_STEAL_PENALTY
                : -GAME_CONFIG.TRUST_STEAL_PENALTY;
              self.codeBroken = true;
              self.hostileActs += 1;
              if (isGlutton) self.gluttonQuota += 1;
              self.lastAction = "ATE RIVAL DISH";
            } else {
              baseHungerGain = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
              hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
              energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN;
              panicDelta += 10;
              self.lastAction = "ATE EMPTY SEAT DISH";
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: `EMPTY SEAT DISH CONSUMED (+${baseHungerGain} HGR, +${energyGain} ENR).`,
                floor: self.floor,
                visibleOnlyTo: self.id,
                createdAt: now + 1,
              });
            }
          }

          room.rationsRemaining =
            room.tableDishes.length > 0
              ? room.tableDishes.filter((d) => !d.eaten).length
              : Math.max(0, room.rationsRemaining - 1);

          const hpCap =
            isDrink || isRivalDish ? GAME_CONFIG.MAX_TEMP_HP : GAME_CONFIG.MAX_HP;
          if (hpGain > 0 && self.hp < hpCap) {
            self.hp = Math.min(hpCap, self.hp + hpGain);
          }
          self.hunger = clamp(
            self.hunger + baseHungerGain,
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          self.energy = clamp(
            self.energy + energyGain,
            0,
            GAME_CONFIG.MAX_ENERGY
          );
          self.trust = clamp(self.trust + trustDelta, 0, GAME_CONFIG.MAX_TRUST);
          self.panic = clamp(self.panic + panicDelta, 0, GAME_CONFIG.MAX_PANIC);
          self.pose = "EAT";
          self.poseUntil = now + 1200;

          if (isRivalDish && rivalOwnerId) {
            applyDishTheftSideEffects(
              room,
              self,
              rivalOwnerId,
              dishLabel,
              now,
              "VANISHED"
            );
          }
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

          const picked = pickLocalTableDishWithIndex(room, self, dishId, "FOOD");
          if (room.tableDishes.length > 0 && !picked) {
            throw new Error("NO FOOD PLATES REMAINING TO HOARD");
          }
          const dish = picked?.dish ?? null;
          if (dish && isDrinkDish(dish)) {
            throw new Error("DRINKS MUST BE CONSUMED ON THE SLAB");
          }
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
          if (isRivalDish) self.codeBroken = true;
          self.stats.hoardsTriggered += 1;
          self.lastAction = "STASHED UNSEALED PLATE";
          self.pose = "EAT";
          self.poseUntil = now + 900;
          room.weightAlarmFloor = self.floor;
          room.weightAlarmAt = now;

          if (isRivalDish && rivalOwnerId) {
            applyDishTheftSideEffects(
              room,
              self,
              rivalOwnerId,
              dishLabel,
              now,
              "PULLED"
            );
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
          const hungerGain =
              GAME_CONFIG.SCRAPE_HUNGER_GAIN +
              crowbarBonus +
              (self.shortedToday ? GAME_CONFIG.SHORT_SCRAPE_BONUS : 0);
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
          assertNotLooking(room, self, Date.now());
          executePassRationDownCore(room, self, now);
        });
      },

      startActivity: async (kind: RoomActivity) => {
        await runAction(() => runActivity(kind));
      },
      restAtBunk: async () => {
        await runAction(() => runActivity("REST"));
      },
      cancelActivity: async () => {
        await withSelf((_room, self) => cancelActivityCore(self));
      },
      lookAt: async (direction: LookDirection | null) => {
        await withSelf((room, self, now) => lookCore(room, self, direction, now));
      },
      patchUp: async () => {
        await withSelf((room, self, now) => patchUpCore(room, self, now));
      },
      shareFood: async () => {
        await withSelf((room, self, now) => shareFoodCore(room, self, now));
      },
      vouch: async (targetPlayerId: string) => {
        await withSelf((room, self, now) =>
          vouchCore(room, self, room.players.find((p) => p.id === targetPlayerId), now)
        );
      },
      offerBones: async () => {
        await withSelf((room, self, now) => followBones(offerBonesCore(room, self, now)));
      },
      respondBones: async (accept: boolean) => {
        await withSelf((room, self, now) => {
          const id = respondBonesCore(room, self, accept, now);
          if (id) followBones(id);
        });
      },
      pickBones: async (choice: BonesPick) => {
        await withSelf((room, self, now) => pickBonesCore(room, self, choice, now));
      },

      proposePact: async (targetPlayerId: string, kind: PactKind) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          const target = room.players.find((p) => p.id === targetPlayerId);
          if (!target) throw new Error("TARGET INMATE NOT FOUND");
          executeProposePactCore(room, self, target, kind, now);
        });
      },

      respondPact: async (pactId: string, accept: boolean) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          executeRespondPactCore(room, self, pactId, accept, now);
        });
      },

      frameDishes: async (dishIdA: string, dishIdB: string) => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          executeFrameDishesCore(room, self, dishIdA, dishIdB, now);
        });
      },

      accuse: async (targetPlayerId: string) => {
        await runAction(() => {
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          assertNotLooking(room, self, Date.now());
          const target = room.players.find((p) => p.id === targetPlayerId);
          executeAccuseCore(room, self, target, Date.now());
        });
      },

      issueWarrant: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          assertNotLooking(room, self, Date.now());
          if (executeIssueWarrantCore(room, self, now)) {
            clearScheduledTimers();
          } else {
            reconcileLockdownReadySkip(room, now + 3);
          }
        });
      },

      shoveCellmate: async () => {
        await runAction(() => {
          const now = Date.now();
          const room = roomRef.current;
          if (!room) throw new Error("ROOM NOT FOUND");
          const self = room.players.find((p) => p.id === room.selfId);
          if (!self) throw new Error("INMATE NOT FOUND");
          assertNotLooking(room, self, Date.now());
          assertSlabActionAllowed(room, self, now);
          if (self.shoveUsedThisDrop) {
            throw new Error("SHOVE ALREADY USED THIS DROP");
          }
          const cellmate = room.players.find(
            (p) => p.id !== self.id && p.alive && p.floor === self.floor
          );
          if (!cellmate) throw new Error("NO LIVING CELLMATE TO SHOVE");

          const gate = evaluateAttackGate(
            room,
            self,
            cellmate,
            GAME_CONFIG.ENERGY_COST_SHOVE
          );
          if (!gate.allowed) {
            throw new Error(
              "FORCE LOCKED — NEED HUNGER < 35, GRUDGE, FLAGGED TARGET, OR DAY 2+ AMBUSH (65+ ENR)"
            );
          }
          if (self.energy < gate.energyCost) {
            throw new Error(`NEED ${gate.energyCost} ENERGY (${gate.reason})`);
          }

          const recoil =
            now >= cellmate.restrainedUntil &&
            cellmate.hp >= GAME_CONFIG.SHOVE_HIGH_HP_THRESHOLD
              ? GAME_CONFIG.SHOVE_RECOIL_HIGH_HP
              : GAME_CONFIG.SHOVE_RECOIL_HP;
          const vicHp = strikeHp(cellmate.hp, GAME_CONFIG.SHOVE_DROP_DMG, room.day);
          const attkHp = strikeHp(self.hp, recoil, room.day);
          const melee = pickLocalMeleeSpot(cellmate);

          self.shoveUsedThisDrop = true;
          self.hp = attkHp;
          self.energy = clamp(self.energy - gate.energyCost, 0, GAME_CONFIG.MAX_ENERGY);
          self.trust = clamp(self.trust - gate.trustPenalty, 0, GAME_CONFIG.MAX_TRUST);
          self.panic = clamp(
            self.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          if (gate.isUnprovoked) {
            self.unprovokedStrikes += 1;
            self.codeBroken = true;
          }
          if (gate.isAmbush) {
            self.hostileActs += 1;
            self.crimeToday = true;
            self.bloodStained = true;
            self.repTier = "FLAGGED";
            addBloodyFloor(room, self.floor);
          }
          self.stats.damageDealt += GAME_CONFIG.SHOVE_DROP_DMG;
          self.lastAction = gate.isAmbush
            ? `AMBUSHED ${cellmate.nickname}`
            : `SHOVED ${cellmate.nickname}`;
          self.posX = melee.x;
          self.posY = melee.y;
          self.facing = melee.facing;
          self.pose = "STRIKE";
          self.poseUntil = now + 700;

          pushEvent(room, {
            day: room.day,
            type: "VIOLENCE",
            text: `THUD ON ${formatFloorCode(self.floor)} — ${self.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, -${recoil} RECOIL).`,
            floor: self.floor,
            createdAt: now,
          });

                    if (gate.isAmbush) {
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `RECEIPT // HANDS BLOOD-STAINED (SHOVE ON ${formatFloorCode(self.floor)}).`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now + 1,
            });
          }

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
            if (gate.isUnprovoked || gate.isAmbush) {
              cellmate.grudgeTargetIds = appendUnique(
                cellmate.grudgeTargetIds,
                self.id
              );
            }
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
          assertNotLooking(room, self, Date.now());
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

          const gate = evaluateAttackGate(
            room,
            self,
            cellmate,
            GAME_CONFIG.ENERGY_COST_BRAWL
          );
          if (!gate.allowed) {
            throw new Error(
              "FORCE LOCKED — NEED HUNGER < 35, GRUDGE, FLAGGED TARGET, OR DAY 2+ AMBUSH (65+ ENR)"
            );
          }
          if (self.energy < gate.energyCost) {
            throw new Error(`NEED ${gate.energyCost} ENERGY (${gate.reason})`);
          }

          const recoil =
            now < cellmate.restrainedUntil ||
            cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
              ? 0
              : GAME_CONFIG.BRAWL_RECOIL_HP;
          const vicHp = strikeHp(cellmate.hp, GAME_CONFIG.BRAWL_LOCKDOWN_DMG, room.day);
          const attkHp = strikeHp(self.hp, recoil, room.day);
          const markBlood = gate.isAmbush || gate.isUnprovoked;
          const melee = pickLocalMeleeSpot(cellmate);

          addBloodyFloor(room, self.floor);
          self.brawlUsedThisLockdown = true;
          self.hp = attkHp;
          self.energy = clamp(self.energy - gate.energyCost, 0, GAME_CONFIG.MAX_ENERGY);
          self.trust = clamp(self.trust - gate.trustPenalty, 0, GAME_CONFIG.MAX_TRUST);
          self.panic = clamp(
            self.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          if (gate.isUnprovoked) {
            self.unprovokedStrikes += 1;
            self.codeBroken = true;
          }
          if (gate.isAmbush) {
            self.hostileActs += 1;
            self.crimeToday = true;
          }
          if (markBlood) {
            self.bloodStained = true;
            self.repTier = "FLAGGED";
          }
          self.stats.damageDealt += GAME_CONFIG.BRAWL_LOCKDOWN_DMG;
          self.lastAction = gate.isAmbush
            ? `AMBUSHED ${cellmate.nickname}`
            : `BRAWLED ${cellmate.nickname}`;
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
          if (markBlood) {
            pushEvent(room, {
              day: room.day,
              type: "SYSTEM",
              text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(self.floor)}).`,
              floor: self.floor,
              visibleOnlyTo: self.id,
              createdAt: now + 1,
            });
          }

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
            if (markBlood) {
              cellmate.grudgeTargetIds = appendUnique(
                cellmate.grudgeTargetIds,
                self.id
              );
            }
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
          assertNotLooking(room, self, Date.now());
          if (Date.now() < self.restrainedUntil) {
            throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
          }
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
          assertNotLooking(room, self, Date.now());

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
            if (self.energy < GAME_CONFIG.ENERGY_COST_LACE) {
              throw new Error(`NEED ${GAME_CONFIG.ENERGY_COST_LACE} ENERGY TO LACE`);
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
              self.energy = clamp(
                self.energy - GAME_CONFIG.ENERGY_COST_LACE,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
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
            self.energy = clamp(
              self.energy - GAME_CONFIG.ENERGY_COST_LACE,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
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
            const gate = evaluateAttackGate(
              room,
              self,
              cellmate,
              GAME_CONFIG.ENERGY_COST_LACE,
              {
                isWarrant:
                  self.subRole === "ENFORCER" &&
                  !self.warrantUsedToday &&
                  cellmate.repTier === "FLAGGED",
              }
            );
            if (!gate.allowed) {
              throw new Error(
                "FORCE LOCKED — NEED HUNGER < 35, GRUDGE, FLAGGED TARGET, OR DAY 2+ AMBUSH (65+ ENR)"
              );
            }
            if (self.energy < gate.energyCost) {
              throw new Error(`NEED ${gate.energyCost} ENERGY (${gate.reason})`);
            }

            const melee = pickLocalMeleeSpot(cellmate);
            const markBlood = gate.isAmbush || gate.isUnprovoked;
            const usedWarrant = gate.reason === "JUSTICE WARRANT";
            self.posX = melee.x;
            self.posY = melee.y;
            self.facing = melee.facing;
            self.pose = "STRIKE";
            self.poseUntil = now + 900;
            const newHp = strikeHp(cellmate.hp, GAME_CONFIG.CROWBAR_DAMAGE, room.day);
            addBloodyFloor(room, self.floor);
            self.itemChargesLeft = 0;
            self.energy = clamp(
              self.energy - gate.energyCost,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
            self.trust = clamp(
              self.trust - gate.trustPenalty,
              0,
              GAME_CONFIG.MAX_TRUST
            );
            self.panic = clamp(
              self.panic + GAME_CONFIG.CROWBAR_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (usedWarrant) {
              self.warrantUsedToday = true;
              self.deedToday = true;
            }
            if (gate.isUnprovoked) {
              self.unprovokedStrikes += 1;
              self.codeBroken = true;
            }
            if (gate.isAmbush) {
              self.hostileActs += 1;
              self.crimeToday = true;
            }
            if (markBlood) {
              self.bloodStained = true;
              self.repTier = "FLAGGED";
            }
            self.stats.damageDealt += GAME_CONFIG.CROWBAR_DAMAGE;
            self.lastAction = usedWarrant
              ? "JUSTICE WARRANT"
              : gate.isAmbush
              ? "AMBUSH STRIKE"
              : "CROWBAR STRIKE";

            pushEvent(room, {
              day: room.day,
              type: "VIOLENCE",
              text: `${usedWarrant ? "JUSTICE WARRANT" : "METALLIC IMPACT"} ON ${formatFloorCode(self.floor)} — ${self.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
              floor: self.floor,
              createdAt: now,
            });
            if (markBlood) {
              pushEvent(room, {
                day: room.day,
                type: "SYSTEM",
                text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(self.floor)}).`,
                floor: self.floor,
                visibleOnlyTo: self.id,
                createdAt: now + 1,
              });
            }

            if (newHp <= 0) {
              handleKillAndLoot(
                room,
                self,
                cellmate,
                `BLUNT TRAUMA (CROWBAR — ${self.nickname})`,
                now + 2,
                usedWarrant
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
              if (markBlood) {
                cellmate.grudgeTargetIds = appendUnique(
                  cellmate.grudgeTargetIds,
                  self.id
                );
              }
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
            if (now < self.restrainedUntil) {
              throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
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
            if (self.energy < GAME_CONFIG.ENERGY_COST_WINCH) {
              throw new Error(
                `NEED ${GAME_CONFIG.ENERGY_COST_WINCH} ENERGY FOR WINCH`
              );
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
              self.energy = clamp(
                self.energy - GAME_CONFIG.ENERGY_COST_WINCH,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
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
              victim.grudgeTargetIds = appendUnique(victim.grudgeTargetIds, self.id);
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
            self.energy = clamp(
              self.energy - GAME_CONFIG.ENERGY_COST_WINCH,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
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
            target.grudgeTargetIds = appendUnique(target.grudgeTargetIds, self.id);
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
          assertNotLooking(room, self, Date.now());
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
          const cctvCost =
            self.trust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
              ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
              : GAME_CONFIG.ENERGY_COST_CCTV;
          if (self.energy < cctvCost) {
            throw new Error(`NEED ${cctvCost} ENERGY FOR CCTV PEEK`);
          }

          if (!isSoloCell) self.cctvChargesLeft -= 1;
          self.cctvUsedThisDrop = true;
          self.energy = clamp(self.energy - cctvCost, 0, GAME_CONFIG.MAX_ENERGY);
          self.stats.cctvScans += 1;
          self.lastAction = `CCTV PEEK ${formatFloorCode(room.slabFloor)}`;
          room.cctvPeeks.push({
            viewerId: self.id,
            targetFloor: room.slabFloor,
            expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
          });
          flagThievesCaughtOnCctv(room, room.slabFloor, self.id, now);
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
          room.ledgerOrder = 0;
          room.ledgerRavagers = 0;
          room.bones = [];
          room.activePacts = [];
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

  const livePositionsRef = useRef<Map<string, LiveRemotePosition>>(new Map());

  return {
    mode: "LOCAL_SIM",
    room: snapshot,
    error,
    busy,
    createRoom,
    joinRoom,
    actions,
    livePositionsRef,
    relayConnected: false,
    movementTransport: "LOCAL",
  };
}
