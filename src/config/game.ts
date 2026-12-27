export const GAME_TITLE = "The Dead Lift" as const;
export const GAME_SUBTITLE = "VERTICAL CONCRETE PIT // RATION SLAB SURVIVAL" as const;

export const MAX_DAYS_OPTIONS = [5, 7, 10] as const;
export type MaxDaysOption = (typeof MAX_DAYS_OPTIONS)[number];

export const ROOM_CODE_LENGTH = 6 as const;
// Unambiguous uppercase alphanumeric (excludes 0/O and 1/I)
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ" as const;

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code +=
      ROOM_CODE_ALPHABET[
        Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)
      ];
  }
  return code;
}

export const GAME_CONFIG = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_BOT_FILL_COUNT: 8,
  INMATES_PER_FLOOR: 2,
  MAX_DAYS: 5,

  // Phase durations (ms)
  CHAPTER_CARD_MS: 4000,
  PRE_DROP_MS: 5000,
  DROP_FLOOR_MS: 12000,
  DROP_EMPTY_FLOOR_MS: 4500,
  BOT_REACTION_GRACE_MS: 1800,
  LOCKDOWN_MS: 22000,
  LOCKDOWN_READY_SKIP_MS: 1500,
  THERMAL_OVERRIDE_MS: 10000,
  PURGE_MS: 5000,
  CCTV_DURATION_MS: 3500,
  CROWBAR_INTIMIDATE_MS: 4000,
  ZIP_TIES_LOCKDOWN_MS: 10000,
  SHOVE_KNOCKBACK_MS: 2000,

  // Vitals & Scarcity (DEC-011 / DEC-013 / V3 DEC-017..020)
  START_HP: 100,
  MAX_HP: 100,
  MAX_TEMP_HP: 115,
  START_HUNGER: 70,
  MAX_HUNGER: 100,
  START_ENERGY: 60,
  MAX_ENERGY: 100,
  START_TRUST: 50,
  MAX_TRUST: 100,
  START_PANIC: 0,
  MAX_PANIC: 100,
  RATION_HUNGER_GAIN: 40,
  OWN_PLATE_HUNGER_GAIN: 35,
  OWN_PLATE_ENERGY_GAIN: 5,
  OWN_PLATE_HP_GAIN: 5,
  OWN_PLATE_TRUST_GAIN: 8,
  OWN_PLATE_PANIC_RELIEF: 5,
  OVEREAT_RAVAGER_ENERGY: 25,
  OVEREAT_ORDER_ENERGY: 15,
  OVEREAT_HP_GAIN: 12,
  DRINK_MIDPIT_DECAY_PCT: 0.2,
  BUNK_REST_ENERGY: 15,
  BUNK_REST_CAP: 75,
  SCRAPE_HUNGER_GAIN: 10,
  SCRAPE_CROWBAR_BONUS: 5,
  SCRAPE_PANIC_GAIN: 8,
  PASS_RATION_PANIC_RELIEF: 15,
  WELL_FED_THRESHOLD: 70,
  WELL_FED_CALM: 10,
  HUNGER_WARN_THRESHOLD: 35,
  HUNGER_RAGE_THRESHOLD: 35,
  LOW_ENERGY_THRESHOLD: 20,
  TRUST_FLAGGED_THRESHOLD: 35,
  TRUST_HIGH_THRESHOLD: 70,
  HOARD_OXYGEN_DAMAGE: 10,
  PURGE_HUNGER_DRAIN: 40,
  PURGE_ENERGY_DRAIN: 22,
  STARVATION_HP_DAMAGE: 30,

  // V3 Energy Costs & Trust Deltas (DEC-017..020)
  ENERGY_COST_PACT: 5,
  ENERGY_COST_CCTV: 20,
  ENERGY_COST_CCTV_TRUSTED: 15,
  ENERGY_COST_SHOVE: 20,
  ENERGY_COST_LACE: 25,
  ENERGY_COST_BRAWL: 35,
  ENERGY_COST_WINCH: 35,
  ENERGY_COST_AMBUSH: 35,
  AMBUSH_MIN_ENERGY: 65,
  AMBUSH_MIN_DAY: 2,
  GRUDGE_FURY_ENERGY: 20,
  TRUST_HONOR_PACT: 12,
  TRUST_PASS_DOWN: 15,
  TRUST_STEAL_PENALTY: 22,
  TRUST_GLUTTON_STEAL_PENALTY: 11,
  TRUST_BREAK_PACT: 30,
  TRUST_UNPROVOKED_STRIKE: 35,
  TRUST_AMBUSH_PENALTY: 25,

  // Thermal Containment Override (DEC-011)
  THERMAL_FORCE_EAT_HP: 5,
  THERMAL_SEAL_HP: 18,
  THERMAL_SEAL_PANIC: 15,
  THERMAL_DUMP_PANIC_RELIEF: 10,
  GLUTTON_THERMAL_SEAL_HP: 9,
  GLUTTON_QUOTA: 3,

  // PvP & Items (DEC-013 / DEC-014)
  CROWBAR_DAMAGE: 30,
  CROWBAR_ATTACKER_PANIC: 10,
  CROWBAR_INTIMIDATE_ATTACKER_PANIC: 4,
  CROWBAR_INTIMIDATE_VICTIM_PANIC: 8,
  SHOVE_DROP_DMG: 10,
  SHOVE_RECOIL_HP: 5,
  SHOVE_RECOIL_HIGH_HP: 10,
  SHOVE_HIGH_HP_THRESHOLD: 50,
  SHOVE_ATTACKER_PANIC: 10,
  SHOVE_VICTIM_PANIC: 12,
  BRAWL_LOCKDOWN_DMG: 15,
  BRAWL_RECOIL_HP: 8,
  BRAWL_ATTACKER_PANIC: 12,
  BRAWL_VICTIM_PANIC: 15,
  KILL_PANIC_SHOCK: 20,
  PILLS_USES: 2,
  PILLS_HP_GAIN: 15,
  PILLS_PANIC_RELIEF: 45,
  TAINTED_CAN_DAMAGE: 30,
  TAINTED_CAN_DOT_DAMAGE: 10,
  ZIP_TIES_USES: 2,

  // Contraband Tray & Smuggler (DEC-013)
  CONTRA_BREACH_HP: 25,
  CONTRA_BREACH_PANIC: 20,
  CONTRA_BREACH_CELLMATE_PANIC: 10,
  SMUGGLER_DELIVERIES_REQUIRED: 2,
  SMUGGLER_SHORTCUT_MIN_DAY: 2,
  SMUGGLER_SHORTCUT_MIN_PLAYERS: 10,
  /** @deprecated Wave 0-2 UI build safety shim; remove in Wave 3 when ChapterCardOverlay updates. */
  SMUGGLER_LATE_DAY_THRESHOLD: 3,

  // Panic & Hallucinations (DEC-007 / DEC-013)
  LOW_HP_THRESHOLD: 30,
  SHAKEN_PANIC_THRESHOLD: 35,
  HIGH_PANIC_THRESHOLD: 65,
  PANIC_ALARM_GAIN: 15,
  PANIC_ATTACK_GAIN: 20,
  PANIC_STARVE_HUNGER_THRESHOLD: 25,
  PANIC_STARVE_GAIN: 12,
  PANIC_SOLO_GAIN: 8,

  // CCTV (DEC-008)
  CCTV_MAX_CHARGES: 3,
} as const;

