import {
  internalMutationGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
  type DataModelFromSchemaDefinition,
  type DocumentByName,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type MutationBuilder,
  type QueryBuilder,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import type schema from "./schema";
import {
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
  getTablePerimeterSpot,
  LOADOUT_ITEMS,
  QUICK_PINGS,
  RANK_THRESHOLDS,
  SLAB_DISH_CATALOG,
  type AlignmentId,
  type CommsMode,
  type DishKind,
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
  type TableItemKind,
  type ThermalMode,
  MAX_DAYS_OPTIONS,
  projectPublicLastAction,
} from "../src/config/game";
import {
  accusationOutcome,
  accusationText,
  isScoringToday,
  fadedReputation,
  ledgerWinner,
  strikeHp,
  selectShorted,
  settleLedger,
  downtimeView,
  eyewitnessText,
  freeActionsLeft,
  isInterrupted,
  lookedFloor,
  vouchTrustDelta,
} from "../src/lib/rules";
import type { FreeAction } from "../src/types/game";
import { assertNotLooking, startActivityCore } from "./activity";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type QueryCtx = GenericQueryCtx<DataModel>;
type MutationCtx = GenericMutationCtx<DataModel>;

const query = queryGeneric as QueryBuilder<DataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<DataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<
  DataModel,
  "internal"
>;

export type RoomId = GenericId<"rooms">;
export type PlayerId = GenericId<"players">;
export type RoleId = "INMATE" | "SMUGGLER" | "GLUTTON" | "KEEPER";
export type { AlignmentId, SubRoleId, RepTier, PactKind, PactStatus };
export type IntercomChannel = "ABOVE" | "CELL" | "BELOW" | "DEAD";
export type WinnerType =
  | "SURVIVORS"
  | "LAST_ALIVE"
  | "SMUGGLER"
  | "ALL_DEAD"
  | "GLUTTON_DOMINANT"
  | "ORDER_WIN"
  | "RAVAGERS_WIN";
export type ThermalChoice = "DUMP" | "FORCE_EAT" | "SEAL";
export type ItemUseMode =
  | "STRIKE"
  | "INTIMIDATE"
  | "CONSUME"
  | "LACE_SLAB"
  | "RESTRAIN"
  | "WINCH_DROP"
  | "WINCH_RAID"
  | "WINCH_SNAG"
  | "WINCH_LOCK";

export interface ManifestEntry {
  slot: number;
  plateId: PlateId;
  ownerId?: PlayerId;
  ownerLabel: string;
  status: "ON_SLAB" | "TAKEN" | "GHOST";
  takenOnFloor?: number;
}

export interface PlayerStats {
  daysSurvived: number;
  damageDealt: number;
  rationsShared: number;
  hoardsTriggered: number;
  traysBreached: number;
  scrapsTaken: number;
  cctvScans: number;
}

export type RoomDoc = DocumentByName<DataModel, "rooms">;
export type PlayerDoc = DocumentByName<DataModel, "players">;
export type PactDoc = NonNullable<RoomDoc["activePacts"]>[number];
type EventDoc = DocumentByName<DataModel, "events">;
type MessageDoc = DocumentByName<DataModel, "messages">;
type CctvPeekDoc = DocumentByName<DataModel, "cctvPeeks">;
type HallucinationDoc = DocumentByName<DataModel, "hallucinations">;

const advancePhaseRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; expectedToken: number },
  null
>("game:advancePhase");

const resolveThermalTimeoutsRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; expectedToken: number },
  null
>("game:resolveThermalTimeouts");

const runBotTickRef = makeFunctionReference<
  "mutation",
  {
    roomId: RoomId;
    expectedToken: number;
    isFollowUp?: boolean;
    floorStartedAt?: number;
  },
  null
>("bots:runBotTick");

