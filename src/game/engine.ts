/**
 * The whole match as one plain-JSON state plus pure-ish functions that mutate it.
 * Runs unchanged in the browser (solo), in Convex (online) and in tests.
 * Time only enters through `now`; randomness only through `state.seed`.
 */
import { botBoard, botHear, botThink, botThrown, botWitness, newBrain, prepareBotDay } from "./bots";
import { claimText } from "./lines";
import { layPath, posAt } from "./walk";
import {
  INMATE_JOBS,
  JOBS,
  RECKON,
  ROOM,
  RULES,
  TWISTS,
  TWIST_DAYS,
  atEdge,
  atWinch,
  cellsFor,
  clampWalk,
  fingersNeeded,
  gluttonCount,
  inHole,
  jamLimit,
  jobCount,
  platesFor,
  rotLimit,
  type NoteId,
  type TwistId,
} from "./rules";
import {
  CLAIM_KINDS,
  type Action,
  type ChatLine,
  type Claim,
  type DayTruth,
  type DeathCause,
  type Doing,
  type GameState,
  type Intel,
  type LiftStage,
  type PitEvent,
  type PlayerState,
  type WinchState,
} from "./types";

export const BOT_NAMES = [
  "KOWALSKI", "VARGAS", "DMITRI", "HARKER", "SATO", "MORROW",
  "CORTES", "NILES", "BRENNER", "OKAFOR", "RUIZ",
] as const;

/** For people who did not type a name. Nobody is ever stopped at the door for it. */
const NICKNAMES = [
  "BONES", "SPOON", "LUCKY", "RUSTY", "MOUSE", "STITCH", "CROW", "BISCUIT",
  "GHOST", "PICKLE", "KNUCKLES", "TOOTH", "PEANUT", "DOC", "SPIDER", "TINY",
] as const;

const LOOKS = 12;

/** Message shown to the player who tried it. */
export class RuleError extends Error {}

/* ---------- small helpers ---------- */

export function rand(s: GameState): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle<T>(s: GameState, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const alive = (s: GameState) => s.players.filter((p) => p.alive);
/** Humans with their hands on the keys right now. */
export const present = (s: GameState) => s.players.filter((p) => !p.bot && !p.away);
export const byId = (s: GameState, id: string | null | undefined) =>
  s.players.find((p) => p.id === id);

export function stopOrder(s: Pick<GameState, "floors" | "twist">): number[] {
  const up = Array.from({ length: s.floors }, (_, i) => i + 1);
  return s.twist === "INVERTED" ? up.reverse() : up;
}

/** Floor the slab is at (or travelling to). */
export function slabFloor(s: GameState): number {
  return stopOrder(s)[s.slabStop] ?? 0;
}

export function slabAt(s: GameState, floor: number): boolean {
  return s.phase === "FEED" && s.slabHere && slabFloor(s) === floor;
}

export function emit(s: GameState, now: number, e: Omit<PitEvent, "id" | "at">): void {
  s.events.push({ ...e, id: ++s.seq, at: now });
  if (s.events.length > 24) s.events.splice(0, s.events.length - 24);
}

function learn(s: GameState, p: PlayerState, now: number, i: Omit<Intel, "day" | "at">): void {
  p.intel.push({ ...i, day: s.day, at: now });
}

/** Plates that look full to anyone who does not know better. */
const fullPlates = (s: GameState) => s.plates.filter((x) => x.state === "FULL");
export const fullCount = (s: GameState) => fullPlates(s).length;

export function cleanName(raw: string): string {
  return raw.toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 14).trim();
}

export function winchState(w: { work: number; jam: number }): WinchState {
  if (w.jam >= RULES.JAM_WORK_MS) return "JAMMED";
  return w.work + w.jam >= RULES.WINCH_WORK_MS ? "RAISED" : "IDLE";
}

export function winchDone(w: { work: number; jam: number }): boolean {
  return w.work + w.jam >= RULES.WINCH_WORK_MS;
}

/** Where a body is right now, following its path if it has one. */
export function whereIs(p: PlayerState, now: number): { x: number; y: number } {
  return p.path.length ? posAt(p.path, now) : { x: p.x, y: p.y };
}

function halt(p: PlayerState, now: number): void {
  const at = whereIs(p, now);
  p.x = at.x;
  p.y = at.y;
  p.path = [];
}

function place(p: PlayerState, x: number, y: number): void {
  p.x = x;
  p.y = y;
  p.path = [];
}

export function stopHands(s: GameState, p: PlayerState): void {
  if (p.eating) {
    const plate = s.plates.find((x) => x.id === p.eating?.plateId);
    if (plate?.state === "BEING_EATEN") plate.state = "FULL";
  }
  p.eating = null;
  p.cranking = null;
}

/* ---------- lobby ---------- */

function newPlayer(id: string, name: string, session: string, look: number, bot: boolean): PlayerState {
  return {
    id, name, session, bot,
    away: false,
    look: Math.max(0, Math.min(LOOKS - 1, Math.floor(look) || 0)),
    role: "INMATE", job: "NONE", cover: null,
    alive: true,
    life: RULES.LIFE_START,
    floor: 0,
    x: 0, y: 150,
    path: [],
    eating: null, cranking: null, peeking: false, riding: false, rode: false,
    stunUntil: 0, shoveReadyAt: 0,
    ateToday: 0, crankedToday: false, jammedToday: false, forgedToday: false, shovedToday: 0,
    jamsLeft: 0,
    saw: null, oath: null,
    note: null, noteDone: false,
    usedJob: false,
    intel: [],
    ready: false,
    point: null,
    death: null,
    stats: { plates: 0, cranked: 0, jams: 0, shoves: 0, falls: 0, kills: 0 },
    brain: null,
  };
}

/** The wanted look, or the next one no human wears yet. */
function freeLook(s: GameState, want: number): number {
  const taken = new Set(s.players.filter((p) => !p.bot).map((p) => p.look));
  const first = Math.max(0, Math.min(LOOKS - 1, Math.floor(want) || 0));
  for (let i = 0; i < LOOKS; i++) if (!taken.has((first + i) % LOOKS)) return (first + i) % LOOKS;
  return first;
}

function ringSpot(i: number, n: number, rx: number, ry: number) {
  const a = Math.PI / 2 + (i / Math.max(1, n)) * Math.PI * 2;
  return { x: Math.round(Math.cos(a) * rx), y: Math.round(Math.sin(a) * ry) };
}

function lobbySpot(p: PlayerState, i: number): void {
  const spot = ringSpot(i, 8, 190, 140);
  const c = clampWalk(spot.x + (i >= 8 ? 40 : 0), spot.y, false);
  place(p, c.x, c.y);
}

