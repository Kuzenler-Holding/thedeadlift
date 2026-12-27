/** Every number and word that defines how a match plays. Shared by browser, Convex and tests. */
export const RULES = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_PLAYERS: 8,

  PER_CELL: 3,

  MAX_DAYS: 5,
  /** Levels the lift must climb to reach the surface. */
  SURFACE: 10,
  /** Light enough and nobody thrown. */
  CLIMB_LIGHT: 2,
  /** Too heavy and nobody thrown: it crawls, and everyone bleeds for it. */
  CLIMB_STRAINED: 1,
  /** A glutton went over the edge. An innocent buys nothing. */
  CLIMB_CAUGHT: 2,
  /** Whatever the last night climbs counts this many times. */
  LAST_NIGHT_FACTOR: 2,
  /** The lift hangs on this many cables; every innocent thrown snaps one. */
  CABLES: 2,

  WAKE_FIRST_MS: 13000,
  WAKE_MS: 8000,
  SLAB_LEAD_MS: 10000,
  SLAB_STOP_MS: 11000,
  /** You only hear the slab coming once it has left the level before yours. */
  SLAB_TRAVEL_MS: 3500,
  SWEAR_MS: 25000,
  TALK_MS: 60000,
  /** SILENCE twist: nobody may speak, so nobody needs a minute. */
  TALK_SILENT_MS: 15000,
  POINT_MS: 20000,
  /** Once everyone has pointed, this long remains to change your mind. */
  POINT_LAST_CALL_MS: 5000,
  LAST_WORDS_MS: 10000,
  /** Grace after the last READY, so nobody is cut off mid-word. */
  READY_GRACE_MS: 1500,

  LIFE_START: 70,
  LIFE_MAX: 100,
  LIFE_PER_PLATE: 30,
  LIFE_NIGHT: 38,
  LIFE_FALL: 20,
  LIFE_STRAINED: 15,
  LIFE_NOTE: 20,

  EAT_MS: 1700,
  WINCH_WORK_MS: 14000,
  JAM_WORK_MS: 4000,
  REPAIR_WORK_MS: 5000,
  SHOVE_COOLDOWN_MS: 7000,
  /** After a killing shove, so one pair of hands cannot empty a cell. */
  SHOVE_KILL_COOLDOWN_MS: 30000,
  /** Before this day a fall from the bottom level hurts instead of killing. */
  DEADLY_FROM_DAY: 2,
  SHOVE_REACH: 78,
  SHOVE_KNOCKBACK: 125,
  STUN_MS: 1300,
  FALL_STUN_MS: 2200,

  KG_BODY: 70,
  KG_PLATE: 10,
  /** Every plate a glutton eats counts this many times. */
  GLUTTON_WEIGHT: 2,
  /** Slack per glutton dealt: a day where everybody eats one plate and cranks still climbs. */
  KG_GRACE_PER_GLUTTON: 10,
  KG_WINCH_IDLE: 10,
  KG_WINCH_JAM: 30,

  /** Dirty notes start on this day, one a day. */
  NOTES_FROM_DAY: 2,
  WEIGH_REACH: 150,
} as const;

/**
 * What happens when, inside RECKONING (ms after it starts). The canvas, the cards and the
 * sounds all read this. THROW: somebody goes over. CALM: nobody does.
 */
export const RECKON = {
  THROW: { PUSH_AT: 900, FALL_AT: 1500, NAME_AT: 3300, ROLE_AT: 4600, CLIMB_AT: 6900, CLIMB_MS: 2400, END: 10500 },
  CALM: { PUSH_AT: 0, FALL_AT: 0, NAME_AT: 0, ROLE_AT: 0, CLIMB_AT: 1200, CLIMB_MS: 2600, END: 6500 },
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

export type TwistId = "NONE" | "LEAN" | "FEAST" | "BLACKOUT" | "SILENCE" | "INVERTED";

export const TWISTS: Record<TwistId, { title: string; line: string }> = {
  NONE: { title: "", line: "" },
  LEAN: { title: "LEAN DAY", line: "Fewer plates than mouths." },
  FEAST: { title: "FEAST DAY", line: "The slab is overflowing. The lift is not any stronger." },
  BLACKOUT: { title: "BLACKOUT", line: "The lights are dead. You only see what is next to you." },
  SILENCE: { title: "HOLD YOUR TONGUES", line: "Nobody speaks on the lift tonight. Fingers only." },
  INVERTED: { title: "UPSIDE DOWN", line: "The slab feeds the bottom first." },
};

/** Days on which a twist is dealt. Day 1 teaches, day 2 brings the notes, day 5 is the last night. */
export const TWIST_DAYS: readonly number[] = [3, 4];

/* ---------- jobs, covers and notes ---------- */

/** Inmate jobs plus the one glutton job. NONE = plain inmate or plain glutton. */
export type Job = "NONE" | "WEIGHER" | "LOOKOUT" | "MECHANIC" | "EAR" | "MEDIC" | "CLERK" | "FORGER";
export const INMATE_JOBS = ["WEIGHER", "LOOKOUT", "MECHANIC", "EAR", "MEDIC", "CLERK"] as const satisfies readonly Job[];

export const JOBS: Record<Job, { title: string; line: string }> = {
  NONE: { title: "NOBODY SPECIAL", line: "Two eyes, one mouth. Use both." },
  WEIGHER: { title: "THE WEIGHER", line: "Once a night, stand next to someone on the lift and weigh them." },
  LOOKOUT: { title: "THE LOOKOUT", line: "Everyone sees shadows down the hole. You see faces." },
  MECHANIC: { title: "THE MECHANIC", line: "You feel it when your winch is jammed, and you can fix it." },
  EAR: { title: "THE EAR", line: "You know every voice in the shaft. At night you hear how many winches were jammed." },
  MEDIC: { title: "THE MEDIC", line: "On the lift you see who is starving and who is full. You know what the dead really were." },
  CLERK: { title: "THE CLERK", line: "Once a night, check one oath. You learn if it was a lie." },
  FORGER: { title: "THE FORGER", line: "Once a day, make an empty plate look full." },
};

/** How many inmates get a job. Always leaves enough unused jobs for every glutton's cover. */
export function jobCount(players: number): number {
  return players <= 5 ? 1 : players <= 9 ? 2 : 3;
}

export type NoteId = "TWO" | "IDLE" | "LIE" | "PUSH";
/** A dirty note: do it and somebody pays you in life. It makes honest people look guilty. */
export const NOTES: Record<NoteId, { order: string }> = {
  TWO: { order: "Eat two plates today." },
  IDLE: { order: "Do not touch the winch today." },
  LIE: { order: "Swear a false number tonight." },
  PUSH: { order: "Shove somebody today." },
};

/** Jams a glutton gets for the whole match. */
export function jamLimit(players: number): number {
  return players <= 8 ? 99 : 2;
}

/** Plates the dead may spoil per day, all of them together. */
export function rotLimit(living: number): number {
  return living > 6 ? 2 : 1;
}

export function platesFor(living: number, twist: TwistId): number {
  if (twist === "LEAN") return Math.max(1, living - (living > 6 ? 2 : 1));
  return twist === "FEAST" ? living + 3 : living;
}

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