export function getDropDurationMs(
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

function getEffectiveMaxDays(room: RoomDoc): number {
  return room.maxDays ?? GAME_CONFIG.MAX_DAYS;
}

export type TableDishDoc = NonNullable<RoomDoc["tableDishes"]>[number];

export function defaultDishKindForIndex(idx: number): DishKind {
  return SLAB_DISH_CATALOG[Math.abs(idx) % SLAB_DISH_CATALOG.length].kind;
}

export function isValidDishKind(kind: string): kind is DishKind {
  return SLAB_DISH_CATALOG.some((d) => d.kind === kind);
}

export function resolvePlayerDishKind(player: PlayerDoc, fallbackIdx: number): DishKind {
  if (player.preferredDish && isValidDishKind(player.preferredDish)) {
    return player.preferredDish;
  }
  return defaultDishKindForIndex(fallbackIdx);
}

export function computeMeleeSpot(target: { posX?: number; posY?: number }): {
  x: number;
  y: number;
  facing: "UP" | "DOWN" | "LEFT" | "RIGHT";
} {
  const tx = target.posX ?? CELL_WORLD.SPAWN_SLOTS[0].x;
  const ty = target.posY ?? CELL_WORLD.SPAWN_SLOTS[0].y;
  const side = tx >= 0 ? -34 : 34;
  const clamped = clampToCellWalkable(tx + side, ty);
  return { x: clamped.x, y: clamped.y, facing: side < 0 ? "RIGHT" : "LEFT" };
}

export function computeShoveKnockback(victim: {
  posX?: number;
  posY?: number;
}): {
  x: number;
  y: number;
  facing: "UP" | "DOWN" | "LEFT" | "RIGHT";
} {
  const vx = victim.posX ?? CELL_WORLD.SPAWN_SLOTS[0].x;
  const vy = victim.posY ?? CELL_WORLD.SPAWN_SLOTS[0].y;
  const len = Math.hypot(vx, vy);
  // Push ~58 world units radially away from the central Slab table (0, 0)
  const dirX = len > 1 ? vx / len : 0;
  const dirY = len > 1 ? vy / len : 1;
  const clamped = clampToCellWalkable(vx + dirX * 58, vy + dirY * 58);
  const facing: "UP" | "DOWN" | "LEFT" | "RIGHT" =
    Math.abs(dirY) >= Math.abs(dirX)
      ? dirY >= 0
        ? "UP"
        : "DOWN"
      : dirX >= 0
      ? "LEFT"
      : "RIGHT";
  return { x: clamped.x, y: clamped.y, facing };
}

export function isSmugglerModeActive(
  room: Pick<RoomDoc, "smugglerEnabled">,
  totalPlayers: number
): boolean {
  return (
    Boolean(room.smugglerEnabled) &&
    totalPlayers >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS
  );
}

export function calcDrinkPotencyPct(
  slabFloor: number,
  totalFloors: number
): number {
  const midPit = Math.ceil(Math.max(1, totalFloors) / 2);
  const stepsPastMid = Math.max(0, slabFloor - midPit);
  return Math.max(
    20,
    Math.round((1 - stepsPastMid * GAME_CONFIG.DRINK_MIDPIT_DECAY_PCT) * 100)
  );
}

export interface AttackGateResult {
  allowed: boolean;
  reason: string;
  energyCost: number;
  trustPenalty: number;
  isAmbush: boolean;
  isUnprovoked: boolean;
}

export function evaluateAttackGate(
  room: Pick<RoomDoc, "day">,
  attacker: PlayerDoc,
  target: PlayerDoc,
  baseEnergyCost: number,
  options?: { isWarrant?: boolean }
): AttackGateResult {
  const grudgeIds = attacker.grudgeTargetIds ?? [];
  const hasGrudge = grudgeIds.includes(target._id);
  const isTargetMarked =
    target.repTier === "FLAGGED" ||
    Boolean(target.bloodStained) ||
    Boolean(target.scar);

  // 1. Enforcer Warrant / Proven Justice (ORDER vs publicly marked target)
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

  // 2. Grudge Token (victim retaliating against thief / pact breaker)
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

  // 3. Starvation Rage (HGR < 35)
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

  // 4. Ravagers Ambush (Day 2+ & ENR >= 65)
  if (
    attacker.alignment === "RAVAGERS" &&
    room.day >= GAME_CONFIG.AMBUSH_MIN_DAY &&
    (attacker.energy ?? GAME_CONFIG.START_ENERGY) >= GAME_CONFIG.AMBUSH_MIN_ENERGY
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

export function pickTableDish(
  room: RoomDoc,
  player: PlayerDoc,
  dishId?: string,
  categoryFilter?: "FOOD" | "DRINK"
): { dishes: NonNullable<RoomDoc["tableDishes"]>; index: number } | null {
  const dishes = room.tableDishes;
  if (!dishes || dishes.length === 0) return null;
  if (dishId) {
    const exactIdx = dishes.findIndex((d) => d.id === dishId && !d.eaten);
    if (exactIdx !== -1) {
      if (categoryFilter) {
        const cat = dCategory(dishes[exactIdx]);
        if (cat !== categoryFilter) {
          return { dishes, index: exactIdx };
        }
      }
      return { dishes, index: exactIdx };
    }
  }
  const px = player.posX ?? CELL_WORLD.SPAWN_SLOTS[0].x;
  const py = player.posY ?? CELL_WORLD.SPAWN_SLOTS[0].y;
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < dishes.length; i++) {
    if (dishes[i].eaten) continue;
    if (categoryFilter && dCategory(dishes[i]) !== categoryFilter) continue;
    const pos = dishNormToWorld(dishes[i].normX, dishes[i].normY);
    const dist = Math.hypot(pos.x - px, pos.y - py);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return null;
  return { dishes, index: bestIdx };
}

function dCategory(d: TableDishDoc): "FOOD" | "DRINK" {
  return d.itemCategory === "DRINK" ? "DRINK" : "FOOD";
}

export function deriveManifestFromDishes(
  dishes: TableDishDoc[],
  players: PlayerDoc[]
): ManifestEntry[] {
  const byId = new Map<string, PlayerDoc>();
  for (const p of players) byId.set(String(p._id), p);
  const result: ManifestEntry[] = [];
  for (let idx = 0; idx < dishes.length; idx++) {
    const d = dishes[idx];
    if (dCategory(d) === "DRINK") continue;
    const owner = d.ownerId ? byId.get(String(d.ownerId)) : undefined;
    const isGhost = !d.eaten && !d.ownerId;
    result.push({
      slot: idx,
      plateId: owner?.chosenPlate ?? CHOSEN_PLATES[idx % CHOSEN_PLATES.length].id,
      ownerId: d.ownerId,
      ownerLabel: d.ownerLabel ?? "PIT RATION",
      status: d.eaten ? ("TAKEN" as const) : isGhost ? ("GHOST" as const) : ("ON_SLAB" as const),
      takenOnFloor: d.eatenFloor,
    });
  }
  return result;
}

export function syncManifestForDish(
  manifest: ManifestEntry[] | undefined,
  dishIndex: number,
  floor: number
): ManifestEntry[] {
  if (!manifest || manifest.length === 0) return [];
  return manifest.map((m) =>
    m.slot === dishIndex
      ? { ...m, status: "TAKEN" as const, takenOnFloor: floor }
      : m
  );
}

export function markVictimDishesGhost(
  dishes: RoomDoc["tableDishes"] | undefined,
  victim: PlayerDoc
): TableDishDoc[] {
  if (!dishes) return [];
  return dishes.map((d) =>
    !d.eaten && dCategory(d) !== "DRINK" && d.ownerId === victim._id
      ? {
          ...d,
          ownerId: undefined,
          ownerLabel: `EMPTY SEAT // ${victim.nickname}`,
        }
      : d
  );
}

const itemValidator = v.union(
  v.literal("CROWBAR"),
  v.literal("PILLS"),
  v.literal("TAINTED_CAN"),
  v.literal("ZIP_TIES"),
  v.literal("WINCH_CABLE")
);

const intercomChannelValidator = v.union(
  v.literal("ABOVE"),
  v.literal("CELL"),
  v.literal("BELOW"),
  v.literal("DEAD")
);

const itemUseModeValidator = v.union(
  v.literal("STRIKE"),
  v.literal("INTIMIDATE"),
  v.literal("CONSUME"),
  v.literal("LACE_SLAB"),
  v.literal("RESTRAIN"),
  v.literal("WINCH_DROP"),
  v.literal("WINCH_RAID"),
  v.literal("WINCH_SNAG"),
  v.literal("WINCH_LOCK")
);

const lobbyPresetValidator = v.union(v.literal("PURIST"), v.literal("HYBRID"));
const commsModeValidator = v.union(
  v.literal("OPEN_DISCORD"),
  v.literal("STRICT_SHAFT")
);
const plateIdValidator = v.union(
  v.literal("IRON_SKILLET"),
  v.literal("BONE_BROTH"),
  v.literal("SALT_PORK"),
  v.literal("RICE_MASH"),
  v.literal("HARD_BISCUIT"),
  v.literal("TINNED_FIG"),
  v.literal("CANNED_PEAR"),
  v.literal("SPICED_STEW"),
  v.literal("CHARRED_ROAST"),
  v.literal("COLD_LENTILS")
);
const dishKindValidator = v.union(
  v.literal("ROAST_FOWL"),
  v.literal("RIB_ROAST"),
  v.literal("STEW_POT"),
  v.literal("BREAD_LOAF"),
  v.literal("FRUIT_BOWL"),
  v.literal("CAKE_TIER"),
  v.literal("WINE_DECANT"),
  v.literal("CANNED_HASH")
);
const thermalChoiceValidator = v.union(
  v.literal("DUMP"),
  v.literal("FORCE_EAT"),
  v.literal("SEAL")
);
const quickPingValidator = v.union(
  v.literal("SAVE MINE"),
  v.literal("MERCY"),
  v.literal("CODE BREAKER?"),
  v.literal("CRACK TRAY")
);
const pactKindValidator = v.union(
  v.literal("SAVE_MY_PLATE"),
  v.literal("SEND_DRINK"),
  v.literal("HOLD_THIEF")
);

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

export function getInitialItemCharges(item: ItemId): number {
  if (item === "PILLS") return GAME_CONFIG.PILLS_USES;
  if (item === "ZIP_TIES") return GAME_CONFIG.ZIP_TIES_USES;
  return 1;
}

export function getThermalMode(day: number): ThermalMode {
  return day % 2 === 0 ? "SCORCH" : "CRYO_FREEZE";
}

export function getScarForDay(day: number): ScarKind {
  return getThermalMode(day) === "SCORCH" ? "SCORCHED" : "FROSTBIT";
}

export function getPlateLabel(plateId: PlateId): string {
  return CHOSEN_PLATES.find((p) => p.id === plateId)?.label ?? plateId;
}

export function defaultStats(): PlayerStats {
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

export function getStats(player: PlayerDoc): PlayerStats {
  return {
    ...defaultStats(),
    ...(player.stats ?? {}),
  };
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeNickname(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, "")
    .slice(0, 16)
    .trim();
  if (!cleaned) {
    throw new ConvexError("ENTER YOUR NAME TO JOIN");
  }
  return cleaned;
}

/** Walking only writes `playerPositions`; `players.posX/posY` stay at the last server-set spot. */
export async function getLivePosition(
  ctx: MutationCtx,
  player: PlayerDoc
): Promise<{ posX?: number; posY?: number }> {
  const row = await ctx.db
    .query("playerPositions")
    .withIndex("by_player", (q) => q.eq("playerId", player._id))
    .first();
  return row && row.floor === player.floor
    ? { posX: row.x, posY: row.y }
    : { posX: player.posX, posY: player.posY };
}

/** Moves a walking player's row so peers see a server-side push at once. */
export async function setLivePosition(
  ctx: MutationCtx,
  player: PlayerDoc,
  spot: { x: number; y: number; facing: string },
  now: number
): Promise<void> {
  const row = await ctx.db
    .query("playerPositions")
    .withIndex("by_player", (q) => q.eq("playerId", player._id))
    .first();
  if (!row) return;
  await ctx.db.patch(row._id, {
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    facing: spot.facing,
    updatedAt: Math.max(now, row.updatedAt + 1),
  });
}

async function clearPlayerPosition(
  ctx: MutationCtx,
  playerId: PlayerDoc["_id"]
): Promise<void> {
  const row = await ctx.db
    .query("playerPositions")
    .withIndex("by_player", (q) => q.eq("playerId", playerId))
    .first();
  if (row) await ctx.db.delete(row._id);
}

async function clearRoomPositions(
  ctx: MutationCtx,
  roomId: RoomId
): Promise<void> {
  const rows = await ctx.db
    .query("playerPositions")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .collect();
  for (const row of rows) {
    await ctx.db.delete(row._id);
  }
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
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
    activity: undefined,
    look: undefined,
    vouchedFor: undefined,
    bonesOffered: false,
  };
}

/**
 * Banks one point per living inmate who scored, then clears the crime/deed
 * flags, so settling the same day twice changes nothing.
 */
async function settleLedgerForRoom(
  ctx: MutationCtx,
  roomId: RoomId
): Promise<{ ledgerOrder: number; ledgerRavagers: number }> {
  const room = (await ctx.db.get(roomId)) as RoomDoc;
  const players = await getRoomPlayers(ctx, roomId);
  for (const p of players) {
    if (!p.vouchedFor) continue;
    const target = players.find((q) => q._id === p.vouchedFor);
    if (target && p.alive) {
      p.trust = clamp(
        (p.trust ?? GAME_CONFIG.START_TRUST) + vouchTrustDelta(target),
        0,
        GAME_CONFIG.MAX_TRUST
      );
    }
    await ctx.db.patch(p._id, { vouchedFor: undefined, trust: p.trust });
  }
  const settled = settleLedger(players);
  for (const p of settled.scorers) {
    await ctx.db.patch(p._id, { ledgerPoints: (p.ledgerPoints ?? 0) + 1 });
  }
  for (const p of players) {
    if (p.crimeToday || p.deedToday) {
      await ctx.db.patch(p._id, { crimeToday: false, deedToday: false });
    }
  }
  const totals = {
    ledgerOrder: (room.ledgerOrder ?? 0) + settled.order,
    ledgerRavagers: (room.ledgerRavagers ?? 0) + settled.ravagers,
  };
  await ctx.db.patch(roomId, totals);
  return totals;
}

function createFreshPlayerFields(
  item: ItemId,
  chosenPlate: PlateId,
  joinedAt: number,
  preferredDish: DishKind = SLAB_DISH_CATALOG[0].kind
) {
  return {
    role: "INMATE" as RoleId,
    alive: true,
    floor: 0,
    slotIndex: 0,
    hp: GAME_CONFIG.START_HP,
    hunger: GAME_CONFIG.START_HUNGER,
    panic: GAME_CONFIG.START_PANIC,
    item,
    itemChargesLeft: getInitialItemCharges(item),
    pocketRations: 0,
    cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
    cctvUsedThisDrop: false,
    restrainedUntil: 0,
    intimidatedUntil: 0,
    poisonedPending: false,
    poisonedLingering: false,
    lastAction: "AWAITING DROP",
    deathReason: undefined,
    joinedAt,
    chosenPlate,
    preferredDish,
    scar: undefined,
    bloodStained: false,
    codeBroken: false,
    gluttonQuota: 0,
    weightPenalty: false,
    attackedByIdsToday: [] as PlayerId[],
    prevFloor: undefined,
    pendingThermal: false,
    shovedUntil: 0,
    shoveUsedThisDrop: false,
    brawlUsedThisLockdown: false,
    lockdownReady: false,
    score: 0,
    stats: defaultStats(),
    // Additive V3 defaults
    alignment: "ORDER" as AlignmentId,
    subRole: "HONEST_HAND" as SubRoleId,
    energy: GAME_CONFIG.START_ENERGY,
    trust: GAME_CONFIG.START_TRUST,
    repTier: "CLEAN" as RepTier,
    hostileActs: 0,
    unprovokedStrikes: 0,
    restedToday: false,
    grudgeTargetIds: [] as PlayerId[],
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

async function getRoom(
  ctx: QueryCtx | MutationCtx,
  roomId: RoomId
): Promise<RoomDoc | null> {
  return await ctx.db.get(roomId);
}

async function getRoomPlayers(
  ctx: QueryCtx | MutationCtx,
  roomId: RoomId
): Promise<PlayerDoc[]> {
  return await ctx.db
    .query("players")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .collect();
}

async function getPlayerBySession(
  ctx: QueryCtx | MutationCtx,
  roomId: RoomId,
  sessionId: string
): Promise<PlayerDoc | null> {
  return await ctx.db
    .query("players")
    .withIndex("by_room_session", (q) =>
      q.eq("roomId", roomId).eq("sessionId", sessionId)
    )
    .first();
}

export async function logEvent(
  ctx: MutationCtx,
  entry: {
    roomId: RoomId;
    day: number;
    type: EventDoc["type"];
    text: string;
    floor?: number;
    visibleOnlyTo?: PlayerId;
    createdAt: number;
  }
): Promise<void> {
  await ctx.db.insert("events", entry);
}

export async function spawnHallucinationForPlayer(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  allPlayers: PlayerDoc[],
  now: number
): Promise<void> {
  const isAlarm = Math.random() < 0.45;
  if (isAlarm) {
    const text =
      HALLUCINATION_ALARMS[
        Math.floor(Math.random() * HALLUCINATION_ALARMS.length)
      ];
    await ctx.db.insert("hallucinations", {
      roomId: room._id,
      targetPlayerId: player._id,
      day: room.day,
      kind: "ALARM",
      text,
      floor: player.floor,
      createdAt: now,
    });
    return;
  }

  const validChannels: ("ABOVE" | "CELL" | "BELOW")[] = ["CELL"];
  if (player.floor > 1) validChannels.push("ABOVE");
  if (player.floor < room.totalFloors) validChannels.push("BELOW");
  const channel =
    validChannels[Math.floor(Math.random() * validChannels.length)];

  const others = allPlayers.filter((p) => p._id !== player._id && p.alive);
  const fakeSender =
    others.length > 0
      ? others[Math.floor(Math.random() * others.length)].nickname
      : "STATIC";
  const text =
    HALLUCINATION_INTERCOMS[
      Math.floor(Math.random() * HALLUCINATION_INTERCOMS.length)
    ];

  await ctx.db.insert("hallucinations", {
    roomId: room._id,
    targetPlayerId: player._id,
    day: room.day,
    kind: "INTERCOM",
    channel,
    senderName: fakeSender,
    text,
    floor: player.floor,
    createdAt: now,
  });
}

export function buildOrderedDishOwners(alive: PlayerDoc[]): PlayerDoc[] {
  const grouped = new Map<number, PlayerDoc[]>();
  for (const p of alive) {
    const list = grouped.get(p.floor) ?? [];
    list.push(p);
    grouped.set(p.floor, list);
  }
  const floorsDesc = [...grouped.keys()].sort((a, b) => b - a);
  const ordered: PlayerDoc[] = [];
  for (const f of floorsDesc) {
    ordered.push(...shuffleInPlace([...(grouped.get(f) ?? [])]));
  }
  return ordered;
}

export function buildDailyDishesAndManifest(
  day: number,
  alive: PlayerDoc[],
  _rationsTotal?: number
): { tableDishes: TableDishDoc[]; manifest: ManifestEntry[]; rationsTotal: number } {
  const ordered = buildOrderedDishOwners(alive.filter((p) => !p.shortedToday));
  const owners: TableDishOwner<PlayerId>[] = ordered.map((p, i) => ({
    id: p._id,
    label: p.nickname,
    dishKind: resolvePlayerDishKind(p, i),
  }));
  const drinkCount = Math.min(4, Math.max(3, Math.floor(alive.length / 2)));
  const generated = generateCircularBanquet(day, owners, drinkCount);
  const tableDishes: TableDishDoc[] = generated.map((d) => ({
    ...d,
    poisonedByPlayerId: undefined,
  }));
  const manifest = deriveManifestFromDishes(tableDishes, alive);
  return { tableDishes, manifest, rationsTotal: tableDishes.length };
}

export function buildManifestForDay(
  alive: PlayerDoc[],
  rationsTotal: number
): ManifestEntry[] {
  const ordered = buildOrderedDishOwners(alive);
  const manifest: ManifestEntry[] = [];
  for (let i = 0; i < rationsTotal && i < ordered.length; i++) {
    const p = ordered[i];
    manifest.push({
      slot: i,
      plateId: p.chosenPlate ?? CHOSEN_PLATES[i % CHOSEN_PLATES.length].id,
      ownerId: p._id,
      ownerLabel: p.nickname,
      status: "ON_SLAB",
      takenOnFloor: undefined,
    });
  }
  return manifest;
}

export function markVictimManifestGhost(
  manifest: ManifestEntry[] | undefined,
  victim: PlayerDoc
): ManifestEntry[] {
  if (!manifest) return [];
  return manifest.map((m) =>
    m.status === "ON_SLAB" && m.ownerId === victim._id
      ? {
          slot: m.slot,
          plateId: m.plateId,
          ownerId: undefined,
          ownerLabel: `EMPTY SEAT // ${victim.nickname}`,
          status: "GHOST" as const,
          takenOnFloor: m.takenOnFloor,
        }
      : m
  );
}

export function consumeManifestPlate(
  manifest: ManifestEntry[],
  actor: PlayerDoc,
  preferOwn: boolean
): {
  updated: ManifestEntry[];
  plate: ManifestEntry | null;
  isOwnPlate: boolean;
  isRivalPlate: boolean;
  isGhostPlate: boolean;
} {
  const available = manifest.filter(
    (m) => m.status === "ON_SLAB" || m.status === "GHOST"
  );
  if (available.length === 0) {
    return {
      updated: manifest,
      plate: null,
      isOwnPlate: false,
      isRivalPlate: false,
      isGhostPlate: false,
    };
  }

  let chosen: ManifestEntry | undefined;
  if (preferOwn) {
    chosen = available.find(
      (m) => m.status === "ON_SLAB" && m.ownerId === actor._id
    );
  } else {
    chosen = available.find(
      (m) => m.status === "ON_SLAB" && m.ownerId && m.ownerId !== actor._id
    );
  }
  if (!chosen) {
    chosen = available.find((m) => m.status === "ON_SLAB") ?? available[0];
  }

  const isGhostPlate = chosen.status === "GHOST" || !chosen.ownerId;
  const isOwnPlate = !isGhostPlate && chosen.ownerId === actor._id;
  const isRivalPlate = !isGhostPlate && !isOwnPlate;

  const updated = manifest.map((m) =>
    m.slot === chosen!.slot
      ? { ...m, status: "TAKEN" as const, takenOnFloor: actor.floor }
      : m
  );

  return {
    updated,
    plate: chosen,
    isOwnPlate,
    isRivalPlate,
    isGhostPlate,
  };
}

export function isSelfDefenseAction(
  attacker: PlayerDoc,
  victim: PlayerDoc
): boolean {
  const attackedBy = attacker.attackedByIdsToday ?? [];
  return (
    attackedBy.includes(victim._id) ||
    Boolean(victim.bloodStained) ||
    Boolean(victim.scar)
  );
}

export function addBloodyFloor(
  bloodyFloors: number[] | undefined,
  floor: number
): number[] {
  const set = new Set(bloodyFloors ?? []);
  set.add(floor);
  return [...set].sort((a, b) => a - b);
}

function appendUniqueId(list: PlayerId[] | undefined, id: PlayerId): PlayerId[] {
  const current = list ?? [];
  return current.includes(id) ? current : [...current, id];
}

export interface SeededRoleAssignment {
  role: RoleId;
  alignment: AlignmentId;
  subRole: SubRoleId;
}

export function seedAlignmentsAndRoles(
  players: PlayerDoc[],
  smugglerEnabled: boolean
): Map<PlayerId, SeededRoleAssignment> {
  const result = new Map<PlayerId, SeededRoleAssignment>();
  const shuffled = shuffleInPlace([...players]);
  const n = shuffled.length;
  if (n === 0) return result;

  const orderCount = Math.ceil(n / 2);
  const orderGroup = shuffled.slice(0, orderCount);
  const ravagerGroup = shuffled.slice(orderCount);

  orderGroup.forEach((p, idx) => {
    let subRole: SubRoleId = "HONEST_HAND";
    let role: RoleId = "INMATE";
    if (n >= 6 && idx === 0) {
      subRole = "WITNESS";
      role = "KEEPER";
    } else if (n >= 8 && idx === 1) {
      subRole = "ENFORCER";
      role = "INMATE";
    }
    result.set(p._id, { role, alignment: "ORDER", subRole });
  });

  ravagerGroup.forEach((p, idx) => {
    let subRole: SubRoleId = "SCAVENGER";
    let role: RoleId = "INMATE";
    if (n >= 6 && idx === 0) {
      subRole = "GLUTTON";
      role = "GLUTTON";
    } else if (n >= 8 && idx === 1) {
      subRole = "SABOTEUR";
      role = "INMATE";
    }
    result.set(p._id, { role, alignment: "RAVAGERS", subRole });
  });

  // Optional SMUGGLER swap ONLY when smugglerEnabled && N >= 10
  if (smugglerEnabled && n >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS) {
    const candidate =
      shuffled.find((p) => {
        const a = result.get(p._id);
        return a?.subRole === "HONEST_HAND" || a?.subRole === "SCAVENGER";
      }) ?? shuffled[shuffled.length - 1];
    const prev = result.get(candidate._id)!;
    result.set(candidate._id, {
      ...prev,
      subRole: "SMUGGLER",
      role: "SMUGGLER",
    });
  }

  return result;
}

export async function applyDishTheftSideEffects(
  ctx: MutationCtx,
  room: RoomDoc,
  thief: PlayerDoc,
  rivalOwnerId: PlayerId,
  dishLabel: string,
  players: PlayerDoc[],
  now: number,
  verb: "VANISHED" | "PULLED"
): Promise<{ caughtOnCctv: boolean; isSoloTheft: boolean; thiefFlagged: boolean }> {
  const floorOccupants = players.filter(
    (p) => p.alive && p.floor === thief.floor
  );
  const isSoloTheft = floorOccupants.length === 1;

  const activePeeks = (await ctx.db
    .query("cctvPeeks")
    .withIndex("by_room", (q) => q.eq("roomId", room._id))
    .collect()) as CctvPeekDoc[];
  const watchers = activePeeks.filter(
    (pk) => pk.targetFloor === thief.floor && pk.expiresAt > now
  );
  const caughtOnCctv = watchers.length > 0;
  const thiefFlagged = isSoloTheft || caughtOnCctv;

  for (const viewer of players) {
    if (viewer._id !== thief._id && lookedFloor(room, viewer, now) === thief.floor) {
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "ALARM",
        text: eyewitnessText(thief.nickname, dishLabel, formatFloorCode(thief.floor)),
        floor: thief.floor,
        visibleOnlyTo: viewer._id,
        createdAt: now + 2,
      });
    }
  }

  thief.stoleToday = true;
  thief.crimeToday = true;
  if (thiefFlagged) thief.caughtToday = true;
  await ctx.db.patch(thief._id, {
    stoleToday: true,
    crimeToday: true,
    ...(thiefFlagged ? { caughtToday: true } : {}),
  });
  if (caughtOnCctv) {
    for (const pk of watchers) {
      await ctx.db.patch(pk.viewerId, { deedToday: true });
      const viewer = players.find((p) => p._id === pk.viewerId);
      if (viewer) viewer.deedToday = true;
    }
  }

  // Floor-only theft receipt to owner (never auto-names thief on 2-person floor)
  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "ALARM",
    text: `THEFT RECEIPT // YOUR ${dishLabel} ${verb} ON ${formatFloorCode(thief.floor)}.`,
    floor: thief.floor,
    visibleOnlyTo: rivalOwnerId,
    createdAt: now + 1,
  });

  // Update victim grudge + stolenFromCount + GRUDGE FURY check
  const victim = players.find((p) => p._id === rivalOwnerId);
  if (victim) {
    const nextGrudge = appendUniqueId(victim.grudgeTargetIds, thief._id);
    const nextStolenCount = (victim.stolenFromCount ?? 0) + 1;
    const triggerGrudgeFury =
      victim.alive && victim.hunger === 0 && nextStolenCount >= 2;
    const nextVictimEnergy = triggerGrudgeFury
      ? clamp(
          (victim.energy ?? GAME_CONFIG.START_ENERGY) +
            GAME_CONFIG.GRUDGE_FURY_ENERGY,
          0,
          GAME_CONFIG.MAX_ENERGY
        )
      : victim.energy;
    victim.grudgeTargetIds = nextGrudge;
    victim.stolenFromCount = nextStolenCount;
    if (triggerGrudgeFury) {
      victim.energy = nextVictimEnergy;
    }
    await ctx.db.patch(victim._id, {
      grudgeTargetIds: nextGrudge,
      stolenFromCount: nextStolenCount,
      ...(triggerGrudgeFury ? { energy: nextVictimEnergy } : {}),
    });
    if (triggerGrudgeFury) {
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "ALARM",
        text: `GRUDGE FURY // REPEATED THEFT AT 0 HGR GRANTED +${GAME_CONFIG.GRUDGE_FURY_ENERGY} ENR.`,
        floor: victim.floor,
        visibleOnlyTo: victim._id,
        createdAt: now + 2,
      });
    }
  }

  // Evidence-only repTier updates: mark roomates SUSPECT if unverified, FLAGGED if solo/CCTV caught
  if (thiefFlagged) {
    thief.repTier = "FLAGGED";
    await ctx.db.patch(thief._id, { repTier: "FLAGGED" });
    if (caughtOnCctv) {
      for (const pk of watchers) {
        await logEvent(ctx, {
          roomId: room._id,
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
      if ((occ.repTier ?? "CLEAN") === "CLEAN") {
        occ.repTier = "SUSPECT";
        await ctx.db.patch(occ._id, { repTier: "SUSPECT" });
      }
    }
  }

  return { caughtOnCctv, isSoloTheft, thiefFlagged };
}

export async function flagThievesCaughtOnCctv(
  ctx: MutationCtx,
  room: RoomDoc,
  targetFloor: number,
  viewerId: PlayerId,
  players: PlayerDoc[],
  now: number
): Promise<number> {
  const dishes = room.tableDishes ?? [];
  const floorOccupants = players.filter(
    (p) => p.alive && p.floor === targetFloor
  );
  let stolenCount = 0;
  for (const d of dishes) {
    if (!d.eaten || dCategory(d) === "DRINK" || !d.ownerId) continue;
    if (d.eatenFloor !== targetFloor || !d.eatenBy) continue;
    const thief = floorOccupants.find(
      (p) => p.nickname === d.eatenBy && p._id !== d.ownerId
    );
    if (!thief) continue;
    stolenCount += 1;
    // Camera proof: the thief's day is void, the watcher has done a deed
    thief.caughtToday = true;
    await ctx.db.patch(thief._id, { caughtToday: true });
    await ctx.db.patch(viewerId, { deedToday: true });
    const viewer = players.find((p) => p._id === viewerId);
    if (viewer) viewer.deedToday = true;
    if (thief.repTier !== "FLAGGED") {
      thief.repTier = "FLAGGED";
      await ctx.db.patch(thief._id, { repTier: "FLAGGED" });
      await logEvent(ctx, {
        roomId: room._id,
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

async function assignFloorsForAlive(
  ctx: MutationCtx,
  allPlayers: PlayerDoc[],
  options: { isDay1: boolean; prevTotalFloors: number }
): Promise<number> {
  const alive = allPlayers.filter((p) => p.alive);
  const dead = allPlayers.filter((p) => !p.alive);
  const totalFloors = calcTotalFloors(alive.length);
  const hasSolo = alive.length % 2 === 1;
  const upperHalfMax = Math.max(1, Math.ceil(totalFloors / 2));
  const lowerHalfMin = Math.max(1, upperHalfMax + (totalFloors >= 4 ? 1 : 0));

  let bestAssignment: { floor: number; slotIndex: number; player: PlayerDoc }[] =
    [];
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = shuffleInPlace([...alive]);
    const soloFloor = hasSolo ? 1 + Math.floor(Math.random() * totalFloors) : -1;

    const assigned: { floor: number; slotIndex: number; player: PlayerDoc }[] =
      [];
    let cursor = 0;
    for (let floor = 1; floor <= totalFloors; floor++) {
      const seats = floor === soloFloor ? 1 : 2;
      for (let slotIndex = 0; slotIndex < seats && cursor < candidate.length; slotIndex++) {
        assigned.push({ floor, slotIndex, player: candidate[cursor++] });
      }
    }

    let penalty = 0;
    const byFloor = new Map<number, PlayerDoc[]>();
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
          if (a.player.subRole === "SMUGGLER" && (a.floor === 1 || a.floor === totalFloors)) {
            penalty += 200;
          }
          if (a.player.subRole === "GLUTTON" && a.floor === totalFloors) {
            penalty += 200;
          }
          if (a.player.subRole === "WITNESS" && (a.floor === 1 || a.floor === totalFloors)) {
            penalty += 150;
          }
        } else if (totalFloors >= 2) {
          if (a.player.subRole === "SMUGGLER" && a.floor === 1) {
            penalty += 100;
          }
          if (a.player.subRole === "GLUTTON" && a.floor === totalFloors) {
            penalty += 100;
          }
        }
      }
      if (totalFloors >= 3) {
        for (const occupants of byFloor.values()) {
          const hasGlutton = occupants.some((p) => p.subRole === "GLUTTON");
          const hasWitness = occupants.some((p) => p.subRole === "WITNESS");
          if (hasGlutton && hasWitness) penalty += 250;
        }
      }
    } else {
      for (const a of assigned) {
        const prevFloor = a.player.floor;
        if (totalFloors >= 3) {
          // Hard guardrail: outweighs any sum of soft biases below
          if (prevFloor === 1 && a.floor === 1) {
            penalty += 100_000;
          }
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
        if (
          (a.player.trust ?? GAME_CONFIG.START_TRUST) >=
            GAME_CONFIG.TRUST_HIGH_THRESHOLD &&
          a.floor > upperHalfMax
        ) {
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
    await ctx.db.patch(a.player._id, {
      prevFloor: options.isDay1 ? undefined : a.player.floor,
      floor: a.floor,
      slotIndex: a.slotIndex,
      restrainedUntil: 0,
      intimidatedUntil: 0,
      shovedUntil: 0,
      posX: CELL_WORLD.SPAWN_SLOTS[a.slotIndex].x,
      posY: CELL_WORLD.SPAWN_SLOTS[a.slotIndex].y,
      facing: CELL_WORLD.SPAWN_SLOTS[a.slotIndex].facing,
      pose: "IDLE",
      poseUntil: 0,
    });
  }

  for (const corpse of dead) {
    if (corpse.floor !== 0) {
      await ctx.db.patch(corpse._id, { floor: 0, slotIndex: 0 });
    }
  }

  return totalFloors;
}

interface ComputedDossier {
  score: number;
  rank: RankGrade;
  isWinner: boolean;
  statusLabel: string;
}

function evaluateEndOutcomes(
  room: RoomDoc,
  players: PlayerDoc[],
  winnerType: WinnerType
): {
  winnerType: WinnerType;
  winnerTags: string[];
  summary: string;
  outcomes: Map<PlayerId, ComputedDossier>;
} {
  const totalPlayers = players.length;
  const alivePlayers = players.filter((p) => p.alive);
  const aliveOrder = alivePlayers.filter((p) => (p.alignment ?? "ORDER") === "ORDER").length;
  const aliveRavagers = alivePlayers.filter((p) => p.alignment === "RAVAGERS").length;
  const ledgerOrder = room.ledgerOrder ?? 0;
  const ledgerRavagers = room.ledgerRavagers ?? 0;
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

  const outcomes = new Map<PlayerId, ComputedDossier>();
  for (const p of players) {
    const st = getStats(p);
    const alignment: AlignmentId = p.alignment ?? "ORDER";
    const ledgerPoints = p.ledgerPoints ?? 0;
    const unprovokedStrikes = p.unprovokedStrikes ?? 0;
    const quota = p.gluttonQuota ?? 0;
    const codeBroken = Boolean(p.codeBroken);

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
        if (p.subRole === "GLUTTON" && quota >= GAME_CONFIG.GLUTTON_QUOTA) {
          bonus = 500;
          winnerTags.push("GLUTTON_FED");
          statusLabel = "LAST ALIVE // GLUTTON FED";
        } else {
          bonus = 400;
          statusLabel = "LAST ALIVE";
        }
      }
    } else if (finalWinnerType === "ORDER_WIN") {
      if (alignment === "ORDER") {
        if (unprovokedStrikes > 0) {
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
      if (alignment === "RAVAGERS") {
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
      if (p.alive && p.role === "GLUTTON" && quota >= GAME_CONFIG.GLUTTON_QUOTA) {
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
      (p.alive && !codeBroken ? 150 : 0) -
      (alignment === "RAVAGERS" ? 0 : st.hoardsTriggered * 25);

    const score = Math.max(0, Math.round(survivalBase + vitalsBonus + actionBonus + bonus));
    outcomes.set(p._id, {
      score,
      rank: gradeFromScore(score),
      isWinner,
      statusLabel,
    });
  }

  if (finalWinnerType === "ALL_DEAD" && players.length > 0) {
    let top = players[0];
    let topScore = outcomes.get(top._id)?.score ?? -1;
    for (const p of players) {
      const s = outcomes.get(p._id)?.score ?? -1;
      if (s > topScore) {
        top = p;
        topScore = s;
      }
    }
    const prev = outcomes.get(top._id)!;
    outcomes.set(top._id, { ...prev, statusLabel: "TOP CORPSE" });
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

export async function finalizeMatch(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  winnerType: WinnerType,
  now: number,
  overrideToken?: number
): Promise<void> {
  // Bank the last day before the winner is judged
  const totals = await settleLedgerForRoom(ctx, room._id);
  players = await getRoomPlayers(ctx, room._id);
  const result = evaluateEndOutcomes({ ...room, ...totals }, players, winnerType);
  for (const p of players) {
    const o = result.outcomes.get(p._id);
    if (o) {
      await ctx.db.patch(p._id, {
        score: o.score,
        pendingThermal: false,
        lockdownReady: false,
      });
    }
  }

  const nextToken = overrideToken ?? room.phaseToken + 1;
  await ctx.db.patch(room._id, {
    phase: "ENDED",
    phaseToken: nextToken,
    phaseEndsAt: 0,
    thermalEndsAt: undefined,
    lockdownOriginalEndsAt: undefined,
    readyPlayerIds: [],
    winnerType: result.winnerType,
    winnerTags: result.winnerTags,
    winnerSummary: result.summary,
  });

  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text:
      result.winnerType === "SMUGGLER"
        ? `SMUGGLER VICTORY // ${result.summary}`
        : `MATCH CONCLUDED // ${result.summary}`,
    createdAt: now,
  });
}

export async function maybeFinalizeOnAliveCount(
  ctx: MutationCtx,
  room: RoomDoc,
  now: number,
  overrideToken?: number
): Promise<boolean> {
  const players = await getRoomPlayers(ctx, room._id);
  const alive = players.filter((p) => p.alive);
  if (alive.length === 0) {
    await finalizeMatch(ctx, room, players, "ALL_DEAD", now, overrideToken);
    return true;
  }
  const aliveOrder = alive.filter((p) => (p.alignment ?? "ORDER") === "ORDER").length;
  const aliveRavagers = alive.filter((p) => p.alignment === "RAVAGERS").length;
  if (room.day >= 3 && aliveOrder === 0 && aliveRavagers > 0) {
    await finalizeMatch(ctx, room, players, "RAVAGERS_WIN", now, overrideToken);
    return true;
  }
  if (alive.length === 1) {
    await finalizeMatch(ctx, room, players, "LAST_ALIVE", now, overrideToken);
    return true;
  }
  return false;
}

export async function handleKillAndLoot(
  ctx: MutationCtx,
  room: RoomDoc,
  attacker: PlayerDoc,
  victim: PlayerDoc,
  deathReason: string,
  now: number,
  isLegalJustice = false
): Promise<void> {
  const updatedManifest = markVictimManifestGhost(
    room.manifest as ManifestEntry[] | undefined,
    victim
  );
  const updatedDishes = markVictimDishesGhost(room.tableDishes, victim);
  const updatedBloodyFloors = addBloodyFloor(room.bloodyFloors, victim.floor);

  const lootedRations = victim.pocketRations;
  let newAttackerItem = attacker.item;
  let newAttackerCharges = attacker.itemChargesLeft;
  let lootNote = "";

  if (victim.itemChargesLeft > 0) {
    if (
      victim.item === "PILLS" ||
      victim.item === "ZIP_TIES" ||
      victim.item === "WINCH_CABLE"
    ) {
      if (attacker.item === victim.item) {
        newAttackerCharges += 1;
        lootNote = ` + 1 ${victim.item} CHARGE`;
      } else if (attacker.item !== "CROWBAR" && attacker.itemChargesLeft <= 0) {
        newAttackerItem = victim.item;
        newAttackerCharges = 1;
        lootNote = ` + ${victim.item} (1 CHARGE)`;
      } else {
        lootNote = ` (${victim.item} LEFT BEHIND — SLOT FULL)`;
      }
    } else if (victim.item === "TAINTED_CAN") {
      lootNote = " (TAINTED CAN DESTROYED)";
    }
    // CROWBAR is never duplicated beyond 1/day
  }

  await ctx.db.patch(victim._id, {
    hp: 0,
    alive: false,
    pocketRations: 0,
    itemChargesLeft: 0,
    pendingThermal: false,
    lockdownReady: false,
    lastAction: "KILLED",
    deathReason,
  });

  const newAttackerPanic = clamp(
    attacker.panic + (isLegalJustice ? 0 : GAME_CONFIG.KILL_PANIC_SHOCK),
    0,
    GAME_CONFIG.MAX_PANIC
  );
  const nextAttackerPocket = attacker.pocketRations + lootedRations;
  const nextAttackerBlood = isLegalJustice ? attacker.bloodStained : true;
  const nextAttackerRep = isLegalJustice ? (attacker.repTier ?? "CLEAN") : "FLAGGED";
  const nextAttackerWeight = isLegalJustice ? attacker.weightPenalty : true;

  // Keep caller in-memory copies synchronized to avoid stale overwrite in multi-action bot ticks
  attacker.pocketRations = nextAttackerPocket;
  attacker.item = newAttackerItem;
  attacker.itemChargesLeft = newAttackerCharges;
  attacker.panic = newAttackerPanic;
  attacker.bloodStained = nextAttackerBlood;
  attacker.repTier = nextAttackerRep;
  attacker.weightPenalty = nextAttackerWeight;
  room.manifest = updatedManifest;
  room.tableDishes = updatedDishes;
  room.bloodyFloors = updatedBloodyFloors;

  await ctx.db.patch(attacker._id, {
    pocketRations: nextAttackerPocket,
    item: newAttackerItem,
    itemChargesLeft: newAttackerCharges,
    panic: newAttackerPanic,
    bloodStained: nextAttackerBlood,
    repTier: nextAttackerRep,
    weightPenalty: nextAttackerWeight,
  });

  await ctx.db.patch(room._id, {
    manifest: updatedManifest,
    tableDishes: updatedDishes,
    bloodyFloors: updatedBloodyFloors,
  });

  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "DEATH",
    text: `FLATLINE DETECTED — ${formatFloorCode(victim.floor)} // ${victim.nickname} ELIMINATED.`,
    floor: victim.floor,
    createdAt: now,
  });

  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: isLegalJustice
      ? `WARRANT EXECUTED // LOOTED ${lootedRations} POCKET RATION(S)${lootNote}.`
      : `RECEIPT // HANDS BLOOD-STAINED (ELIMINATION). LOOTED ${lootedRations} POCKET RATION(S)${lootNote}. +${GAME_CONFIG.KILL_PANIC_SHOCK} PANIC.`,
    floor: victim.floor,
    visibleOnlyTo: attacker._id,
    createdAt: now + 1,
  });
}

export async function executePassRationDownCore(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  players: PlayerDoc[],
  now: number
): Promise<PlayerDoc> {
  if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
    throw new ConvexError("CAN ONLY PASS RATIONS DURING DROP OR LOCKDOWN");
  }
  if (!player.alive) throw new ConvexError("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (player.floor >= room.totalFloors) {
    throw new ConvexError("NO LEVEL BELOW YOUR CELL");
  }
  if (player.pocketRations <= 0) {
    throw new ConvexError("NEED AT LEAST 1 POCKET RATION TO PASS DOWN");
  }

  const below = players
    .filter((p) => p.alive && p.floor === player.floor + 1)
    .sort((a, b) => a.hunger - b.hunger);
  if (below.length === 0) {
    throw new ConvexError("NO LIVING INMATES ON LEVEL BELOW");
  }
  const recipient = below[0];
  const st = getStats(player);

  const botSpot = player.isBot ? getTablePerimeterSpot(0, 0.55) : null;
  const nextTrust = clamp(
    (player.trust ?? GAME_CONFIG.START_TRUST) + GAME_CONFIG.TRUST_PASS_DOWN,
    0,
    GAME_CONFIG.MAX_TRUST
  );
  player.trust = nextTrust;
  player.deedToday = true;
  player.panic = clamp(
    player.panic - GAME_CONFIG.PASS_RATION_PANIC_RELIEF,
    0,
    GAME_CONFIG.MAX_PANIC
  );
  player.stats = { ...st, rationsShared: st.rationsShared + 1 };
  await ctx.db.patch(player._id, {
    pocketRations: player.pocketRations - 1,
    deedToday: true,
    panic: player.panic,
    trust: nextTrust,
    lastAction: `PASSED RATION TO ${formatFloorCode(recipient.floor)}`,
    stats: player.stats,
    pose: "EAT",
    poseUntil: now + 700,
    ...(botSpot
      ? { posX: botSpot.x, posY: botSpot.y, facing: botSpot.facing }
      : {}),
  });
  await ctx.db.patch(recipient._id, {
    pocketRations: recipient.pocketRations + 1,
  });

  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: `RATION PASSED // ${player.nickname} LOWERED 1 POCKET RATION FROM ${formatFloorCode(player.floor)} TO ${formatFloorCode(recipient.floor)}.`,
    floor: recipient.floor,
    createdAt: now,
  });
  return recipient;
}

export async function executeQuickPingCore(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  ping: QuickPingText,
  now: number
): Promise<void> {
  if (
    room.phase !== "PRE_DROP" &&
    room.phase !== "DROP" &&
    room.phase !== "LOCKDOWN"
  ) {
    throw new ConvexError("QUICK PINGS ONLY AVAILABLE DURING ACTIVE PLAY");
  }
  if (!player.alive || player.floor <= 0) {
    throw new ConvexError("INMATE CANNOT PING");
  }

  const text: string = ping;
  if (player.floor > 1) {
    await ctx.db.insert("messages", {
      roomId: room._id,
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
    await ctx.db.insert("messages", {
      roomId: room._id,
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
    await ctx.db.insert("messages", {
      roomId: room._id,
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

export async function executeProposePactCore(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  target: PlayerDoc,
  kind: PactKind,
  now: number
): Promise<PactDoc> {
  if (
    room.phase !== "PRE_DROP" &&
    room.phase !== "DROP" &&
    room.phase !== "LOCKDOWN"
  ) {
    throw new ConvexError("PACTS ONLY AVAILABLE DURING ACTIVE PLAY");
  }
  if (!player.alive) throw new ConvexError("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (!target.alive || target._id === player._id) {
    throw new ConvexError("INVALID PACT TARGET");
  }
  if (Math.abs(target.floor - player.floor) !== 1) {
    throw new ConvexError("PACTS CAN ONLY BE PROPOSED TO ADJACENT LEVELS (ABOVE/BELOW)");
  }

  const pacts = room.activePacts ?? [];
  if (pacts.some((p) => p.day === room.day && p.fromId === player._id)) {
    throw new ConvexError("ALREADY PROPOSED A PACT TODAY (1×/DAY)");
  }
  const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
  if (currentEnr < GAME_CONFIG.ENERGY_COST_PACT) {
    throw new ConvexError(`NEED ${GAME_CONFIG.ENERGY_COST_PACT} ENERGY TO PROPOSE PACT`);
  }

  const pact: PactDoc = {
    id: `pact-${room.day}-${Math.random().toString(36).slice(2, 8)}-${now.toString(36).slice(-4)}`,
    day: room.day,
    kind,
    status: "PENDING",
    fromId: player._id,
    fromName: player.nickname,
    fromFloor: player.floor,
    toId: target._id,
    toName: target.nickname,
    toFloor: target.floor,
  };

  const nextEnr = clamp(
    currentEnr - GAME_CONFIG.ENERGY_COST_PACT,
    0,
    GAME_CONFIG.MAX_ENERGY
  );
  player.energy = nextEnr;
  const nextPacts = [...pacts, pact];
  room.activePacts = nextPacts;

  await ctx.db.patch(player._id, {
    energy: nextEnr,
    lastAction: `PACT -> ${formatFloorCode(target.floor)}`,
  });
  await ctx.db.patch(room._id, { activePacts: nextPacts });
  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: `PACT PROPOSED // ${player.nickname} (${formatFloorCode(player.floor)}) -> ${target.nickname} (${formatFloorCode(target.floor)}): ${kind.replace(/_/g, " ")}.`,
    floor: target.floor,
    visibleOnlyTo: target._id,
    createdAt: now,
  });
  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: `PACT SENT // AWAITING ${target.nickname} (${formatFloorCode(target.floor)}) — ${kind.replace(/_/g, " ")}.`,
    floor: player.floor,
    visibleOnlyTo: player._id,
    createdAt: now,
  });
  return pact;
}

export async function executeRespondPactCore(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  pactId: string,
  accept: boolean,
  now: number
): Promise<void> {
  if (
    room.phase !== "PRE_DROP" &&
    room.phase !== "DROP" &&
    room.phase !== "LOCKDOWN"
  ) {
    throw new ConvexError("PACTS ONLY AVAILABLE DURING ACTIVE PLAY");
  }
  if (!player.alive) throw new ConvexError("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
  }

  const pacts = room.activePacts ?? [];
  const targetPact = pacts.find(
    (p) => p.id === pactId && p.status === "PENDING"
  );
  if (!targetPact) throw new ConvexError("PENDING PACT NOT FOUND");
  if (targetPact.toId !== player._id) {
    throw new ConvexError("ONLY THE RECIPIENT CAN RESPOND TO THIS PACT");
  }

  if (accept) {
    const nextPacts = pacts.map((p) =>
      p.id === pactId ? { ...p, status: "ACTIVE" as const } : p
    );
    room.activePacts = nextPacts;
    await ctx.db.patch(room._id, { activePacts: nextPacts });
    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "SYSTEM",
      text: `PACT SIGNED // ${player.nickname} ACCEPTED ${targetPact.fromName}'S ${targetPact.kind.replace(/_/g, " ")}.`,
      floor: player.floor,
      visibleOnlyTo: targetPact.fromId,
      createdAt: now,
    });
    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "SYSTEM",
      text: `PACT SIGNED // ${targetPact.fromName} <-> ${player.nickname} (${targetPact.kind.replace(/_/g, " ")}).`,
      floor: player.floor,
      visibleOnlyTo: player._id,
      createdAt: now,
    });
  } else {
    const nextPacts = pacts.filter((p) => p.id !== pactId);
    room.activePacts = nextPacts;
    await ctx.db.patch(room._id, { activePacts: nextPacts });
    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "SYSTEM",
      text: `PACT DECLINED // ${player.nickname} REFUSED ${targetPact.kind.replace(/_/g, " ")}.`,
      floor: targetPact.fromFloor,
      visibleOnlyTo: targetPact.fromId,
      createdAt: now,
    });
  }
}

export async function executeFrameDishesCore(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  dishIdA: string,
  dishIdB: string,
  now: number
): Promise<void> {
  if (player.subRole !== "SABOTEUR") {
    throw new ConvexError("ONLY THE SABOTEUR CAN USE PLATE FRAME");
  }
  if (player.frameUsed) {
    throw new ConvexError("PLATE FRAME ALREADY USED THIS MATCH (1×/MATCH)");
  }
  assertSlabActionAllowed(room, player, now);
  if (dishIdA === dishIdB) {
    throw new ConvexError("SELECT TWO DISTINCT DISHES TO SWAP");
  }
  const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
  if (currentEnr < GAME_CONFIG.ENERGY_COST_LACE) {
    throw new ConvexError(`NEED ${GAME_CONFIG.ENERGY_COST_LACE} ENERGY TO FRAME DISHES`);
  }

  const dishes = room.tableDishes ?? [];
  const idxA = dishes.findIndex(
    (d) => d.id === dishIdA && !d.eaten && dCategory(d) !== "DRINK"
  );
  const idxB = dishes.findIndex(
    (d) => d.id === dishIdB && !d.eaten && dCategory(d) !== "DRINK"
  );
  if (idxA === -1 || idxB === -1) {
    throw new ConvexError("BOTH TARGETS MUST BE UNEATEN FOOD PLATES");
  }

  const dishA = dishes[idxA];
  const dishB = dishes[idxB];
  const nextDishes = dishes.map((d, idx) => {
    if (idx === idxA) {
      return { ...d, ownerId: dishB.ownerId, ownerLabel: dishB.ownerLabel };
    }
    if (idx === idxB) {
      return { ...d, ownerId: dishA.ownerId, ownerLabel: dishA.ownerLabel };
    }
    return d;
  });

  const manifest = ((room.manifest as ManifestEntry[] | undefined) ?? []).map(
    (m) => {
      if (m.slot === idxA) {
        return {
          ...m,
          ownerId: dishB.ownerId,
          ownerLabel: dishB.ownerLabel ?? m.ownerLabel,
        };
      }
      if (m.slot === idxB) {
        return {
          ...m,
          ownerId: dishA.ownerId,
          ownerLabel: dishA.ownerLabel ?? m.ownerLabel,
        };
      }
      return m;
    }
  );

  const nextEnr = clamp(
    currentEnr - GAME_CONFIG.ENERGY_COST_LACE,
    0,
    GAME_CONFIG.MAX_ENERGY
  );
  const nextHostile = (player.hostileActs ?? 0) + 1;

  room.tableDishes = nextDishes;
  room.manifest = manifest;
  player.energy = nextEnr;
  player.frameUsed = true;
  player.crimeToday = true;
  player.hostileActs = nextHostile;
  player.codeBroken = true;
  player.lastAction = "TENDED PLATES";

  await ctx.db.patch(room._id, {
    tableDishes: nextDishes,
    manifest,
  });
  await ctx.db.patch(player._id, {
    energy: nextEnr,
    frameUsed: true,
    crimeToday: true,
    hostileActs: nextHostile,
    codeBroken: true,
    pose: "EAT",
    poseUntil: now + 700,
    lastAction: "TENDED PLATES",
  });
  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: `PLATE FRAME // SWAPPED LABELS: ${dishA.label} <-> ${dishB.label} (-${GAME_CONFIG.ENERGY_COST_LACE} ENR).`,
    floor: player.floor,
    visibleOnlyTo: player._id,
    createdAt: now,
  });
}