export const BOT_REACTION_GRACE_MS = GAME_CONFIG.BOT_REACTION_GRACE_MS;

export function calcRationsForDay(aliveCount: number): number {
  return Math.max(1, Math.floor(aliveCount * 0.65));
}

export function calcTotalFloors(aliveCount: number): number {
  return Math.max(1, Math.ceil(aliveCount / GAME_CONFIG.INMATES_PER_FLOOR));
}

export function formatFloorCode(floor: number): string {
  return `LVL ${String(floor).padStart(2, "0")}`;
}

export function formatDayCode(day: number): string {
  return `DAY ${String(day).padStart(2, "0")}`;
}

export type LobbyPreset = "PURIST" | "HYBRID";
export type CommsMode = "OPEN_DISCORD" | "STRICT_SHAFT";
export type ThermalMode = "SCORCH" | "CRYO_FREEZE";
export type ScarKind = "SCORCHED" | "FROSTBIT";

// V3 Survival-Strategy alignments, sub-roles, reputation, and shaft pacts
export type AlignmentId = "ORDER" | "RAVAGERS";
export type SubRoleId =
  | "WITNESS"
  | "ENFORCER"
  | "HONEST_HAND"
  | "GLUTTON"
  | "SABOTEUR"
  | "SCAVENGER"
  | "SMUGGLER";