export function createGame(opts: {
  code: string; name: string; session: string; look: number; fillBots: boolean; seed: number; now: number;
}): GameState {
  const name = cleanName(opts.name) || NICKNAMES[(opts.seed >>> 0) % NICKNAMES.length];
  const host = newPlayer("p1", name, opts.session, opts.look, false);
  lobbySpot(host, 0);
  const s: GameState = {
    code: opts.code,
    hostId: "p1",
    comms: "TEXT",
    phase: "LOBBY",
    phaseStartedAt: opts.now,
    phaseEndsAt: 0,
    stage: null,
    stageStartedAt: 0,
    day: 0,
    height: 0,
    floors: 0,
    twist: "NONE",
    fillBots: opts.fillBots,
    players: [host],
    gluttonsDealt: 0,
    snapped: 0,
    plates: [],
    platesToday: 0,
    rotsLeft: 0,
    slabStop: 0,
    slabHere: false,
    slabNextAt: 0,
    winches: [],
    residents: [],
    counts: [],
    doomed: null,
    accruedAt: opts.now,
    reports: [],
    history: [],
    chat: [],
    events: [],
    winner: null,
    winReason: "",
    seq: 1,
    seed: opts.seed | 0,
  };
  syncBots(s);
  return s;
}

/** Keep the lobby topped up to the default size while bots are on. */
function syncBots(s: GameState): void {
  const humans = s.players.filter((p) => !p.bot);
  const want = s.fillBots ? Math.max(0, RULES.DEFAULT_PLAYERS - humans.length) : 0;
  const bots = s.players.filter((p) => p.bot).slice(0, want);
  const usedNames = new Set([...humans, ...bots].map((p) => p.name));
  const usedLooks = new Set([...humans, ...bots].map((p) => p.look));
  while (bots.length < want) {
    const name = shuffle(s, BOT_NAMES.filter((n) => !usedNames.has(n)))[0] ?? `INMATE ${bots.length}`;
    const look = shuffle(s, Array.from({ length: 12 }, (_, i) => i).filter((i) => !usedLooks.has(i)))[0] ?? 0;
    const b = newPlayer(`p${++s.seq}`, name, "", look, true);
    b.brain = newBrain(s);
    usedNames.add(name);
    usedLooks.add(look);
    bots.push(b);
  }
  s.players = [...humans, ...bots];
  s.players.forEach((p, i) => {
    if (p.bot) lobbySpot(p, i);
  });
}

/** The name as typed, or a nickname; never one another person has. A bot with that name gives it up. */
function freeName(s: GameState, raw: string, self?: PlayerState): string {
  const taken = (n: string) => s.players.some((p) => !p.bot && p !== self && p.name === n);
  let name = cleanName(raw) || shuffle(s, NICKNAMES.filter((n) => !taken(n)))[0] || "INMATE";
  for (let n = 2; taken(name); n++) name = `${name.replace(/ \d+$/, "").slice(0, 11)} ${n}`;
  s.players = s.players.filter((p) => !(p.bot && p.name === name));
  return name;
}

export function joinGame(s: GameState, opts: { name: string; session: string; look: number; now: number }): PlayerState {
  const back = s.players.find((p) => p.session && p.session === opts.session);
  if (back) {
    comeBack(s, back.id, opts.now);
    return back;
  }
  if (s.phase !== "LOBBY") throw new RuleError("MATCH ALREADY STARTED");
  if (s.players.filter((p) => !p.bot).length >= RULES.MAX_PLAYERS) throw new RuleError("ROOM IS FULL");
  const name = freeName(s, opts.name);
  const p = newPlayer(`p${++s.seq}`, name, opts.session, freeLook(s, opts.look), false);
  // A bot wearing the same face gives that up too
  s.players = s.players.filter((x) => !(x.bot && x.look === p.look));
  s.players.push(p);
  syncBots(s);
  lobbySpot(p, s.players.indexOf(p));
  return p;
}

/** The host seat always belongs to a human who is here, if there is one. */
function settleHost(s: GameState): void {
  const host = byId(s, s.hostId);
  if (host && !host.bot && !host.away) return;
  s.hostId = present(s)[0]?.id ?? s.hostId;
}

/** Leaving the lobby frees the seat. In a match the body plays on and the seat stays theirs. */
export function leaveGame(s: GameState, playerId: string, now: number): void {
  const p = byId(s, playerId);
  if (!p) return;
  if (s.phase === "LOBBY" || s.phase === "ENDED") {
    s.players = s.players.filter((x) => x !== p);
    if (s.phase === "LOBBY" && s.players.some((x) => !x.bot)) syncBots(s);
    settleHost(s);
  } else goAway(s, playerId, now);
}

/** A closed tab or a dropped line: a brain drives the body, the session keeps the seat. */
export function goAway(s: GameState, playerId: string, now: number): void {
  const p = byId(s, playerId);
  if (!p || p.bot || p.away) return;
  p.away = true;
  if (p.alive && s.phase !== "LOBBY" && s.phase !== "ENDED") {
    halt(p, now);
    p.brain = newBrain(s);
    prepareBotDay(s, p);
    p.brain.nextAt = now + 800;
  }
  settleHost(s);
  hurryIfReady(s, now);
}

export function comeBack(s: GameState, playerId: string, now: number): void {
  const p = byId(s, playerId);
  if (!p || p.bot || !p.away) return;
  p.away = false;
  if (p.brain) {
    halt(p, now);
    p.brain = null;
  }
  settleHost(s);
}

/* ---------- phases ---------- */

function startMatch(s: GameState, now: number): void {
  if (s.players.filter((p) => !p.away).length < RULES.MIN_PLAYERS && !s.fillBots) {
    throw new RuleError(`THE PIT NEEDS ${RULES.MIN_PLAYERS} INMATES`);
  }
  // Whoever is not here does not play
  s.players = s.players.filter((p) => !p.away);
  if (s.fillBots) syncBots(s);
  for (const p of s.players) {
    Object.assign(p, newPlayer(p.id, p.name, p.session, p.look, p.bot));
    if (p.bot) p.brain = newBrain(s);
  }
  s.gluttonsDealt = gluttonCount(s.players.length);
  dealRoles(s);
  s.day = 0;
  s.height = 0;
  s.snapped = 0;
  s.reports = [];
  s.history = [];
  s.chat = [];
  s.events = [];
  s.winner = null;
  s.winReason = "";
  startWake(s, now);
}

function dealRoles(s: GameState): void {
  const order = shuffle(s, s.players);
  const gluttons = order.slice(0, s.gluttonsDealt);
  const inmates = order.slice(s.gluttonsDealt);
  const jobs = shuffle(s, [...INMATE_JOBS]);
  const inPlay = jobs.slice(0, jobCount(s.players.length));
  const covers = jobs.slice(inPlay.length);
  inPlay.forEach((job, i) => (inmates[i].job = job));
  gluttons.forEach((p, i) => {
    p.role = "GLUTTON";
    // A lone glutton has nobody to share the trick with, so small pits go without
    p.job = i === 0 && gluttons.length > 1 ? "FORGER" : "NONE";
    p.cover = covers[i % covers.length] ?? null;
    p.jamsLeft = jamLimit(s.players.length);
  });
}

