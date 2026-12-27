/**
 * The whole match as one plain-JSON state plus pure-ish functions that mutate it.
 * Runs unchanged in the browser (solo), in Convex (online) and in tests.
 * Time only enters through `now`; randomness only through `state.seed`.
 */
import { botBlame, botBoard, botHear, botThink, botThrown, botWitness, newBrain, prepareBotDay } from "./bots";
import { claimLine } from "./lines";
import { layPath, posAt } from "./walk";
import {
  GLUTTON_JOBS,
  JOBS,
  RECKON,
  ROOM,
  RULES,
  TWISTS,
  TWIST_DAYS,
  atEdge,
  boardingMs,
  cellsFor,
  clampWalk,
  fingersNeeded,
  gluttonCount,
  inHole,
  jobPool,
  rosterFor,
  jobCount,
  levelOf,
  maybeCount,
  picksTonight,
  platesFor,
  rotLimit,
  trickCount,
  type Job,
  type NoteId,
  type TwistId,
} from "./rules";
import {
  CLAIM_KINDS,
  COMMS,
  type Action,
  type ChatLine,
  type ChatSpec,
  type Claim,
  type Comms,
  type DayTruth,
  type DeathCause,
  type Doing,
  type GameState,
  type Intel,
  type LiftStage,
  type Load,
  type PitEvent,
  type PlayerState,
  type StoredEvent,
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
  const line: StoredEvent = { ...e, id: ++s.seq, at: now };
  if (e.floor > 0) {
    const looking = s.twist === "BLACKOUT" ? [] : alive(s).filter((p) => p.peeking && p.floor === e.floor - 1);
    line.seenBy = [...alive(s).filter((p) => p.floor === e.floor), ...looking.filter((p) => p.job === "LOOKOUT")].map((p) => p.id);
    line.shadowTo = looking.filter((p) => p.job !== "LOOKOUT").map((p) => p.id);
  }
  s.events.push(line);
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
}

/* ---------- lobby ---------- */

function newPlayer(id: string, name: string, session: string, look: number, bot: boolean): PlayerState {
  return {
    id, name, session, bot,
    away: false,
    look: Math.max(0, Math.min(RULES.LOOKS - 1, Math.floor(look) || 0)),
    role: "INMATE", job: "NONE", cover: null,
    alive: true,
    life: RULES.LIFE_START,
    floor: 0,
    x: 0, y: 150,
    path: [],
    eating: null, peeking: false, riding: false, rode: false,
    stunUntil: 0, shoveReadyAt: 0, hangUntil: 0,
    ateToday: 0, forgedToday: false, plantedToday: null, didToday: false, picked: null, stone: false, shovedToday: 0,
    saw: null, oath: null,
    note: null, noteDone: false,
    usedJob: false,
    intel: [],
    ready: false,
    point: null,
    death: null,
    stats: { plates: 0, shoves: 0, falls: 0, kills: 0 },
    brain: null,
  };
}