export type RepTier = "CLEAN" | "SUSPECT" | "FLAGGED";
export type PactKind = "SAVE_MY_PLATE" | "SEND_DRINK" | "HOLD_THIEF";
export type PactStatus = "PENDING" | "ACTIVE" | "HONORED" | "BROKEN";

export type PlateId =
  | "IRON_SKILLET"
  | "BONE_BROTH"
  | "SALT_PORK"
  | "RICE_MASH"
  | "HARD_BISCUIT"
  | "TINNED_FIG"
  | "CANNED_PEAR"
  | "SPICED_STEW"
  | "CHARRED_ROAST"
  | "COLD_LENTILS";

export interface ChosenPlateDef {
  id: PlateId;
  label: string;
}

export const CHOSEN_PLATES: readonly ChosenPlateDef[] = [
  { id: "IRON_SKILLET", label: "IRON SKILLET" },
  { id: "BONE_BROTH", label: "BONE BROTH" },
  { id: "SALT_PORK", label: "SALT PORK" },
  { id: "RICE_MASH", label: "RICE MASH" },
  { id: "HARD_BISCUIT", label: "HARD BISCUIT" },
  { id: "TINNED_FIG", label: "TINNED FIG" },
  { id: "CANNED_PEAR", label: "CANNED PEAR" },
  { id: "SPICED_STEW", label: "SPICED STEW" },
  { id: "CHARRED_ROAST", label: "CHARRED ROAST" },
  { id: "COLD_LENTILS", label: "COLD LENTILS" },
] as const;

export const QUICK_PINGS = [
  "SAVE MINE",
  "MERCY",
  "CODE BREAKER?",
  "CRACK TRAY",
] as const;

export type QuickPingText = (typeof QUICK_PINGS)[number];

export type RankGrade = "S" | "A" | "B" | "C" | "D" | "F";

export interface RankThresholdDef {
  grade: RankGrade;
  minScore: number;
  label: string;
  color: string;
}

export const RANK_THRESHOLDS: readonly RankThresholdDef[] = [
  { grade: "S", minScore: 1500, label: "PIT LEGEND", color: "#B8C94A" },
  { grade: "A", minScore: 1200, label: "HARDENED", color: "#B8C94A" },
  { grade: "B", minScore: 950, label: "MADE THE CUT", color: "#E4E0D3" },
  { grade: "C", minScore: 650, label: "SCRAPED BY", color: "#E4E0D3" },
  { grade: "D", minScore: 350, label: "SHORT TIMER", color: "#D4A72C" },
  { grade: "F", minScore: 0, label: "CHUTE BAIT", color: "#C62828" },
] as const;

export type ItemId =
  | "CROWBAR"
  | "PILLS"
  | "TAINTED_CAN"
  | "ZIP_TIES"
  | "WINCH_CABLE";

export interface LoadoutItemDef {
  id: ItemId;
  label: string;
  chargeText: string;
  summary: string;
  phaseHint: string;
}

export const LOADOUT_ITEMS: readonly LoadoutItemDef[] = [
  {
    id: "CROWBAR",
    label: "CROWBAR",
    chargeText: "1 / DAY",
    summary: "Strike cellmate (-30 HP, +10 PANIC) or intimidate for 4s during The Slab stop.",
    phaseHint: "DROP OR LOCKDOWN",
  },
  {
    id: "PILLS",
    label: "PILLS",
    chargeText: "2 USES",
    summary: "Reduces Panic by -45, grants +15 temporary HP (up to 115), and cures poison.",
    phaseHint: "ANY LIVE PHASE",
  },
  {
    id: "TAINTED_CAN",
    label: "TAINTED CAN",
    chargeText: "1 USE",
    summary: "Secretly laces the next ration (-30 HP at Lockdown, -10 HP/Purge lingering).",
    phaseHint: "ON YOUR SLAB STOP",
  },
  {
    id: "ZIP_TIES",
    label: "ZIP-TIES",
    chargeText: "2 USES",
    summary: "Restrains cellmate for 8s during DROP or 10s during LOCKDOWN.",
    phaseHint: "DROP OR LOCKDOWN",
  },
  {
    id: "WINCH_CABLE",
    label: "WINCH CABLE",
    chargeText: "1 USE",
    summary: "Raid LVL-1 for a floor swap, snag 1 pocket ration from LVL-1, or hoist-lock LVL 01.",
    phaseHint: "LOCKDOWN",
  },
] as const;

