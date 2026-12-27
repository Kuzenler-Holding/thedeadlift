/** Every number and word that defines how a match plays. Shared by browser, Convex and tests. */
export const RULES = {
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 12,
  DEFAULT_PLAYERS: 8,

  PER_CELL: 3,

  MAX_DAYS: 5,
  /** Levels the lift must climb to reach the surface. */
  SURFACE: 9,
  /** Bodies to choose from (src/components/game/inmateAppearance.ts). */
  LOOKS: 20,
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

  /** The first morning starts with who could be in the pit, then your own card. */
  ROSTER_MS: 9000,
  WAKE_FIRST_MS: 21000,
  WAKE_MS: 8000,
  SLAB_LEAD_MS: 6000,
  SLAB_STOP_MS: 10000,
  /** You only hear the slab coming once it has left the level before yours. */
  SLAB_TRAVEL_MS: 3000,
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
  SHOVE_COOLDOWN_MS: 7000,
  /** How long somebody holds on over the last edge before climbing out alone. */
  HANG_MS: 5000,
  /** The one who pushed them needs this long to push again; a cellmate can pull at once. */
  HANG_SHOVE_MS: 3000,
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
  /** This much over the limit and the scale calls it more than heavy. */
  KG_CRUSHING: 30,
  /** Every plate a glutton eats counts this many times. */
  GLUTTON_WEIGHT: 2,

  /** Dirty notes start on this day, one a day. */
  NOTES_FROM_DAY: 2,
  WEIGH_REACH: 150,
  /** Close enough to reach into a pocket, or to grab a hand. */
  HAND_REACH: 120,
  /** The BAIT needs a few people around, and does not always turn up, so nobody can count on it. */
  BAIT_FROM: 7,
  /** From this many players on, one job is here that the morning card does not show. */
  HIDDEN_FROM: 7,
  BAIT_CHANCE: 0.5,
  BAIT_PLATES: 2,
  /** A match that ends on its first night is no match. */
  BAIT_FROM_DAY: 2,
} as const;

/**
 * The evening opens with the empty table coming back up and everybody getting on (ms after LIFT
 * starts). Nobody has to swear before END. The first night has a line to read.
 */
export const BOARDING = {
  FIRST: { LOCK_AT: 1900, OPEN_MS: 600, STEP_AT: 2500, END: 4600 },
  AGAIN: { LOCK_AT: 1000, OPEN_MS: 420, STEP_AT: 1350, END: 2800 },
} as const;
export const boarding = (day: number) => (day <= 1 ? BOARDING.FIRST : BOARDING.AGAIN);
export const boardingMs = (day: number): number => boarding(day).END;
/** When number `i` of `n` jumps on, how long the jump takes, and how long it is until they stand in their place. */
export function stepOn(day: number, i: number, n: number): { at: number; jump: number; ms: number } {
  const b = boarding(day);
  const ms = 900;
  return { at: b.STEP_AT + ((b.END - 150 - ms - b.STEP_AT) * i) / Math.max(1, n - 1), jump: 380, ms };
}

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
  LEAN: { title: "LEAN DAY", line: "Not enough plates." },
  FEAST: { title: "FEAST DAY", line: "Too much food. Same weak lift." },
  BLACKOUT: { title: "BLACKOUT", line: "Lights out." },
  SILENCE: { title: "NO TALKING", line: "Just point tonight." },
  INVERTED: { title: "UPSIDE DOWN", line: "Food comes from below." },
};

/** Days on which a twist is dealt. Day 1 teaches, day 2 brings the notes, day 5 is the last night. */
export const TWIST_DAYS: readonly number[] = [3, 4];

/* ---------- jobs, covers and notes ---------- */

/** A lone glutton never forges, so a cook would have nothing to spot, and one good weighing would end the match. */
export function jobPool(players: number): Job[] {
  return INMATE_JOBS.filter((j) => gluttonCount(players) > 1 || (j !== "COOK" && j !== "WEIGHER"));
}

/** NONE = plain inmate or plain glutton. */
export type Job =
  | "NONE"
  | "WEIGHER" | "LOOKOUT" | "COOK" | "EAR" | "MEDIC" | "CLERK" | "CATCHER" | "CLIMBER" | "KEYHOLDER"
  | "FORGER" | "SMUGGLER" | "GREASER" | "FIXER"
  | "BAIT";
