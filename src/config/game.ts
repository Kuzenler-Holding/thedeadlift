export const GAME_TITLE = "The Dead Lift" as const;
export const GAME_SUBTITLE = "VERTICAL CONCRETE PIT // RATION SLAB SURVIVAL" as const;

export const GAME_CONFIG = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_BOT_FILL_COUNT: 8,
  INMATES_PER_FLOOR: 2,
  MAX_DAYS: 5,

  // Phase durations (ms)
  CHAPTER_CARD_MS: 4000,
  PRE_DROP_MS: 5000,
  DROP_FLOOR_MS: 8000,
  DROP_EMPTY_FLOOR_MS: 4000,
  BOT_REACTION_GRACE_MS: 1800,
  LOCKDOWN_MS: 22000,
  LOCKDOWN_READY_SKIP_MS: 1500,
  THERMAL_OVERRIDE_MS: 10000,
  PURGE_MS: 5000,
  CCTV_DURATION_MS: 3500,
  CROWBAR_INTIMIDATE_MS: 4000,
  ZIP_TIES_LOCKDOWN_MS: 10000,
  SHOVE_KNOCKBACK_MS: 2000,

  // Vitals & Scarcity (DEC-011 / DEC-013)
  START_HP: 100,
  MAX_HP: 100,
  MAX_TEMP_HP: 115,
  START_HUNGER: 65,
  MAX_HUNGER: 100,
  START_PANIC: 0,
  MAX_PANIC: 100,
  RATION_HUNGER_GAIN: 40,
  OWN_PLATE_HUNGER_GAIN: 45,
  OWN_PLATE_PANIC_RELIEF: 5,
  SCRAPE_HUNGER_GAIN: 10,
  SCRAPE_CROWBAR_BONUS: 5,
  SCRAPE_PANIC_GAIN: 8,
  PASS_RATION_PANIC_RELIEF: 15,
  WELL_FED_THRESHOLD: 70,
  WELL_FED_CALM: 10,
  HUNGER_WARN_THRESHOLD: 35,
  HOARD_OXYGEN_DAMAGE: 10,
  PURGE_HUNGER_DRAIN: 35,
  STARVATION_HP_DAMAGE: 30,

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