export const BOT_CALLSIGNS = [
  "KOWALSKI",
  "VARGAS",
  "DMITRI",
  "HARKER",
  "SATO",
  "MORROW",
  "CORTES",
  "NILES",
  "BRENNER",
  "OKAFOR",
  "RUIZ",
] as const;

export const CELL_WORLD = {
  HALF_W: 310,
  HALF_H: 230,
  WALK_MIN_X: -288,
  WALK_MAX_X: 288,
  WALK_MIN_Y: -195,
  WALK_MAX_Y: 212,
  PLAYER_RADIUS: 18,
  SHAFT_RADIUS: 108,
  SHAFT_RADIUS_X: 128,
  SHAFT_RADIUS_Y: 98,
  /** @deprecated Backwards-compatibility bounding box matching SHAFT_RADIUS; prefer SHAFT_RADIUS for V3 circular geometry. */
  TABLE_RECT: { minX: -108, maxX: 108, minY: -108, maxY: 108 },
  BUNK_RECT: { minX: -112, maxX: 112, minY: -230, maxY: -156 },
  SINK_RECT: { minX: 226, maxX: 310, minY: -50, maxY: 135 },
  SPAWN_SLOTS: [
    { x: 0, y: 148, facing: "UP" as const },
    { x: 0, y: -132, facing: "DOWN" as const },
  ],
  LOBBY_SLOTS: [
    { x: 0, y: 152, facing: "UP" as const },
    { x: -165, y: 112, facing: "RIGHT" as const },
    { x: 165, y: 118, facing: "LEFT" as const },
    { x: -182, y: -64, facing: "RIGHT" as const },
    { x: 162, y: -96, facing: "LEFT" as const },
    { x: -48, y: -132, facing: "DOWN" as const },
    { x: 52, y: -132, facing: "DOWN" as const },
    { x: -160, y: 18, facing: "RIGHT" as const },
    { x: 154, y: 14, facing: "LEFT" as const },
    { x: -116, y: 166, facing: "UP" as const },
    { x: 116, y: 166, facing: "UP" as const },
    { x: -156, y: -148, facing: "DOWN" as const },
  ],
  TABLE_INTERACT_MARGIN: 48,
  DISH_INTERACT_REACH: 114,
  MOVE_SPEED: 165,
} as const;

export type DishKind =
  | "ROAST_FOWL"
  | "RIB_ROAST"
  | "STEW_POT"
  | "BREAD_LOAF"
  | "FRUIT_BOWL"
  | "CAKE_TIER"
  | "WINE_DECANT"
  | "CANNED_HASH";

export type DrinkKind = "BLACK_COFFEE" | "BONE_TONIC" | "BITTER_TEA";
export type DishCategory = "FOOD" | "DRINK";
export type TableItemKind = DishKind | DrinkKind;

export interface DishDef {
  kind: DishKind;
  label: string;
  hungerGain: number;
  hpGain: number;
  panicDelta: number;
}

export interface DrinkDef {
  kind: DrinkKind;
  label: string;
  hpGain: number;
  energyGain: number;
  trustDelta: number;
}

export const SLAB_DISH_CATALOG: readonly DishDef[] = [
  { kind: "ROAST_FOWL", label: "ROAST FOWL", hungerGain: 45, hpGain: 0, panicDelta: 0 },
  { kind: "RIB_ROAST", label: "BEEF RIBS", hungerGain: 45, hpGain: 0, panicDelta: 0 },
  { kind: "STEW_POT", label: "HOT TUREEN", hungerGain: 40, hpGain: 5, panicDelta: 0 },
  { kind: "BREAD_LOAF", label: "CRUST LOAF", hungerGain: 35, hpGain: 0, panicDelta: 0 },
  { kind: "FRUIT_BOWL", label: "FRUIT PLATTER", hungerGain: 35, hpGain: 0, panicDelta: -5 },
  { kind: "CAKE_TIER", label: "CREAM PASTRY", hungerGain: 40, hpGain: 0, panicDelta: -6 },
  { kind: "WINE_DECANT", label: "DARK VINTAGE", hungerGain: 30, hpGain: 0, panicDelta: -10 },
  { kind: "CANNED_HASH", label: "RATION TIN", hungerGain: 38, hpGain: 0, panicDelta: 0 },
] as const;