export const INMATE_JOBS = [
  "WEIGHER", "LOOKOUT", "COOK", "EAR", "MEDIC", "CLERK", "CATCHER", "CLIMBER", "KEYHOLDER",
] as const satisfies readonly Job[];

/** A lone glutton is never the forger, whose fakes need a partner to be worth it. */
export const GLUTTON_JOBS: readonly Job[] = ["FORGER", "SMUGGLER", "GREASER", "FIXER"];
/** Jobs that pick one person during TALK. KEYHOLDER and FIXER decide about tomorrow, so not on the last night. */
export const NIGHT_PICKS: readonly Job[] = ["CLERK", "KEYHOLDER", "FIXER"];
export const picksTonight = (job: Job, day: number) =>
  NIGHT_PICKS.includes(job) && (job === "CLERK" || day < RULES.MAX_DAYS);

export const JOBS: Record<Job, { title: string; line: string }> = {
  NONE: { title: "NO JOB", line: "Watch. Talk. Survive." },
  WEIGHER: { title: "THE WEIGHER", line: "Weigh one person a night." },
  LOOKOUT: { title: "THE LOOKOUT", line: "Look down. You see faces." },
  COOK: { title: "THE COOK", line: "Spot bad plates." },
  EAR: { title: "THE EAR", line: "Know every voice." },
  MEDIC: { title: "THE MEDIC", line: "See who is starving, and what the dead were." },
  CLERK: { title: "THE CLERK", line: "Count one person's plates a night." },
  CATCHER: { title: "THE CATCHER", line: "Once a day, nobody falls in your cell." },
  CLIMBER: { title: "THE CLIMBER", line: "Once a day, climb one level up." },
  KEYHOLDER: { title: "THE KEYHOLDER", line: "Pick who wakes up in your cell." },
  SMUGGLER: { title: "THE SMUGGLER", line: "Hide a stone in a pocket. They weigh more." },
  GREASER: { title: "THE GREASER", line: "Grease the edge. Whoever looks down slips." },
  FIXER: { title: "THE FIXER", line: "Pick who wakes up on the last level." },
  BAIT: { title: "THE BAIT", line: "From day 2: eat two, get thrown, win alone." },
  FORGER: { title: "THE FORGER", line: "Make an empty plate look full." },
};

/**
 * Which jobs a pit of this size can draw from, for the lobby and for dealing. What the players of one
 * match get to see is its `Deck`.
 */
export function rosterFor(players: number): {
  inmates: number; gluttons: number; maybeBait: boolean;
  /** How many inmates have a job, and the pool it came from. */
  jobs: number; inmateJobs: Job[]; gluttonJobs: Job[];
} {
  const gluttons = gluttonCount(players);
  return {
    inmates: players - gluttons,
    gluttons,
    maybeBait: players >= RULES.BAIT_FROM,
    jobs: jobCount(players),
    inmateJobs: jobPool(players),
    gluttonJobs: GLUTTON_JOBS.slice(gluttons > 1 ? 0 : 1),
  };
}

/** How many inmates get a job. Always leaves enough unused jobs for every glutton's cover. */
export function jobCount(players: number): number {
  return players <= 5 ? 1 : players <= 7 ? 2 : players <= 9 ? 3 : 4;
}

/** How many gluttons get a trick of their own. */
export const trickCount = (players: number) => Math.min(2, gluttonCount(players));

/**
 * How many cards say MAYBE: room for every real job left over and a cover per glutton, the rest are lies.
 * Always the same number for a table size, or counting them would tell something.
 */
export function maybeCount(players: number): number {
  return players <= 5 ? 4 : players <= 8 ? 5 : players === 9 ? 6 : 7;
}

export type NoteId = "TWO" | "LIE" | "PUSH";
/** A dirty note: do it and somebody pays you in life. It makes honest people look guilty. */
export const NOTES: Record<NoteId, { order: string }> = {
  TWO: { order: "Eat two plates." },
  LIE: { order: "Swear a lie." },
  PUSH: { order: "Shove somebody." },
};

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

/**
 * Level of the `i`th of `n` sleepers. The small cells are at the top: up there is food to steal and nobody
 * who can look in from above, so there must be few to hide between. The hungry last level is the full one.
 */
export function levelOf(i: number, n: number, floors: number): number {
  const small = Math.floor(n / floors);
  const inSmall = (floors - (n % floors)) * small;
  return i < inSmall ? Math.floor(i / small) + 1 : floors - (n % floors) + Math.floor((i - inSmall) / (small + 1)) + 1;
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
