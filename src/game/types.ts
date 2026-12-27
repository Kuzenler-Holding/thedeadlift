import type { Job, NoteId, TwistId } from "./rules";

export type Phase = "LOBBY" | "WAKE" | "FEED" | "LIFT" | "RECKONING" | "ENDED";
/** The evening on the lift, in order. LAST_WORDS is skipped when nobody is going over. */
export type LiftStage = "SWEAR" | "TALK" | "POINT" | "LAST_WORDS";
/** Which side you are on. What you can do is `Job`. */
export type Role = "INMATE" | "GLUTTON";
/** BAIT: got thrown with two plates inside and beat everybody. */
export type Winner = "INMATES" | "GLUTTONS" | "BAIT";
export type DeathCause = "THROWN" | "FELL" | "STARVED";
/**
 * How this table talks. Changes the screen, never the rules.
 * VOICE: microphones in the game; you hear only who stands where you stand. Typing still works.
 * TEXT: everybody types.
 */
export const COMMS = ["VOICE", "TEXT"] as const;
export type Comms = (typeof COMMS)[number];
/** What a body is visibly doing. */
/** HANG: over the edge of the last level by the fingertips, until `stunUntil`. */
export type Doing = "IDLE" | "EAT" | "PEEK" | "RIDE" | "STUNNED" | "HANG";
/** What the MEDIC reads off a body. */
export type Condition = "STARVING" | "THIN" | "FULL";

export interface PathPoint {
  x: number;
  y: number;
  /** Timestamp at which the walker is here. */
  t: number;
}

export interface Plate {
  id: number;
  dish: number;
  state: "FULL" | "BEING_EATEN" | "GONE";
  /** An empty plate dressed up by the forger. Only gluttons and the dead are told. */
  fake?: boolean;
  /** Spoiled by the dead. Only the dead are told. */
  rotten?: boolean;
}

/** Structured things you can say on the lift with one click; bots speak and understand these too. */
export const CLAIM_KINDS = [
  // About somebody
  "ATE_EXTRA", "SHOVED_ME", "LIED", "TRUST", "WEIGHED_HEAVY", "WEIGHED_LIGHT", "COUNTED_TWO", "COUNTED_ONE",
  // About yourself
  "I_ATE_ONE", "I_ATE_NOTHING", "I_AM", "I_HAD_A_NOTE", "I_HAD_A_STONE", "SAW_TWO_BELOW", "NOT_ME",
] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

export interface Claim {
  kind: ClaimKind;
  targetId?: string;
  /** I_AM only. */
  job?: Job;
}

/** Structured localization payload for bot/claim chat lines so each client renders in its own language. */
export type ChatSpec =
  | { kind: "CLAIM"; claim: ClaimKind; idx: number; style?: number; p?: Record<string, string | number>; job?: Job }
  | { kind: "CRACK"; idx: number; style?: number; above: number | null; floor: number }
  | { kind: "ASIDE"; voice: number; idx: number; style?: number }
  /** Into the shaft, by day. No `style`: the hand would tell whose voice it is. */
  | { kind: "SHOUT"; idx: number; style?: undefined; n: number };

export interface ChatLine {
  id: number;
  day: number;
  at: number;
  /** Empty when you cannot tell who it was (a voice from another level). */
  fromId: string;
  fromName: string;
  /** Cell the line was spoken on; 0 = lift/lobby (everyone hears), -1 = the dead. */
  floor: number;
  text: string;
  claim?: Claim;
  /** Set when produced from a template so viewers can localize it client-side. */
  spec?: ChatSpec;
  /** Set by `viewFor` on lines from another level. */
  voice?: "ABOVE" | "BELOW";
}

/** Short-lived world events for sounds, shakes and floating text. */
export interface PitEvent {
  id: number;
  at: number;
  kind:
    | "SHOVE" | "FALL" | "DEATH" | "ATE" | "SLAB_ARRIVE" | "SLAB_LEAVE" | "THROWN"
    /** A killing fall, heard by everyone, with no name on it. */
    | "SCREAM"
    /** Somebody ate a rotten plate. */
    | "VOMIT"
    /** Every oath goes public at once. */
    | "BOARD"
    /** Shoved over the last edge and holding on. */
    | "HANG"
    /** actor pulled target back up. No actor: they climbed out alone. */
    | "PULL"
    /** The CLIMBER went up one level: told on both. */
    | "CLIMB"
    /** A finger was taken back during last words. */
    | "MERCY";
  floor: number;
  actorId?: string;
  targetId?: string;
}