export const DRINK_CATALOG: readonly DrinkDef[] = [
  { kind: "BLACK_COFFEE", label: "BLACK COFFEE", hpGain: 0, energyGain: 40, trustDelta: 0 },
  { kind: "BONE_TONIC", label: "BONE TONIC", hpGain: 20, energyGain: 15, trustDelta: 0 },
  { kind: "BITTER_TEA", label: "BITTER TEA", hpGain: 0, energyGain: 20, trustDelta: 15 },
] as const;

export function getDishDef(kind: DishKind): DishDef {
  return SLAB_DISH_CATALOG.find((d) => d.kind === kind) ?? SLAB_DISH_CATALOG[0];
}

export function getDrinkDef(kind: DrinkKind): DrinkDef {
  return DRINK_CATALOG.find((d) => d.kind === kind) ?? DRINK_CATALOG[0];
}

export interface TableDishOwner<TOwnerId extends string = string> {
  id: TOwnerId;
  label: string;
  dishKind: DishKind;
}

export interface GeneratedTableDish<TOwnerId extends string = string> {
  id: string;
  kind: TableItemKind;
  label: string;
  normX: number;
  normY: number;
  hungerGain: number;
  hpGain: number;
  panicDelta: number;
  eaten: boolean;
  eatenBy?: string;
  eatenFloor?: number;
  poisoned: boolean;
  ownerId?: TOwnerId;
  ownerLabel?: string;
  // Additive V3 circular feast / drink fields
  itemCategory?: DishCategory;
  energyGain?: number;
  trustDelta?: number;
}

// 12 evenly spaced outer-ring radial slots (r = 0.68) around the circular elevator Slab
const TABLE_DISH_SLOTS: readonly { normX: number; normY: number }[] = Array.from(
  { length: 12 },
  (_, i) => {
    const angle = -Math.PI / 2 + i * ((Math.PI * 2) / 12);
    return {
      normX: Number((Math.cos(angle) * 0.68).toFixed(4)),
      normY: Number((Math.sin(angle) * 0.68).toFixed(4)),
    };
  }
);

// 4 inner-ring carafe slots (r = 0.28) for scarce shared Drinks
const INNER_DRINK_SLOTS: readonly { normX: number; normY: number }[] = Array.from(
  { length: 4 },
  (_, i) => {
    const angle = Math.PI / 4 + i * (Math.PI / 2);
    return {
      normX: Number((Math.cos(angle) * 0.28).toFixed(4)),
      normY: Number((Math.sin(angle) * 0.28).toFixed(4)),
    };
  }
);

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function generateCircularBanquet<TOwnerId extends string = string>(
  day: number,
  owners: readonly TableDishOwner<TOwnerId>[],
  drinkCount?: number
): GeneratedTableDish<TOwnerId>[] {
  const outerSlots = shuffleArray(TABLE_DISH_SLOTS);
  const innerSlots = shuffleArray(INNER_DRINK_SLOTS);
  const drinksPool = shuffleArray(DRINK_CATALOG);

  const dishes: GeneratedTableDish<TOwnerId>[] = [];
  const plateCount = Math.min(owners.length, outerSlots.length);
  for (let i = 0; i < plateCount; i++) {
    const owner = owners[i];
    const def = getDishDef(owner.dishKind);
    const slot = outerSlots[i];
    dishes.push({
      id: `d${day}-p${i}-${def.kind.toLowerCase()}`,
      kind: def.kind,
      label: def.label,
      normX: slot.normX,
      normY: slot.normY,
      hungerGain: GAME_CONFIG.OWN_PLATE_HUNGER_GAIN,
      hpGain: GAME_CONFIG.OWN_PLATE_HP_GAIN,
      panicDelta: def.panicDelta,
      eaten: false,
      poisoned: false,
      ownerId: owner.id,
      ownerLabel: owner.label,
      itemCategory: "FOOD",
      energyGain: GAME_CONFIG.OWN_PLATE_ENERGY_GAIN,
      trustDelta: GAME_CONFIG.OWN_PLATE_TRUST_GAIN,
    });
  }

  const targetDrinks = Math.max(
    0,
    Math.min(
      innerSlots.length,
      drinkCount ?? (owners.length >= 9 ? 4 : 3)
    )
  );
  for (let i = 0; i < targetDrinks; i++) {
    const drink = drinksPool[i % drinksPool.length];
    const slot = innerSlots[i];
    dishes.push({
      id: `d${day}-dr${i}-${drink.kind.toLowerCase()}`,
      kind: drink.kind,
      label: drink.label,
      normX: slot.normX,
      normY: slot.normY,
      hungerGain: 0,
      hpGain: drink.hpGain,
      panicDelta: 0,
      eaten: false,
      poisoned: false,
      itemCategory: "DRINK",
      energyGain: drink.energyGain,
      trustDelta: drink.trustDelta,
    });
  }

  return dishes;
}