function pickTwist(s: GameState): TwistId {
  if (!TWIST_DAYS.includes(s.day)) return "NONE";
  const used = new Set(s.reports.map((r) => r.twist));
  const pool = (Object.keys(TWISTS) as TwistId[]).filter((t) => t !== "NONE" && !used.has(t));
  return shuffle(s, pool)[0] ?? "NONE";
}

function startWake(s: GameState, now: number): void {
  const living = alive(s);
  const wasBottom = new Set(s.day > 0 ? (s.residents[s.floors - 1] ?? []) : []);
  s.day += 1;
  s.phase = "WAKE";
  s.stage = null;
  s.doomed = null;
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + (s.day === 1 ? RULES.WAKE_FIRST_MS : RULES.WAKE_MS);
  s.floors = cellsFor(living.length);
  s.twist = pickTwist(s);

  const order = shuffle(s, living);
  const cellOf = (i: number) => Math.floor((i * s.floors) / order.length);
  const firstBottom = order.findIndex((_, i) => cellOf(i) === s.floors - 1);
  // Nobody wakes at the bottom twice in a row if it can be helped
  for (let i = firstBottom; i < order.length; i++) {
    if (!wasBottom.has(order[i].id)) continue;
    const j = order.findIndex((p, k) => k < firstBottom && !wasBottom.has(p.id));
    if (j >= 0) [order[i], order[j]] = [order[j], order[i]];
  }
  s.residents = Array.from({ length: s.floors }, () => []);
  order.forEach((p, i) => {
    const floor = cellOf(i) + 1;
    const seat = s.residents[floor - 1].length;
    s.residents[floor - 1].push(p.id);
    p.floor = floor;
    p.ateToday = 0;
    p.crankedToday = p.jammedToday = p.forgedToday = p.usedJob = p.ready = p.noteDone = false;
    p.shovedToday = 0;
    p.saw = p.oath = p.note = p.point = null;
    p.riding = p.rode = p.peeking = false;
    p.eating = p.cranking = null;
    p.stunUntil = 0;
    p.shoveReadyAt = 0;
    place(p, [-165, 165, 0][seat] ?? 0, [130, 130, 175][seat] ?? 175);
  });
  s.winches = Array.from({ length: s.floors }, () => ({ work: 0, jam: 0, state: "IDLE" as WinchState }));
  s.counts = Array.from({ length: s.floors }, () => ({ came: 0, left: 0 }));
  s.platesToday = platesFor(living.length, s.twist);
  s.rotsLeft = living.length < s.players.length ? rotLimit(living.length) : 0;
  s.plates = Array.from({ length: s.platesToday }, (_, i) => ({
    id: i, dish: Math.floor(rand(s) * 8), state: "FULL" as const,
  }));
  if (s.day >= RULES.NOTES_FROM_DAY) {
    const reader = shuffle(s, living.filter((p) => p.role === "INMATE"))[0];
    if (reader) reader.note = shuffle(s, ["TWO", "TWO", "IDLE", "LIE", "PUSH"] as NoteId[])[0];
  }
  s.slabStop = 0;
  s.slabHere = false;
  for (const p of living) if (p.brain) prepareBotDay(s, p);
}

function startFeed(s: GameState, now: number): void {
  s.phase = "FEED";
  for (const p of s.players) p.ready = false;
  s.phaseStartedAt = now;
  s.accruedAt = now;
  s.slabStop = 0;
  s.slabHere = false;
  s.slabNextAt = now + RULES.SLAB_LEAD_MS;
  s.phaseEndsAt =
    now + RULES.SLAB_LEAD_MS + s.floors * RULES.SLAB_STOP_MS + (s.floors - 1) * RULES.SLAB_TRAVEL_MS;
  for (const p of alive(s)) if (p.brain) p.brain.nextAt = now + 300 + rand(s) * 1200;
}

function slabStep(s: GameState, now: number): void {
  const order = stopOrder(s);
  const floor = order[s.slabStop];
  if (!s.slabHere) {
    s.slabHere = true;
    s.slabNextAt = now + RULES.SLAB_STOP_MS;
    const came = fullPlates(s).length;
    s.counts[floor - 1] = { came, left: came };
    for (const p of alive(s)) {
      if (p.riding) {
        // One level is the whole ride
        p.floor = floor;
        p.riding = false;
        const c = clampWalk(p.x || 1, p.y, false);
        place(p, c.x, c.y);
      }
      if (p.floor !== floor) continue;
      // The hole is covered now, there is nothing to look down into
      p.peeking = false;
      p.saw ??= { floor, came, left: null };
    }
    emit(s, now, { kind: "SLAB_ARRIVE", floor });
    if (s.slabStop === 0) ghostBotsRot(s);
    return;
  }
  for (const p of alive(s)) if (p.floor === floor && p.eating) stopHands(s, p);
  const left = fullPlates(s).length;
  s.counts[floor - 1].left = left;
  for (const p of alive(s)) if (p.floor === floor && p.saw?.floor === floor) p.saw.left = left;
  emit(s, now, { kind: "SLAB_LEAVE", floor });
  s.slabHere = false;
  s.slabStop += 1;
  s.slabNextAt = now + RULES.SLAB_TRAVEL_MS;
}

/** Dead bots spoil a plate now and then; dead humans aim. */
function ghostBotsRot(s: GameState): void {
  if (present(s).some((p) => !p.alive)) return;
  if (s.rotsLeft > 0 && rand(s) < 0.4) {
    const plate = shuffle(s, fullPlates(s).filter((x) => !x.fake))[0];
    if (plate) {
      plate.rotten = true;
      s.rotsLeft -= 1;
    }
  }
}

/* ---------- the lift ---------- */

const REAL_WINCH_KG: Record<WinchState, number> = {
  RAISED: 0, IDLE: RULES.KG_WINCH_IDLE, JAMMED: RULES.KG_WINCH_JAM,
};

function startLift(s: GameState, now: number): void {
  s.winches.forEach((w) => (w.state = winchState(w)));
  const living = alive(s);
  living.forEach((p, i) => {
    stopHands(s, p);
    p.riding = p.peeking = p.ready = p.usedJob = false;
    p.stunUntil = 0;
    p.point = null;
    p.oath = null;
    p.floor = 0;
    const spot = ringSpot(i, living.length, 175, 110);
    place(p, spot.x, spot.y);
    if (p.note === "IDLE" && !p.crankedToday) payNote(s, p, now);
    if (p.job === "EAR") learn(s, p, now, { kind: "JAMS_HEARD", n: s.winches.filter((w) => w.state === "JAMMED").length });
  });
  s.reports.push({
    day: s.day,
    twist: s.twist,
    plates: s.platesToday,
    ...weigh(s, living),
    board: stopOrder(s).map((floor) => ({
      floor, slept: s.residents[floor - 1], oaths: [], clash: false, clashAbove: false,
    })),
    climbed: 0,
    outcome: "PENDING",
  });
  s.phase = "LIFT";
  s.phaseStartedAt = now;
  s.slabHere = false;
  startStage(s, now, "SWEAR");
}

