export const GAME_TITLE = "The Dead Lift" as const;
export const GAME_SUBTITLE = "VERTICAL CONCRETE PIT // RATION SLAB SURVIVAL" as const;

export const MAX_DAYS_OPTIONS = [5, 7, 10] as const;
export type MaxDaysOption = (typeof MAX_DAYS_OPTIONS)[number];

export const GAME_CONFIG = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_BOT_FILL_COUNT: 8,
  INMATES_PER_FLOOR: 2,
  MAX_DAYS: 5,

  // Phase durations (ms)
  CHAPTER_CARD_MS: 3500,
  DROP_FLOOR_MS: 12000,
  LOCKDOWN_MS: 25000,
  PURGE_MS: 5000,
  CCTV_DURATION_MS: 3000,
  CROWBAR_INTIMIDATE_MS: 4000,

  // Vitals & Scarcity (DEC-004)
  START_HP: 100,
  MAX_HP: 100,
  MAX_TEMP_HP: 115,
  START_HUNGER: 70,
  MAX_HUNGER: 100,
  START_PANIC: 0,
  MAX_PANIC: 100,
  RATION_HUNGER_GAIN: 40,
  HOARD_OXYGEN_DAMAGE: 10,
  PURGE_HUNGER_DRAIN: 35,
  STARVATION_HP_DAMAGE: 35,

  // Items (DEC-005)
  CROWBAR_DAMAGE: 35,
  PILLS_HP_GAIN: 15,
  TAINTED_CAN_DAMAGE: 30,

  // Contraband Tray & Smuggler (DEC-006)
  CONTRA_BREACH_HP: 25,
  SMUGGLER_DELIVERIES_REQUIRED: 2,
  SMUGGLER_LATE_DAY_THRESHOLD: 3,

  // Panic & Hallucinations (DEC-007)
  LOW_HP_THRESHOLD: 30,
  HIGH_PANIC_THRESHOLD: 65,
  PANIC_ALARM_GAIN: 15,
  PANIC_ATTACK_GAIN: 25,
  PANIC_STARVE_HUNGER_THRESHOLD: 25,
  PANIC_STARVE_GAIN: 15,
  PANIC_SOLO_GAIN: 10,

  // CCTV (DEC-008)
  CCTV_MAX_CHARGES: 3,
} as const;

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
    summary: "Strike cellmate (-35 HP) or intimidate for 4s during The Slab stop.",
    phaseHint: "DROP OR LOCKDOWN",
  },
  {
    id: "PILLS",
    label: "PILLS",
    chargeText: "1 USE",
    summary: "Clears Panic to 0 and grants +15 temporary HP (up to 115).",
    phaseHint: "ANY LIVE PHASE",
  },
  {
    id: "TAINTED_CAN",
    label: "TAINTED CAN",
    chargeText: "1 USE",
    summary: "Secretly laces the next single ration on The Slab (-30 HP at Lockdown).",
    phaseHint: "ON YOUR SLAB STOP",
  },
  {
    id: "ZIP_TIES",
    label: "ZIP-TIES",
    chargeText: "1 USE",
    summary: "Restrains cellmate for the entire 8s Slab stop so you control the food.",
    phaseHint: "ON YOUR SLAB STOP",
  },
  {
    id: "WINCH_CABLE",
    label: "WINCH CABLE",
    chargeText: "1 USE",
    summary: "Drop 1 pocket ration to LVL+1 OR raid LVL-1 for a forced 1-for-1 floor swap.",
    phaseHint: "LOCKDOWN (SWAP LVL 02+)",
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
  TABLE_RECT: { minX: -96, maxX: 96, minY: -98, maxY: 98 },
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

export interface DishDef {
  kind: DishKind;
  label: string;
  hungerGain: number;
  hpGain: number;
  panicDelta: number;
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

export interface GeneratedTableDish {
  id: string;
  kind: DishKind;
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
}

// Perimeter-accessible slots avoiding (0, 0) center where the sealed CONTRABAND cloche rests
const TABLE_DISH_SLOTS: readonly { normX: number; normY: number }[] = [
  { normX: -0.58, normY: 0.62 },
  { normX: 0.58, normY: 0.62 },
  { normX: -0.60, normY: -0.62 },
  { normX: 0.60, normY: -0.62 },
  { normX: -0.66, normY: 0.04 },
  { normX: 0.66, normY: -0.02 },
  { normX: 0.02, normY: 0.72 },
  { normX: -0.04, normY: -0.72 },
  { normX: -0.34, normY: 0.42 },
  { normX: 0.36, normY: -0.42 },
  { normX: -0.38, normY: -0.38 },
  { normX: 0.34, normY: 0.42 },
] as const;

export function generateDailyTableDishes(
  day: number,
  rationsTotal: number
): GeneratedTableDish[] {
  const count = Math.max(1, Math.min(rationsTotal, TABLE_DISH_SLOTS.length));
  // Shuffle both slots and catalog freshly per day so each banquet spread is distinct
  const slots = [...TABLE_DISH_SLOTS];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const catalog = [...SLAB_DISH_CATALOG];
  for (let i = catalog.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [catalog[i], catalog[j]] = [catalog[j], catalog[i]];
  }

  const dishes: GeneratedTableDish[] = [];
  for (let i = 0; i < count; i++) {
    const def = catalog[i % catalog.length];
    const slot = slots[i];
    const jitterX = (Math.random() - 0.5) * 0.08;
    const jitterY = (Math.random() - 0.5) * 0.08;
    dishes.push({
      id: `d${day}-${i}-${def.kind.toLowerCase()}`,
      kind: def.kind,
      label: def.label,
      normX: Math.max(-0.72, Math.min(0.72, slot.normX + jitterX)),
      normY: Math.max(-0.78, Math.min(0.78, slot.normY + jitterY)),
      hungerGain: def.hungerGain,
      hpGain: def.hpGain,
      panicDelta: def.panicDelta,
      eaten: false,
      poisoned: false,
    });
  }
  return dishes;
}

export function dishNormToWorld(normX: number, normY: number): { x: number; y: number } {
  const { minX, maxX, minY, maxY } = CELL_WORLD.TABLE_RECT;
  const hw = (maxX - minX) / 2;
  const hh = (maxY - minY) / 2;
  return { x: normX * hw, y: normY * hh };
}

export function clampToCellWalkable(x: number, y: number): { x: number; y: number } {
  const r = CELL_WORLD.PLAYER_RADIUS;
  let cx = Math.max(CELL_WORLD.WALK_MIN_X, Math.min(CELL_WORLD.WALK_MAX_X, x));
  let cy = Math.max(CELL_WORLD.WALK_MIN_Y, Math.min(CELL_WORLD.WALK_MAX_Y, y));

  const rects = [CELL_WORLD.TABLE_RECT, CELL_WORLD.BUNK_RECT, CELL_WORLD.SINK_RECT];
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
  return { x: cx, y: cy };
}

export function getTablePerimeterSpot(
  normX: number,
  normY: number
): { x: number; y: number; facing: "UP" | "DOWN" | "LEFT" | "RIGHT" } {
  const { minX, maxX, minY, maxY } = CELL_WORLD.TABLE_RECT;
  const pad = CELL_WORLD.PLAYER_RADIUS + 14;
  const dish = dishNormToWorld(normX, normY);
  const absX = Math.abs(normX);
  const absY = Math.abs(normY);

  if (absY >= absX) {
    if (normY >= 0) {
      return {
        x: Math.max(minX + 12, Math.min(maxX - 12, dish.x)),
        y: maxY + pad,
        facing: "UP",
      };
    }
    return {
      x: Math.max(minX + 12, Math.min(maxX - 12, dish.x)),
      y: minY - pad,
      facing: "DOWN",
    };
  }
  if (normX >= 0) {
    return {
      x: maxX + pad,
      y: Math.max(minY + 12, Math.min(maxY - 12, dish.y)),
      facing: "LEFT",
    };
  }
  return {
    x: minX - pad,
    y: Math.max(minY + 12, Math.min(maxY - 12, dish.y)),
    facing: "RIGHT",
  };
}