export function generateDailyTableDishes(
  day: number,
  rationsTotal: number
): GeneratedTableDish<never>[];
export function generateDailyTableDishes<TOwnerId extends string = string>(
  day: number,
  rationsTotal: number,
  owners: readonly TableDishOwner<TOwnerId>[]
): GeneratedTableDish<TOwnerId>[];
export function generateDailyTableDishes<TOwnerId extends string = string>(
  day: number,
  rationsTotal: number,
  owners?: readonly TableDishOwner<TOwnerId>[]
): GeneratedTableDish<TOwnerId>[] {
  const count = Math.max(1, Math.min(rationsTotal, TABLE_DISH_SLOTS.length));
  const slots = shuffleArray(TABLE_DISH_SLOTS);
  const catalog = shuffleArray(SLAB_DISH_CATALOG);

  const dishes: GeneratedTableDish<TOwnerId>[] = [];
  for (let i = 0; i < count; i++) {
    const owner = owners && i < owners.length ? owners[i] : undefined;
    const def = owner ? getDishDef(owner.dishKind) : catalog[i % catalog.length];
    const slot = slots[i];
    dishes.push({
      id: `d${day}-${i}-${def.kind.toLowerCase()}`,
      kind: def.kind,
      label: def.label,
      normX: slot.normX,
      normY: slot.normY,
      hungerGain: def.hungerGain,
      hpGain: def.hpGain,
      panicDelta: def.panicDelta,
      eaten: false,
      poisoned: false,
      itemCategory: "FOOD",
      ...(owner ? { ownerId: owner.id, ownerLabel: owner.label } : {}),
    });
  }
  return dishes;
}

export function dishNormToWorld(normX: number, normY: number): { x: number; y: number } {
  return {
    x: normX * CELL_WORLD.SHAFT_RADIUS_X,
    y: normY * CELL_WORLD.SHAFT_RADIUS_Y,
  };
}

export function clampToCellWalkable(x: number, y: number): { x: number; y: number } {
  const r = CELL_WORLD.PLAYER_RADIUS;
  let cx = Math.max(CELL_WORLD.WALK_MIN_X, Math.min(CELL_WORLD.WALK_MAX_X, x));
  let cy = Math.max(CELL_WORLD.WALK_MIN_Y, Math.min(CELL_WORLD.WALK_MAX_Y, y));

  // Push outward from hexagonal central elevator shaft boundary
  const minRx = CELL_WORLD.SHAFT_RADIUS_X + r;
  const minRy = CELL_WORLD.SHAFT_RADIUS_Y + r;
  const nx = cx / minRx;
  const ny = cy / minRy;
  const normDist = Math.hypot(nx, ny);
  if (normDist < 1) {
    if (normDist < 0.001) {
      cx = 0;
      cy = minRy;
    } else {
      cx = (nx / normDist) * minRx;
      cy = (ny / normDist) * minRy;
    }
  }

  const rects = [CELL_WORLD.BUNK_RECT, CELL_WORLD.SINK_RECT];
  for (const rect of rects) {
    const minX = rect.minX - r;
    const maxX = rect.maxX + r;
    const minY = rect.minY - r;
    const maxY = rect.maxY + r;
    if (cx > minX && cx < maxX && cy > minY && cy < maxY) {
      const dLeft = Math.abs(cx - minX);
      const dRight = Math.abs(maxX - cx);
      const dTop = Math.abs(cy - minY);
      const dBottom = Math.abs(maxY - cy);
      const m = Math.min(dLeft, dRight, dTop, dBottom);
      if (m === dLeft) cx = minX;
      else if (m === dRight) cx = maxX;
      else if (m === dTop) cy = minY;
      else cy = maxY;
    }
  }

  // Re-clamp outer room bounds after obstacle pushout
  cx = Math.max(CELL_WORLD.WALK_MIN_X, Math.min(CELL_WORLD.WALK_MAX_X, cx));
  cy = Math.max(CELL_WORLD.WALK_MIN_Y, Math.min(CELL_WORLD.WALK_MAX_Y, cy));
  return { x: cx, y: cy };
}