/** The wanted look, or the next one no human wears yet. */
function freeLook(s: GameState, want: number): number {
  const taken = new Set(s.players.filter((p) => !p.bot).map((p) => p.look));
  const first = Math.max(0, Math.min(RULES.LOOKS - 1, Math.floor(want) || 0));
  for (let i = 0; i < RULES.LOOKS; i++) if (!taken.has((first + i) % RULES.LOOKS)) return (first + i) % RULES.LOOKS;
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
  code: string; name: string; session: string; look: number; fillBots: boolean; seed: number; now: number; comms?: Comms;
}): GameState {
  const name = cleanName(opts.name) || NICKNAMES[(opts.seed >>> 0) % NICKNAMES.length];
  const host = newPlayer("p1", name, opts.session, opts.look, false);
  lobbySpot(host, 0);
  const s: GameState = {
    code: opts.code,
    hostId: "p1",
    comms: opts.comms ?? "TEXT",
    phase: "LOBBY",
    clock: opts.now,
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
    deck: { sure: [], maybe: [], hidden: 0 },
    greasedFloor: 0,
    snapped: 0,
    plates: [],
    platesToday: 0,
    rotsLeft: 0,
    slabStop: 0,
    slabHere: false,
    slabNextAt: 0,
    residents: [],
    counts: [],
    doomed: null,
    reports: [],
    history: [],
    chat: [],
    events: [],
    winner: null,
    baitWon: null,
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
    const look = shuffle(s, Array.from({ length: RULES.LOOKS }, (_, i) => i).filter((i) => !usedLooks.has(i)))[0] ?? 0;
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
  s.baitWon = null;
  s.winReason = "";
  startWake(s, now);
}

function dealRoles(s: GameState): void {
  const order = shuffle(s, s.players);
  const gluttons = order.slice(0, s.gluttonsDealt);
  const inmates = order.slice(s.gluttonsDealt);
  const n = s.players.length;
  const tricks = shuffle(s, rosterFor(n).gluttonJobs).slice(0, trickCount(n));
  const jobs = shuffle(s, jobPool(n));
  // A cook without a forger would have nothing to look for until somebody dies
  const inPlay = jobs.filter((j) => j !== "COOK" || tricks.includes("FORGER")).slice(0, jobCount(n));
  const covers = jobs.filter((j) => !inPlay.includes(j)).slice(0, gluttons.length);
  inPlay.forEach((job, i) => (inmates[i].job = job));
  const bait = n >= RULES.BAIT_FROM && rand(s) < RULES.BAIT_CHANCE;
  if (bait) inmates[inPlay.length].job = "BAIT";
  gluttons.forEach((p, i) => {
    p.role = "GLUTTON";
    p.job = tricks[i] ?? "NONE";
    p.cover = covers[i] ?? null;
  });
  dealDeck(s, inPlay, tricks, covers, bait);
}

/** What everybody is told about the jobs: a few for certain, more that may be lies, and one not at all. */
function dealDeck(s: GameState, inPlay: Job[], tricks: Job[], covers: Job[], bait: boolean): void {
  const n = s.players.length;
  // With a single job among the inmates, naming it would turn every cover into a confession
  const sure = [...(inPlay.length > 1 ? [inPlay[0]] : []), tricks[0]];
  const real = shuffle(s, [...inPlay, ...tricks, ...(bait ? ["BAIT" as const] : [])].filter((j) => !sure.includes(j)));
  const hidden = n >= RULES.HIDDEN_FROM ? real.splice(0, 1) : [];
  const dealt = [...sure, ...real, ...hidden, ...covers];
  const lies = shuffle(
    s,
    [...jobPool(n), ...rosterFor(n).gluttonJobs, ...(n >= RULES.BAIT_FROM ? ["BAIT" as const] : [])].filter((j) => !dealt.includes(j))
  );
  const shown = [...real, ...covers];
  s.deck = { sure, maybe: shuffle(s, [...shown, ...lies.slice(0, maybeCount(n) - shown.length)]), hidden: hidden.length };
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
  const slept = s.residents;
  s.day += 1;
  s.phase = "WAKE";
  s.stage = null;
  s.doomed = null;
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + (s.day === 1 ? RULES.WAKE_FIRST_MS : RULES.WAKE_MS);
  s.floors = cellsFor(living.length);
  s.twist = pickTwist(s);

  const order = shuffle(s, living);
  const cellOf = (i: number) => levelOf(i, order.length, s.floors) - 1;
  const firstBottom = order.findIndex((_, i) => cellOf(i) === s.floors - 1);
  // Nobody wakes at the bottom twice in a row if it can be helped
  for (let i = firstBottom; i < order.length; i++) {
    if (!wasBottom.has(order[i].id)) continue;
    const j = order.findIndex((p, k) => k < firstBottom && !wasBottom.has(p.id));
    if (j >= 0) [order[i], order[j]] = [order[j], order[i]];
  }
  moveIn(s, order, cellOf);
  s.residents = Array.from({ length: s.floors }, () => []);
  order.forEach((p, i) => {
    const floor = cellOf(i) + 1;
    const seat = s.residents[floor - 1].length;
    s.residents[floor - 1].push(p.id);
    p.floor = floor;
    p.ateToday = 0;
    p.forgedToday = p.usedJob = p.ready = p.noteDone = false;
    p.shovedToday = 0;
    p.plantedToday = p.picked = null;
    p.didToday = false;
    if (p.stone) {
      // Too late to say so last night
      learn(s, p, now, { kind: "STONE" });
      botBlame(s, p, slept.find((cell) => cell.includes(p.id)) ?? [], 1.6);
    }
    p.stone = false;
    p.saw = p.oath = p.note = p.point = null;
    p.riding = p.rode = p.peeking = false;
    p.eating = null;
    p.stunUntil = 0;
    p.shoveReadyAt = 0;
    place(p, [-165, 165, 0][seat] ?? 0, [130, 130, 175][seat] ?? 175);
  });
  s.counts = Array.from({ length: s.floors }, () => ({ came: 0, left: 0 }));
  s.platesToday = platesFor(living.length, s.twist);
  s.rotsLeft = living.length < s.players.length ? rotLimit(living.length) : 0;
  s.plates = Array.from({ length: s.platesToday }, (_, i) => ({
    id: i, dish: Math.floor(rand(s) * 8), state: "FULL" as const,
  }));
  if (s.day >= RULES.NOTES_FROM_DAY) {
    const reader = shuffle(s, living.filter((p) => p.role === "INMATE" && p.job !== "BAIT"))[0];
    if (reader) reader.note = shuffle(s, ["TWO", "TWO", "LIE", "PUSH"] as NoteId[])[0];
  }
  s.slabStop = 0;
  s.slabHere = false;
  s.greasedFloor = 0;
  for (const p of living) if (p.brain) prepareBotDay(s, p);
}

/** Last night's picks. The key goes first, so the fixer has the last word. */
function moveIn(s: GameState, order: PlayerState[], cellOf: (i: number) => number): void {
  const swap = (id: string, cell: number, stays: string[]): void => {
    const from = order.findIndex((p) => p.id === id);
    if (from < 0 || cellOf(from) === cell) return;
    const beds = shuffle(s, order.map((_, i) => i).filter((i) => cellOf(i) === cell));
    const to = beds.find((i) => !stays.includes(order[i].id)) ?? beds[0];
    if (to !== undefined) [order[from], order[to]] = [order[to], order[from]];
  };
  const picks = (job: Job) => order.filter((p) => p.job === job && p.picked);
  for (const p of picks("KEYHOLDER")) swap(p.picked!, cellOf(order.indexOf(p)), [p.id]);
  // Somebody has to come up for it: not the two the key just put together, if there is a third
  const pair = picks("KEYHOLDER").flatMap((p) => [p.id, p.picked!]);
  for (const p of picks("FIXER")) swap(p.picked!, s.floors - 1, pair);
}

function startFeed(s: GameState, now: number): void {
  s.phase = "FEED";
  for (const p of s.players) p.ready = false;
  s.phaseStartedAt = now;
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
      if (p.hangUntil) climbOut(s, p, now);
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

function startLift(s: GameState, now: number): void {
  const living = alive(s);
  living.forEach((p, i) => {
    stopHands(s, p);
    p.hangUntil = 0;
    p.riding = p.peeking = p.ready = p.usedJob = false;
    p.stunUntil = 0;
    p.point = null;
    p.oath = null;
    p.floor = 0;
    const spot = ringSpot(i, living.length, 175, 110);
    place(p, spot.x, spot.y);
  });
  s.reports.push({
    day: s.day,
    twist: s.twist,
    plates: s.platesToday,
    load: loadOf(living),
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
  if (stage === "SWEAR") return boardingMs(s.day) + (watched ? RULES.SWEAR_MS : 7000);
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
  const [least, spread] = stage === "TALK" ? [3500, 14000] : [stage === "SWEAR" ? boardingMs(s.day) + 900 : 900, 3500];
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

/** 10 kg per plate, a stone weighs as much; every glutton plate counts double. */
export function plateUnits(p: PlayerState): number {
  return p.ateToday * (p.role === "GLUTTON" ? RULES.GLUTTON_WEIGHT : 1) + (p.stone ? 1 : 0);
}

/** The lift holds every rider plus one plate each. Not a gram more. */
export function weigh(on: PlayerState[]): { loadKg: number; limitKg: number } {
  return {
    loadKg: on.reduce((sum, p) => sum + RULES.KG_BODY + kgEaten(p), 0),
    limitKg: on.length * (RULES.KG_BODY + RULES.KG_PLATE),
  };
}

/** What everyone gets to hear about it. */
export function loadOf(on: PlayerState[]): Load {
  const { loadKg, limitKg } = weigh(on);
  if (loadKg <= limitKg) return "HOLDS";
  return loadKg - limitKg >= RULES.KG_CRUSHING ? "CRUSHING" : "HEAVY";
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
  const heavy = report.load !== "HOLDS";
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
      report.hooked = thrown.job === "BAIT" && thrown.ateToday >= RULES.BAIT_PLATES && s.day >= RULES.BAIT_FROM_DAY;
      if (report.hooked) s.baitWon = thrown.id;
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
    ...weigh(alive(s)),
    levels: stopOrder(s).map((floor) => ({
      floor,
      slept: s.residents[floor - 1],
      ...s.counts[floor - 1],
    })),
    people: s.residents.flat().map((id) => {
      const p = byId(s, id)!;
      return {
        id, ate: p.ateToday, forged: p.forgedToday, stone: p.stone, planted: p.plantedToday, shoved: p.shovedToday,
        greased: p.job === "GREASER" && p.didToday, picked: p.picked,
        slipped: p.intel.some((i) => i.kind === "SLIPPED" && i.day === s.day),
        note: p.note, noteDone: p.noteDone, oath: p.oath, lied: lied(p), point: p.point,
      };
    }),
  };
}

function kill(s: GameState, now: number, p: PlayerState, cause: DeathCause, by?: string): void {
  stopHands(s, p);
  p.hangUntil = 0;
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
  if (s.baitWon) end(s, now, "BAIT", "YOU THREW THE BAIT");
  else if (inmates === 0) end(s, now, "GLUTTONS", "NOBODY LEFT");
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

/** Timestamp of the next thing that happens by itself. Infinity = nothing scheduled. */
export function nextWake(s: GameState): number {
  if (s.phase === "LOBBY" || s.phase === "ENDED") return Infinity;
  let t = s.phaseEndsAt;
  if (s.phase === "FEED") {
    t = Math.min(t, s.slabNextAt);
    for (const p of s.players) {
      if (p.eating) t = Math.min(t, p.eating.endsAt);
      if (p.hangUntil) t = Math.min(t, p.hangUntil);
    }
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
    s.clock = t;
    step(s, t);
  }
  s.clock = Math.max(s.clock, now);
  return moved;
}

function step(s: GameState, t: number): void {
  if (t >= s.phaseEndsAt) {
    if (s.phase === "WAKE") startFeed(s, t);
    else if (s.phase === "FEED") {
      finishMeals(s, t);
      // The last level sees the slab off too, or nobody could ever swear what was left there
      if (s.slabHere) slabStep(s, t);
      if (!checkWin(s, t, false)) startLift(s, t);
    } else if (s.phase === "LIFT") endStage(s, t);
    else if (s.phase === "RECKONING") endNight(s, t);
    return;
  }
  if (s.phase === "FEED") {
    finishMeals(s, t);
    for (const p of alive(s)) if (p.hangUntil && p.hangUntil <= t) climbOut(s, p, t);
    if (s.slabNextAt <= t) slabStep(s, t);
  }
  for (const p of s.players) {
    if (p.alive && p.brain && p.brain.nextAt <= t) {
      p.brain.nextAt = t + 1000;
      try {
        botThink(s, p, t);
      } catch (e) {
        // A bot that breaks a rule loses its turn, not everybody's match
        if (!(e instanceof RuleError)) throw e;
      }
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
  "ATE_EXTRA", "SHOVED_ME", "LIED", "TRUST", "WEIGHED_HEAVY", "WEIGHED_LIGHT", "COUNTED_TWO", "COUNTED_ONE",
]);

export function claim(s: GameState, p: PlayerState, now: number, c: Claim): void {
  const line = claimLine(s, p, c);
  say(s, p, now, line.text, c, line.spec);
}

/** Who may open their mouth right now. */
function voiceProblem(s: GameState, p: PlayerState): string | null {
  if (!p.alive || s.phase !== "LIFT") return null;
  if (s.twist === "SILENCE" && s.stage !== "LAST_WORDS") return "NO TALKING";
  return s.stage === "LAST_WORDS" && s.doomed !== p.id ? "LET THEM SPEAK" : null;
}

export function say(s: GameState, p: PlayerState, now: number, text: string, c?: Claim, spec?: ChatSpec): void {
  const floor = !p.alive && s.phase !== "ENDED" ? -1 : s.phase === "FEED" ? p.floor : 0;
  const repeat = c && s.chat.some(
    (l) => l.day === s.day && l.fromId === p.id && l.claim?.kind === c.kind && l.claim.targetId === c.targetId
  );
  const line: ChatLine = {
    id: ++s.seq, day: s.day, at: now, fromId: p.id, fromName: p.name, floor, text, claim: c,
    ...(spec ? { spec } : {}),
  };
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
      s.comms = COMMS.includes(a.mode) ? a.mode : "TEXT";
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
      // One-tap lines have a limit of their own, or they would eat what somebody typed
      const last = s.chat.filter((l) => l.fromId === p.id && !l.claim).slice(-3);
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
    need(a.kind !== "I_AM" || (a.job && a.job in JOBS && !GLUTTON_JOBS.includes(a.job)), "PICK A JOB");
    const last = s.chat.filter((l) => l.fromId === p.id && l.claim).slice(-3);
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
    need(a.type === "WEIGH" ? p.job === "WEIGHER" : picksTonight(p.job, s.day), "NOT YOUR JOB");
    need(s.phase === "LIFT" && s.stage === "TALK", "NOT NOW");
    need(!p.usedJob, "ONCE A NIGHT");
    const t = byId(s, a.targetId);
    need(t && t !== p && t.alive, "NOBODY THERE");
    if (a.type === "WEIGH") {
      const from = whereIs(p, now);
      const to = whereIs(t, now);
      need(Math.hypot(from.x - to.x, from.y - to.y) <= RULES.WEIGH_REACH, "STAND NEXT TO THEM");
      learn(s, p, now, { kind: plateUnits(t) >= 2 ? "WEIGHED_HEAVY" : "WEIGHED_LIGHT", targetId: t.id });
    } else if (p.job === "CLERK") learn(s, p, now, { kind: "COUNTED", targetId: t.id, n: t.ateToday });
    else {
      p.picked = t.id;
      learn(s, p, now, { kind: "PICKED", targetId: t.id });
    }
    p.usedJob = true;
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
      const full = s.plates.filter((x) => x.state === "FULL");
      // Somebody was faster: the next one will do, but a cook does not reach for one they know is bad
      const plate =
        full.find((x) => x.id === a.plateId) ?? full.find((x) => p.job !== "COOK" || (!x.fake && !x.rotten)) ?? full[0];
      need(plate, "NO FOOD LEFT");
      plate.state = "BEING_EATEN";
      p.eating = { plateId: plate.id, endsAt: now + RULES.EAT_MS };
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
    case "PULL": {
      const t = byId(s, a.targetId);
      need(t && t !== p && t.alive && t.floor === p.floor && t.hangUntil > now, "NOBODY THERE");
      const to = whereIs(t, now);
      need(Math.hypot(at.x - to.x, at.y - to.y) <= RULES.HAND_REACH, "GET CLOSER");
      climbOut(s, t, now, p);
      for (const w of [t, ...witnesses(s, p, now)]) if (w.brain) botWitness(s, w, p, null, w === t ? -1.2 : -0.5);
      return;
    }
    case "STONE": {
      need(p.job === "SMUGGLER", "GLUTTONS ONLY");
      need(!p.plantedToday, "ONCE A DAY");
      const t = byId(s, a.targetId);
      need(t && t !== p && t.alive && t.floor === p.floor, "NOBODY THERE");
      const to = whereIs(t, now);
      need(Math.hypot(at.x - to.x, at.y - to.y) <= RULES.HAND_REACH, "GET CLOSER");
      t.stone = true;
      p.plantedToday = t.id;
      learn(s, p, now, { kind: "PLANTED", targetId: t.id });
      return;
    }
    case "PEEK":
      if (here || p.riding || !atEdge(at.x, at.y)) return;
      // Gluttons know their own
      if (s.greasedFloor === p.floor && p.role !== "GLUTTON") return slip(s, p, now);
      p.peeking = true;
      return;
    case "GREASE":
      need(p.job === "GREASER", "GLUTTONS ONLY");
      need(!p.didToday, "ONCE A DAY");
      need(p.floor < s.floors, "LAST LEVEL");
      need(!here, "NOT NOW");
      need(atEdge(at.x, at.y), "GET CLOSER");
      p.didToday = true;
      s.greasedFloor = p.floor;
      learn(s, p, now, { kind: "GREASED" });
      return;
    case "CLIMB": {
      need(p.job === "CLIMBER", "NOT YOUR JOB");
      need(!p.didToday, "ONCE A DAY");
      need(p.floor > 1, "NOT NOW");
      need(!here && !p.riding && !slabAt(s, p.floor - 1), "WAIT");
      p.didToday = true;
      p.peeking = false;
      emit(s, now, { kind: "CLIMB", floor: p.floor, actorId: p.id });
      p.floor -= 1;
      place(p, at.x < 0 ? -165 : 165, 40);
      emit(s, now, { kind: "CLIMB", floor: p.floor, actorId: p.id });
      return;
    }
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

/** Back over the edge, by themselves or with help. */
function climbOut(s: GameState, p: PlayerState, now: number, by?: PlayerState): void {
  p.hangUntil = 0;
  p.stunUntil = by ? now + 400 : now;
  const spot = clampWalk(p.x * 1.35, p.y * 1.35, false);
  place(p, spot.x, spot.y);
  emit(s, now, { kind: "PULL", floor: p.floor, actorId: by?.id, targetId: p.id });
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
  // Whoever hangs there already has nothing left to hold on to
  let falls = t.hangUntil > now;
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
  if (!falls || slabAt(s, p.floor) || caught(s, t, now, p)) return;

  if (t.floor >= s.floors && !t.hangUntil) {
    t.hangUntil = t.stunUntil = now + RULES.HANG_MS;
    p.shoveReadyAt = now + RULES.HANG_SHOVE_MS;
    if (t.brain) t.brain.nextAt = t.hangUntil + 200;
    // Whoever stands there has to choose a side now
    for (const w of alive(s)) if (w.brain && w !== t && w.floor === t.floor) w.brain.nextAt = Math.min(w.brain.nextAt, now + 500 + rand(s) * 900);
    emit(s, now, { kind: "HANG", floor: t.floor, actorId: p.id, targetId: t.id });
    return;
  }
  drop(s, t, now, p);
}

/** The CATCHER grabs whoever is about to go over in their cell, once a day. */
function caught(s: GameState, t: PlayerState, now: number, by?: PlayerState): boolean {
  if (t.hangUntil) return false;
  const c = alive(s).find(
    (q) => q.job === "CATCHER" && !q.didToday && q !== t && q !== by && q.floor === t.floor && !q.riding && !q.hangUntil && q.stunUntil <= now
  );
  if (!c) return false;
  c.didToday = true;
  learn(s, c, now, { kind: "CAUGHT", targetId: t.id });
  emit(s, now, { kind: "PULL", floor: t.floor, actorId: c.id, targetId: t.id });
  for (const w of [t, ...witnesses(s, c, now)]) if (w.brain) botWitness(s, w, c, null, w === t ? -1.2 : -0.5);
  return true;
}

/** Looked over an edge somebody had greased. Nobody pushed, and that is all anyone saw. */
function slip(s: GameState, t: PlayerState, now: number): void {
  s.greasedFloor = 0;
  learn(s, t, now, { kind: "SLIPPED" });
  botBlame(s, t, alive(s).filter((q) => q.floor === t.floor).map((q) => q.id), 0.6);
  if (caught(s, t, now)) return;
  drop(s, t, now);
}

/** Down one level, or down for good. `by` is whoever pushed; nobody did if they slipped. */
function drop(s: GameState, t: PlayerState, now: number, by?: PlayerState): void {
  t.hangUntil = 0;
  t.peeking = false;
  stopHands(s, t);
  emit(s, now, { kind: "FALL", floor: t.floor, actorId: by?.id, targetId: t.id });
  t.stats.falls += 1;
  const fatal = (): void => {
    if (by) {
      by.stats.kills += 1;
      by.shoveReadyAt = now + RULES.SHOVE_KILL_COOLDOWN_MS;
    }
    kill(s, now, t, "FELL", by?.id);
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
  emit(s, now, { kind: "FALL", floor: t.floor, actorId: by?.id, targetId: t.id });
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
  if (p.hangUntil > now) return "HANG";
  if (p.stunUntil > now) return "STUNNED";
  if (p.eating) return "EAT";
  if (p.riding) return "RIDE";
  return p.peeking ? "PEEK" : "IDLE";
}