export async function executeIssueWarrantCore(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  players: PlayerDoc[],
  now: number
): Promise<boolean> {
  if (player.subRole !== "ENFORCER") {
    throw new ConvexError("ONLY THE ENFORCER CAN ISSUE A JUSTICE WARRANT");
  }
  if (player.warrantUsedToday) {
    throw new ConvexError("JUSTICE WARRANT ALREADY USED TODAY (1×/DAY)");
  }
  if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
    throw new ConvexError("WARRANT ONLY AVAILABLE DURING DROP OR LOCKDOWN");
  }
  if (!player.alive) throw new ConvexError("INMATE CANNOT ACT");
  if (now < player.restrainedUntil) {
    throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  const cellmate = players.find(
    (p) => p._id !== player._id && p.alive && p.floor === player.floor
  );
  if (!cellmate) throw new ConvexError("NO LIVING CELLMATE ON YOUR LEVEL");
  if (cellmate.repTier !== "FLAGGED") {
    throw new ConvexError("WARRANT REQUIRES A PUBLICLY FLAGGED SUSPECT");
  }

  const newHp = strikeHp(cellmate.hp, GAME_CONFIG.CROWBAR_DAMAGE, room.day);
  const st = getStats(player);
  const melee = computeMeleeSpot(await getLivePosition(ctx, cellmate));
  const bloodyFloors = addBloodyFloor(room.bloodyFloors, player.floor);

  player.warrantUsedToday = true;
  player.deedToday = true;
  player.stats = {
    ...st,
    damageDealt: st.damageDealt + GAME_CONFIG.CROWBAR_DAMAGE,
  };
  player.lastAction = "JUSTICE WARRANT";
  player.posX = melee.x;
  player.posY = melee.y;
  player.facing = melee.facing;

  room.bloodyFloors = bloodyFloors;
  await ctx.db.patch(room._id, { bloodyFloors });
  await ctx.db.patch(player._id, {
    warrantUsedToday: true,
    deedToday: true,
    stats: player.stats,
    lastAction: "JUSTICE WARRANT",
    posX: melee.x,
    posY: melee.y,
    facing: melee.facing,
    pose: "STRIKE",
    poseUntil: now + 900,
  });

  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "VIOLENCE",
    text: `JUSTICE WARRANT ON ${formatFloorCode(player.floor)} — ${player.nickname} STRUCK FLAGGED SUSPECT ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP, LEGAL).`,
    floor: player.floor,
    createdAt: now,
  });

  if (newHp <= 0) {
    await handleKillAndLoot(
      ctx,
      { ...room, bloodyFloors },
      player,
      cellmate,
      `JUSTICE WARRANT (${player.nickname})`,
      now + 1,
      true
    );
    cellmate.alive = false;
    cellmate.hp = 0;
    return await maybeFinalizeOnAliveCount(ctx, room, now + 2);
  } else {
    cellmate.hp = newHp;
    cellmate.lastAction = `WARRANTED (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
    await ctx.db.patch(cellmate._id, {
      hp: newHp,
      attackedByIdsToday: appendUniqueId(cellmate.attackedByIdsToday, player._id),
      lastAction: cellmate.lastAction,
    });
  }
  return false;
}

/** Accuse an inmate of taking a plate today. Mutates the passed docs. */
export async function executeAccuseCore(
  ctx: MutationCtx,
  room: RoomDoc,
  accuser: PlayerDoc,
  target: PlayerDoc | undefined,
  now: number
): Promise<boolean> {
  if (room.phase !== "LOCKDOWN") {
    throw new ConvexError("YOU CAN ONLY ACCUSE DURING LOCKDOWN");
  }
  if (!accuser.alive) throw new ConvexError("THE DEAD CANNOT ACCUSE");
  if (!target || target.roomId !== room._id) throw new ConvexError("NO SUCH INMATE");
  if (target._id === accuser._id) throw new ConvexError("YOU CANNOT ACCUSE YOURSELF");
  if (!target.alive) throw new ConvexError("THAT INMATE IS DEAD");
  if (now < accuser.restrainedUntil) {
    throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (accuser.accusedToday) throw new ConvexError("ONE ACCUSATION PER DAY");
  if ((accuser.accuseChargesLeft ?? 0) <= 0) {
    throw new ConvexError("NO ACCUSATIONS LEFT");
  }

  const { right, accuserTrustDelta } = accusationOutcome(Boolean(target.stoleToday));
  accuser.accusedToday = true;
  accuser.accuseChargesLeft = (accuser.accuseChargesLeft ?? 0) - 1;
  accuser.trust = clamp(
    (accuser.trust ?? GAME_CONFIG.START_TRUST) + accuserTrustDelta,
    0,
    GAME_CONFIG.MAX_TRUST
  );
  if (right) {
    accuser.deedToday = true;
    target.repTier = "FLAGGED";
    target.caughtToday = true;
    await ctx.db.patch(target._id, { repTier: "FLAGGED", caughtToday: true });
  } else if ((accuser.repTier ?? "CLEAN") === "CLEAN") {
    accuser.repTier = "SUSPECT";
  }
  await ctx.db.patch(accuser._id, {
    accusedToday: true,
    accuseChargesLeft: accuser.accuseChargesLeft,
    trust: accuser.trust,
    repTier: accuser.repTier ?? "CLEAN",
    ...(right ? { deedToday: true } : {}),
  });
  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "ALARM",
    text: accusationText(accuser.nickname, target.nickname, right),
    createdAt: now,
  });
  return right;
}

async function evaluateActivePactsAtPurge(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  now: number
): Promise<PactDoc[]> {
  const pacts = room.activePacts ?? [];
  if (pacts.length === 0) return [];

  const dishes = room.tableDishes ?? [];
  const dayEvents = (await ctx.db
    .query("events")
    .withIndex("by_room", (q) => q.eq("roomId", room._id))
    .collect()) as EventDoc[];

  const byId = new Map<PlayerId, PlayerDoc>();
  for (const p of players) byId.set(p._id, p);

  const nextPacts: PactDoc[] = [];

  for (const pact of pacts) {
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
      const stolenOnTargetFloor = dishes.some(
        (d) =>
          dCategory(d) !== "DRINK" &&
          d.ownerId === pact.fromId &&
          d.eaten &&
          d.eatenFloor === pact.toFloor
      );
      honored = !stolenOnTargetFloor;
    } else if (pact.kind === "SEND_DRINK") {
      honored = dayEvents.some(
        (ev) =>
          ev.day === room.day &&
          (ev.text.startsWith(`RATION PASSED // ${toP.nickname} `) ||
            ev.text.startsWith(`THERMAL DUMP // ${toP.nickname} `) ||
            ev.text.startsWith(`THERMAL AUTO-DUMP // ${toP.nickname} `))
      );
    } else if (pact.kind === "HOLD_THIEF") {
      const targetStolePlate = dishes.some(
        (d) =>
          dCategory(d) !== "DRINK" &&
          d.eaten &&
          d.eatenBy === toP.nickname &&
          d.ownerId &&
          d.ownerId !== toP._id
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
        const nextTrust = clamp(
          (participant.trust ?? GAME_CONFIG.START_TRUST) + trustBonus,
          0,
          GAME_CONFIG.MAX_TRUST
        );
        const nextEnergy = clamp(
          (participant.energy ?? GAME_CONFIG.START_ENERGY) + 10,
          0,
          GAME_CONFIG.MAX_ENERGY
        );
        participant.trust = nextTrust;
        participant.energy = nextEnergy;
        // Only the one who kept their word did a deed; asking costs nothing
        if (participant._id === toP._id) participant.deedToday = true;
        await ctx.db.patch(participant._id, {
          ...(participant._id === toP._id ? { deedToday: true } : {}),
          trust: nextTrust,
          energy: nextEnergy,
        });
      }
      for (const participantId of [pact.fromId, pact.toId]) {
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: `PACT HONORED // ${fromP.nickname} <-> ${toP.nickname} (${pact.kind.replace(/_/g, " ")}): +${GAME_CONFIG.TRUST_HONOR_PACT} TRUST, +10 ENR.`,
          visibleOnlyTo: participantId,
          createdAt: now,
        });
      }
    } else {
      nextPacts.push({ ...pact, status: "BROKEN" });
      const nextTrust = clamp(
        (toP.trust ?? GAME_CONFIG.START_TRUST) - GAME_CONFIG.TRUST_BREAK_PACT,
        0,
        GAME_CONFIG.MAX_TRUST
      );
      const nextHostile = (toP.hostileActs ?? 0) + 1;
      toP.trust = nextTrust;
      toP.repTier = "FLAGGED";
      toP.hostileActs = nextHostile;
      toP.caughtToday = true;
      await ctx.db.patch(toP._id, {
        caughtToday: true,
        trust: nextTrust,
        repTier: "FLAGGED",
        hostileActs: nextHostile,
      });

      const nextGrudge = appendUniqueId(fromP.grudgeTargetIds, toP._id);
      fromP.grudgeTargetIds = nextGrudge;
      await ctx.db.patch(fromP._id, { grudgeTargetIds: nextGrudge });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "ALARM",
        text: `PACT BROKEN // ${toP.nickname} BETRAYED ${fromP.nickname} (${pact.kind.replace(/_/g, " ")}) — PUBLICLY FLAGGED.`,
        floor: toP.floor,
        createdAt: now,
      });
    }
  }

  return nextPacts;
}