/** As the server keeps it. Who saw it is settled when it happens: later they may have woken up on that very level. */
export interface StoredEvent extends PitEvent {
  /** Were in the cell, or looked down with a LOOKOUT's eyes. */
  seenBy?: string[];
  /** Saw shadows do it. */
  shadowTo?: string[];
}

/* ---------- the swear board ---------- */

/** null = "I did not see". */
export interface Oath {
  /** The level this person watched the slab on. */
  floor: number;
  came: number | null;
  left: number | null;
}

export interface BoardRow {
  floor: number;
  /** Who woke up here. */
  slept: string[];
  /** Empty until everyone has sworn. */
  oaths: { id: string; came: number | null; left: number | null }[];
  /** People on this level swore different numbers. */
  clash: boolean;
  /** What this level says it received is not what the level before says it left. */
  clashAbove: boolean;
}

export type Load = "HOLDS" | "HEAVY" | "CRUSHING";

/** The jobs of this match as everybody gets to see them, from the first morning on. */
export interface Deck {
  /** Somebody has it. */
  sure: Job[];
  /** Some are here, some are lies. Every glutton's cover is one of the lies. */
  maybe: Job[];
  /** Jobs that are here and on neither list. */
  hidden: number;
}

/** Public record of one night. Everything in here may be shown to everyone. */
export interface NightReport {
  day: number;
  twist: TwistId;
  /** Plates that went down this morning. */
  plates: number;
  /**
   * How the lift takes it. Never in kilos before the end: load minus plates eaten is exactly
   * what the gluttons ate, and by day 3 a careful table had solved the match on paper.
   */
  load: Load;
  /** In the order the slab visited. */
  board: BoardRow[];
  thrownId?: string;
  thrownRole?: Role;
  thrownJob?: Job;
  /** Whoever fell was the BAIT with two plates in their stomach: the match is theirs. */
  hooked?: boolean;
  climbed: number;
  outcome: "PENDING" | "LIGHT" | "STRAINED" | "CAUGHT" | "WRONG";
}

/** What really happened on one day. Leaves the server only once the match is over. */
export interface DayTruth {
  day: number;
  loadKg: number;
  limitKg: number;
  levels: { floor: number; slept: string[]; came: number; left: number }[];
  people: {
    id: string;
    ate: number;
    forged: boolean;
    /** Went up with a stone in their pocket, and who the SMUGGLER is. */
    stone: boolean;
    planted: string | null;
    greased?: boolean;
    /** Went over an edge somebody had greased. */
    slipped?: boolean;
    /** Whom the KEYHOLDER or the FIXER picked for the next morning. */
    picked?: string | null;
    shoved: number;
    note: NoteId | null;
    noteDone: boolean;
    oath: Oath | null;
    lied: boolean;
    point: string | null;
  }[];
}

export type AwardId =
  | "PERFECT_FALL"
  | "KILLER"
  | "BEST_LIAR"
  | "BIGGEST_PIG"
  | "SHARP_EYE"
  | "WORST_LIAR"
  | "ALWAYS_WRONG"
  | "CON_ARTIST"
  | "STONES"
  | "DIRTY_HANDS"
  | "SURVIVOR";

export interface Award {
  playerId: string;
  title: string;
  line: string;
  id?: AwardId;
  n?: number;
  job?: Job;
}

/** Something only you know. Kept as a private notebook for the whole match. */
export interface Intel {
  day: number;
  at: number;
  kind:
    | "WEIGHED_HEAVY" | "WEIGHED_LIGHT" // WEIGHER, targetId
    | "COUNTED" // CLERK, targetId, n = real plates they ate today
    | "PICKED" // KEYHOLDER and FIXER, targetId
    | "CAUGHT" // CATCHER, targetId
    | "GREASED" // GREASER
    | "SLIPPED" // whoever looked over the greased edge
    | "FAKE_PLATE" | "ROTTEN_PLATE" // whoever ate it
    | "NOTE_PAID"
    | "FORGED"
    | "PLANTED" // SMUGGLER, targetId
    | "STONE"; // whoever finds it in their pocket the next morning
  targetId?: string;
  n?: number;
}