/** With no living human in the pit the talk is only for show, so it goes faster. */
function stageLength(s: GameState, stage: LiftStage): number {
  const watched = present(s).some((p) => p.alive);
  if (stage === "SWEAR") return watched ? RULES.SWEAR_MS : 7000;
  if (stage === "TALK") return s.twist === "SILENCE" ? RULES.TALK_SILENT_MS : watched ? RULES.TALK_MS : 24000;
  if (stage === "POINT") return watched ? RULES.POINT_MS : 12000;
  return RULES.LAST_WORDS_MS;
}

function startStage(s: GameState, now: number, stage: LiftStage): void {
  s.stage = stage;
  s.stageStartedAt = now;
  s.phaseEndsAt = now + stageLength(s, stage);
  for (const p of s.players) p.ready = false;
  // Before the talk everyone reads the board; the bots should not be shouting over it
  const [least, spread] = stage === "TALK" ? [3500, 14000] : [900, 3500];
  for (const p of alive(s)) if (p.brain) p.brain.nextAt = now + least + rand(s) * spread;
}

function endStage(s: GameState, now: number): void {
  if (s.stage === "SWEAR") {
    openBoard(s, now);
    startStage(s, now, "TALK");
  } else if (s.stage === "TALK") startStage(s, now, "POINT");
  else if (s.stage === "POINT") {
    s.doomed = verdict(s);
    if (s.doomed) startStage(s, now, "LAST_WORDS");
    else startReckoning(s, now, null);
  } else {
    const still = verdict(s);
    startReckoning(s, now, still === s.doomed ? still : null);
  }
}

/** Every oath goes public at once. Whoever stayed silent gets the truth written down for them. */
function openBoard(s: GameState, now: number): void {
  const report = s.reports[s.reports.length - 1];
  for (const p of alive(s)) {
    p.oath ??= p.saw ? { ...p.saw } : null;
    if (p.note === "LIE" && lied(p)) payNote(s, p, now);
  }
  // By name, so the order says nothing about who slept where in the cell
  const swore = alive(s).filter((p) => p.oath).sort((a, b) => a.name.localeCompare(b.name));
  let above = new Set<number>([report.plates]);
  for (const row of report.board) {
    row.oaths = swore
      .filter((p) => p.oath!.floor === row.floor)
      .map((p) => ({ id: p.id, came: p.oath!.came, left: p.oath!.left }));
    const came = new Set(row.oaths.flatMap((o) => (o.came === null ? [] : [o.came])));
    const left = new Set(row.oaths.flatMap((o) => (o.left === null ? [] : [o.left])));
    row.clash = came.size > 1 || left.size > 1;
    row.clashAbove = came.size > 0 && above.size > 0 && [...came].some((n) => !above.has(n));
    above = left;
  }
  emit(s, now, { kind: "BOARD", floor: 0 });
  for (const p of alive(s)) if (p.brain) botBoard(s, p, report);
}

export function lied(p: PlayerState): boolean {
  return Boolean(p.oath && p.saw && (p.oath.came !== p.saw.came || p.oath.left !== p.saw.left));
}

function payNote(s: GameState, p: PlayerState, now: number): void {
  if (!p.note || p.noteDone) return;
  p.noteDone = true;
  p.life = Math.min(RULES.LIFE_MAX, p.life + RULES.LIFE_NOTE);
  learn(s, p, now, { kind: "NOTE_PAID" });
}

/** Everyone who is really here has pressed READY: no point in watching the clock. */
function hurryIfReady(s: GameState, now: number): void {
  const talk = s.phase === "LIFT" && s.stage === "TALK";
  if (s.phase !== "WAKE" && !talk) return;
  const waiting = waitingFor(s);
  if (waiting === 0 && present(s).some((p) => p.alive)) {
    s.phaseEndsAt = Math.min(s.phaseEndsAt, now + RULES.READY_GRACE_MS);
  }
}

export function waitingFor(s: GameState): number {
  return present(s).filter((p) => p.alive && !p.ready).length;
}

function kgEaten(p: PlayerState): number {
  return plateUnits(p) * RULES.KG_PLATE;
}

/** 10 kg per plate; every glutton plate counts double. */
export function plateUnits(p: PlayerState): number {
  return p.ateToday * (p.role === "GLUTTON" ? RULES.GLUTTON_WEIGHT : 1);
}

export function weigh(s: GameState, on: PlayerState[]): { loadKg: number; limitKg: number; weakKg: number } {
  const loadKg = on.reduce((sum, p) => sum + RULES.KG_BODY + kgEaten(p), 0);
  const weakKg = s.winches.reduce((sum, w) => sum + REAL_WINCH_KG[w.state], 0);
  return {
    loadKg,
    weakKg,
    limitKg:
      on.length * (RULES.KG_BODY + RULES.KG_PLATE) + s.gluttonsDealt * RULES.KG_GRACE_PER_GLUTTON - weakKg,
  };
}

/** Who goes over the edge if time ran out now. */
export function verdict(s: GameState): string | null {
  const living = alive(s);
  const tally = new Map<string, number>();
  for (const p of living) if (p.point) tally.set(p.point, (tally.get(p.point) ?? 0) + 1);
  const nobody = tally.get("NOBODY") ?? 0;
  tally.delete("NOBODY");
  const ranked = [...tally].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [id, n] = ranked[0];
  if (n < fingersNeeded(living.length) || n <= nobody || ranked[1]?.[1] === n) return null;
  return byId(s, id)?.alive ? id : null;
}

function startReckoning(s: GameState, now: number, doomed: string | null): void {
  const report = s.reports[s.reports.length - 1];
  const heavy = report.loadKg > report.limitKg;
  const thrown = byId(s, doomed);
  s.history.push(truthOf(s));
  s.stage = null;
  if (thrown) {
    report.thrownId = thrown.id;
    report.thrownRole = thrown.role;
    report.thrownJob = thrown.job;
    const pushed = alive(s).filter((q) => q.point === thrown.id).map((q) => q.id);
    kill(s, now, thrown, "THROWN");
    emit(s, now, { kind: "THROWN", floor: 0, targetId: thrown.id });
    for (const p of alive(s)) if (p.brain) botThrown(s, p, thrown, pushed);
    if (thrown.role === "GLUTTON") {
      report.outcome = "CAUGHT";
      report.climbed = RULES.CLIMB_CAUGHT;
    } else {
      report.outcome = "WRONG";
      s.snapped += 1;
    }
  } else if (heavy) {
    report.outcome = "STRAINED";
    report.climbed = RULES.CLIMB_STRAINED;
    for (const p of alive(s)) p.life = Math.max(1, p.life - RULES.LIFE_STRAINED);
  } else {
    report.outcome = "LIGHT";
    report.climbed = RULES.CLIMB_LIGHT;
  }
  if (s.day === RULES.MAX_DAYS) report.climbed *= RULES.LAST_NIGHT_FACTOR;
  report.climbed = Math.min(report.climbed, RULES.SURFACE - s.height);
  s.height += report.climbed;
  s.phase = "RECKONING";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + (thrown ? RECKON.THROW : RECKON.CALM).END;
}