export async function resolveThermalForPlayer(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  players: PlayerDoc[],
  choice: ThermalChoice,
  now: number,
  isAutoTimeout = false
): Promise<void> {
  if (!player.alive || !player.pendingThermal) return;
  const thermalMode = getThermalMode(room.day);
  const scar = getScarForDay(room.day);
  const st = getStats(player);

  if (choice === "DUMP") {
    const newPanic = clamp(
      player.panic - GAME_CONFIG.THERMAL_DUMP_PANIC_RELIEF,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const below =
      player.floor < room.totalFloors
        ? players
            .filter((p) => p.alive && p.floor === player.floor + 1)
            .sort((a, b) => a.hunger - b.hunger)
        : [];
    const recipient = below[0];

    await ctx.db.patch(player._id, {
      pendingThermal: false,
      panic: newPanic,
      lastAction: isAutoTimeout ? "AUTO-DUMPED PLATE" : "DUMPED PLATE",
      stats: recipient ? { ...st, rationsShared: st.rationsShared + 1 } : st,
      // Lowering food by choice is a deed; a timed-out dump is not
      ...(recipient && !isAutoTimeout ? { deedToday: true } : {}),
    });

    if (recipient) {
      recipient.pocketRations += 1;
      await ctx.db.patch(recipient._id, {
        pocketRations: recipient.pocketRations,
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `THERMAL ${isAutoTimeout ? "AUTO-DUMP" : "DUMP"} // ${player.nickname} DROPPED AN UNSEALED PLATE TO ${formatFloorCode(recipient.floor)}.`,
        floor: recipient.floor,
        createdAt: now,
      });
    } else {
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `THERMAL ${isAutoTimeout ? "AUTO-DUMP" : "DUMP"} // ${player.nickname} JETTISONED AN UNSEALED PLATE INTO THE PIT VOID.`,
        floor: player.floor,
        createdAt: now,
      });
    }
  } else if (choice === "FORCE_EAT") {
    const newHp = clamp(
      player.hp - GAME_CONFIG.THERMAL_FORCE_EAT_HP,
      0,
      GAME_CONFIG.MAX_TEMP_HP
    );
    const newHunger = clamp(
      player.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
      0,
      GAME_CONFIG.MAX_HUNGER
    );
    if (newHp <= 0) {
      await ctx.db.patch(player._id, {
        pendingThermal: false,
        hp: 0,
        hunger: newHunger,
        alive: false,
        lockdownReady: false,
        lastAction: "THERMAL COLLAPSE",
        deathReason:
          thermalMode === "SCORCH" ? "THERMAL SINGE" : "CRYO-FREEZE SHOCK",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "DEATH",
        text: `FLATLINE DETECTED — ${formatFloorCode(player.floor)} // ${player.nickname} COLLAPSED FORCING A PLATE.`,
        floor: player.floor,
        createdAt: now,
      });
    } else {
      await ctx.db.patch(player._id, {
        pendingThermal: false,
        hp: newHp,
        hunger: newHunger,
        lastAction: "FORCE-ATE PLATE",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `THERMAL OVERRIDE // FORCE-ATE UNSEALED PLATE (+${GAME_CONFIG.RATION_HUNGER_GAIN} HGR, -${GAME_CONFIG.THERMAL_FORCE_EAT_HP} HP, NO SCAR).`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now,
      });
    }
  } else {
    // SEAL & KEEP
    const hpLoss =
      player.subRole === "GLUTTON" || player.role === "GLUTTON"
        ? GAME_CONFIG.GLUTTON_THERMAL_SEAL_HP
        : GAME_CONFIG.THERMAL_SEAL_HP;
    const newHp = clamp(player.hp - hpLoss, 0, GAME_CONFIG.MAX_TEMP_HP);
    const newPanic = clamp(
      player.panic + GAME_CONFIG.THERMAL_SEAL_PANIC,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const nextQuota =
      (player.gluttonQuota ?? 0) +
      (player.subRole === "GLUTTON" || player.role === "GLUTTON" ? 1 : 0);
    const nextHostile = (player.hostileActs ?? 0) + 1;
    await ctx.db.patch(player._id, { crimeToday: true });

    await ctx.db.patch(room._id, {
      weightAlarmFloor: player.floor,
      weightAlarmAt: now,
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "ALARM",
      text: `THERMAL ALARM ON ${formatFloorCode(player.floor)} // ${thermalMode === "SCORCH" ? "THERMAL SCORCH" : "CRYO-FREEZE"} OVERRIDE SEALED.`,
      floor: player.floor,
      createdAt: now,
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "SYSTEM",
      text: `THERMAL OVERRIDE // YOU SEALED AN EXTRA PLATE (-${hpLoss} HP, +${GAME_CONFIG.THERMAL_SEAL_PANIC} PANIC, ${scar}, FLAGGED).`,
      floor: player.floor,
      visibleOnlyTo: player._id,
      createdAt: now + 1,
    });

    if (newHp <= 0) {
      await ctx.db.patch(player._id, {
        pendingThermal: false,
        hp: 0,
        panic: newPanic,
        alive: false,
        lockdownReady: false,
        scar,
        codeBroken: true,
        gluttonQuota: nextQuota,
        weightPenalty: true,
        repTier: "FLAGGED",
        hostileActs: nextHostile,
        lastAction: "THERMAL COLLAPSE",
        deathReason:
          thermalMode === "SCORCH"
            ? "THERMAL SCORCH OVERRIDE"
            : "CRYO-FREEZE OVERRIDE",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "DEATH",
        text: `FLATLINE DETECTED — ${formatFloorCode(player.floor)} // ${player.nickname} OVERHEATED.`,
        floor: player.floor,
        createdAt: now + 2,
      });
    } else {
      await ctx.db.patch(player._id, {
        pendingThermal: false,
        hp: newHp,
        panic: newPanic,
        pocketRations: player.pocketRations + 1,
        scar,
        codeBroken: true,
        gluttonQuota: nextQuota,
        weightPenalty: true,
        repTier: "FLAGGED",
        hostileActs: nextHostile,
        lastAction: `SEALED PLATE (${scar})`,
      });
      if (newPanic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
        await spawnHallucinationForPlayer(
          ctx,
          room,
          { ...player, hp: newHp, panic: newPanic },
          players,
          now + 2
        );
      }
    }
  }

  // Clear thermalEndsAt when no alive players still hold pendingThermal
  const refreshed = await getRoomPlayers(ctx, room._id);
  const anyStillPending = refreshed.some((p) => p.alive && p.pendingThermal);
  if (!anyStillPending) {
    await ctx.db.patch(room._id, { thermalEndsAt: undefined });
  }
}

export async function reconcileLockdownReadySkip(
  ctx: MutationCtx,
  room: RoomDoc,
  now: number
): Promise<void> {
  if (room.phase !== "LOCKDOWN") return;
  const players = await getRoomPlayers(ctx, room._id);
  const aliveHumans = players.filter((p) => !p.isBot && p.alive);
  const readyPlayerIds = aliveHumans
    .filter((p) => Boolean(p.lockdownReady))
    .map((p) => p._id);
  const allHumansReady =
    aliveHumans.length > 0 && readyPlayerIds.length === aliveHumans.length;
  const anyPendingThermal = players.some((p) => p.alive && p.pendingThermal);
  const anyHumanPendingThermal = aliveHumans.some((p) => p.pendingThermal);

  if (allHumansReady && !anyHumanPendingThermal && !room.lockdownOriginalEndsAt) {
    const origEndsAt = room.phaseEndsAt;
    const nextToken = room.phaseToken + 1;
    const newEndsAt = Math.min(
      origEndsAt,
      now + GAME_CONFIG.LOCKDOWN_READY_SKIP_MS
    );
    await ctx.db.patch(room._id, {
      phaseToken: nextToken,
      lockdownOriginalEndsAt: origEndsAt,
      phaseEndsAt: newEndsAt,
      readyPlayerIds,
    });
    await ctx.scheduler.runAfter(
      Math.max(50, newEndsAt - now),
      advancePhaseRef,
      { roomId: room._id, expectedToken: nextToken }
    );
    if (anyPendingThermal && room.thermalEndsAt && room.thermalEndsAt > now) {
      await ctx.scheduler.runAfter(
        Math.max(50, room.thermalEndsAt - now),
        resolveThermalTimeoutsRef,
        { roomId: room._id, expectedToken: nextToken }
      );
    }
  } else if (!allHumansReady && room.lockdownOriginalEndsAt) {
    const nextToken = room.phaseToken + 1;
    const restoredEndsAt = Math.max(now + 250, room.lockdownOriginalEndsAt);
    await ctx.db.patch(room._id, {
      phaseToken: nextToken,
      phaseEndsAt: restoredEndsAt,
      lockdownOriginalEndsAt: undefined,
      readyPlayerIds,
    });
    await ctx.scheduler.runAfter(
      Math.max(50, restoredEndsAt - now),
      advancePhaseRef,
      { roomId: room._id, expectedToken: nextToken }
    );
    if (restoredEndsAt - now > 2500) {
      await ctx.scheduler.runAfter(
        Math.min(2000, Math.max(250, restoredEndsAt - now - 1500)),
        runBotTickRef,
        { roomId: room._id, expectedToken: nextToken, isFollowUp: true }
      );
    }
    if (anyPendingThermal && room.thermalEndsAt && room.thermalEndsAt > now) {
      await ctx.scheduler.runAfter(
        Math.max(50, room.thermalEndsAt - now),
        resolveThermalTimeoutsRef,
        { roomId: room._id, expectedToken: nextToken }
      );
    }
  } else {
    await ctx.db.patch(room._id, { readyPlayerIds });
  }
}

function assertSlabActionAllowed(
  room: RoomDoc,
  player: PlayerDoc,
  now: number
): void {
  if (room.phase !== "DROP") {
    throw new ConvexError("THE SLAB IS NOT CURRENTLY DROPPING");
  }
  if (!player.alive) {
    throw new ConvexError("DECEASED INMATES CANNOT ACT");
  }
  if (player.floor !== room.slabFloor) {
    throw new ConvexError("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
  }
  if (now < player.restrainedUntil) {
    throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (now < player.intimidatedUntil) {
    throw new ConvexError("YOU ARE INTIMIDATED BY A CROWBAR");
  }
  if (now < (player.shovedUntil ?? 0)) {
    throw new ConvexError("YOU WERE SHOVED BACK FROM THE SLAB");
  }
}

export const createRoom = mutation({
  args: {
    nickname: v.string(),
    sessionId: v.string(),
    fillWithBots: v.boolean(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const nickname = sanitizeNickname(args.nickname);

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 10; attempt++) {
      const existing = await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", code))
        .first();
      if (!existing) break;
      code = generateRoomCode();
    }

    const roomId = (await ctx.db.insert("rooms", {
      code,
      phase: "LOBBY",
      phaseToken: 0,
      day: 0,
      phaseEndsAt: 0,
      fillWithBots: args.fillWithBots,
      totalFloors: 0,
      slabFloor: 0,
      rationsTotal: 0,
      rationsRemaining: 0,
      tableDishes: [],
      poisonedNextRation: false,
      contrabandIntact: true,
      smugglerDeliveries: 0,
      maxDays: GAME_CONFIG.MAX_DAYS,
      createdAt: now,
      lobbyPreset: "HYBRID",
      commsMode: "OPEN_DISCORD",
      bloodyFloors: [],
      manifest: [],
      readyPlayerIds: [],
      ledgerOrder: 0,
      ledgerRavagers: 0,
      bones: [],
      smugglerEnabled: false,
      activePacts: [],
    })) as RoomId;

    const lobbySlot = CELL_WORLD.LOBBY_SLOTS[0];
    await ctx.db.insert("players", {
      roomId,
      sessionId: args.sessionId,
      nickname,
      isBot: false,
      isHost: true,
      ...createFreshPlayerFields("CROWBAR", CHOSEN_PLATES[0].id, now, defaultDishKindForIndex(0)),
      posX: lobbySlot.x,
      posY: lobbySlot.y,
      facing: lobbySlot.facing,
      pose: "IDLE",
      poseUntil: 0,
    });

    return { roomId, code };
  },
});

export const joinRoom = mutation({
  args: {
    code: v.string(),
    nickname: v.string(),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const code = args.code.trim().toUpperCase();
    const room = (await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first()) as RoomDoc | null;

    if (!room) {
      throw new ConvexError(`ROOM CODE ${code} NOT FOUND`);
    }

    const existing = await getPlayerBySession(ctx, room._id, args.sessionId);
    if (existing) {
      if (room.phase === "LOBBY") {
        await ctx.db.patch(existing._id, {
          nickname: sanitizeNickname(args.nickname),
        });
      }
      return { roomId: room._id, code: room.code };
    }

    if (room.phase !== "LOBBY") {
      throw new ConvexError("CONCRETE PIT SEALED — MATCH ALREADY IN PROGRESS");
    }

    const players = await getRoomPlayers(ctx, room._id);
    if (players.length >= GAME_CONFIG.MAX_PLAYERS) {
      throw new ConvexError(`PIT AT MAXIMUM CAPACITY (${GAME_CONFIG.MAX_PLAYERS})`);
    }

    const now = Date.now();
    const lobbySlot =
      CELL_WORLD.LOBBY_SLOTS[players.length % CELL_WORLD.LOBBY_SLOTS.length];
    await ctx.db.insert("players", {
      roomId: room._id,
      sessionId: args.sessionId,
      nickname: sanitizeNickname(args.nickname),
      isBot: false,
      isHost: false,
      ...createFreshPlayerFields(
        "CROWBAR",
        CHOSEN_PLATES[players.length % CHOSEN_PLATES.length].id,
        now,
        defaultDishKindForIndex(players.length)
      ),
      posX: lobbySlot.x,
      posY: lobbySlot.y,
      facing: lobbySlot.facing,
      pose: "IDLE",
      poseUntil: 0,
    });

    return { roomId: room._id, code: room.code };
  },
});

export const setLoadout = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    item: itemValidator,
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("LOADOUT CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE RECORD NOT FOUND");

    await ctx.db.patch(player._id, {
      item: args.item,
      itemChargesLeft: getInitialItemCharges(args.item),
    });
    return null;
  },
});

export const setFillWithBots = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    fillWithBots: v.boolean(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("BOT FILL CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) {
      throw new ConvexError("ONLY THE HOST CAN TOGGLE BOT FILL");
    }

    await ctx.db.patch(room._id, { fillWithBots: args.fillWithBots });
    return null;
  },
});

export const setSmugglerEnabled = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("SMUGGLER TOGGLE CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) {
      throw new ConvexError("ONLY THE HOST CAN TOGGLE SMUGGLER MODE");
    }

    await ctx.db.patch(room._id, { smugglerEnabled: args.enabled });
    return null;
  },
});

export const setLobbyPreset = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    preset: lobbyPresetValidator,
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("PRESET CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) {
      throw new ConvexError("ONLY THE HOST CAN CHANGE LOBBY PRESET");
    }
    await ctx.db.patch(room._id, { lobbyPreset: args.preset });
    return null;
  },
});

export const setCommsMode = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    mode: commsModeValidator,
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("COMMS MODE CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) {
      throw new ConvexError("ONLY THE HOST CAN CHANGE COMMS MODE");
    }
    await ctx.db.patch(room._id, { commsMode: args.mode });
    return null;
  },
});

export const setChosenPlate = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    plate: plateIdValidator,
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("CHOSEN PLATE CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE RECORD NOT FOUND");

    await ctx.db.patch(player._id, { chosenPlate: args.plate });
    return null;
  },
});

export const setPreferredDish = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    kind: dishKindValidator,
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new ConvexError("PREFERRED DISH CAN ONLY BE CHANGED IN LOBBY");
    }
    if (!isValidDishKind(args.kind)) {
      throw new ConvexError("INVALID DISH SELECTION");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE RECORD NOT FOUND");

    await ctx.db.patch(player._id, { preferredDish: args.kind });
    return null;
  },
});

export const startMatch = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    if (room.phase !== "LOBBY") throw new ConvexError("MATCH ALREADY STARTED");

    const requester = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!requester || !requester.isHost) {
      throw new ConvexError("ONLY THE HOST CAN SEAL THE PIT");
    }

    const now = Date.now();
    const existingPlayers = await getRoomPlayers(ctx, room._id);

    for (const p of existingPlayers) {
      if (p.isBot) {
        await ctx.db.delete(p._id);
      }
    }

    const humans = existingPlayers.filter((p) => !p.isBot);
    const usedNames = new Set(humans.map((h) => h.nickname));

    if (room.fillWithBots) {
      const targetCount = Math.min(
        GAME_CONFIG.MAX_PLAYERS,
        Math.max(humans.length, GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)
      );
      const botsNeeded = Math.max(0, targetCount - humans.length);
      const availableCallsigns = shuffleInPlace([...BOT_CALLSIGNS]).filter(
        (name) => !usedNames.has(name)
      );
      const itemPool = LOADOUT_ITEMS.map((d) => d.id);

      for (let i = 0; i < botsNeeded; i++) {
        const callsign = availableCallsigns[i] ?? `UNIT-${i + 1}`;
        const botItem = itemPool[i % itemPool.length];
        const botPlate = CHOSEN_PLATES[(humans.length + i) % CHOSEN_PLATES.length].id;
        const botDish = defaultDishKindForIndex(humans.length + i);
        await ctx.db.insert("players", {
          roomId: room._id,
          sessionId: `bot-${room._id}-${i}-${now}`,
          nickname: callsign,
          isBot: true,
          isHost: false,
          ...createFreshPlayerFields(botItem, botPlate, now + i + 1, botDish),
          lastAction: "ASSIGNED TO CELL",
        });
      }
    }

    const allPlayers = await getRoomPlayers(ctx, room._id);
    if (allPlayers.length < GAME_CONFIG.MIN_PLAYERS) {
      throw new ConvexError(
        `NEED AT LEAST ${GAME_CONFIG.MIN_PLAYERS} INMATES (ENABLE BOT FILL OR INVITE MORE)`
      );
    }
    if (allPlayers.length > GAME_CONFIG.MAX_PLAYERS) {
      throw new ConvexError(`MAXIMUM ${GAME_CONFIG.MAX_PLAYERS} INMATES ALLOWED`);
    }

    // Clear old logs/messages/cctv/hallucinations
    const oldEvents = await ctx.db
      .query("events")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldEvents) await ctx.db.delete(doc._id);
    await clearRoomPositions(ctx, room._id);

    const oldMessages = await ctx.db
      .query("messages")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldMessages) await ctx.db.delete(doc._id);

    const oldCctv = await ctx.db
      .query("cctvPeeks")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldCctv) await ctx.db.delete(doc._id);

    for (const p of allPlayers) {
      const oldHalls = await ctx.db
        .query("hallucinations")
        .withIndex("by_player", (q) => q.eq("targetPlayerId", p._id))
        .collect();
      for (const h of oldHalls) await ctx.db.delete(h._id);
    }

    const preset: LobbyPreset = room.lobbyPreset ?? "HYBRID";
    const smugglerActive = isSmugglerModeActive(room, allPlayers.length);
    const assigned = seedAlignmentsAndRoles(allPlayers, smugglerActive);

    for (let i = 0; i < allPlayers.length; i++) {
      const p = allPlayers[i];
      const seeded = assigned.get(p._id) ?? {
        role: "INMATE" as RoleId,
        alignment: "ORDER" as AlignmentId,
        subRole: "HONEST_HAND" as SubRoleId,
      };
      const plate = p.chosenPlate ?? CHOSEN_PLATES[i % CHOSEN_PLATES.length].id;
      const dish = resolvePlayerDishKind(p, i);
      await ctx.db.patch(p._id, {
        ...createFreshPlayerFields(p.item, plate, p.joinedAt, dish),
        role: seeded.role,
        alignment: seeded.alignment,
        subRole: seeded.subRole,
        lastAction: "ASSIGNED TO CELL",
      });
    }

    const refreshed = await getRoomPlayers(ctx, room._id);
    const totalFloors = await assignFloorsForAlive(ctx, refreshed, {
      isDay1: true,
      prevTotalFloors: 0,
    });
    const seated = await getRoomPlayers(ctx, room._id);
    const { tableDishes, manifest, rationsTotal } = buildDailyDishesAndManifest(
      1,
      seated.filter((p) => p.alive)
    );
    const nextToken = room.phaseToken + 1;

    await ctx.db.patch(room._id, {
      phase: "CHAPTER_CARD",
      phaseToken: nextToken,
      day: 1,
      phaseEndsAt: now + GAME_CONFIG.CHAPTER_CARD_MS,
      totalFloors,
      slabFloor: 1,
      rationsTotal,
      rationsRemaining: rationsTotal,
      tableDishes,
      poisonedNextRation: false,
      poisonedByPlayerId: undefined,
      contrabandIntact: smugglerActive,
      contrabandBreachedFloor: undefined,
      contrabandBreachedBy: undefined,
      smugglerDeliveries: 0,
      weightAlarmFloor: undefined,
      weightAlarmAt: undefined,
      winnerType: undefined,
      winnerSummary: undefined,
      winnerTags: undefined,
      thermalEndsAt: undefined,
      lockdownOriginalEndsAt: undefined,
      scrapedFloor: undefined,
      hoistLockedFloor: undefined,
      bloodyFloors: [],
      manifest,
      readyPlayerIds: [],
      ledgerOrder: 0,
      ledgerRavagers: 0,
      bones: [],
      activePacts: [],
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: 1,
      type: "SYSTEM",
      text: `${formatDayCode(1)} // CONCRETE PIT SEALED. ${refreshed.length} INMATES ACROSS ${totalFloors} LEVELS (${preset}${smugglerActive ? " // SMUGGLER" : ""}).`,
      createdAt: now,
    });

    for (const p of refreshed) {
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
      await logEvent(ctx, {
        roomId: room._id,
        day: 1,
        type: "SYSTEM",
        text: directive,
        visibleOnlyTo: p._id,
        createdAt: now + 1,
      });
    }

    await ctx.scheduler.runAfter(
      GAME_CONFIG.CHAPTER_CARD_MS,
      advancePhaseRef,
      { roomId: room._id, expectedToken: nextToken }
    );

    return null;
  },
});

export const resolveThermalTimeouts = internalMutation({
  args: {
    roomId: v.id("rooms"),
    expectedToken: v.number(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phaseToken !== args.expectedToken) return null;
    if (room.phase !== "LOCKDOWN") return null;

    const now = Date.now();
    const players = await getRoomPlayers(ctx, room._id);
    for (const p of players) {
      if (p.alive && p.pendingThermal) {
        await resolveThermalForPlayer(ctx, room, p, players, "DUMP", now, true);
      }
    }
    await ctx.db.patch(room._id, { thermalEndsAt: undefined });
    return null;
  },
});