export interface PlayerState {
  id: string;
  name: string;
  /** Secret browser session; never leaves the server. Empty for bots. */
  session: string;
  bot: boolean;
  /** A human whose tab is closed. A brain drives the body until they come back. */
  away: boolean;
  look: number;
  role: Role;
  job: Job;
  /** The job a glutton can safely pretend to have: nobody in this match has it. */
  cover: Job | null;
  alive: boolean;
  life: number;
  floor: number;
  /** Last known spot (humans report it, brains walk `path`). */
  x: number;
  y: number;
  path: PathPoint[];
  eating: { plateId: number; endsAt: number } | null;
  peeking: boolean;
  riding: boolean;
  /** Rode the slab today: one level, and no eating after. */
  rode: boolean;
  stunUntil: number;
  shoveReadyAt: number;
  ateToday: number;
  forgedToday: boolean;
  /** SMUGGLER: whose pocket it went into today. */
  plantedToday: string | null;
  /** CATCHER, CLIMBER or GREASER have done their one thing today. */
  didToday: boolean;
  /** KEYHOLDER and FIXER: whom they picked tonight. */
  picked: string | null;
  /** Carries somebody's stone tonight. */
  stone: boolean;
  /** Over the edge until then, 0 = both feet on the floor. */
  hangUntil: number;
  shovedToday: number;
  /** What they really saw at the slab today; also what the oath form is pre-filled with. */
  saw: Oath | null;
  oath: Oath | null;
  note: NoteId | null;
  noteDone: boolean;
  /** WEIGHER and everybody in NIGHT_PICKS act once a night. */
  usedJob: boolean;
  intel: Intel[];
  ready: boolean;
  /** Player id, "NOBODY", or null while undecided. */
  point: string | null;
  death: { cause: DeathCause; day: number; by?: string } | null;
  stats: { plates: number; shoves: number; falls: number; kills: number };
  /** Set for bots and for bodies whose human is away. */
  brain: BotBrain | null;
}

export interface BotBrain {
  nextAt: number;
  /** 0..1, how readily this bot takes a second plate / shoves / talks. */
  greed: number;
  nerve: number;
  chatty: number;
  /** Which voice it speaks with (src/game/lines.ts). */
  voice: number;
  /** Log-odds that somebody is a glutton: private hunch plus evidence. */
  odds: Record<string, number>;
  /** Why, in words it can say out loud. */
  reasons: Record<string, ClaimKind>;
  /** Text already used this match, so it never repeats itself. */
  said: string[];
  spoke: number;
  /** Last chat line it has reacted to. */
  heard: number;
  /** A person asked the lift something and this one feels like answering. */
  asked: boolean;
  plan: "NONE" | "SLAB" | "PEEK" | "WANDER";
  forgeToday: boolean;
  targetPlates: number;
  /** Saw a shadow below eat twice today. */
  sawTwoBelow: boolean;
  /** Already shouted into the shaft today. */
  shouted?: boolean;
}

export interface GameState {
  code: string;
  hostId: string;
  comms: Comms;
  phase: Phase;
  /** How far this match has been played. */
  clock: number;
  phaseStartedAt: number;
  /** End of the phase, or of the current stage while on the lift. */
  phaseEndsAt: number;
  stage: LiftStage | null;
  stageStartedAt: number;
  day: number;
  height: number;
  floors: number;
  twist: TwistId;
  fillBots: boolean;
  players: PlayerState[];
  gluttonsDealt: number;
  deck: Deck;
  /** The edge the GREASER went over today. Gone with the first one who slips. */
  greasedFloor: number;
  /** Innocents thrown so far; at RULES.CABLES the lift is lost. */
  snapped: number;
  plates: Plate[];
  platesToday: number;
  rotsLeft: number;
  /** Index into the stop order; -1 before the first stop. */
  slabStop: number;
  slabHere: boolean;
  slabNextAt: number;
  residents: string[][];
  /** Full-looking plates when the slab arrived and left, per floor. */
  counts: { came: number; left: number }[];
  /** Who is going over, while they say their last words. */
  doomed: string | null;
  reports: NightReport[];
  history: DayTruth[];
  chat: ChatLine[];
  events: StoredEvent[];
  winner: Winner | null;
  winReason: string;
  /** Who was the BAIT that got what they wanted. The match ends once the throw has played out. */
  baitWon: string | null;
  seq: number;
  seed: number;
}