function truthOf(s: GameState): DayTruth {
  return {
    day: s.day,
    levels: stopOrder(s).map((floor) => ({
      floor,
      slept: s.residents[floor - 1],
      ...s.counts[floor - 1],
      winch: s.winches[floor - 1].state,
    })),
    people: s.residents.flat().map((id) => {
      const p = byId(s, id)!;
      return {
        id, ate: p.ateToday, jammed: p.jammedToday, forged: p.forgedToday, shoved: p.shovedToday,
        note: p.note, noteDone: p.noteDone, oath: p.oath, lied: lied(p), point: p.point,
      };
    }),
  };
}

function kill(s: GameState, now: number, p: PlayerState, cause: DeathCause, by?: string): void {
  stopHands(s, p);
  p.alive = false;
  p.life = 0;
  p.riding = false;
  p.peeking = false;
  p.point = null;
  p.path = [];
  p.death = { cause, day: s.day, by };
  // Nobody hears a name in the shaft: who is missing comes out on the lift
  if (cause === "FELL") emit(s, now, { kind: "SCREAM", floor: 0 });
  else emit(s, now, { kind: "DEATH", floor: 0, targetId: p.id });
}

function end(s: GameState, now: number, winner: GameState["winner"], reason: string): void {
  s.phase = "ENDED";
  s.stage = null;
  s.phaseStartedAt = now;
  s.phaseEndsAt = 0;
  s.winner = winner;
  s.winReason = reason;
}

function checkWin(s: GameState, now: number, dayOver: boolean): boolean {
  const living = alive(s);
  const gluttons = living.filter((p) => p.role === "GLUTTON").length;
  const inmates = living.length - gluttons;
  if (inmates === 0) end(s, now, "GLUTTONS", "NOBODY LEFT");
  else if (s.snapped >= RULES.CABLES) end(s, now, "GLUTTONS", "BOTH CABLES SNAPPED");
  else if (gluttons === 0) end(s, now, "INMATES", "EVERY GLUTTON IS GONE");
  else if (dayOver && s.height >= RULES.SURFACE) end(s, now, "INMATES", "THE LIFT MADE IT OUT");
  else if (gluttons >= inmates) end(s, now, "GLUTTONS", "THE GLUTTONS TOOK OVER");
  else if (dayOver && s.day >= RULES.MAX_DAYS) end(s, now, "GLUTTONS", "THE LIFT NEVER MADE IT");
  else return false;
  return true;
}

function endNight(s: GameState, now: number): void {
  if (checkWin(s, now, true)) return;
  for (const p of alive(s)) {
    p.life -= RULES.LIFE_NIGHT;
    if (p.life <= 0) kill(s, now, p, "STARVED");
  }
  if (checkWin(s, now, false)) return;
  startWake(s, now);
}

/* ---------- time ---------- */

/** Winch progress is continuous, so it is settled up to `now` before anything else happens. */
function accrue(s: GameState, now: number): void {
  if (s.phase === "FEED") {
    for (const p of s.players) {
      if (!p.alive || !p.cranking) continue;
      const w = s.winches[p.floor - 1];
      const dt = now - Math.max(s.accruedAt, p.stunUntil);
      if (dt <= 0) continue;
      if (p.cranking === "REPAIR") {
        w.jam -= (Math.min(dt, RULES.REPAIR_WORK_MS) / RULES.REPAIR_WORK_MS) * RULES.JAM_WORK_MS;
        if (w.jam > 1) continue;
        w.jam = 0;
        w.work = RULES.WINCH_WORK_MS;
        w.state = "RAISED";
        p.cranking = null;
        learn(s, p, now, { kind: "WINCH_FIXED" });
        emit(s, now, { kind: "WINCH", floor: p.floor, actorId: p.id });
        continue;
      }
      const work = Math.min(RULES.WINCH_WORK_MS - w.work - w.jam, dt);
      if (work > 0) {
        if (p.cranking === "JAM") {
          const before = w.jam;
          w.jam += work;
          if (before < RULES.JAM_WORK_MS && w.jam >= RULES.JAM_WORK_MS) {
            p.stats.jams += 1;
            p.jamsLeft -= 1;
            p.jammedToday = true;
            learn(s, p, now, { kind: "JAM_DONE" });
            for (const m of alive(s)) if (m.job === "MECHANIC" && m.floor === p.floor) learn(s, m, now, { kind: "WINCH_JAMMED" });
          }
        } else {
          w.work += work;
          p.stats.cranked += work;
          p.crankedToday = true;
        }
      }
      if (winchDone(w)) {
        p.cranking = null;
        if (w.state === "IDLE") {
          w.state = "RAISED"; // Looks fine to everyone until the lift strains
          emit(s, now, { kind: "WINCH", floor: p.floor, actorId: p.id });
        }
      }
    }
    for (const p of s.players) if (p.cranking && p.cranking !== "REPAIR" && winchDone(s.winches[p.floor - 1])) p.cranking = null;
  }
  s.accruedAt = now;
}

function winchEta(s: GameState): number {
  let eta = Infinity;
  if (s.phase !== "FEED") return eta;
  s.winches.forEach((w, i) => {
    const crew = s.players.filter((p) => p.alive && p.cranking && p.floor === i + 1);
    const fixers = crew.filter((p) => p.cranking === "REPAIR").length;
    if (fixers) eta = Math.min(eta, s.accruedAt + Math.ceil((w.jam / RULES.JAM_WORK_MS / fixers) * RULES.REPAIR_WORK_MS) + 1);
    const hands = crew.length - fixers;
    // The moment a jam bites is news to the one who did it
    const jam = crew.some((p) => p.cranking === "JAM") && w.jam < RULES.JAM_WORK_MS;
    if (jam && !winchDone(w)) eta = Math.min(eta, s.accruedAt + Math.ceil(RULES.JAM_WORK_MS - w.jam));
    if (hands && !winchDone(w)) {
      eta = Math.min(eta, s.accruedAt + Math.ceil((RULES.WINCH_WORK_MS - w.work - w.jam) / hands));
    }
  });
  return eta;
}

/** Timestamp of the next thing that happens by itself. Infinity = nothing scheduled. */
export function nextWake(s: GameState): number {
  if (s.phase === "LOBBY" || s.phase === "ENDED") return Infinity;
  let t = s.phaseEndsAt;
  if (s.phase === "FEED") {
    t = Math.min(t, s.slabNextAt, winchEta(s));
    for (const p of s.players) if (p.eating) t = Math.min(t, p.eating.endsAt);
  }
  if (s.phase === "FEED" || s.phase === "LIFT") {
    for (const p of s.players) if (p.alive && p.brain) t = Math.min(t, p.brain.nextAt);
  }
  return t;
}