export const advancePhase = internalMutation({
  args: {
    roomId: v.id("rooms"),
    expectedToken: v.number(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phaseToken !== args.expectedToken) {
      return null;
    }
    if (room.phase === "LOBBY" || room.phase === "ENDED") {
      return null;
    }

    const now = Date.now();
    const nextToken = room.phaseToken + 1;
    const players = await getRoomPlayers(ctx, room._id);

    if (room.phase === "CHAPTER_CARD") {
      const alive = players.filter((p) => p.alive);
      if (alive.length <= 1) {
        await maybeFinalizeOnAliveCount(ctx, room, now, nextToken);
        return null;
      }

      const smugglerActive = isSmugglerModeActive(room, players.length);
      let tableDishes = room.tableDishes ?? [];
      let manifest = room.manifest as ManifestEntry[] | undefined;
      let rationsTotal = tableDishes.length;
      if (tableDishes.length === 0) {
        const built = buildDailyDishesAndManifest(room.day, alive);
        tableDishes = built.tableDishes;
        manifest = built.manifest;
        rationsTotal = built.rationsTotal;
      } else {
        manifest = deriveManifestFromDishes(tableDishes, players);
      }
      for (const p of alive) {
        await ctx.db.patch(p._id, {
          cctvUsedThisDrop: false,
          restrainedUntil: 0,
          intimidatedUntil: 0,
          shovedUntil: 0,
          shoveUsedThisDrop: false,
          brawlUsedThisLockdown: false,
          pendingThermal: false,
          lockdownReady: false,
        });
      }

      await ctx.db.patch(room._id, {
        phase: "PRE_DROP",
        phaseToken: nextToken,
        slabFloor: 1,
        rationsTotal,
        rationsRemaining: tableDishes.filter((d) => !d.eaten).length,
        manifest,
        tableDishes,
        poisonedNextRation: false,
        poisonedByPlayerId: undefined,
        contrabandIntact: smugglerActive,
        contrabandBreachedFloor: undefined,
        contrabandBreachedBy: undefined,
        weightAlarmFloor: undefined,
        weightAlarmAt: undefined,
        scrapedFloor: undefined,
        thermalEndsAt: undefined,
        lockdownOriginalEndsAt: undefined,
        readyPlayerIds: [],
        phaseEndsAt: now + GAME_CONFIG.PRE_DROP_MS,
      });

      const foodCount = tableDishes.filter((d) => d.itemCategory !== "DRINK").length;
      const drinkCount = tableDishes.filter((d) => d.itemCategory === "DRINK").length;
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `PRE-DROP // CIRCULAR SLAB POSTED (${foodCount} PLATES + ${drinkCount} DRINKS). ${formatFloorCode(1)} HATCH OPENS IN ${Math.round(GAME_CONFIG.PRE_DROP_MS / 1000)}S.`,
        createdAt: now,
      });

      await ctx.scheduler.runAfter(1400, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
        isFollowUp: false,
      });
      await ctx.scheduler.runAfter(GAME_CONFIG.PRE_DROP_MS, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "PRE_DROP") {
      const alive = players.filter((p) => p.alive);
      if (alive.length <= 1) {
        await maybeFinalizeOnAliveCount(ctx, room, now, nextToken);
        return null;
      }

      const dropDuration = getDropDurationMs(
        room.rationsRemaining,
        room.contrabandIntact
      );
      await ctx.db.patch(room._id, {
        phase: "DROP",
        phaseToken: nextToken,
        slabFloor: 1,
        scrapedFloor: undefined,
        phaseEndsAt: now + dropDuration,
      });

      await logEvent(ctx, {
        roomId: room._id,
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
      await ctx.scheduler.runAfter(firstTickMs, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
        isFollowUp: false,
        floorStartedAt: now,
      });
      await ctx.scheduler.runAfter(secondTickMs, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
        isFollowUp: true,
        floorStartedAt: now,
      });
      await ctx.scheduler.runAfter(dropDuration, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "DROP") {
      const stalePeeks = await ctx.db
        .query("cctvPeeks")
        .withIndex("by_room", (q) => q.eq("roomId", room._id))
        .collect();
      for (const peek of stalePeeks) {
        await ctx.db.delete(peek._id);
      }

      if (room.slabFloor < room.totalFloors) {
        const nextFloor = room.slabFloor + 1;
        const dropDuration = getDropDurationMs(
          room.rationsRemaining,
          room.contrabandIntact
        );
        await ctx.db.patch(room._id, {
          phaseToken: nextToken,
          slabFloor: nextFloor,
          scrapedFloor: undefined,
          phaseEndsAt: now + dropDuration,
        });

        if (dropDuration === GAME_CONFIG.DROP_EMPTY_FLOOR_MS) {
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "SYSTEM",
            text: `FAST PASS // ${formatFloorCode(nextFloor)} — SLAB EMPTY (${Math.round(dropDuration / 1000)}S SCRAPE WINDOW).`,
            floor: nextFloor,
            createdAt: now,
          });
        }

        const hasHumanOnNextFloor = players.some(
          (p) => !p.isBot && p.alive && p.floor === nextFloor
        );
        const [firstTickMs, secondTickMs] = getDropBotTickDelays(
          hasHumanOnNextFloor,
          dropDuration
        );
        await ctx.scheduler.runAfter(firstTickMs, runBotTickRef, {
          roomId: room._id,
          expectedToken: nextToken,
          isFollowUp: false,
          floorStartedAt: now,
        });
        await ctx.scheduler.runAfter(secondTickMs, runBotTickRef, {
          roomId: room._id,
          expectedToken: nextToken,
          isFollowUp: true,
          floorStartedAt: now,
        });
        await ctx.scheduler.runAfter(dropDuration, advancePhaseRef, {
          roomId: room._id,
          expectedToken: nextToken,
        });
        return null;
      }

      // Priority #1: SMUGGLER_WIN checked at LOCKDOWN start (only when toggle enabled & 10p+)
      let smugglerDeliveries = room.smugglerDeliveries;
      const smuggler = players.find((p) => p.subRole === "SMUGGLER" || p.role === "SMUGGLER");

      if (isSmugglerModeActive(room, players.length) && room.contrabandIntact) {
        smugglerDeliveries += 1;
        // Same text either way: a different line would reveal that the SMUGGLER died
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "BREACH",
          text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED (${smugglerDeliveries}/${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}).`,
          floor: room.totalFloors,
          createdAt: now,
        });

        if (smuggler && smuggler.alive) {
          const shortcutHit =
            players.length >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS &&
            room.day >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_DAY &&
            smuggler.floor === room.totalFloors;

          if (
            smugglerDeliveries >= GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED ||
            shortcutHit
          ) {
            await finalizeMatch(
              ctx,
              { ...room, smugglerDeliveries },
              players,
              "SMUGGLER",
              now + 1,
              nextToken
            );
            return null;
          }
        }
      }

      // Resolve delayed TAINTED CAN poisoning (+ lingering DOT flag)
      let manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];
      let tableDishes = room.tableDishes ?? [];
      for (const p of players) {
        if (!p.alive || !p.poisonedPending) continue;
        const newHp = clamp(
          p.hp - GAME_CONFIG.TAINTED_CAN_DAMAGE,
          0,
          GAME_CONFIG.MAX_TEMP_HP
        );
        const newPanic = clamp(
          p.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
          0,
          GAME_CONFIG.MAX_PANIC
        );
        if (newHp <= 0) {
          manifest = markVictimManifestGhost(manifest, p);
          tableDishes = markVictimDishesGhost(tableDishes, p);
          await ctx.db.patch(p._id, {
            hp: 0,
            panic: newPanic,
            alive: false,
            poisonedPending: false,
            poisonedLingering: false,
            pendingThermal: false,
            lastAction: "POISONED",
            deathReason: "TAINTED RATION POISONING",
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "DEATH",
            text: `FLATLINE DETECTED — ${formatFloorCode(p.floor)} // ${p.nickname} COLLAPSED (TAINTED RATION).`,
            floor: p.floor,
            createdAt: now + 2,
          });
        } else {
          await ctx.db.patch(p._id, {
            hp: newHp,
            panic: newPanic,
            poisonedPending: false,
            poisonedLingering: true,
            lastAction: `POISONED (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP)`,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `STOMACH SEIZES — YOU ATE A TAINTED RATION (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP, LINGERING -${GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE} HP/PURGE UNTIL CURED).`,
            floor: p.floor,
            visibleOnlyTo: p._id,
            createdAt: now + 2,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `VIOLENT RETCHING ECHOES FROM ${formatFloorCode(p.floor)}.`,
            floor: p.floor,
            createdAt: now + 3,
          });
        }
      }

      if (
        await maybeFinalizeOnAliveCount(
          ctx,
          { ...room, smugglerDeliveries, manifest, tableDishes },
          now + 3,
          nextToken
        )
      ) {
        return null;
      }

      const refreshedPlayers = await getRoomPlayers(ctx, room._id);
      const pendingThermalPlayers = refreshedPlayers.filter(
        (p) => p.alive && p.pendingThermal
      );
      const thermalMode = getThermalMode(room.day);
      const thermalEndsAt =
        pendingThermalPlayers.length > 0
          ? now + GAME_CONFIG.THERMAL_OVERRIDE_MS
          : undefined;

      for (const p of refreshedPlayers) {
        if (p.alive) {
          await ctx.db.patch(p._id, { lockdownReady: false });
        }
      }

      const lockdownEndsAt = now + GAME_CONFIG.LOCKDOWN_MS;
      await ctx.db.patch(room._id, {
        phase: "LOCKDOWN",
        phaseToken: nextToken,
        smugglerDeliveries,
        manifest,
        tableDishes,
        poisonedNextRation: false,
        poisonedByPlayerId: undefined,
        phaseEndsAt: lockdownEndsAt,
        lockdownOriginalEndsAt: undefined,
        readyPlayerIds: [],
        thermalEndsAt,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `LOCKDOWN INITIATED (${Math.round(GAME_CONFIG.LOCKDOWN_MS / 1000)}S). THE SLAB HAS CLEARED THE SHAFT.`,
        createdAt: now + 4,
      });

      if (pendingThermalPlayers.length > 0) {
        for (const p of pendingThermalPlayers) {
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "ALARM",
            text: `${thermalMode === "SCORCH" ? "THERMAL SCORCH" : "CRYO-FREEZE"} OVERRIDE (${Math.round(GAME_CONFIG.THERMAL_OVERRIDE_MS / 1000)}S) // CHOOSE: DUMP, FORCE-EAT, OR SEAL.`,
            floor: p.floor,
            visibleOnlyTo: p._id,
            createdAt: now + 5,
          });
        }
        await ctx.scheduler.runAfter(
          GAME_CONFIG.THERMAL_OVERRIDE_MS,
          resolveThermalTimeoutsRef,
          { roomId: room._id, expectedToken: nextToken }
        );
      }

      await ctx.scheduler.runAfter(3000, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      await ctx.scheduler.runAfter(10500, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
        isFollowUp: true,
      });
      await ctx.scheduler.runAfter(GAME_CONFIG.LOCKDOWN_MS, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "LOCKDOWN") {
      // Auto-DUMP any unresolved thermal plates before Purge ticks
      for (const p of players) {
        if (p.alive && p.pendingThermal) {
          await resolveThermalForPlayer(ctx, room, p, players, "DUMP", now, true);
        }
      }

      const freshPlayers = await getRoomPlayers(ctx, room._id);
      const nextPacts = await evaluateActivePactsAtPurge(
        ctx,
        room,
        freshPlayers,
        now
      );

      const alivePlayers = freshPlayers.filter((p) => p.alive);
      const aliveCountPerFloor = new Map<number, number>();
      for (const p of alivePlayers) {
        aliveCountPerFloor.set(
          p.floor,
          (aliveCountPerFloor.get(p.floor) ?? 0) + 1
        );
      }

      let manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];

      for (const p of alivePlayers) {
        const isSolo = (aliveCountPerFloor.get(p.floor) ?? 0) === 1;
        // WELL-FED calm evaluates hunger entering Gas Blackout (>= 70): +10 ENR & -10 legacy panic
        let newPanic = p.panic;
        let newEnergy = p.energy ?? GAME_CONFIG.START_ENERGY;
        if (p.hunger >= GAME_CONFIG.WELL_FED_THRESHOLD) {
          newPanic = clamp(
            newPanic - GAME_CONFIG.WELL_FED_CALM,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          newEnergy = clamp(
            newEnergy + GAME_CONFIG.WELL_FED_CALM,
            0,
            GAME_CONFIG.MAX_ENERGY
          );
        }

        const newHunger = clamp(
          p.hunger - GAME_CONFIG.PURGE_HUNGER_DRAIN,
          0,
          GAME_CONFIG.MAX_HUNGER
        );
        newEnergy = clamp(
          newEnergy - GAME_CONFIG.PURGE_ENERGY_DRAIN,
          0,
          GAME_CONFIG.MAX_ENERGY
        );
        let newHp = p.hp;
        const starved = newHunger === 0;
        const poisonedDot = Boolean(p.poisonedLingering);

        if (starved) {
          newHp = clamp(
            newHp - GAME_CONFIG.STARVATION_HP_DAMAGE,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
        }
        if (poisonedDot) {
          newHp = clamp(
            newHp - GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
        }
        if (newHunger < GAME_CONFIG.PANIC_STARVE_HUNGER_THRESHOLD) {
          newPanic = clamp(
            newPanic + GAME_CONFIG.PANIC_STARVE_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
        }
        if (isSolo) {
          newPanic = clamp(
            newPanic + GAME_CONFIG.PANIC_SOLO_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
        }

        if (newHp <= 0) {
          manifest = markVictimManifestGhost(manifest, p);
          const deathReason =
            starved && poisonedDot
              ? "STARVATION & TAINTED POISONING"
              : poisonedDot
              ? "LINGERING TAINTED RATION POISONING"
              : "STARVATION DURING GAS BLACKOUT";
          await ctx.db.patch(p._id, {
            hp: 0,
            hunger: newHunger,
            energy: newEnergy,
            panic: newPanic,
            alive: false,
            lockdownReady: false,
            pendingThermal: false,
            lastAction: starved ? "STARVED" : "POISONED",
            deathReason,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "DEATH",
            text: `FLATLINE DETECTED — ${formatFloorCode(p.floor)} // ${p.nickname} EXPIRED (${starved ? "STARVATION" : "POISON"}).`,
            floor: p.floor,
            createdAt: now + 1,
          });
        } else {
          const st = getStats(p);
          await ctx.db.patch(p._id, {
            hp: newHp,
            hunger: newHunger,
            energy: newEnergy,
            panic: newPanic,
            lockdownReady: false,
            pendingThermal: false,
            stats: { ...st, daysSurvived: st.daysSurvived + 1 },
          });
          if (newPanic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
            await spawnHallucinationForPlayer(
              ctx,
              room,
              { ...p, hp: newHp, hunger: newHunger, panic: newPanic },
              freshPlayers,
              now + 2
            );
          }
        }
      }

      // Blackout: the day's points are banked (whoever just died scores none)
      await settleLedgerForRoom(ctx, room._id);

      await ctx.db.patch(room._id, {
        phase: "PURGE",
        phaseToken: nextToken,
        manifest,
        activePacts: nextPacts,
        thermalEndsAt: undefined,
        lockdownOriginalEndsAt: undefined,
        readyPlayerIds: [],
        phaseEndsAt: now + GAME_CONFIG.PURGE_MS,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "ALARM",
        text: `GAS BLACKOUT // VENTILATION FLOODED. ALL INMATES SUFFER -${GAME_CONFIG.PURGE_HUNGER_DRAIN} HGR / -${GAME_CONFIG.PURGE_ENERGY_DRAIN} ENR.`,
        createdAt: now,
      });

      await ctx.scheduler.runAfter(GAME_CONFIG.PURGE_MS, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "PURGE") {
      // Win Priority #2 (ALL_DEAD), #3 (Day 3+ early wipe / LAST_ALIVE)
      if (await maybeFinalizeOnAliveCount(ctx, room, now, nextToken)) {
        return null;
      }

      // Win Priority #4 (Day 5 / maxDays ORDER_WIN vs RAVAGERS_WIN)
      if (room.day >= getEffectiveMaxDays(room)) {
        await finalizeMatch(ctx, room, players, "SURVIVORS", now, nextToken);
        return null;
      }

      const endedDay = room.day;
      const nextDay = room.day + 1;
      const prevTotalFloors = room.totalFloors;
      const alive = players.filter((p) => p.alive);
      const smugglerActive = isSmugglerModeActive(room, players.length);

      // Retain only 1-Day physical receipts stamped during endedDay; expire older ones
      const dayEvents = await ctx.db
        .query("events")
        .withIndex("by_room", (q) => q.eq("roomId", room._id))
        .collect();
      const scarredToday = new Set<PlayerId>();
      const bloodiedToday = new Set<PlayerId>();
      const bloodyFloorsToday = new Set<number>();

      for (const ev of dayEvents) {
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
          if (ev.floor != null) bloodyFloorsToday.add(ev.floor);
        }
        if (
          ev.floor != null &&
          (ev.text.startsWith("STRUGGLE ON ") ||
            ev.text.startsWith("METALLIC IMPACT ON ") ||
            ev.text.startsWith("JUSTICE WARRANT ON ") ||
            ev.text.startsWith("FLATLINE DETECTED — "))
        ) {
          bloodyFloorsToday.add(ev.floor);
        }
      }
      const nextTotalFloors = await assignFloorsForAlive(ctx, players, {
        isDay1: false,
        prevTotalFloors,
      });
      await clearRoomPositions(ctx, room._id);

      const seated = (await getRoomPlayers(ctx, room._id)).filter((p) => p.alive);
      const shorted = new Set(selectShorted(seated, nextDay).map((p) => p._id));
      for (const p of seated) {
        p.shortedToday = shorted.has(p._id);
        p.repTier = fadedReputation(p.repTier);
        if (p.shortedToday) p.timesShorted = (p.timesShorted ?? 0) + 1;
        await ctx.db.patch(p._id, {
          ...freshDayLedgerFields(),
          shortedToday: p.shortedToday,
          repTier: p.repTier,
          timesShorted: p.timesShorted ?? 0,
        });
      }
      const { tableDishes: nextDishes, manifest: nextManifest, rationsTotal: nextRations } =
        buildDailyDishesAndManifest(nextDay, seated);

      for (const p of alive) {
        const nextCharges =
          p.item === "CROWBAR" && p.itemChargesLeft < 1 ? 1 : p.itemChargesLeft;
        await ctx.db.patch(p._id, {
          itemChargesLeft: nextCharges,
          scar: scarredToday.has(p._id) ? p.scar : undefined,
          bloodStained: bloodiedToday.has(p._id),
          weightPenalty: false,
          attackedByIdsToday: [],
          shoveUsedThisDrop: false,
          brawlUsedThisLockdown: false,
          restedToday: false,
          warrantUsedToday: false,
          pendingThermal: false,
          lockdownReady: false,
          cctvUsedThisDrop: false,
          restrainedUntil: 0,
          intimidatedUntil: 0,
          shovedUntil: 0,
        });
      }

      // Drop stale PENDING pacts when advancing to next day; keep recent resolved history
      const keptPacts = (room.activePacts ?? []).filter(
        (p) => p.status === "HONORED" || p.status === "BROKEN"
      );

      await ctx.db.patch(room._id, {
        phase: "CHAPTER_CARD",
        phaseToken: nextToken,
        day: nextDay,
        totalFloors: nextTotalFloors,
        slabFloor: 1,
        rationsTotal: nextRations,
        rationsRemaining: nextRations,
        manifest: nextManifest,
        tableDishes: nextDishes,
        activePacts: keptPacts,
        bones: [],
        poisonedNextRation: false,
        poisonedByPlayerId: undefined,
        contrabandIntact: smugglerActive,
        contrabandBreachedFloor: undefined,
        contrabandBreachedBy: undefined,
        weightAlarmFloor: undefined,
        weightAlarmAt: undefined,
        scrapedFloor: undefined,
        hoistLockedFloor: undefined,
        bloodyFloors: [...bloodyFloorsToday].sort((a, b) => a - b),
        thermalEndsAt: undefined,
        lockdownOriginalEndsAt: undefined,
        readyPlayerIds: [],
        phaseEndsAt: now + GAME_CONFIG.CHAPTER_CARD_MS,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: nextDay,
        type: "SYSTEM",
        text: `${formatDayCode(nextDay)} // GAS CLEARED. ${alive.length} INMATES RESHUFFLED ACROSS ${nextTotalFloors} LEVELS.`,
        createdAt: now,
      });

      await ctx.scheduler.runAfter(
        GAME_CONFIG.CHAPTER_CARD_MS,
        advancePhaseRef,
        { roomId: room._id, expectedToken: nextToken }
      );
      return null;
    }

    return null;
  },
});

export const takeRation = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    dishId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (room.rationsRemaining <= 0) {
      throw new ConvexError("NO RATIONS REMAINING ON THE SLAB");
    }

    const picked = pickTableDish(room, player, args.dishId);
    const dish = picked ? picked.dishes[picked.index] : null;
    const isDrink = Boolean(dish && dCategory(dish) === "DRINK");

    if (!isDrink && player.hunger >= GAME_CONFIG.MAX_HUNGER) {
      throw new ConvexError("STOMACH FULL — HOARD A PLATE OR GRAB A DRINK");
    }

    const nextDishes = picked
      ? picked.dishes.map((d, idx) =>
          idx === picked.index
            ? {
                ...d,
                eaten: true,
                eatenBy: player.nickname,
                eatenFloor: player.floor,
                poisoned: false,
                poisonedByPlayerId: undefined,
              }
            : d
        )
      : room.tableDishes;

    const dishPoisoned = Boolean(dish?.poisoned);
    const globalPoisoned = Boolean(room.poisonedNextRation);
    const gotPoisoned = dishPoisoned || globalPoisoned;

    const manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];
    let nextManifest: ManifestEntry[] = manifest;
    let isOwnDish = false;
    let isRivalDish = false;
    let rivalOwnerId: PlayerId | undefined;
    let dishLabel = "RATION PLATE";
    let baseHungerGain: number = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
    let hpGain = 0;
    let panicDelta = 0;
    let energyGain = 0;
    let trustDelta = 0;
    let nextHostile = player.hostileActs ?? 0;
    let nextCodeBroken = Boolean(player.codeBroken);
    let nextQuota = player.gluttonQuota ?? 0;
    let actionText = "ATE PLATE";

    if (picked && dish && isDrink) {
      // A shorted inmate drinks at full strength
      const potency = player.shortedToday
        ? 1
        : calcDrinkPotencyPct(room.slabFloor, room.totalFloors) / 100;
      dishLabel = dish.label;
      energyGain = Math.round((dish.energyGain ?? 0) * potency);
      hpGain = Math.round((dish.hpGain ?? 0) * potency);
      trustDelta = Math.round((dish.trustDelta ?? 0) * potency);
      baseHungerGain = 0;
      actionText = `DRANK ${dishLabel} (${Math.round(potency * 100)}%)`;
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `DRINK CONSUMED // ${dishLabel} (${Math.round(potency * 100)}% POTENCY): +${energyGain} ENR${hpGain > 0 ? `, +${hpGain} HP` : ""}${trustDelta > 0 ? `, +${trustDelta} TRUST` : ""}.`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now + 1,
      });
    } else {
      if (picked && dish) {
        nextManifest = syncManifestForDish(manifest, picked.index, player.floor);
        dishLabel = dish.label;
        baseHungerGain = dish.hungerGain;
        hpGain = dish.hpGain;
        panicDelta = dish.panicDelta;
        if (dish.ownerId === player._id) {
          isOwnDish = true;
        } else if (dish.ownerId) {
          isRivalDish = true;
          rivalOwnerId = dish.ownerId;
        }
      } else {
        const consumed = consumeManifestPlate(manifest, player, true);
        nextManifest = consumed.updated;
        isOwnDish = consumed.isOwnPlate;
        isRivalDish = consumed.isRivalPlate;
        rivalOwnerId = consumed.plate?.ownerId;
        if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
      }

      if (isOwnDish) {
        const honestBonus = player.subRole === "HONEST_HAND";
        baseHungerGain = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
        hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
        energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN + (honestBonus ? 5 : 0);
        trustDelta = GAME_CONFIG.OWN_PLATE_TRUST_GAIN + (honestBonus ? 4 : 0);
        panicDelta -= GAME_CONFIG.OWN_PLATE_PANIC_RELIEF;
        actionText = "ATE OWN DISH";
      } else if (isRivalDish && rivalOwnerId) {
        const isGlutton = player.subRole === "GLUTTON" || player.role === "GLUTTON";
        baseHungerGain = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
        hpGain = GAME_CONFIG.OVEREAT_HP_GAIN;
        energyGain =
          (player.alignment === "RAVAGERS"
            ? GAME_CONFIG.OVEREAT_RAVAGER_ENERGY
            : GAME_CONFIG.OVEREAT_ORDER_ENERGY) + (isGlutton ? 15 : 0);
        trustDelta = isGlutton
          ? -GAME_CONFIG.TRUST_GLUTTON_STEAL_PENALTY
          : -GAME_CONFIG.TRUST_STEAL_PENALTY;
        nextCodeBroken = true;
        nextHostile += 1;
        if (isGlutton) nextQuota += 1;
        actionText = "ATE RIVAL DISH";
      } else {
        baseHungerGain = GAME_CONFIG.OWN_PLATE_HUNGER_GAIN;
        hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
        energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN;
        panicDelta += 10;
        actionText = "ATE EMPTY SEAT DISH";
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: `EMPTY SEAT DISH CONSUMED (+${baseHungerGain} HGR, +${energyGain} ENR).`,
          floor: player.floor,
          visibleOnlyTo: player._id,
          createdAt: now + 1,
        });
      }
    }

    const nextRationsRemaining =
      nextDishes && nextDishes.length > 0
        ? nextDishes.filter((d) => !d.eaten).length
        : Math.max(0, room.rationsRemaining - 1);

    const hpCap =
      isDrink || isRivalDish ? GAME_CONFIG.MAX_TEMP_HP : GAME_CONFIG.MAX_HP;
    const nextHp =
      hpGain > 0 && player.hp < hpCap
        ? Math.min(hpCap, player.hp + hpGain)
        : player.hp;
    const nextHunger = clamp(
      player.hunger + baseHungerGain,
      0,
      GAME_CONFIG.MAX_HUNGER
    );
    const nextEnergy = clamp(
      (player.energy ?? GAME_CONFIG.START_ENERGY) + energyGain,
      0,
      GAME_CONFIG.MAX_ENERGY
    );
    const nextTrust = clamp(
      (player.trust ?? GAME_CONFIG.START_TRUST) + trustDelta,
      0,
      GAME_CONFIG.MAX_TRUST
    );
    const newPanic = clamp(player.panic + panicDelta, 0, GAME_CONFIG.MAX_PANIC);

    await ctx.db.patch(room._id, {
      rationsRemaining: nextRationsRemaining,
      manifest: nextManifest,
      poisonedNextRation: globalPoisoned ? false : room.poisonedNextRation,
      poisonedByPlayerId: globalPoisoned ? undefined : room.poisonedByPlayerId,
      tableDishes: nextDishes,
    });

    await ctx.db.patch(player._id, {
      hp: nextHp,
      hunger: nextHunger,
      energy: nextEnergy,
      trust: nextTrust,
      panic: newPanic,
      poisonedPending: player.poisonedPending || gotPoisoned,
      codeBroken: nextCodeBroken,
      gluttonQuota: nextQuota,
      hostileActs: nextHostile,
      lastAction: actionText,
      pose: "EAT",
      poseUntil: now + 1200,
    });

    if (isRivalDish && rivalOwnerId) {
      const allPlayers = await getRoomPlayers(ctx, room._id);
      await applyDishTheftSideEffects(
        ctx,
        room,
        player,
        rivalOwnerId,
        dishLabel,
        allPlayers,
        now,
        "VANISHED"
      );
    }

    return null;
  },
});

