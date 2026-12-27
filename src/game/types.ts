import type { TwistId } from "./rules";

export type Phase = "LOBBY" | "WAKE" | "FEED" | "LIFT" | "RECKONING" | "ENDED";
export type Role = "INMATE" | "GLUTTON";
export type WinchState = "IDLE" | "RAISED" | "JAMMED";
export type Winner = "INMATES" | "GLUTTONS";
export type DeathCause = "THROWN" | "FELL" | "STARVED";
/** What a body is visibly doing. A glutton jamming the winch looks exactly like CRANK. */
export type Doing = "IDLE" | "EAT" | "CRANK" | "PEEK" | "RIDE" | "STUNNED";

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
}

/** Structured things you can say on the lift with one click; bots speak and understand these too. */
export type ClaimKind =
  | "ATE_EXTRA"
  | "JAMMED"
  | "SHOVED_ME"
  | "TRUST"
  | "I_ATE_ONE"
  | "I_ATE_NOTHING"
  | "I_CRANKED";

export interface ChatLine {
  id: number;
  day: number;
  at: number;
  fromId: string;
  fromName: string;
  /** Cell the line was spoken on; 0 = lift/lobby (everyone hears), -1 = the dead. */
  floor: number;
  text: string;
  claim?: { kind: ClaimKind; targetId?: string };
}

/** Short-lived world events for sounds, shakes and floating text. */
export interface PitEvent {
  id: number;
  at: number;
  kind: "SHOVE" | "FALL" | "DEATH" | "ATE" | "WINCH" | "SLAB_ARRIVE" | "SLAB_LEAVE" | "THROWN" | "HOOK";
  floor: number;
  actorId?: string;
  targetId?: string;
}

export interface LedgerRow {
  floor: number;
  /** Who woke up here. */
  residents: string[];
  platesTaken: number;
  winch: WinchState;
}

export interface NightReport {
  day: number;
  ledger: LedgerRow[];
  loadKg: number;
  limitKg: number;
  /** TRUTH_SCALE only. */
  heaviestId?: string;
  thrownId?: string;
  thrownRole?: Role;
  climbed: number;
  outcome: "PENDING" | "CLEAN" | "LIGHTENED" | "STALLED";
}

export interface PlayerState {
  id: string;
  name: string;
  /** Secret browser session; never leaves the server. Empty for bots. */
  session: string;
  bot: boolean;
  look: number;
  role: Role;
  alive: boolean;
  life: number;
  floor: number;
  /** Last known spot (humans report it, bots walk `path`). */
  x: number;
  y: number;
  path: PathPoint[];
  eating: { plateId: number; endsAt: number } | null;
  cranking: "RAISE" | "JAM" | null;
  peeking: boolean;
  riding: boolean;
  stunUntil: number;
  shoveReadyAt: number;
  ateToday: number;
  /** Player id, "NOBODY", or null while undecided. */
  point: string | null;
  death: { cause: DeathCause; day: number; by?: string } | null;
  stats: { plates: number; cranked: number; jams: number; shoves: number; falls: number };
  brain: BotBrain | null;
}

export interface BotBrain {
  nextAt: number;
  /** 0..1, how readily this bot takes a second plate / shoves / talks. */
  greed: number;
  nerve: number;
  suspicion: Record<string, number>;
  /** Why, in words it can say out loud. */
  reasons: Record<string, ClaimKind>;
  spoke: number;
  plan: "NONE" | "WINCH" | "SLAB" | "PEEK" | "WANDER";
  jamToday: boolean;
  targetPlates: number;
}