/** Runs everything that should have happened up to `now`. Returns whether anything did. */
export function advance(s: GameState, now: number): boolean {
  let moved = false;
  for (let guard = 0; guard < 5000; guard++) {
    const t = nextWake(s);
    if (t > now) break;
    moved = true;
    step(s, t);
  }
  accrue(s, Math.max(now, s.accruedAt));
  return moved;
}

function step(s: GameState, t: number): void {
  accrue(s, Math.max(t, s.accruedAt));
  if (t >= s.phaseEndsAt) {
    if (s.phase === "WAKE") startFeed(s, t);
    else if (s.phase === "FEED") {
      finishMeals(s, t);
      if (!checkWin(s, t, false)) startLift(s, t);
    } else if (s.phase === "LIFT") endStage(s, t);
    else if (s.phase === "RECKONING") endNight(s, t);
    return;
  }
  if (s.phase === "FEED") {
    finishMeals(s, t);
    if (s.slabNextAt <= t) slabStep(s, t);
  }
  for (const p of s.players) {
    if (p.alive && p.brain && p.brain.nextAt <= t) {
      p.brain.nextAt = t + 1000;
      botThink(s, p, t);
      p.brain.nextAt = Math.max(p.brain.nextAt, t + 200);
      if (s.phase === "ENDED") return;
    }
  }
}

function finishMeals(s: GameState, t: number): void {
  for (const p of s.players) {
    if (!p.eating || p.eating.endsAt > t) continue;
    const plate = s.plates.find((x) => x.id === p.eating?.plateId);
    p.eating = null;
    if (!plate) continue;
    plate.state = "GONE";
    const seen = witnesses(s, p, t);
    if (plate.fake) {
      plate.fake = false;
      learn(s, p, t, { kind: "FAKE_PLATE" });
      emit(s, t, { kind: "ATE", floor: p.floor, actorId: p.id });
      continue;
    }
    if (plate.rotten) {
      learn(s, p, t, { kind: "ROTTEN_PLATE" });
      emit(s, t, { kind: "VOMIT", floor: p.floor, actorId: p.id });
      p.stunUntil = Math.max(p.stunUntil, t + RULES.STUN_MS);
      continue;
    }
    p.ateToday += 1;
    p.stats.plates += 1;
    p.life = Math.min(RULES.LIFE_MAX, p.life + RULES.LIFE_PER_PLATE);
    emit(s, t, { kind: "ATE", floor: p.floor, actorId: p.id });
    if (p.note === "TWO" && p.ateToday >= 2) payNote(s, p, t);
    for (const w of seen) botWitness(s, w, p, p.ateToday > 1 ? "ATE_EXTRA" : null, p.ateToday > 1 ? 1.1 : -0.25);
  }
}

/** Bots that could see `p` just now: same cell, or looking down from above (`botWitness` sorts out who sees faces). */
function witnesses(s: GameState, p: PlayerState, t: number): PlayerState[] {
  const dark = s.twist === "BLACKOUT";
  return alive(s).filter((w) => {
    if (w === p || !w.brain) return false;
    if (w.floor === p.floor) {
      if (!dark) return true;
      const a = whereIs(w, t);
      const b = whereIs(p, t);
      return Math.hypot(a.x - b.x, a.y - b.y) < 140;
    }
    return !dark && w.peeking && w.floor === p.floor - 1;
  });
}

/* ---------- actions ---------- */

const ABOUT_OTHERS: ReadonlySet<string> = new Set([
  "ATE_EXTRA", "JAMMED", "SHOVED_ME", "LIED", "TRUST", "WEIGHED_HEAVY", "WEIGHED_LIGHT", "OATH_FALSE", "OATH_TRUE",
]);

export function claim(s: GameState, p: PlayerState, now: number, c: Claim): void {
  say(s, p, now, claimText(s, p, c), c);
}

/** Who may open their mouth right now. */
function voiceProblem(s: GameState, p: PlayerState): string | null {
  if (!p.alive || s.phase !== "LIFT") return null;
  if (s.twist === "SILENCE" && s.stage !== "LAST_WORDS") return "NO TALKING";
  return s.stage === "LAST_WORDS" && s.doomed !== p.id ? "LET THEM SPEAK" : null;
}

export function say(s: GameState, p: PlayerState, now: number, text: string, c?: Claim): void {
  const floor = !p.alive && s.phase !== "ENDED" ? -1 : s.phase === "FEED" ? p.floor : 0;
  const repeat = c && s.chat.some(
    (l) => l.day === s.day && l.fromId === p.id && l.claim?.kind === c.kind && l.claim.targetId === c.targetId
  );
  const line: ChatLine = { id: ++s.seq, day: s.day, at: now, fromId: p.id, fromName: p.name, floor, text, claim: c };
  s.chat.push(line);
  if (s.chat.length > 80) s.chat.splice(0, s.chat.length - 80);
  // Saying it again does not make it truer
  if (s.phase === "LIFT" && p.alive && !repeat) {
    for (const b of alive(s)) if (b.brain && b !== p) botHear(s, b, p, line);
  }
}

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RuleError(message);
}