export const hoardRation = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    dishId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (room.rationsRemaining <= 0) {
      throw new ConvexError("NO RATIONS REMAINING ON THE SLAB");
    }
    if (player.pendingThermal) {
      throw new ConvexError("ALREADY HOLDING AN UNSEALED PLATE — WAIT FOR LOCKDOWN");
    }

    const picked = pickTableDish(room, player, args.dishId, "FOOD");
    if ((room.tableDishes?.length ?? 0) > 0 && !picked) {
      throw new ConvexError("NO FOOD PLATES REMAINING TO HOARD");
    }
    const dish = picked ? picked.dishes[picked.index] : null;
    if (dish && dCategory(dish) === "DRINK") {
      throw new ConvexError("DRINKS MUST BE CONSUMED ON THE SLAB");
    }
    const nextDishes = picked
      ? picked.dishes.map((d, idx) =>
          idx === picked.index
            ? {
                ...d,
                eaten: true,
                eatenBy: player.nickname,
                eatenFloor: player.floor,
                poisoned: false,
                poisonedByPlayerId: undefined,
              }
            : d
        )
      : room.tableDishes;

    const dishPoisoned = Boolean(dish?.poisoned);
    const globalPoisoned = Boolean(room.poisonedNextRation);
    const gotPoisoned = dishPoisoned || globalPoisoned;

    const manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];
    let nextManifest: ManifestEntry[];
    let isRivalDish = false;
    let rivalOwnerId: PlayerId | undefined;
    let dishLabel = "RATION PLATE";

    if (picked && dish) {
      nextManifest = syncManifestForDish(manifest, picked.index, player.floor);
      dishLabel = dish.label;
      if (dish.ownerId && dish.ownerId !== player._id) {
        isRivalDish = true;
        rivalOwnerId = dish.ownerId;
      }
    } else {
      const consumed = consumeManifestPlate(manifest, player, false);
      nextManifest = consumed.updated;
      isRivalDish = consumed.isRivalPlate;
      rivalOwnerId = consumed.plate?.ownerId;
      if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
    }

    const st = getStats(player);
    const nextRationsRemaining =
      nextDishes && nextDishes.length > 0
        ? nextDishes.filter((d) => !d.eaten).length
        : Math.max(0, room.rationsRemaining - 1);

    await ctx.db.patch(room._id, {
      rationsRemaining: nextRationsRemaining,
      manifest: nextManifest,
      poisonedNextRation: globalPoisoned ? false : room.poisonedNextRation,
      poisonedByPlayerId: globalPoisoned ? undefined : room.poisonedByPlayerId,
      tableDishes: nextDishes,
      weightAlarmFloor: player.floor,
      weightAlarmAt: now,
    });

    const nextCodeBroken = Boolean(player.codeBroken) || isRivalDish;
    await ctx.db.patch(player._id, {
      pendingThermal: true,
      weightPenalty: true,
      codeBroken: nextCodeBroken,
      poisonedPending: player.poisonedPending || gotPoisoned,
      lastAction: "STASHED UNSEALED PLATE",
      pose: "EAT",
      poseUntil: now + 900,
      stats: { ...st, hoardsTriggered: st.hoardsTriggered + 1 },
    });

    if (isRivalDish && rivalOwnerId) {
      const allPlayers = await getRoomPlayers(ctx, room._id);
      await applyDishTheftSideEffects(
        ctx,
        room,
        player,
        rivalOwnerId,
        dishLabel,
        allPlayers,
        now,
        "PULLED"
      );
    }

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "ALARM",
      text: `WEIGHT-SENSOR SPIKE ON ${formatFloorCode(player.floor)} // UNSEALED PLATE DETECTED — THERMAL OVERRIDE ARMED FOR LOCKDOWN.`,
      floor: player.floor,
      createdAt: now,
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "SYSTEM",
      text: `UNSEALED PLATE STASHED // RESOLVE ${getThermalMode(room.day) === "SCORCH" ? "SCORCH" : "CRYO-FREEZE"} DILEMMA AT LOCKDOWN.`,
      floor: player.floor,
      visibleOnlyTo: player._id,
      createdAt: now + 1,
    });

    return null;
  },
});

export const resolveThermal = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    choice: thermalChoiceValidator,
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOCKDOWN") {
      throw new ConvexError("NO ACTIVE THERMAL OVERRIDE");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive || !player.pendingThermal) {
      throw new ConvexError("NO ACTIVE THERMAL OVERRIDE");
    }
    if (room.thermalEndsAt && now > room.thermalEndsAt) {
      throw new ConvexError("THERMAL OVERRIDE WINDOW EXPIRED");
    }

    const players = await getRoomPlayers(ctx, room._id);
    await resolveThermalForPlayer(ctx, room, player, players, args.choice, now);
    const ended = await maybeFinalizeOnAliveCount(ctx, room, now + 3);
    if (!ended) {
      const freshRoom = await getRoom(ctx, room._id);
      if (freshRoom) await reconcileLockdownReadySkip(ctx, freshRoom, now + 3);
    }
    return null;
  },
});

export const scrapeTray = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (room.rationsRemaining > 0) {
      throw new ConvexError("RATIONS STILL ON THE SLAB — SCRAPE ONLY WHEN EMPTY");
    }
    if (room.scrapedFloor === player.floor) {
      throw new ConvexError("TRAY ALREADY SCRAPED ON THIS LEVEL");
    }

    const crowbarBonus =
      player.item === "CROWBAR" && player.itemChargesLeft > 0
        ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
        : 0;
    const hungerGain =
      GAME_CONFIG.SCRAPE_HUNGER_GAIN +
      crowbarBonus +
      (player.shortedToday ? GAME_CONFIG.SHORT_SCRAPE_BONUS : 0);
    const st = getStats(player);

    await ctx.db.patch(room._id, { scrapedFloor: player.floor });
    await ctx.db.patch(player._id, {
      hunger: clamp(player.hunger + hungerGain, 0, GAME_CONFIG.MAX_HUNGER),
      panic: clamp(
        player.panic + GAME_CONFIG.SCRAPE_PANIC_GAIN,
        0,
        GAME_CONFIG.MAX_PANIC
      ),
      lastAction: `SCRAPED TRAY (+${hungerGain} HGR)`,
      pose: "EAT",
      poseUntil: now + 700,
      stats: { ...st, scrapsTaken: st.scrapsTaken + 1 },
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "SYSTEM",
      text: `SCRAPED EMPTY TRAY (+${hungerGain} HGR, +${GAME_CONFIG.SCRAPE_PANIC_GAIN} PANIC${crowbarBonus > 0 ? " // CROWBAR BONUS" : ""}).`,
      floor: player.floor,
      visibleOnlyTo: player._id,
      createdAt: now,
    });
    return null;
  },
});

export const passRationDown = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    assertNotLooking(room, player, Date.now());
    const players = await getRoomPlayers(ctx, room._id);
    await executePassRationDownCore(ctx, room, player, players, now);
    return null;
  },
});

export const restAtBunk = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    // Alias of startActivity("REST"), on the shared downtime budget
    const players = await getRoomPlayers(ctx, room._id);
    await startActivityCore(ctx, room, players, player, "REST", now);
    return null;
  },
});

export const proposePact = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    targetPlayerId: v.id("players"),
    kind: pactKindValidator,
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    const target = (await ctx.db.get(args.targetPlayerId)) as PlayerDoc | null;
    if (!target || target.roomId !== room._id) {
      throw new ConvexError("TARGET INMATE NOT FOUND");
    }
    await executeProposePactCore(ctx, room, player, target, args.kind, now);
    return null;
  },
});

export const respondPact = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    pactId: v.string(),
    accept: v.boolean(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    await executeRespondPactCore(ctx, room, player, args.pactId, args.accept, now);
    return null;
  },
});

export const frameDishes = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    dishIdA: v.string(),
    dishIdB: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    await executeFrameDishesCore(ctx, room, player, args.dishIdA, args.dishIdB, now);
    return null;
  },
});

export const accuse = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    targetPlayerId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    assertNotLooking(room, player, Date.now());
    const players = await getRoomPlayers(ctx, room._id);
    const target = players.find((p) => String(p._id) === args.targetPlayerId);
    await executeAccuseCore(ctx, room, player, target, Date.now());
    return null;
  },
});

export const issueWarrant = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    assertNotLooking(room, player, Date.now());
    const players = await getRoomPlayers(ctx, room._id);
    const ended = await executeIssueWarrantCore(ctx, room, player, players, now);
    if (!ended) {
      const freshRoom = await getRoom(ctx, room._id);
      if (freshRoom) await reconcileLockdownReadySkip(ctx, freshRoom, now + 3);
    }
    return null;
  },
});

export const shoveCellmate = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    assertNotLooking(room, player, Date.now());

    assertSlabActionAllowed(room, player, now);

    if (player.shoveUsedThisDrop) {
      throw new ConvexError("SHOVE ALREADY USED THIS DROP");
    }

    const players = await getRoomPlayers(ctx, room._id);
    const cellmate = players.find(
      (p) => p._id !== player._id && p.alive && p.floor === player.floor
    );
    if (!cellmate) throw new ConvexError("NO LIVING CELLMATE TO SHOVE");

    const gate = evaluateAttackGate(
      room,
      player,
      cellmate,
      GAME_CONFIG.ENERGY_COST_SHOVE
    );
    if (!gate.allowed) {
      throw new ConvexError(
        "FORCE LOCKED — NEED HUNGER < 35, GRUDGE, FLAGGED TARGET, OR DAY 2+ AMBUSH (65+ ENR)"
      );
    }
    const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
    if (currentEnr < gate.energyCost) {
      throw new ConvexError(`NEED ${gate.energyCost} ENERGY (${gate.reason})`);
    }

    const recoilHp =
      now >= cellmate.restrainedUntil &&
      cellmate.hp >= GAME_CONFIG.SHOVE_HIGH_HP_THRESHOLD
        ? GAME_CONFIG.SHOVE_RECOIL_HIGH_HP
        : GAME_CONFIG.SHOVE_RECOIL_HP;

    const vicNewHp = strikeHp(cellmate.hp, GAME_CONFIG.SHOVE_DROP_DMG, room.day);
    const vicNewPanic = clamp(
      cellmate.panic + GAME_CONFIG.SHOVE_VICTIM_PANIC,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const attkNewHp = strikeHp(player.hp, recoilHp, room.day);
    const attkNewPanic = clamp(
      player.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const attkNewEnergy = clamp(
      currentEnr - gate.energyCost,
      0,
      GAME_CONFIG.MAX_ENERGY
    );
    const attkNewTrust = clamp(
      (player.trust ?? GAME_CONFIG.START_TRUST) - gate.trustPenalty,
      0,
      GAME_CONFIG.MAX_TRUST
    );
    const nextUnprovoked =
      (player.unprovokedStrikes ?? 0) + (gate.isUnprovoked ? 1 : 0);
    const nextHostile = (player.hostileActs ?? 0) + (gate.isAmbush ? 1 : 0);
    const st = getStats(player);
    const melee = computeMeleeSpot(await getLivePosition(ctx, cellmate));

    if (gate.isAmbush) {
      await ctx.db.patch(room._id, {
        bloodyFloors: addBloodyFloor(room.bloodyFloors, player.floor),
      });
    }

    await ctx.db.patch(player._id, {
      shoveUsedThisDrop: true,
      hp: attkNewHp,
      energy: attkNewEnergy,
      trust: attkNewTrust,
      panic: attkNewPanic,
      unprovokedStrikes: nextUnprovoked,
      hostileActs: nextHostile,
      ...(gate.isAmbush ? { crimeToday: true } : {}),
      bloodStained: gate.isAmbush ? true : player.bloodStained,
      repTier: gate.isAmbush ? "FLAGGED" : (player.repTier ?? "CLEAN"),
      codeBroken: player.codeBroken || gate.isUnprovoked,
      lastAction: gate.isAmbush ? `AMBUSHED ${cellmate.nickname}` : `SHOVED ${cellmate.nickname}`,
      posX: melee.x,
      posY: melee.y,
      facing: melee.facing,
      pose: "STRIKE",
      poseUntil: now + 700,
      stats: { ...st, damageDealt: st.damageDealt + GAME_CONFIG.SHOVE_DROP_DMG },
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "VIOLENCE",
      text: `THUD ON ${formatFloorCode(player.floor)} — ${player.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, -${recoilHp} RECOIL).`,
      floor: player.floor,
      createdAt: now,
    });

    if (gate.isAmbush) {
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `RECEIPT // HANDS BLOOD-STAINED (SHOVE ON ${formatFloorCode(player.floor)}).`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now + 1,
      });
    }

    if (vicNewHp <= 0) {
      await handleKillAndLoot(
        ctx,
        room,
        {
          ...player,
          hp: attkNewHp,
          energy: attkNewEnergy,
          trust: attkNewTrust,
          panic: attkNewPanic,
        },
        cellmate,
        `SHOVE IMPACT (${player.nickname})`,
        now + 1
      );
    } else {
      const kb = computeShoveKnockback(await getLivePosition(ctx, cellmate));
      await setLivePosition(ctx, cellmate, kb, now);
      const shovedUntil = now + GAME_CONFIG.SHOVE_KNOCKBACK_MS;
      await ctx.db.patch(cellmate._id, {
        hp: vicNewHp,
        panic: vicNewPanic,
        shovedUntil,
        posX: kb.x,
        posY: kb.y,
        facing: kb.facing,
        pose: "RESTRAINED",
        poseUntil: shovedUntil,
        attackedByIdsToday: appendUniqueId(
          cellmate.attackedByIdsToday,
          player._id
        ),
        ...(gate.isUnprovoked || gate.isAmbush
          ? {
              grudgeTargetIds: appendUniqueId(
                cellmate.grudgeTargetIds,
                player._id
              ),
            }
          : {}),
        lastAction: `SHOVED (-${GAME_CONFIG.SHOVE_DROP_DMG} HP)`,
      });
    }

    if (attkNewHp <= 0) {
      const freshRoom = await getRoom(ctx, room._id);
      if (freshRoom) {
        const updatedManifest = markVictimManifestGhost(
          freshRoom.manifest as ManifestEntry[] | undefined,
          player
        );
        const updatedDishes = markVictimDishesGhost(
          freshRoom.tableDishes,
          player
        );
        await ctx.db.patch(player._id, {
          hp: 0,
          alive: false,
          pendingThermal: false,
          lockdownReady: false,
          lastAction: "COLLAPSED",
          deathReason: "SHOVE RECOIL COLLAPSE",
        });
        await ctx.db.patch(room._id, {
          manifest: updatedManifest,
          tableDishes: updatedDishes,
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "DEATH",
          text: `FLATLINE DETECTED — ${formatFloorCode(player.floor)} // ${player.nickname} COLLAPSED FROM RECOIL.`,
          floor: player.floor,
          createdAt: now + 2,
        });
      }
    }

    await maybeFinalizeOnAliveCount(ctx, room, now + 3);
    return null;
  },
});

export const brawlCellmate = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOCKDOWN") {
      throw new ConvexError("BRAWL ONLY AVAILABLE DURING LOCKDOWN");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new ConvexError("INMATE CANNOT ACT");
    assertNotLooking(room, player, Date.now());
    if (now < player.restrainedUntil) {
      throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
    }
    if (player.brawlUsedThisLockdown) {
      throw new ConvexError("BRAWL ALREADY USED THIS LOCKDOWN");
    }

    const players = await getRoomPlayers(ctx, room._id);
    const cellmate = players.find(
      (p) => p._id !== player._id && p.alive && p.floor === player.floor
    );
    if (!cellmate) throw new ConvexError("NO LIVING CELLMATE TO BRAWL");

    const gate = evaluateAttackGate(
      room,
      player,
      cellmate,
      GAME_CONFIG.ENERGY_COST_BRAWL
    );
    if (!gate.allowed) {
      throw new ConvexError(
        "FORCE LOCKED — NEED HUNGER < 35, GRUDGE, FLAGGED TARGET, OR DAY 2+ AMBUSH (65+ ENR)"
      );
    }
    const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
    if (currentEnr < gate.energyCost) {
      throw new ConvexError(`NEED ${gate.energyCost} ENERGY (${gate.reason})`);
    }

    const recoilHp =
      now < cellmate.restrainedUntil ||
      cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
        ? 0
        : GAME_CONFIG.BRAWL_RECOIL_HP;

    const vicNewHp = strikeHp(cellmate.hp, GAME_CONFIG.BRAWL_LOCKDOWN_DMG, room.day);
    const vicNewPanic = clamp(
      cellmate.panic + GAME_CONFIG.BRAWL_VICTIM_PANIC,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const attkNewHp = strikeHp(player.hp, recoilHp, room.day);
    const attkNewPanic = clamp(
      player.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
      0,
      GAME_CONFIG.MAX_PANIC
    );
    const attkNewEnergy = clamp(
      currentEnr - gate.energyCost,
      0,
      GAME_CONFIG.MAX_ENERGY
    );
    const attkNewTrust = clamp(
      (player.trust ?? GAME_CONFIG.START_TRUST) - gate.trustPenalty,
      0,
      GAME_CONFIG.MAX_TRUST
    );
    const nextUnprovoked =
      (player.unprovokedStrikes ?? 0) + (gate.isUnprovoked ? 1 : 0);
    const nextHostile = (player.hostileActs ?? 0) + (gate.isAmbush ? 1 : 0);
    const markBlood = gate.isAmbush || gate.isUnprovoked;
    const st = getStats(player);
    const melee = computeMeleeSpot(await getLivePosition(ctx, cellmate));

    await ctx.db.patch(room._id, {
      bloodyFloors: addBloodyFloor(room.bloodyFloors, player.floor),
    });

    await ctx.db.patch(player._id, {
      brawlUsedThisLockdown: true,
      hp: attkNewHp,
      energy: attkNewEnergy,
      trust: attkNewTrust,
      panic: attkNewPanic,
      unprovokedStrikes: nextUnprovoked,
      hostileActs: nextHostile,
      ...(gate.isAmbush ? { crimeToday: true } : {}),
      bloodStained: markBlood ? true : player.bloodStained,
      repTier: markBlood ? "FLAGGED" : (player.repTier ?? "CLEAN"),
      codeBroken: player.codeBroken || gate.isUnprovoked,
      lastAction: gate.isAmbush ? `AMBUSHED ${cellmate.nickname}` : `BRAWLED ${cellmate.nickname}`,
      posX: melee.x,
      posY: melee.y,
      facing: melee.facing,
      pose: "STRIKE",
      poseUntil: now + 900,
      stats: {
        ...st,
        damageDealt: st.damageDealt + GAME_CONFIG.BRAWL_LOCKDOWN_DMG,
      },
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "VIOLENCE",
      text: `STRUGGLE ON ${formatFloorCode(player.floor)} — ${player.nickname} BRAWLED ${cellmate.nickname} (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP${recoilHp > 0 ? `, -${recoilHp} RECOIL` : ""}).`,
      floor: player.floor,
      createdAt: now,
    });

    if (markBlood) {
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(player.floor)}).`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now + 1,
      });
    }

    if (vicNewHp <= 0) {
      await handleKillAndLoot(
        ctx,
        {
          ...room,
          bloodyFloors: addBloodyFloor(room.bloodyFloors, player.floor),
        },
        {
          ...player,
          hp: attkNewHp,
          energy: attkNewEnergy,
          trust: attkNewTrust,
          panic: attkNewPanic,
        },
        cellmate,
        `BRAWL TRAUMA (${player.nickname})`,
        now + 2
      );
    } else {
      await ctx.db.patch(cellmate._id, {
        hp: vicNewHp,
        panic: vicNewPanic,
        attackedByIdsToday: appendUniqueId(
          cellmate.attackedByIdsToday,
          player._id
        ),
        ...(markBlood
          ? {
              grudgeTargetIds: appendUniqueId(
                cellmate.grudgeTargetIds,
                player._id
              ),
            }
          : {}),
        lastAction: `BRAWLED (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP)`,
      });
    }

    if (attkNewHp <= 0) {
      const freshRoom = await getRoom(ctx, room._id);
      if (freshRoom) {
        await ctx.db.patch(player._id, {
          hp: 0,
          alive: false,
          pendingThermal: false,
          lockdownReady: false,
          lastAction: "COLLAPSED",
          deathReason: "BRAWL COUNTER-INJURY",
        });
        await ctx.db.patch(room._id, {
          manifest: markVictimManifestGhost(
            freshRoom.manifest as ManifestEntry[] | undefined,
            player
          ),
          tableDishes: markVictimDishesGhost(freshRoom.tableDishes, player),
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "DEATH",
          text: `FLATLINE DETECTED — ${formatFloorCode(player.floor)} // ${player.nickname} COLLAPSED IN BRAWL.`,
          floor: player.floor,
          createdAt: now + 2,
        });
      }
    }

    const ended = await maybeFinalizeOnAliveCount(ctx, room, now + 3);
    if (!ended) {
      const freshRoom = await getRoom(ctx, room._id);
      if (freshRoom) await reconcileLockdownReadySkip(ctx, freshRoom, now + 3);
    }
    return null;
  },
});