export type Action =
  | { type: "LOOK"; look: number }
  /** Lobby only. Empty = pick a nickname for me. */
  | { type: "NAME"; name: string }
  | { type: "FILL_BOTS"; on: boolean }
  | { type: "COMMS"; mode: Comms }
  | { type: "START" }
  | { type: "MOVE"; x: number; y: number }
  | { type: "EAT"; plateId?: number }
  | { type: "PEEK"; on: boolean }
  | { type: "RIDE"; on: boolean }
  | { type: "SHOVE"; targetId: string; x: number; y: number; tx: number; ty: number }
  /** Pull up somebody who hangs over the edge next to you. */
  | { type: "PULL"; targetId: string }
  /** SMUGGLER, once a day, next to a cellmate: they weigh one plate more tonight. */
  | { type: "STONE"; targetId: string }
  /** GREASER, once a day, at an open edge with a level below it. */
  | { type: "GREASE" }
  /** CLIMBER, once a day, while the slab is on neither level. */
  | { type: "CLIMB" }
  /** FORGER, once a day, while the slab is here and has an empty plate. */
  | { type: "FORGE" }
  /** The dead: spoil one plate a day. */
  | { type: "ROT"; plateId: number }
  /** null = "I did not see". */
  | { type: "SWEAR"; came: number | null; left: number | null }
  /** WEIGHER, during TALK, standing next to them. */
  | { type: "WEIGH"; targetId: string }
  /** CLERK, KEYHOLDER and FIXER, during TALK. */
  | { type: "CHECK"; targetId: string }
  /** WAKE and TALK: everyone ready skips the clock. LAST_WORDS: the doomed is done talking. */
  | { type: "READY"; on: boolean }
  /** During LAST_WORDS you may only take your finger back (target null). */
  | { type: "POINT"; target: string | null }
  | { type: "SAY"; text: string }
  | { type: "CLAIM"; kind: ClaimKind; targetId?: string; job?: Job }
  /** Every human is dead: play the rest out at once. */
  | { type: "SKIP" }
  | { type: "REMATCH" };

/* ---------- What one player is allowed to see ---------- */

export interface PlayerView {
  id: string;
  name: string;
  bot: boolean;
  away: boolean;
  look: number;
  /** During the day a death on another level is not known yet: they still read as alive. */
  alive: boolean;
  /** Your own, or everyone's once the match is over. */
  life: number | null;
  /** MEDIC on the lift only. */
  condition: Condition | null;
  /** null = you cannot tell where they are. */
  floor: number | null;
  doing: Doing;
  /** On the slab, whatever their hands are doing. */
  riding: boolean;
  x: number;
  y: number;
  path: PathPoint[];
  stunUntil: number;
  /** Has sworn tonight. What they swore is on the board, later. */
  sworn: boolean;
  ready: boolean;
  point: string | null;
  /** Yourself, fellow gluttons, anyone thrown, the dead if you are the MEDIC or dead, everyone at the end. */
  role: Role | null;
  /** Same people as `role`, except fellow gluttons' cover stays theirs. */
  job: Job | null;
  death: PlayerState["death"];
  stats: PlayerState["stats"] | null;
}

/** A body in the cell below, seen down the hole. No name, no face, no id. */
export interface ShadowView {
  /** Stable for the day, meaningless otherwise. */
  key: string;
  doing: Doing;
  x: number;
  y: number;
  path: PathPoint[];
  stunUntil: number;
}