export function applyAction(s: GameState, playerId: string, a: Action, now: number): void {
  const p = byId(s, playerId);
  need(p, "YOU ARE NOT IN THIS ROOM");

  switch (a.type) {
    case "LOOK":
      need(s.phase === "LOBBY", "TOO LATE");
      p.look = -1;
      p.look = freeLook(s, a.look);
      return;
    case "NAME":
      need(s.phase === "LOBBY", "TOO LATE");
      p.name = freeName(s, a.name, p);
      syncBots(s);
      return;
    case "COMMS":
      need(s.phase === "LOBBY" && p.id === s.hostId, "ONLY THE HOST DECIDES");
      s.comms = a.mode === "VOICE" ? "VOICE" : "TEXT";
      return;
    case "FILL_BOTS":
      need(s.phase === "LOBBY" && p.id === s.hostId, "ONLY THE HOST DECIDES");
      s.fillBots = a.on;
      syncBots(s);
      return;
    case "START":
      need(s.phase === "LOBBY" && p.id === s.hostId, "ONLY THE HOST STARTS");
      startMatch(s, now);
      return;
    case "REMATCH":
      need(s.phase === "ENDED" && p.id === s.hostId, "ONLY THE HOST CAN RESTART");
      s.phase = "LOBBY";
      s.day = 0;
      s.height = 0;
      s.phaseStartedAt = now;
      s.stage = null;
      s.snapped = 0;
      s.players = s.players.filter((x) => (x.bot ? s.fillBots : !x.away));
      s.players.forEach((x, i) => {
        Object.assign(x, newPlayer(x.id, x.name, x.session, x.look, x.bot));
        if (x.bot) x.brain = newBrain(s);
        lobbySpot(x, i);
      });
      s.chat = [];
      s.events = [];
      s.reports = [];
      s.history = [];
      s.winner = null;
      syncBots(s);
      return;
    case "SKIP":
      need(canSkip(s), "SOMEBODY IS STILL PLAYING");
      for (let guard = 0; guard < 20000 && (s.phase as string) !== "ENDED"; guard++) advance(s, nextWake(s));
      s.phaseStartedAt = now;
      s.events = [];
      return;
    case "SAY": {
      const text = a.text.replace(/\s+/g, " ").trim().slice(0, 140);
      need(text, "SAY SOMETHING");
      const last = s.chat.filter((l) => l.fromId === p.id).slice(-3);
      need(last.length < 3 || now - last[0].at > 3000, "SLOW DOWN");
      const problem = voiceProblem(s, p);
      need(!problem, problem ?? "");
      say(s, p, now, text);
      return;
    }
    case "ROT": {
      need(!p.alive && s.phase === "FEED", "ONLY THE DEAD CAN DO THAT");
      need(s.rotsLeft > 0, "ONCE A DAY");
      const plate = s.plates.find((x) => x.id === a.plateId);
      need(plate && plate.state === "FULL" && !plate.rotten && !plate.fake, "NOT THAT ONE");
      plate.rotten = true;
      s.rotsLeft -= 1;
      return;
    }
  }

  need(p.alive, "YOU ARE DEAD");

  if (a.type === "MOVE") {
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || p.stunUntil > now || p.brain) return;
    const c = clampWalk(a.x, a.y, s.phase === "LIFT" || s.phase === "RECKONING" || p.riding);
    place(p, c.x, c.y);
    return;
  }

  if (a.type === "READY") {
    const mine = s.phase === "WAKE" || (s.phase === "LIFT" && s.stage === "TALK");
    if (s.phase === "LIFT" && s.stage === "LAST_WORDS" && s.doomed === p.id) {
      s.phaseEndsAt = Math.min(s.phaseEndsAt, now + RULES.READY_GRACE_MS);
      return;
    }
    need(mine, "NOT NOW");
    p.ready = a.on;
    hurryIfReady(s, now);
    return;
  }
  if (a.type === "SWEAR") {
    need(s.phase === "LIFT" && s.stage === "SWEAR", "TOO LATE");
    need(p.saw, "YOU SAW NOTHING");
    const ok = (n: number | null) => n === null || (Number.isInteger(n) && n >= 0 && n <= 30);
    need(ok(a.came) && ok(a.left), "SWEAR A NUMBER");
    p.oath = { floor: p.saw.floor, came: a.came, left: a.left };
    if (alive(s).every((x) => x.oath || !x.saw)) s.phaseEndsAt = Math.min(s.phaseEndsAt, now + 1200);
    return;
  }
  if (a.type === "POINT") {
    need(s.phase === "LIFT" && (s.stage === "POINT" || s.stage === "LAST_WORDS"), "NOT YET");
    if (s.stage === "LAST_WORDS") {
      // Mercy only: nobody swings a finger onto somebody new in the last seconds
      need(a.target === null && p.point === s.doomed && p.id !== s.doomed, "TOO LATE");
      p.point = null;
      emit(s, now, { kind: "MERCY", floor: 0, actorId: p.id, targetId: s.doomed ?? undefined });
      return;
    }
    need(a.target === null || a.target === "NOBODY" || (a.target !== p.id && byId(s, a.target)?.alive), "PICK SOMEONE ELSE");
    p.point = a.target;
    if (alive(s).every((x) => x.point)) {
      s.phaseEndsAt = Math.min(s.phaseEndsAt, now + RULES.POINT_LAST_CALL_MS);
    }
    return;
  }
  if (a.type === "CLAIM") {
    need(s.phase === "LIFT", "NOT NOW");
    need(CLAIM_KINDS.includes(a.kind), "SAY SOMETHING ELSE");
    const aboutOther = ABOUT_OTHERS.has(a.kind);
    need(!aboutOther || (a.targetId !== p.id && byId(s, a.targetId)), "NAME SOMEBODY");
    need(a.kind !== "I_AM" || (a.job && a.job in JOBS && a.job !== "FORGER"), "PICK A JOB");
    const last = s.chat.filter((l) => l.fromId === p.id).slice(-3);
    need(last.length < 3 || now - last[0].at > 3000, "SLOW DOWN");
    const problem = voiceProblem(s, p);
    need(!problem, problem ?? "");
    claim(s, p, now, {
      kind: a.kind,
      ...(aboutOther ? { targetId: a.targetId } : {}),
      ...(a.kind === "I_AM" ? { job: a.job } : {}),
    });
    return;
  }
  if (a.type === "WEIGH" || a.type === "CHECK") {
    need(p.job === (a.type === "WEIGH" ? "WEIGHER" : "CLERK"), "NOT YOUR JOB");
    need(s.phase === "LIFT" && s.stage === "TALK", "NOT NOW");
    need(!p.usedJob, "ONCE A NIGHT");
    const t = byId(s, a.targetId);
    need(t && t !== p && t.alive, "NOBODY THERE");
    if (a.type === "WEIGH") {
      const from = whereIs(p, now);
      const to = whereIs(t, now);
      need(Math.hypot(from.x - to.x, from.y - to.y) <= RULES.WEIGH_REACH, "STAND NEXT TO THEM");
      learn(s, p, now, { kind: plateUnits(t) >= 2 ? "WEIGHED_HEAVY" : "WEIGHED_LIGHT", targetId: t.id });
    } else {
      need(t.oath, "THEY SWORE NOTHING");
      learn(s, p, now, { kind: lied(t) ? "OATH_FALSE" : "OATH_TRUE", targetId: t.id });
    }
    p.usedJob = true;
    return;
  }

  if (a.type === "STOP") {
    stopHands(s, p);
    return;
  }
  if (a.type === "PEEK" && !a.on) {
    p.peeking = false;
    return;
  }

  need(s.phase === "FEED", "NOT NOW");
  need(p.stunUntil <= now, "NOT NOW");
  const here = slabAt(s, p.floor);
  const at = whereIs(p, now);

  switch (a.type) {
    case "EAT": {
      if (p.eating) return;
      need(here, "NO FOOD HERE");
      need(!p.riding && !p.rode, "RIDERS CAN'T EAT");
      need(inHole(at.x, at.y, ROOM.SLAB_REACH + 20), "GET CLOSER");
      const plate =
        s.plates.find((x) => x.id === a.plateId && x.state === "FULL") ?? s.plates.find((x) => x.state === "FULL");
      need(plate, "NO FOOD LEFT");
      p.cranking = null;
      plate.state = "BEING_EATEN";
      p.eating = { plateId: plate.id, endsAt: now + RULES.EAT_MS };
      return;
    }
    case "CRANK": {
      const w = s.winches[p.floor - 1];
      const fix = !a.jam && p.job === "MECHANIC" && winchState(w) === "JAMMED";
      need(!a.jam || p.role === "GLUTTON", "GLUTTONS ONLY");
      need(!a.jam || p.jamsLeft > 0, "NO JAMS LEFT");
      need(!p.riding && atWinch(at.x, at.y), "GET CLOSER");
      need(fix || !winchDone(w), "THE WINCH IS UP");
      stopHands(s, p);
      p.peeking = false;
      p.cranking = a.jam ? "JAM" : fix ? "REPAIR" : "RAISE";
      return;
    }
    case "FORGE": {
      need(p.job === "FORGER", "GLUTTONS ONLY");
      need(!p.forgedToday, "ONCE A DAY");
      need(here && !p.riding && inHole(at.x, at.y, ROOM.SLAB_REACH + 20), "GET CLOSER");
      const bone = s.plates.find((x) => x.state === "GONE");
      need(bone, "NO EMPTY PLATE");
      bone.state = "FULL";
      bone.fake = true;
      p.forgedToday = true;
      learn(s, p, now, { kind: "FORGED" });
      return;
    }
    case "PEEK":
      if (here || p.riding || !atEdge(at.x, at.y)) return;
      p.peeking = true;
      return;
    case "RIDE":
      if (a.on === p.riding) return;
      need(here, p.riding ? "WAIT" : "NO FOOD HERE");
      need(!a.on || !p.rode, "ONE RIDE A DAY");
      need(!a.on || s.slabStop < s.floors - 1, "LAST LEVEL");
      need(a.on ? inHole(at.x, at.y, ROOM.SLAB_REACH + 20) : true, "GET CLOSER");
      stopHands(s, p);
      halt(p, now);
      p.riding = p.rode = a.on;
      p.peeking = false;
      if (a.on) place(p, p.x * 0.45, p.y * 0.45);
      else {
        const c = clampWalk(p.x || 1, p.y, false);
        place(p, c.x, c.y);
      }
      return;
    case "SHOVE": {
      const t = byId(s, a.targetId);
      need(t && t !== p && t.alive && t.floor === p.floor, "NOBODY THERE");
      need(p.shoveReadyAt <= now, "WAIT");
      need((!p.riding && !t.riding) || here, "WAIT");
      // Humans report what they saw; bots' spots are known exactly
      const from = p.brain ? at : near(at, { x: a.x, y: a.y });
      const to = t.brain ? whereIs(t, now) : near(whereIs(t, now), { x: a.tx, y: a.ty });
      need([from.x, from.y, to.x, to.y].every(Number.isFinite), "NOBODY THERE");
      need(Math.hypot(from.x - to.x, from.y - to.y) <= RULES.SHOVE_REACH + 30, "TOO FAR");
      shove(s, p, t, from, to, now);
    }
  }
}