export function getTablePerimeterSpot(
  normX: number,
  normY: number
): { x: number; y: number; facing: "UP" | "DOWN" | "LEFT" | "RIGHT" } {
  const len = Math.hypot(normX, normY);
  const ux = len < 0.001 ? 0 : normX / len;
  const uy = len < 0.001 ? 1 : normY / len;
  const targetRx = CELL_WORLD.SHAFT_RADIUS_X + CELL_WORLD.PLAYER_RADIUS + 14;
  const targetRy = CELL_WORLD.SHAFT_RADIUS_Y + CELL_WORLD.PLAYER_RADIUS + 14;
  const clamped = clampToCellWalkable(ux * targetRx, uy * targetRy);

  const facing: "UP" | "DOWN" | "LEFT" | "RIGHT" =
    Math.abs(ux) > Math.abs(uy)
      ? ux >= 0
        ? "LEFT"
        : "RIGHT"
      : uy >= 0
        ? "UP"
        : "DOWN";

  return { x: clamped.x, y: clamped.y, facing };
}

// ---------------------------------------------------------------------------
// Hostile-act targets (RAVAGERS win condition, DEC-020)
// ---------------------------------------------------------------------------

// Calibrated against 5-day bot matches (`npm run sim`).
/** Team hostile acts per starting RAVAGER needed to win while they hold parity. */
export const HOSTILE_PARITY_PER_RAVAGER = 6;
/** Team hostile acts per starting RAVAGER that wins even without parity. */
export const HOSTILE_DOMINANCE_PER_RAVAGER = 8;
/** Subtracted from the RAVAGER head count: small cells steal less per head. */
export const HOSTILE_RAVAGER_OFFSET = 0.5;
/** Match length the rates are written for. */
export const HOSTILE_BASE_DAYS = 5;
/**
 * Share of `maxDays / HOSTILE_BASE_DAYS - 1` added to the targets. Below 1
 * because deaths leave fewer thieves on the later days of long matches.
 */
export const HOSTILE_DAY_SCALING = 0.1;

export function getHostileTargets(
  totalPlayers: number,
  maxDays: number
): { parity: number; dominance: number } {
  const ravagers = Math.floor(totalPlayers / 2) - HOSTILE_RAVAGER_OFFSET;
  const days = 1 + (maxDays / HOSTILE_BASE_DAYS - 1) * HOSTILE_DAY_SCALING;
  const target = (perRavager: number) =>
    Math.max(1, Math.ceil(ravagers * perRavager * days - 1e-9));
  return {
    parity: target(HOSTILE_PARITY_PER_RAVAGER),
    dominance: target(HOSTILE_DOMINANCE_PER_RAVAGER),
  };
}

/** Only RAVAGERS' acts feed the team total: ORDER theft never helps them win. */
export function teamHostileGain(alignment: AlignmentId | undefined): 0 | 1 {
  return alignment === "RAVAGERS" ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Secret isolation
// ---------------------------------------------------------------------------

// What OTHER inmates may read in `lastAction`: covert acts, theft, poison state
// and attack motive are replaced with wording shared by innocent acts.
export function projectPublicLastAction(
  lastAction: string,
  brawlUsedThisLockdown: boolean
): string {
  if (/^ATE (OWN|RIVAL|EMPTY SEAT) DISH$/.test(lastAction)) return "ATE PLATE";
  if (lastAction.startsWith("AMBUSHED ")) {
    const verb = brawlUsedThisLockdown ? "BRAWLED" : "SHOVED";
    return `${verb} ${lastAction.slice("AMBUSHED ".length)}`;
  }
  if (lastAction === "AMBUSH STRIKE") return "CROWBAR STRIKE";
  if (lastAction === "TOOK PILLS (CURED)") return "TOOK PILLS";
  if (
    /^(LACED |PACT -> |CCTV PEEK |SNAGGED |POISONED \()/.test(lastAction) ||
    lastAction === "TENDED PLATES" ||
    lastAction === "STASHED UNSEALED PLATE" ||
    lastAction === "FORCE-ATE PLATE" ||
    lastAction === "RESTED AT BUNK"
  ) {
    return "WAITING";
  }
  return lastAction;
}
