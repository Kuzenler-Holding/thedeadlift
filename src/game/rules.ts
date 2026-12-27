/** Every number and word that defines how a match plays. Shared by browser, Convex and tests. */
export const RULES = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_PLAYERS: 8,

  PER_CELL: 3,

  MAX_DAYS: 5,
  /** Levels the lift must climb to reach the surface. */
  SURFACE: 8,
  CLIMB_CLEAN: 2,
  CLIMB_LIGHTENED: 1,

  WAKE_MS: 6000,
  WAKE_FIRST_MS: 9000,
  SLAB_LEAD_MS: 5000,
  SLAB_STOP_MS: 9000,
  SLAB_TRAVEL_MS: 2000,
  LIFT_MS: 50000,
  /** Once everyone has pointed, this long remains to change your mind. */
  LIFT_LAST_CALL_MS: 6000,
  RECKONING_MS: 7000,

  LIFE_START: 70,
  LIFE_MAX: 100,
  LIFE_PER_PLATE: 30,
  LIFE_NIGHT: 38,
  LIFE_FALL: 20,
  LIFE_STALL: 10,

  EAT_MS: 1700,
  WINCH_WORK_MS: 9000,
  JAM_WORK_MS: 3000,
  SHOVE_COOLDOWN_MS: 7000,
  SHOVE_REACH: 78,
  SHOVE_KNOCKBACK: 125,
  STUN_MS: 1300,
  FALL_STUN_MS: 2200,

  SPARE_PLATES: 3,
  KG_BODY: 70,
  KG_PLATE: 10,
  /** Every plate a glutton eats counts this many times. */
  GLUTTON_WEIGHT: 2,
  /** One plate of slack before the lift is too heavy. */
  KG_GRACE: 10,
  KG_WINCH_IDLE: 10,
  KG_WINCH_JAM: 30,
} as const;

export const ROOM = {
  HOLE_RX: 128,
  HOLE_RY: 98,
  EDGE: 46,
  WINCH: { x: -232, y: 30 },
  WINCH_REACH: 62,
  SLAB_REACH: 62,
  /** Standing area on the lift. */
  LIFT_RX: 235,
  LIFT_RY: 150,
  WALK: { minX: -288, maxX: 288, minY: -140, maxY: 205 },
  SPEED: 175,
  /** Movement-sync "floor" ids that are not cells. */
  LOBBY_FLOOR: 0,
  LIFT_FLOOR: 20,
} as const;

export type TwistId = "NONE" | "LEAN" | "FEAST" | "BLACKOUT" | "TRUTH_SCALE" | "INVERTED";

export const TWISTS: Record<TwistId, { title: string; line: string }> = {
  NONE: { title: "", line: "" },
  LEAN: { title: "LEAN DAY", line: "Fewer plates than mouths." },
  FEAST: { title: "FEAST DAY", line: "The slab is overflowing. The lift is not any stronger." },
  BLACKOUT: { title: "BLACKOUT", line: "The lights are dead. You only see what is next to you." },
  TRUTH_SCALE: { title: "THE SCALE TALKS", line: "Tonight the lift names whoever ate the most." },
  INVERTED: { title: "UPSIDE DOWN", line: "The slab feeds the bottom first." },
};

export function cellsFor(living: number): number {
  return Math.max(1, Math.ceil(living / RULES.PER_CELL));
}

export function gluttonCount(players: number): number {
  return players <= 5 ? 1 : players <= 8 ? 2 : 3;
}

/** Fingers needed to throw somebody off. */
export function fingersNeeded(alive: number): number {
  return Math.max(2, Math.ceil(alive / 3));
}

export function inHole(x: number, y: number, pad = 0): boolean {
  const rx = ROOM.HOLE_RX + pad;
  const ry = ROOM.HOLE_RY + pad;
  return (x * x) / (rx * rx) + (y * y) / (ry * ry) < 1;
}

export function atEdge(x: number, y: number): boolean {
  return inHole(x, y, ROOM.EDGE);
}

export function atWinch(x: number, y: number): boolean {
  return Math.hypot(x - ROOM.WINCH.x, y - ROOM.WINCH.y) < ROOM.WINCH_REACH;
}

/** Keeps a walker inside the cell and out of the hole (or on the lift platform). */
export function clampWalk(x: number, y: number, onLift: boolean): { x: number; y: number } {
  if (onLift) {
    const d = Math.hypot(x / ROOM.LIFT_RX, y / ROOM.LIFT_RY);
    return d > 1 ? { x: x / d, y: y / d } : { x, y };
  }
  const w = ROOM.WALK;
  let nx = Math.max(w.minX, Math.min(w.maxX, x));
  let ny = Math.max(w.minY, Math.min(w.maxY, y));
  const d = Math.hypot(nx / (ROOM.HOLE_RX + 14), ny / (ROOM.HOLE_RY + 14));
  if (d < 1) {
    if (d < 0.01) return { x: 0, y: ROOM.HOLE_RY + 14 };
    nx /= d;
    ny /= d;
  }
  return { x: nx, y: ny };
}