/** The reported spot, unless it is too far from the known one to be honest. */
function near(known: { x: number; y: number }, said: { x: number; y: number }): { x: number; y: number } {
  return Math.hypot(known.x - said.x, known.y - said.y) <= 170 ? said : known;
}

function shove(
  s: GameState, p: PlayerState, t: PlayerState,
  from: { x: number; y: number }, to: { x: number; y: number }, now: number
): void {
  stopHands(s, p);
  stopHands(s, t);
  p.shoveReadyAt = now + RULES.SHOVE_COOLDOWN_MS;
  p.stats.shoves += 1;
  p.shovedToday += 1;
  if (p.note === "PUSH") payNote(s, p, now);
  t.peeking = false;
  t.riding = false;
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const ux = (to.x - from.x) / d;
  const uy = (to.y - from.y) / d;
  let falls = false;
  for (let k = 0.25; k <= 1; k += 0.25) {
    if (inHole(to.x + ux * RULES.SHOVE_KNOCKBACK * k, to.y + uy * RULES.SHOVE_KNOCKBACK * k)) falls = true;
  }
  const land = clampWalk(to.x + ux * RULES.SHOVE_KNOCKBACK, to.y + uy * RULES.SHOVE_KNOCKBACK, false);
  place(t, land.x, land.y);
  t.stunUntil = now + RULES.STUN_MS;
  emit(s, now, { kind: "SHOVE", floor: p.floor, actorId: p.id, targetId: t.id });
  if (t.brain) {
    botWitness(s, t, p, "SHOVED_ME", falls ? 1.8 : 0.9);
    t.brain.nextAt = Math.max(t.brain.nextAt, t.stunUntil + 200);
  }
  for (const w of witnesses(s, p, now)) if (w !== t) botWitness(s, w, p, null, falls ? 1.8 : 0.3);
  if (!falls || slabAt(s, p.floor)) return;

  emit(s, now, { kind: "FALL", floor: t.floor, actorId: p.id, targetId: t.id });
  t.stats.falls += 1;
  const fatal = (): void => {
    p.stats.kills += 1;
    p.shoveReadyAt = now + RULES.SHOVE_KILL_COOLDOWN_MS;
    kill(s, now, t, "FELL", p.id);
    checkWin(s, now, false);
  };
  if (t.floor >= s.floors) {
    if (s.day >= RULES.DEADLY_FROM_DAY) return fatal();
    // Day one: they catch the chain and crawl back out, minus some skin
    t.life = Math.max(1, t.life - RULES.LIFE_FALL);
    t.stunUntil = now + RULES.FALL_STUN_MS;
    return;
  }
  t.floor += 1;
  emit(s, now, { kind: "FALL", floor: t.floor, actorId: p.id, targetId: t.id });
  t.life -= RULES.LIFE_FALL;
  t.stunUntil = now + RULES.FALL_STUN_MS;
  const spot = clampWalk(rand(s) < 0.5 ? -150 : 150, 60 + rand(s) * 80, false);
  place(t, spot.x, spot.y);
  if (t.brain) t.brain.nextAt = t.stunUntil + 200;
  if (t.life <= 0) fatal();
}

/** Send a bot walking; it goes around the hole. */
export function walkTo(p: PlayerState, x: number, y: number, now: number, onLift: boolean): void {
  const from = whereIs(p, now);
  p.path = layPath(from, clampWalk(x, y, onLift), now, onLift);
  p.x = p.path[p.path.length - 1].x;
  p.y = p.path[p.path.length - 1].y;
}

/** Nobody who is really here is alive any more. */
export function canSkip(s: GameState): boolean {
  const here = present(s);
  return s.phase !== "LOBBY" && s.phase !== "ENDED" && here.length > 0 && here.every((p) => !p.alive);
}

export function doing(p: PlayerState, now: number): Doing {
  if (p.stunUntil > now) return "STUNNED";
  if (p.eating) return "EAT";
  if (p.cranking) return "CRANK";
  if (p.riding) return "RIDE";
  return p.peeking ? "PEEK" : "IDLE";
}