export const toggleReady = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOCKDOWN") {
      throw new ConvexError("READY-SKIP ONLY AVAILABLE DURING LOCKDOWN");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new ConvexError("INMATE CANNOT ACT");
    if (!player.lockdownReady && player.pendingThermal) {
      throw new ConvexError("RESOLVE THERMAL OVERRIDE FIRST");
    }

    await ctx.db.patch(player._id, {
      lockdownReady: !Boolean(player.lockdownReady),
    });
    await reconcileLockdownReadySkip(ctx, room, now);
    return null;
  },
});

export const sendQuickPing = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    ping: quickPingValidator,
  },
  handler: async (ctx, args) => {
    if (!QUICK_PINGS.includes(args.ping)) {
      throw new ConvexError("INVALID QUICK PING");
    }
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");
    await executeQuickPingCore(ctx, room, player, args.ping, now);
    return null;
  },
});

export const spectateFloor = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    floor: v.number(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || player.alive) {
      throw new ConvexError("SPECTATOR CCTV IS ONLY FOR DECEASED INMATES");
    }
    if (args.floor < 1 || args.floor > room.totalFloors) {
      throw new ConvexError("FLOOR OUT OF RANGE");
    }
    // Strictly read-only: NEVER writes to cctvPeeks (zero REC light leak)
    return { targetFloor: args.floor };
  },
});

export const eatPocketRation = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
      throw new ConvexError("CAN ONLY EAT POCKET RATIONS DURING DROP OR LOCKDOWN");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new ConvexError("INMATE CANNOT ACT");
    assertNotLooking(room, player, Date.now());
    if (Date.now() < player.restrainedUntil) {
      throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
    }
    if (player.pocketRations <= 0) throw new ConvexError("NO POCKET RATIONS LEFT");
    if (player.hunger >= GAME_CONFIG.MAX_HUNGER) {
      throw new ConvexError("ALREADY AT FULL HUNGER");
    }

    await ctx.db.patch(player._id, {
      pocketRations: player.pocketRations - 1,
      hunger: clamp(
        player.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
        0,
        GAME_CONFIG.MAX_HUNGER
      ),
      lastAction: "ATE POCKET RATION",
    });

    return null;
  },
});

export const crackContrabandTray = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (!room.contrabandIntact) {
      throw new ConvexError("CONTRABAND TRAY ALREADY BREACHED");
    }

    const healedHp =
      player.hp < GAME_CONFIG.MAX_HP
        ? Math.min(GAME_CONFIG.MAX_HP, player.hp + GAME_CONFIG.CONTRA_BREACH_HP)
        : player.hp;
    const st = getStats(player);

    await ctx.db.patch(room._id, {
      contrabandIntact: false,
      contrabandBreachedFloor: player.floor,
      contrabandBreachedBy: player.nickname,
    });

    await ctx.db.patch(player._id, {
      hp: healedHp,
      panic: clamp(
        player.panic + GAME_CONFIG.CONTRA_BREACH_PANIC,
        0,
        GAME_CONFIG.MAX_PANIC
      ),
      pocketRations: player.pocketRations + 1,
      weightPenalty: true,
      lastAction: "BREACHED CONTRABAND",
      stats: { ...st, traysBreached: st.traysBreached + 1 },
      pose: "EAT",
      poseUntil: now + 900,
    });

    // Cellmate panic splash
    const players = await getRoomPlayers(ctx, room._id);
    for (const mate of players) {
      if (mate._id !== player._id && mate.alive && mate.floor === player.floor) {
        await ctx.db.patch(mate._id, {
          panic: clamp(
            mate.panic + GAME_CONFIG.CONTRA_BREACH_CELLMATE_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          ),
        });
      }
    }

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "BREACH",
      text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(player.floor)} BY ${player.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 SEALED RATION, +${GAME_CONFIG.CONTRA_BREACH_PANIC} PANIC).`,
      floor: player.floor,
      createdAt: now,
    });

    return null;
  },
});

export const useItem = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    mode: itemUseModeValidator,
    dishId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
      throw new ConvexError("ITEMS CAN ONLY BE USED DURING DROP OR LOCKDOWN");
    }

    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new ConvexError("INMATE CANNOT ACT");
    assertNotLooking(room, player, Date.now());

    const mode: ItemUseMode = args.mode;
    const players = await getRoomPlayers(ctx, room._id);

    // @deprecated WINCH_DROP alias routes cleanly to free passRationDown
    if (mode === "WINCH_DROP") {
      await executePassRationDownCore(ctx, room, player, players, now);
      return null;
    }

    if (player.itemChargesLeft <= 0) throw new ConvexError("NO ITEM CHARGES LEFT");

    if (mode === "CONSUME") {
      if (player.item !== "PILLS") throw new ConvexError("PILLS NOT EQUIPPED");
      const newHp = clamp(
        player.hp + GAME_CONFIG.PILLS_HP_GAIN,
        0,
        GAME_CONFIG.MAX_TEMP_HP
      );
      const newPanic = clamp(
        player.panic - GAME_CONFIG.PILLS_PANIC_RELIEF,
        0,
        GAME_CONFIG.MAX_PANIC
      );
      const cured = Boolean(player.poisonedPending || player.poisonedLingering);
      await ctx.db.patch(player._id, {
        itemChargesLeft: player.itemChargesLeft - 1,
        panic: newPanic,
        hp: newHp,
        poisonedPending: false,
        poisonedLingering: false,
        lastAction: cured ? "TOOK PILLS (CURED)" : "TOOK PILLS",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `PILLS CONSUMED // -${GAME_CONFIG.PILLS_PANIC_RELIEF} PANIC, +${GAME_CONFIG.PILLS_HP_GAIN} TEMP HP${cured ? ", POISON CURED" : ""} (${player.itemChargesLeft - 1} LEFT).`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now,
      });
      return null;
    }

    if (mode === "LACE_SLAB") {
      if (player.item !== "TAINTED_CAN") {
        throw new ConvexError("TAINTED CAN NOT EQUIPPED");
      }
      assertSlabActionAllowed(room, player, now);
      if (room.rationsRemaining <= 0) {
        throw new ConvexError("NO RATIONS ON THE SLAB TO LACE");
      }
      const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
      if (currentEnr < GAME_CONFIG.ENERGY_COST_LACE) {
        throw new ConvexError(`NEED ${GAME_CONFIG.ENERGY_COST_LACE} ENERGY TO LACE`);
      }
      const nextEnr = clamp(
        currentEnr - GAME_CONFIG.ENERGY_COST_LACE,
        0,
        GAME_CONFIG.MAX_ENERGY
      );

      const picked = pickTableDish(room, player, args.dishId);
      if (picked) {
        const targetDish = picked.dishes[picked.index];
        if (targetDish.poisoned && targetDish.poisonedByPlayerId === player._id) {
          throw new ConvexError(`YOU ALREADY LACED ${targetDish.label}`);
        }
        const nextDishes = picked.dishes.map((d, idx) =>
          idx === picked.index
            ? { ...d, poisoned: true, poisonedByPlayerId: player._id }
            : d
        );
        await ctx.db.patch(room._id, { tableDishes: nextDishes });
        await ctx.db.patch(player._id, {
          itemChargesLeft: player.itemChargesLeft - 1,
          energy: nextEnr,
          lastAction: `LACED ${targetDish.label}`,
          pose: "EAT",
          poseUntil: now + 800,
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: `TAINTED CAN APPLIED // LACED ${targetDish.label} (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP AT LOCKDOWN + -${GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE} HP/PURGE).`,
          floor: player.floor,
          visibleOnlyTo: player._id,
          createdAt: now,
        });
        return null;
      }

      // Fallback only when tableDishes is empty
      await ctx.db.patch(room._id, { poisonedNextRation: true, poisonedByPlayerId: player._id });
      await ctx.db.patch(player._id, {
        itemChargesLeft: player.itemChargesLeft - 1,
        energy: nextEnr,
        lastAction: "LACED THE SLAB",
        pose: "EAT",
        poseUntil: now + 800,
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `TAINTED CAN APPLIED // NEXT RATION TAKEN DEALS -${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP AT LOCKDOWN + -${GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE} HP/PURGE.`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now,
      });
      return null;
    }

    if (mode === "RESTRAIN") {
      if (player.item !== "ZIP_TIES") throw new ConvexError("ZIP-TIES NOT EQUIPPED");
      if (room.phase === "DROP") {
        assertSlabActionAllowed(room, player, now);
      } else if (now < player.restrainedUntil) {
        throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
      }
      const cellmate = players.find(
        (p) => p._id !== player._id && p.alive && p.floor === player.floor
      );
      if (!cellmate) throw new ConvexError("NO LIVING CELLMATE TO RESTRAIN");

      const until =
        room.phase === "DROP"
          ? Math.max(room.phaseEndsAt, now + GAME_CONFIG.DROP_FLOOR_MS)
          : now + GAME_CONFIG.ZIP_TIES_LOCKDOWN_MS;
      const secs = Math.round((until - now) / 1000);

      await ctx.db.patch(player._id, {
        itemChargesLeft: player.itemChargesLeft - 1,
        lastAction: "ZIP-TIED CELLMATE",
        pose: "STRIKE",
        poseUntil: now + 800,
      });
      await ctx.db.patch(cellmate._id, {
        restrainedUntil: until,
        panic: clamp(
          cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
          0,
          GAME_CONFIG.MAX_PANIC
        ),
        attackedByIdsToday: appendUniqueId(
          cellmate.attackedByIdsToday,
          player._id
        ),
        lastAction: "RESTRAINED",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "VIOLENCE",
        text: `${player.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(player.floor)} (${secs}S).`,
        floor: player.floor,
        createdAt: now,
      });
      return null;
    }

    if (mode === "STRIKE" || mode === "INTIMIDATE") {
      if (player.item !== "CROWBAR") throw new ConvexError("CROWBAR NOT EQUIPPED");
      const cellmate = players.find(
        (p) => p._id !== player._id && p.alive && p.floor === player.floor
      );
      if (!cellmate) throw new ConvexError("NO LIVING CELLMATE ON YOUR LEVEL");

      if (mode === "INTIMIDATE") {
        assertSlabActionAllowed(room, player, now);
        await ctx.db.patch(player._id, {
          itemChargesLeft: 0,
          panic: clamp(
            player.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          ),
          lastAction: "INTIMIDATED CELLMATE",
          pose: "STRIKE",
          poseUntil: now + 900,
        });
        await ctx.db.patch(cellmate._id, {
          intimidatedUntil: now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS,
          panic: clamp(
            cellmate.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_VICTIM_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          ),
          lastAction: "INTIMIDATED",
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "VIOLENCE",
          text: `THREAT ON ${formatFloorCode(player.floor)} — ${player.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR (${Math.round(GAME_CONFIG.CROWBAR_INTIMIDATE_MS / 1000)}S).`,
          floor: player.floor,
          createdAt: now,
        });
        return null;
      }

      // STRIKE (V3 4-gate restrained hostility, -25 ENR / 0 on warrant)
      if (now < player.restrainedUntil) {
        throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
      }
      const gate = evaluateAttackGate(
        room,
        player,
        cellmate,
        GAME_CONFIG.ENERGY_COST_LACE,
        { isWarrant: player.subRole === "ENFORCER" && !player.warrantUsedToday && cellmate.repTier === "FLAGGED" }
      );
      if (!gate.allowed) {
        throw new ConvexError(
          "FORCE LOCKED — NEED HUNGER < 35, GRUDGE, FLAGGED TARGET, OR DAY 2+ AMBUSH (65+ ENR)"
        );
      }
      const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
      if (currentEnr < gate.energyCost) {
        throw new ConvexError(`NEED ${gate.energyCost} ENERGY (${gate.reason})`);
      }

      const newHp = strikeHp(cellmate.hp, GAME_CONFIG.CROWBAR_DAMAGE, room.day);
      const newPanic = clamp(
        cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
        0,
        GAME_CONFIG.MAX_PANIC
      );
      const attkPanic = clamp(
        player.panic + GAME_CONFIG.CROWBAR_ATTACKER_PANIC,
        0,
        GAME_CONFIG.MAX_PANIC
      );
      const attkEnergy = clamp(
        currentEnr - gate.energyCost,
        0,
        GAME_CONFIG.MAX_ENERGY
      );
      const attkTrust = clamp(
        (player.trust ?? GAME_CONFIG.START_TRUST) - gate.trustPenalty,
        0,
        GAME_CONFIG.MAX_TRUST
      );
      const nextUnprovoked =
        (player.unprovokedStrikes ?? 0) + (gate.isUnprovoked ? 1 : 0);
      const nextHostile = (player.hostileActs ?? 0) + (gate.isAmbush ? 1 : 0);
      const markBlood = gate.isAmbush || gate.isUnprovoked;
      const usedWarrant = gate.reason === "JUSTICE WARRANT";
      const st = getStats(player);
      const melee = computeMeleeSpot(await getLivePosition(ctx, cellmate));

      await ctx.db.patch(room._id, {
        bloodyFloors: addBloodyFloor(room.bloodyFloors, player.floor),
      });
      await ctx.db.patch(player._id, {
        itemChargesLeft: 0,
        energy: attkEnergy,
        trust: attkTrust,
        panic: attkPanic,
        unprovokedStrikes: nextUnprovoked,
        hostileActs: nextHostile,
        ...(gate.isAmbush ? { crimeToday: true } : {}),
        warrantUsedToday: usedWarrant ? true : player.warrantUsedToday,
        ...(usedWarrant ? { deedToday: true } : {}),
        bloodStained: markBlood ? true : player.bloodStained,
        repTier: markBlood ? "FLAGGED" : (player.repTier ?? "CLEAN"),
        codeBroken: player.codeBroken || gate.isUnprovoked,
        lastAction: usedWarrant ? "JUSTICE WARRANT" : gate.isAmbush ? "AMBUSH STRIKE" : "CROWBAR STRIKE",
        posX: melee.x,
        posY: melee.y,
        facing: melee.facing,
        pose: "STRIKE",
        poseUntil: now + 900,
        stats: {
          ...st,
          damageDealt: st.damageDealt + GAME_CONFIG.CROWBAR_DAMAGE,
        },
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "VIOLENCE",
        text: `${usedWarrant ? "JUSTICE WARRANT" : "METALLIC IMPACT"} ON ${formatFloorCode(player.floor)} — ${player.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
        floor: player.floor,
        createdAt: now,
      });
      if (markBlood) {
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(player.floor)}).`,
          floor: player.floor,
          visibleOnlyTo: player._id,
          createdAt: now + 1,
        });
      }

      if (newHp <= 0) {
        await handleKillAndLoot(
          ctx,
          {
            ...room,
            bloodyFloors: addBloodyFloor(room.bloodyFloors, player.floor),
          },
          { ...player, panic: attkPanic, energy: attkEnergy, trust: attkTrust, itemChargesLeft: 0 },
          cellmate,
          `BLUNT TRAUMA (CROWBAR — ${player.nickname})`,
          now + 2,
          usedWarrant
        );
        const ended = await maybeFinalizeOnAliveCount(ctx, room, now + 3);
        if (!ended) {
          const freshRoom = await getRoom(ctx, room._id);
          if (freshRoom) {
            await reconcileLockdownReadySkip(ctx, freshRoom, now + 3);
          }
        }
      } else {
        await ctx.db.patch(cellmate._id, {
          hp: newHp,
          panic: newPanic,
          attackedByIdsToday: appendUniqueId(
            cellmate.attackedByIdsToday,
            player._id
          ),
          ...(markBlood
            ? {
                grudgeTargetIds: appendUniqueId(
                  cellmate.grudgeTargetIds,
                  player._id
                ),
              }
            : {}),
          lastAction: `STRUCK (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`,
        });
      }
      return null;
    }

    if (mode === "WINCH_RAID" || mode === "WINCH_SNAG" || mode === "WINCH_LOCK") {
      if (player.item !== "WINCH_CABLE") {
        throw new ConvexError("WINCH CABLE NOT EQUIPPED");
      }
      if (room.phase !== "LOCKDOWN") {
        throw new ConvexError("WINCH CABLE CAN ONLY BE USED DURING LOCKDOWN");
      }
      if (now < player.restrainedUntil) {
        throw new ConvexError("YOU ARE RESTRAINED BY ZIP-TIES");
      }

      if (mode === "WINCH_LOCK") {
        if (player.floor !== 1) {
          throw new ConvexError("HOIST LOCK ONLY AVAILABLE ON LVL 01");
        }
        if (room.hoistLockedFloor === 1) {
          throw new ConvexError("LVL 01 IS ALREADY HOIST-LOCKED");
        }
        await ctx.db.patch(player._id, {
          itemChargesLeft: player.itemChargesLeft - 1,
          lastAction: "HOIST-LOCKED LVL 01",
        });
        await ctx.db.patch(room._id, { hoistLockedFloor: 1 });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: "HOIST LOCK ENGAGED // LVL 01 CABLE SHAFT SEALED FOR THIS CYCLE.",
          floor: 1,
          createdAt: now,
        });
        return null;
      }

      if (player.floor <= 1) {
        throw new ConvexError("NO LEVEL ABOVE LVL 01");
      }
      if (room.hoistLockedFloor === player.floor - 1) {
        throw new ConvexError("TARGET LEVEL IS HOIST-LOCKED — CABLE BLOCKED");
      }
      const aboveInmates = players.filter(
        (p) => p.alive && p.floor === player.floor - 1
      );
      if (aboveInmates.length === 0) {
        throw new ConvexError("NO LIVING INMATES ON LEVEL ABOVE");
      }

      const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
      if (currentEnr < GAME_CONFIG.ENERGY_COST_WINCH) {
        throw new ConvexError(`NEED ${GAME_CONFIG.ENERGY_COST_WINCH} ENERGY FOR WINCH`);
      }
      const nextEnr = clamp(
        currentEnr - GAME_CONFIG.ENERGY_COST_WINCH,
        0,
        GAME_CONFIG.MAX_ENERGY
      );

      if (mode === "WINCH_SNAG") {
        const carriers = aboveInmates.filter((p) => p.pocketRations > 0);
        if (carriers.length === 0) {
          // Refund charge & energy when LVL-1 holds 0 pocket rations
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "SYSTEM",
            text: `WINCH SNAG // NO POCKET RATIONS ON ${formatFloorCode(player.floor - 1)} — CHARGE REFUNDED.`,
            floor: player.floor,
            visibleOnlyTo: player._id,
            createdAt: now,
          });
          return null;
        }
        const victim = carriers[Math.floor(Math.random() * carriers.length)];
        await ctx.db.patch(player._id, {
          itemChargesLeft: player.itemChargesLeft - 1,
          energy: nextEnr,
          pocketRations: player.pocketRations + 1,
          lastAction: `SNAGGED ${formatFloorCode(victim.floor)}`,
        });
        await ctx.db.patch(victim._id, {
          pocketRations: victim.pocketRations - 1,
          panic: clamp(
            victim.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          ),
          attackedByIdsToday: appendUniqueId(
            victim.attackedByIdsToday,
            player._id
          ),
          grudgeTargetIds: appendUniqueId(victim.grudgeTargetIds, player._id),
          lastAction: "SNAGGED BY WINCH",
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "VIOLENCE",
          text: `WINCH SNAG // ${formatFloorCode(player.floor)} HOOKED 1 POCKET RATION FROM ${formatFloorCode(victim.floor)}.`,
          floor: victim.floor,
          createdAt: now,
        });
        return null;
      }

      // WINCH_RAID
      const target =
        aboveInmates[Math.floor(Math.random() * aboveInmates.length)];
      const actorFloor = player.floor;
      const actorSlot = player.slotIndex;
      const targetFloor = target.floor;
      const targetSlot = target.slotIndex;
      const actorSpawn = CELL_WORLD.SPAWN_SLOTS[targetSlot] ?? CELL_WORLD.SPAWN_SLOTS[0];
      const targetSpawn = CELL_WORLD.SPAWN_SLOTS[actorSlot] ?? CELL_WORLD.SPAWN_SLOTS[0];

      await ctx.db.patch(player._id, {
        itemChargesLeft: player.itemChargesLeft - 1,
        energy: nextEnr,
        floor: targetFloor,
        slotIndex: targetSlot,
        posX: actorSpawn.x,
        posY: actorSpawn.y,
        facing: actorSpawn.facing,
        lastAction: `WINCH RAIDED ${formatFloorCode(targetFloor)}`,
      });
      await ctx.db.patch(target._id, {
        floor: actorFloor,
        slotIndex: actorSlot,
        posX: targetSpawn.x,
        posY: targetSpawn.y,
        facing: targetSpawn.facing,
        panic: clamp(
          target.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
          0,
          GAME_CONFIG.MAX_PANIC
        ),
        attackedByIdsToday: appendUniqueId(
          target.attackedByIdsToday,
          player._id
        ),
        grudgeTargetIds: appendUniqueId(target.grudgeTargetIds, player._id),
        lastAction: `DRAGGED TO ${formatFloorCode(actorFloor)}`,
      });
      // Only the swapped pair moved; everyone else keeps their spot
      await clearPlayerPosition(ctx, player._id);
      await clearPlayerPosition(ctx, target._id);
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "VIOLENCE",
        text: `WINCH RAID // ${player.nickname} ASCENDED TO ${formatFloorCode(targetFloor)} — SWAPPED WITH ${target.nickname}.`,
        floor: targetFloor,
        createdAt: now,
      });
      return null;
    }

    throw new ConvexError("UNSUPPORTED ITEM ACTION");
  },
});

export const peekCctv = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    if (room.phase !== "DROP") {
      throw new ConvexError("CCTV PEEK ONLY AVAILABLE DURING THE SLAB DROP");
    }

    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new ConvexError("INMATE CANNOT ACT");
    assertNotLooking(room, player, Date.now());
    if (player.cctvUsedThisDrop) {
      throw new ConvexError("CCTV ALREADY USED DURING THIS DROP");
    }
    if (room.slabFloor === player.floor) {
      throw new ConvexError("THE SLAB IS ALREADY ON YOUR LEVEL");
    }

    const players = await getRoomPlayers(ctx, room._id);
    const isSoloCell =
      players.filter((p) => p.alive && p.floor === player.floor).length === 1;

    if (!isSoloCell && player.cctvChargesLeft <= 0) {
      throw new ConvexError("NO CCTV CHARGES LEFT");
    }
    const cctvCost =
      (player.trust ?? GAME_CONFIG.START_TRUST) >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
        ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
        : GAME_CONFIG.ENERGY_COST_CCTV;
    const currentEnr = player.energy ?? GAME_CONFIG.START_ENERGY;
    if (currentEnr < cctvCost) {
      throw new ConvexError(`NEED ${cctvCost} ENERGY FOR CCTV PEEK`);
    }

    const st = getStats(player);
    await ctx.db.patch(player._id, {
      cctvChargesLeft: isSoloCell
        ? player.cctvChargesLeft
        : player.cctvChargesLeft - 1,
      cctvUsedThisDrop: true,
      energy: clamp(currentEnr - cctvCost, 0, GAME_CONFIG.MAX_ENERGY),
      lastAction: `CCTV PEEK ${formatFloorCode(room.slabFloor)}`,
      stats: { ...st, cctvScans: st.cctvScans + 1 },
    });

    await ctx.db.insert("cctvPeeks", {
      roomId: room._id,
      viewerId: player._id,
      targetFloor: room.slabFloor,
      expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
    });

    await flagThievesCaughtOnCctv(
      ctx,
      room,
      room.slabFloor,
      player._id,
      players,
      now
    );

    return null;
  },
});