export interface PitView {
  roomId: string;
  code: string;
  hostId: string;
  comms: Comms;
  serverNow: number;
  phase: Phase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  stage: LiftStage | null;
  stageStartedAt: number;
  day: number;
  maxDays: number;
  height: number;
  surface: number;
  floors: number;
  twist: TwistId;
  fillBots: boolean;
  /** Innocents thrown / cables the lift started with. */
  snapped: number;
  cables: number;
  /** Plates that went down this morning. */
  platesToday: number;
  players: PlayerView[];
  /** The cell below while you look down. Empty for the LOOKOUT and the dead, who get faces in `players`. */
  shadows: ShadowView[];
  /** SWEAR, gluttons only: what the partners have sworn so far, to line the story up. */
  partnerOaths: ({ id: string } & Oath)[];
  /** Empty in the lobby. */
  deck: Deck;
  slab: {
    /** Where it is as far as you can tell. ABOVE/BELOW are by sound only. */
    where: "ABOVE" | "COMING" | "HERE" | "BELOW" | "NONE";
    /** The dead see it anywhere; the living only at (or coming to) their own level. */
    floor: number | null;
    /** COMING: when it arrives. HERE: when it leaves. Otherwise null. */
    nextAt: number | null;
    /** Contents, only while you can see them. */
    plates: Plate[] | null;
  };
  me: {
    id: string;
    role: Role;
    job: Job;
    cover: Job | null;
    alive: boolean;
    life: number;
    floor: number;
    ateToday: number;
    doing: Doing;
    riding: boolean;
    rode: boolean;
    eatEndsAt: number;
      stunUntil: number;
    shoveReadyAt: number;
    /** FORGER with the trick still unused today. */
    canForge: boolean;
    /** SMUGGLER with the stone still in hand today. */
    canPlant: boolean;
    /** Dead, and there is still a plate to spoil today. */
    canRot: boolean;
    canGrease: boolean;
    canClimb: boolean;
    /** The job of the day or the night is done. */
    jobUsed: boolean;
    /** WEIGHER, or one of NIGHT_PICKS, who has not acted tonight. */
    canUseJob: boolean;
    /** Every human is dead: SKIP is allowed. */
    canSkip: boolean;
    note: NoteId | null;
    noteDone: boolean;
    saw: Oath | null;
    oath: Oath | null;
    ready: boolean;
    point: string | null;
    intel: Intel[];
  };
  /** Living humans who still have to press READY; 0 when nobody is waiting on anybody. */
  waitingFor: number;
  doomed: string | null;
  /** POINT: who falls if the clock stops now. null = too few fingers, or a tie. */
  goingOver: string | null;
  /** Set from the start of LIFT. */
  report: NightReport | null;
  reports: NightReport[];
  fingersNeeded: number;
  chat: ChatLine[];
  events: PitEvent[];
  /** Player ids. After the match: whoever starved in the very last night. */
  starvedLastNight: string[];
  /** Fell to their death today; known from the start of LIFT. Player ids. */
  missing: string[];
  winner: Winner | null;
  winReason: string;
  /** Player id. */
  baitWon: string | null;
  /** Only once the match is over. */
  truths: DayTruth[] | null;
  awards: Award[] | null;
}

/** The microphone, in VOICE rooms. Elsewhere `on` is false and nothing is ever asked of the browser. */
export interface PitVoice {
  /** This room uses in-game voice and this browser can do it. */
  on: boolean;
  /** OFF: never asked. BLOCKED: the browser said no. HUSHED: open, but it is not your turn to speak. */
  mic: "OFF" | "ASKING" | "LIVE" | "MUTED" | "HUSHED" | "BLOCKED";
  /** Ask for the microphone, then mute and unmute. Must be called from a click. */
  toggle: () => void;
  /** Player ids whose voice you hear right now, you included. */
  speaking: readonly string[];
  /** People here whose voice cannot reach you (no microphone, or the connection failed). */
  silent: readonly string[];
}

export interface PitSession {
  mode: "CONVEX" | "LOCAL";
  view: PitView | null;
  error: string | null;
  busy: boolean;
  /** The connection to the server is down right now. Always false in solo. */
  offline: boolean;
  /** A match this browser dropped out of and can walk back into. */
  rejoin: { code: string; go: () => void; forget: () => void } | null;
  create: (name: string, look: number, opts: { solo: boolean }) => Promise<void>;
  join: (code: string, name: string, look: number) => Promise<void>;
  /** Fire-and-forget; rejected actions surface through `error`. */
  act: (action: Action) => void;
  /** Call every frame while walking; it throttles itself. */
  move: (x: number, y: number, facing: import("../types/game").PlayerFacing, vx: number, vy: number) => void;
  leave: () => void;
  voice: PitVoice;
  livePositionsRef: { current: Map<string, import("../types/game").LiveRemotePosition> };
}