export interface GameState {
  code: string;
  hostId: string;
  phase: Phase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  day: number;
  height: number;
  floors: number;
  twist: TwistId;
  fillBots: boolean;
  players: PlayerState[];
  plates: Plate[];
  /** Index into the stop order; -1 before the first stop. */
  slabStop: number;
  slabHere: boolean;
  slabNextAt: number;
  /** Per floor (index = floor - 1). */
  winches: { work: number; jam: number; state: WinchState }[];
  residents: string[][];
  taken: number[];
  accruedAt: number;
  reports: NightReport[];
  chat: ChatLine[];
  events: PitEvent[];
  winner: Winner | null;
  winReason: string;
  seq: number;
  seed: number;
}

export type Action =
  | { type: "LOOK"; look: number }
  | { type: "FILL_BOTS"; on: boolean }
  | { type: "START" }
  | { type: "MOVE"; x: number; y: number }
  | { type: "EAT"; plateId?: number }
  | { type: "STOP" }
  | { type: "CRANK"; jam: boolean }
  | { type: "PEEK"; on: boolean }
  | { type: "RIDE"; on: boolean }
  | { type: "SHOVE"; targetId: string; x: number; y: number; tx: number; ty: number }
  | { type: "POINT"; target: string | null }
  | { type: "SAY"; text: string }
  | { type: "CLAIM"; kind: ClaimKind; targetId?: string }
  | { type: "REMATCH" };

/* ---------- What one player is allowed to see ---------- */

export interface PlayerView {
  id: string;
  name: string;
  bot: boolean;
  look: number;
  alive: boolean;
  /** Only known when it is visible to you (self, same cell, lift, or you are dead). */
  life: number | null;
  /** null = you cannot tell where they are. */
  floor: number | null;
  doing: Doing;
  /** On the slab, whatever their hands are doing. */
  riding: boolean;
  x: number;
  y: number;
  path: PathPoint[];
  stunUntil: number;
  point: string | null;
  /** Known only for yourself, fellow gluttons, the dead, and once the match ends. */
  role: Role | null;
  death: PlayerState["death"];
  stats: PlayerState["stats"] | null;
}

export interface FloorView {
  floor: number;
  heads: number;
  isMine: boolean;
}

export interface PitView {
  roomId: string;
  code: string;
  hostId: string;
  serverNow: number;
  phase: Phase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  day: number;
  maxDays: number;
  height: number;
  surface: number;
  floors: number;
  twist: TwistId;
  fillBots: boolean;
  players: PlayerView[];
  floorViews: FloorView[];
  slab: {
    /** Floor the slab is at or heading to; 0 = still above, floors+1 = gone. */
    floor: number;
    here: boolean;
    /** When it arrives (if !here) or leaves (if here). */
    nextAt: number;
    /** Contents, only while you can see them. */
    plates: Plate[] | null;
  };
  /** Your cell's winch. A jam in progress reads as normal work until night. */
  winch: { progress: number; done: boolean };
  me: {
    id: string;
    role: Role;
    alive: boolean;
    life: number;
    floor: number;
    ateToday: number;
    doing: Doing;
    riding: boolean;
    eatEndsAt: number;
    cranking: "RAISE" | "JAM" | null;
    stunUntil: number;
    shoveReadyAt: number;
    point: string | null;
  };
  /** Set from the start of LIFT. */
  report: NightReport | null;
  reports: NightReport[];
  fingersNeeded: number;
  chat: ChatLine[];
  events: PitEvent[];
  starvedLastNight: string[];
  winner: Winner | null;
  winReason: string;
}

export interface PitSession {
  mode: "CONVEX" | "LOCAL";
  view: PitView | null;
  error: string | null;
  busy: boolean;
  create: (name: string, look: number, opts: { solo: boolean }) => Promise<void>;
  join: (code: string, name: string, look: number) => Promise<void>;
  /** Fire-and-forget; rejected actions surface through `error`. */
  act: (action: Action) => void;
  /** Call every frame while walking; it throttles itself. */
  move: (x: number, y: number, facing: import("../types/game").PlayerFacing, vx: number, vy: number) => void;
  leave: () => void;
  livePositionsRef: { current: Map<string, import("../types/game").LiveRemotePosition> };
}