export const sendIntercom = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    channel: intercomChannelValidator,
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const text = args.text.trim().slice(0, 180);
    if (!text) return null;

    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new ConvexError("INMATE NOT FOUND");

    const channel: IntercomChannel = args.channel;

    if (!player.alive) {
      if (channel !== "DEAD") {
        throw new ConvexError("DECEASED INMATES CAN ONLY USE THE DEAD CHANNEL");
      }
      await ctx.db.insert("messages", {
        roomId: room._id,
        day: room.day,
        floor: 0,
        isDeadChannel: true,
        senderName: player.nickname,
        senderFloor: 0,
        text,
        createdAt: now,
      });
      return null;
    }

    if (channel === "DEAD") {
      throw new ConvexError("LIVING INMATES CANNOT ACCESS THE DEAD CHANNEL");
    }

    if (room.phase === "LOBBY") {
      await ctx.db.insert("messages", {
        roomId: room._id,
        day: 0,
        floor: 0,
        isDeadChannel: false,
        senderName: player.nickname,
        senderFloor: 0,
        text,
        createdAt: now,
      });
      return null;
    }

    let targetFloor = player.floor;
    if (channel === "ABOVE") {
      if (player.floor <= 1) throw new ConvexError("NO LEVEL ABOVE LVL 01");
      targetFloor = player.floor - 1;
    } else if (channel === "BELOW") {
      if (player.floor >= room.totalFloors) {
        throw new ConvexError("NO LEVEL BELOW BOTTOM FLOOR");
      }
      targetFloor = player.floor + 1;
    }

    await ctx.db.insert("messages", {
      roomId: room._id,
      day: room.day,
      floor: targetFloor,
      isDeadChannel: false,
      senderName: player.nickname,
      senderFloor: player.floor,
      text,
      createdAt: now,
    });

    return null;
  },
});

export const resetMatch = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new ConvexError("ROOM NOT FOUND");
    const requester = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!requester) throw new ConvexError("INMATE NOT FOUND");
    if (!requester.isHost && room.phase !== "ENDED") {
      throw new ConvexError("ONLY THE HOST CAN RESET AN ACTIVE MATCH");
    }

    const players = await getRoomPlayers(ctx, room._id);
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const oldHalls = await ctx.db
        .query("hallucinations")
        .withIndex("by_player", (q) => q.eq("targetPlayerId", p._id))
        .collect();
      for (const h of oldHalls) await ctx.db.delete(h._id);

      if (p.isBot) {
        await ctx.db.delete(p._id);
      } else {
        const slot = CELL_WORLD.LOBBY_SLOTS[i % CELL_WORLD.LOBBY_SLOTS.length];
        await ctx.db.patch(p._id, {
          ...createFreshPlayerFields(
            p.item,
            p.chosenPlate ?? CHOSEN_PLATES[i % CHOSEN_PLATES.length].id,
            p.joinedAt,
            resolvePlayerDishKind(p, i)
          ),
          posX: slot.x,
          posY: slot.y,
          facing: slot.facing,
          pose: "IDLE",
          poseUntil: 0,
        });
      }
    }

    const oldEvents = await ctx.db
      .query("events")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldEvents) await ctx.db.delete(doc._id);
    await clearRoomPositions(ctx, room._id);

    const oldMessages = await ctx.db
      .query("messages")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldMessages) await ctx.db.delete(doc._id);

    const oldCctv = await ctx.db
      .query("cctvPeeks")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldCctv) await ctx.db.delete(doc._id);

    await ctx.db.patch(room._id, {
      phase: "LOBBY",
      phaseToken: room.phaseToken + 1,
      day: 0,
      phaseEndsAt: 0,
      totalFloors: 0,
      slabFloor: 0,
      rationsTotal: 0,
      rationsRemaining: 0,
      tableDishes: [],
      poisonedNextRation: false,
      poisonedByPlayerId: undefined,
      contrabandIntact: true,
      contrabandBreachedFloor: undefined,
      contrabandBreachedBy: undefined,
      smugglerDeliveries: 0,
      weightAlarmFloor: undefined,
      weightAlarmAt: undefined,
      winnerType: undefined,
      winnerSummary: undefined,
      winnerTags: undefined,
      thermalEndsAt: undefined,
      lockdownOriginalEndsAt: undefined,
      scrapedFloor: undefined,
      hoistLockedFloor: undefined,
      bloodyFloors: [],
      manifest: [],
      readyPlayerIds: [],
      ledgerOrder: 0,
      ledgerRavagers: 0,
      bones: [],
      activePacts: [],
    });

    return null;
  },
});

export const getRoomState = query({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) return null;

    const players = await getRoomPlayers(ctx, room._id);
    const selfDoc = players.find((p) => p.sessionId === args.sessionId);
    if (!selfDoc) return null;

    const now = Date.now();
    const revealAllRoles = room.phase === "ENDED";
    const sortedPlayers = [...players].sort((a, b) => a.joinedAt - b.joinedAt);

    // Compute dossier only at ENDED (zero leak during active play)
    const endEval = revealAllRoles
      ? evaluateEndOutcomes(
          room,
          sortedPlayers,
          room.winnerType ?? "SURVIVORS"
        )
      : null;

    const cellmateDoc =
      selfDoc.floor > 0
        ? sortedPlayers.find(
            (p) => p._id !== selfDoc._id && p.alive && p.floor === selfDoc.floor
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

    const visibleLastAction = (p: PlayerDoc) =>
      p._id === selfDoc._id || revealAllRoles
        ? p.lastAction
        : projectPublicLastAction(p.lastAction, Boolean(p.brawlUsedThisLockdown));

    const toClientPlayer = (p: PlayerDoc) => {
      const isSelf = p._id === selfDoc._id;
      const outcome = endEval?.outcomes.get(p._id);
      return {
        id: String(p._id),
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
        posX: p.posX ?? 0,
        posY: p.posY ?? 148,
        facing: (p.facing ?? "UP") as "UP" | "DOWN" | "LEFT" | "RIGHT",
        pose: (!p.alive ? "DEAD" : now < p.restrainedUntil ? "RESTRAINED" : now < (p.poseUntil ?? 0) ? p.pose ?? "IDLE" : "IDLE") as "IDLE" | "WALK" | "EAT" | "STRIKE" | "RESTRAINED" | "DEAD",
        poseUntil: p.poseUntil ?? 0,
        lastAction: visibleLastAction(p),
        // Additive V2.0 fields (strictly leak-guarded)
        chosenPlate: p.chosenPlate,
        preferredDish:
          p.preferredDish && isValidDishKind(p.preferredDish)
            ? p.preferredDish
            : defaultDishKindForIndex(0),
        scar: p.scar ?? null,
        bloodStained: Boolean(p.bloodStained),
        lockdownReady: Boolean(p.lockdownReady),
        pendingThermal: isSelf ? Boolean(p.pendingThermal) : undefined,
        gluttonQuota:
          isSelf || revealAllRoles ? (p.gluttonQuota ?? 0) : undefined,
        codeBroken:
          isSelf || revealAllRoles ? Boolean(p.codeBroken) : undefined,
        poisonedPending: isSelf ? Boolean(p.poisonedPending) : undefined,
        poisonedLingering: isSelf ? Boolean(p.poisonedLingering) : undefined,
        shovedUntil: p.shovedUntil ?? 0,
        shoveUsedThisDrop: Boolean(p.shoveUsedThisDrop),
        brawlUsedThisLockdown: Boolean(p.brawlUsedThisLockdown),
        rank: revealAllRoles ? outcome?.rank : undefined,
        score: revealAllRoles ? (p.score ?? outcome?.score) : undefined,
        // Additive V3 fields (strict zero-leak for alignment/subRole/trust/hostileActs)
        energy: p.energy ?? GAME_CONFIG.START_ENERGY,
        trust:
          isSelf || revealAllRoles
            ? (p.trust ?? GAME_CONFIG.START_TRUST)
            : null,
        repTier: (p.repTier ?? "CLEAN") as RepTier,
        alignment: isSelf || revealAllRoles ? (p.alignment ?? null) : null,
        subRole: isSelf || revealAllRoles ? (p.subRole ?? null) : null,
        hostileActs:
          isSelf || revealAllRoles ? (p.hostileActs ?? 0) : undefined,
        restedToday: isSelf ? Boolean(p.restedToday) : undefined,
        hasGrudgeOnCellmate: isSelf
          ? Boolean(
              cellmateDoc &&
                (selfDoc.grudgeTargetIds ?? []).includes(cellmateDoc._id)
            )
          : undefined,
        canAttackCellmate: isSelf
          ? Boolean(selfAttackGate?.allowed)
          : undefined,
        attackGateReason: isSelf
          ? (selfAttackGate?.reason ?? "NO TARGET")
          : undefined,
        // Rules V4: own progress only until ENDED; a short plate is public
        freeActionsLeft: isSelf ? freeActionsLeft(p.freeActionsUsed) : undefined,
        freeActionsUsed: isSelf ? (p.freeActionsUsed ?? []) : undefined,
        activity: isSelf
          ? p.activity && !isInterrupted(p.activity.mark, room, p, now)
            ? { kind: p.activity.kind, endsAt: p.activity.endsAt }
            : null
          : undefined,
        accuseChargesLeft:
          isSelf || revealAllRoles ? (p.accuseChargesLeft ?? 0) : undefined,
        accusedToday: isSelf || revealAllRoles ? Boolean(p.accusedToday) : undefined,
        scoringToday: isSelf || revealAllRoles ? isScoringToday(p) : undefined,
        ledgerPoints: isSelf || revealAllRoles ? (p.ledgerPoints ?? 0) : undefined,
        shortedToday: Boolean(p.shortedToday),
        frameUsed: isSelf || revealAllRoles ? Boolean(p.frameUsed) : undefined,
        warrantUsedToday:
          isSelf || revealAllRoles ? Boolean(p.warrantUsedToday) : undefined,
      };
    };

    const clientPlayers = sortedPlayers.map(toClientPlayer);
    const selfView = clientPlayers.find((p) => p.isSelf)!;

    const cctvPeeks = (await ctx.db
      .query("cctvPeeks")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect()) as CctvPeekDoc[];
    const activePeeks = cctvPeeks.filter(
      (peek) =>
        room.phase === "DROP" &&
        peek.targetFloor === room.slabFloor &&
        peek.expiresAt > now
    );
    const watchedFloors = new Set(activePeeks.map((peek) => peek.targetFloor));
    const bloodySet = new Set(room.bloodyFloors ?? []);

    const floors = [];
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
          room.weightAlarmAt != null &&
          now - room.weightAlarmAt < 8000,
        isCctvWatched: watchedFloors.has(f),
        hasBloodDecal: bloodySet.has(f),
        isHoistLocked: room.hoistLockedFloor === f,
      });
    }

    const cellmate =
      selfDoc.floor > 0
        ? clientPlayers.find(
            (p) => !p.isSelf && p.floor === selfDoc.floor
          ) ?? null
        : null;

    // Events (strict visibleOnlyTo secret isolation)
    const rawEvents = (await ctx.db
      .query("events")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect()) as EventDoc[];

    const events: {
      id: string;
      day: number;
      type:
        | "SYSTEM"
        | "ALARM"
        | "BREACH"
        | "VIOLENCE"
        | "DEATH"
        | "HALLUCINATION";
      text: string;
      floor?: number;
      createdAt: number;
      isHallucination?: boolean;
    }[] = rawEvents
      .filter((e) => !e.visibleOnlyTo || e.visibleOnlyTo === selfDoc._id)
      .map((e) => ({
        id: String(e._id),
        day: e.day,
        type: e.type,
        text: e.text,
        floor: e.floor,
        createdAt: e.createdAt,
      }));

    // Strict Vertical Intercom filtering
    const rawMessages = (await ctx.db
      .query("messages")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect()) as MessageDoc[];

    const messages: Record<
      IntercomChannel,
      {
        id: string;
        channel: IntercomChannel;
        senderName: string;
        senderFloor: number;
        text: string;
        createdAt: number;
        isHallucination?: boolean;
      }[]
    > = {
      ABOVE: [],
      CELL: [],
      BELOW: [],
      DEAD: [],
    };

    for (const m of rawMessages) {
      if (!selfDoc.alive) {
        if (m.isDeadChannel) {
          messages.DEAD.push({
            id: String(m._id),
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
            id: String(m._id),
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
          id: String(m._id),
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
          id: String(m._id),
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
          id: String(m._id),
          channel: "BELOW",
          senderName: m.senderName,
          senderFloor: m.senderFloor,
          text: m.text,
          createdAt: m.createdAt,
        });
      }
    }

    // Merge targeted Panic Hallucinations ONLY for self when panic >= 65
    if (selfDoc.alive && selfDoc.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
      const hallucinations = (await ctx.db
        .query("hallucinations")
        .withIndex("by_player", (q) => q.eq("targetPlayerId", selfDoc._id))
        .collect()) as HallucinationDoc[];

      for (const h of hallucinations) {
        if (h.kind === "ALARM") {
          events.push({
            id: `hall-${String(h._id)}`,
            day: h.day,
            type: "HALLUCINATION",
            text: h.text,
            floor: h.floor,
            createdAt: h.createdAt,
            isHallucination: true,
          });
        } else if (h.kind === "INTERCOM" && h.channel) {
          messages[h.channel].push({
            id: `hall-${String(h._id)}`,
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
    const trimmedEvents = events.slice(-40);

    for (const ch of ["ABOVE", "CELL", "BELOW", "DEAD"] as const) {
      messages[ch].sort((a, b) => a.createdAt - b.createdAt);
      if (messages[ch].length > 40) {
        messages[ch] = messages[ch].slice(-40);
      }
    }

    // Active CCTV feed for viewer (KEEPER sees codeStatus inside activeCctv only)
    const myPeeks = activePeeks
      .filter((peek) => peek.viewerId === selfDoc._id)
      .sort((a, b) => b.expiresAt - a.expiresAt);
    const latestPeek = myPeeks[0] ?? null;
    const activeCctv = latestPeek
      ? (() => {
          const watchedDocs = sortedPlayers
            .filter((p) => p.floor === latestPeek.targetFloor)
            .sort((a, b) => a.slotIndex - b.slotIndex);
          const stolenPlatesCount = (room.tableDishes ?? []).filter(
            (d) =>
              d.eaten &&
              dCategory(d) !== "DRINK" &&
              d.ownerId &&
              d.eatenFloor === latestPeek.targetFloor &&
              watchedDocs.some(
                (w) => w.nickname === d.eatenBy && w._id !== d.ownerId
              )
          ).length;
          return {
            targetFloor: latestPeek.targetFloor,
            expiresAt: latestPeek.expiresAt,
            inmates: watchedDocs.map((p) => ({
              id: String(p._id),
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
                  ? ("FLAGGED" as const)
                  : ("CLEAN" as const)
                : undefined,
            stolenPlatesCount:
              selfDoc.subRole === "WITNESS" ? stolenPlatesCount : undefined,
          };
        })()
      : null;

    const aliveCount = sortedPlayers.filter((p) => p.alive).length;
    const aliveHumans = sortedPlayers.filter((p) => !p.isBot && p.alive);
    const readyCount = aliveHumans.filter((p) => p.lockdownReady).length;
    const drinkPotencyPct = calcDrinkPotencyPct(
      room.slabFloor || 1,
      room.totalFloors || 1
    );

    const manifestClient = ((room.manifest as ManifestEntry[] | undefined) ?? []).map(
      (m) => ({
        slot: m.slot,
        plateId: m.plateId,
        ownerLabel: m.ownerLabel,
        status: m.status,
        takenOnFloor: m.takenOnFloor,
      })
    );

    const dossier =
      revealAllRoles && endEval
        ? sortedPlayers
            .map((p) => {
              const st = getStats(p);
              const o = endEval.outcomes.get(p._id)!;
              return {
                playerId: String(p._id),
                nickname: p.nickname,
                role: p.role,
                alive: p.alive,
                isWinner: o.isWinner,
                rank: o.rank,
                score: p.score ?? o.score,
                daysSurvived: st.daysSurvived,
                finalHp: p.hp,
                finalHunger: p.hunger,
                finalPanic: p.panic,
                damageDealt: st.damageDealt,
                rationsShared: st.rationsShared,
                hoardsTriggered: st.hoardsTriggered,
                traysBreached: st.traysBreached,
                scrapsTaken: st.scrapsTaken,
                cctvScans: st.cctvScans,
                deathReason: p.deathReason,
                statusLabel: o.statusLabel,
              };
            })
            .sort((a, b) => {
              if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
              return b.score - a.score;
            })
        : undefined;

    const visiblePacts = (room.activePacts ?? [])
      .filter(
        (pact) =>
          revealAllRoles ||
          pact.status === "BROKEN" ||
          pact.fromId === selfDoc._id ||
          pact.toId === selfDoc._id
      )
      .map((pact) => ({
        id: pact.id,
        day: pact.day,
        kind: pact.kind,
        status: pact.status,
        fromId: String(pact.fromId),
        fromName: pact.fromName,
        fromFloor: pact.fromFloor,
        toId: String(pact.toId),
        toName: pact.toName,
        toFloor: pact.toFloor,
      }));

    return {
      mode: "CONVEX" as const,
      roomId: String(room._id),
      code: room.code,
      phase: room.phase,
      day: room.day,
      maxDays: getEffectiveMaxDays(room),
      phaseEndsAt: room.phaseEndsAt,
      serverNow: now,
      fillWithBots: room.fillWithBots,
      totalFloors: room.totalFloors,
      aliveCount,
      totalCount: sortedPlayers.length,
      smugglerDeliveries: room.smugglerDeliveries,
      winnerType: room.winnerType ?? null,
      winnerSummary: room.winnerSummary ?? null,
      self: selfView,
      cellmate,
      floors,
      players: clientPlayers,
      slab: {
        currentFloor: room.slabFloor,
        rationsTotal: room.rationsTotal,
        rationsRemaining: room.rationsRemaining,
        contrabandIntact: room.contrabandIntact,
        contrabandBreachedFloor: room.contrabandBreachedFloor ?? null,
        contrabandBreachedBy: room.contrabandBreachedBy ?? null,
        weightAlarmFloor: room.weightAlarmFloor ?? null,
        weightAlarmAt: room.weightAlarmAt ?? null,
        manifest: manifestClient,
        scrapedThisDrop: room.scrapedFloor === room.slabFloor,
        poisonedBySelf: Boolean(
          (room.poisonedNextRation && room.poisonedByPlayerId === selfDoc._id) ||
            (room.tableDishes ?? []).some(
              (d) =>
                !d.eaten && d.poisoned && d.poisonedByPlayerId === selfDoc._id
            )
        ),
        tableDishes: (room.tableDishes ?? []).map((d) => ({
          id: d.id,
          kind: d.kind as TableItemKind,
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
          isOwnDish: Boolean(d.ownerId && d.ownerId === selfDoc._id),
          poisonedBySelf: Boolean(
            d.poisoned && d.poisonedByPlayerId === selfDoc._id
          ),
          itemCategory: dCategory(d),
          energyGain: d.energyGain,
          trustDelta: d.trustDelta,
          effectivePotencyPct:
            dCategory(d) === "DRINK" && !selfDoc.shortedToday ? drinkPotencyPct : 100,
        })),
      },
      events: trimmedEvents,
      messages,
      activeCctv,
      lobbyPreset: (room.lobbyPreset ?? "HYBRID") as LobbyPreset,
      commsMode: (room.commsMode ?? "OPEN_DISCORD") as CommsMode,
      readyCount,
      readyTotal: aliveHumans.length,
      thermalMode: getThermalMode(room.day || 1),
      winnerTags: revealAllRoles ? (room.winnerTags ?? []) : undefined,
      dossier,
      ...downtimeView(
        room,
        sortedPlayers.map((p) => ({ ...p, id: p._id })),
        room.bones,
        selfDoc._id,
        now
      ),
      ledger: {
        order: room.ledgerOrder ?? 0,
        ravagers: room.ledgerRavagers ?? 0,
      },
      activePacts: visiblePacts,
      smugglerEnabled: Boolean(room.smugglerEnabled),
      thermalEndsAt: room.thermalEndsAt ?? null,
    };
  },
});

export const setMaxDays = mutation({
  args: { roomId: v.id("rooms"), sessionId: v.string(), maxDays: v.number() },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") throw new ConvexError("FIXED DAYS CAN ONLY BE CHANGED IN LOBBY");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) throw new ConvexError("ONLY THE HOST CAN SET FIXED DAYS");
    if (!MAX_DAYS_OPTIONS.includes(args.maxDays as (typeof MAX_DAYS_OPTIONS)[number])) {
      throw new ConvexError("INVALID FIXED DAYS OPTION (USE 5, 7, OR 10)");
    }
    await ctx.db.patch(room._id, { maxDays: args.maxDays });
    return null;
  },
});

export const getFloorPositions = query({
  args: {
    roomId: v.id("rooms"),
    floor: v.number(),
  },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("playerPositions")
      .withIndex("by_room_floor", (q) =>
        q.eq("roomId", args.roomId).eq("floor", args.floor)
      )
      .collect();
    return rows.map((row) => ({
      playerId: String(row.playerId),
      floor: row.floor,
      x: row.x,
      y: row.y,
      vx: row.vx,
      vy: row.vy,
      facing: row.facing as "UP" | "DOWN" | "LEFT" | "RIGHT",
      updatedAt: row.updatedAt,
    }));
  },
});

export const updatePlayerPosition = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    x: v.number(),
    y: v.number(),
    facing: v.union(v.literal("UP"), v.literal("DOWN"), v.literal("LEFT"), v.literal("RIGHT")),
    vx: v.optional(v.number()),
    vy: v.optional(v.number()),
    floor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase === "ENDED") return null;
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) return null;
    const now = Date.now();
    const floor = room.phase === "LOBBY" ? 0 : player.floor;
    // Sent before the client learned about a floor change: the spot belongs to the old cell
    if (args.floor !== undefined && args.floor !== floor) return { serverNow: now };
    const c = clampToCellWalkable(args.x, args.y);
    // The stop packet of a player who was just restrained must land, or peers see them walk on
    const restrained = now < player.restrainedUntil;
    const vx = restrained ? 0 : clamp(args.vx ?? 0, -220, 220);
    const vy = restrained ? 0 : clamp(args.vy ?? 0, -220, 220);
    // Write strictly to split `playerPositions` table so walking NEVER invalidates `getRoomState`
    const existing = await ctx.db
      .query("playerPositions")
      .withIndex("by_player", (q) => q.eq("playerId", player._id))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        floor,
        x: c.x,
        y: c.y,
        vx,
        vy,
        facing: args.facing,
        updatedAt: Math.max(now, existing.updatedAt + 1),
      });
    } else {
      await ctx.db.insert("playerPositions", {
        roomId: room._id,
        playerId: player._id,
        floor,
        x: c.x,
        y: c.y,
        vx,
        vy,
        facing: args.facing,
        updatedAt: now,
      });
    }
    return { serverNow: now };
  },
});
