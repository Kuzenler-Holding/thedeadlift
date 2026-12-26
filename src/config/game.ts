export const GAME_TITLE = "The Dead Lift" as const;
export const GAME_SUBTITLE = "VERTICAL CONCRETE PIT // RATION SLAB SURVIVAL" as const;

export const GAME_CONFIG = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_BOT_FILL_COUNT: 8,
  INMATES_PER_FLOOR: 2,
  MAX_DAYS: 5,

  // Phase durations (ms)
  CHAPTER_CARD_MS: 3500,
  DROP_FLOOR_MS: 8000,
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
