/**
 * The whole match as one plain-JSON state plus pure-ish functions that mutate it.
 * Runs unchanged in the browser (solo), in Convex (online) and in tests.
 * Time only enters through `now`; randomness only through `state.seed`.
 */
import { botThink, botHear, botWitness, botReadLedger, newBrain, prepareBotDay } from "./bots";
import { layPath, posAt } from "./walk";
import {
  ROOM,
  RULES,
  TWISTS,
  atEdge,
  atWinch,
  cellsFor,
  clampWalk,
  fingersNeeded,
  gluttonCount,
  inHole,
  type TwistId,
} from "./rules";
import type {
  Action,
  ChatLine,
  ClaimKind,
  DeathCause,
  Doing,
  GameState,
  NightReport,
  PitEvent,
  PitView,
  PlayerState,
  PlayerView,
  WinchState,
} from "./types";

export const BOT_NAMES = [
  "KOWALSKI", "VARGAS", "DMITRI", "HARKER", "SATO", "MORROW",
  "CORTES", "NILES", "BRENNER", "OKAFOR", "RUIZ",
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

function stopHands(s: GameState, p: PlayerState): void {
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
    id, name, session, bot, look,
    role: "INMATE",
    alive: true,
    life: RULES.LIFE_START,
    floor: 0,
    x: 0, y: 150,
    path: [],
    eating: null, cranking: null, peeking: false, riding: false,
    stunUntil: 0, shoveReadyAt: 0,
    ateToday: 0,
    point: null,
    death: null,
    stats: { plates: 0, cranked: 0, jams: 0, shoves: 0, falls: 0 },
    brain: null,
  };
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
  const name = cleanName(opts.name);
  if (!name) throw new RuleError("ENTER A NAME FIRST");
  const host = newPlayer("p1", name, opts.session, opts.look, false);
  lobbySpot(host, 0);
  const s: GameState = {
    code: opts.code,
    hostId: "p1",
    phase: "LOBBY",
    phaseStartedAt: opts.now,
    phaseEndsAt: 0,
    day: 0,
    height: 0,
    floors: 0,
    twist: "NONE",
    fillBots: opts.fillBots,
    players: [host],
    plates: [],
    slabStop: 0,
    slabHere: false,
    slabNextAt: 0,
    winches: [],
    residents: [],
    taken: [],
    accruedAt: opts.now,
    reports: [],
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

export function joinGame(s: GameState, opts: { name: string; session: string; look: number }): PlayerState {
  const back = s.players.find((p) => p.session && p.session === opts.session);
  if (back) return back;
  if (s.phase !== "LOBBY") throw new RuleError("THE SLAB ALREADY DROPPED. WAIT FOR THE NEXT MATCH");
  let name = cleanName(opts.name);
  if (!name) throw new RuleError("ENTER A NAME FIRST");
  if (s.players.filter((p) => !p.bot).length >= RULES.MAX_PLAYERS) throw new RuleError("THIS PIT IS FULL");
  for (let n = 2; s.players.some((p) => !p.bot && p.name === name); n++) {
    name = `${name.replace(/ \d+$/, "").slice(0, 11)} ${n}`;
  }
  // A bot with the newcomer's name gives it up
  s.players = s.players.filter((p) => !(p.bot && p.name === name));
  const p = newPlayer(`p${++s.seq}`, name, opts.session, opts.look, false);
  s.players.push(p);
  syncBots(s);
  lobbySpot(p, s.players.indexOf(p));
  return p;
}

/** Leaving the lobby frees the seat; leaving a match hands the body to a bot. */
export function leaveGame(s: GameState, playerId: string, now: number): void {
  const p = byId(s, playerId);
  if (!p) return;
  if (s.phase === "LOBBY" || s.phase === "ENDED") {
    s.players = s.players.filter((x) => x !== p);
    if (s.phase === "LOBBY" && s.players.some((x) => !x.bot)) syncBots(s);
  } else {
    halt(p, now);
    p.bot = true;
    p.session = "";
    p.brain = newBrain(s);
    prepareBotDay(s, p);
    p.brain.nextAt = now + 800;
  }
  if (s.hostId === p.id) s.hostId = s.players.find((x) => !x.bot)?.id ?? s.hostId;
}

/* ---------- phases ---------- */

function startMatch(s: GameState, now: number): void {
  if (s.players.length < RULES.MIN_PLAYERS) {
    throw new RuleError(`THE PIT NEEDS ${RULES.MIN_PLAYERS} INMATES`);
  }
  for (const p of s.players) {
    Object.assign(p, newPlayer(p.id, p.name, p.session, p.look, p.bot));
    if (p.bot) p.brain = newBrain(s);
  }
  for (const p of shuffle(s, s.players).slice(0, gluttonCount(s.players.length))) p.role = "GLUTTON";
  s.day = 0;
  s.height = 0;
  s.reports = [];
  s.chat = [];
  s.events = [];
  s.winner = null;
  s.winReason = "";
  startWake(s, now);
}

function pickTwist(s: GameState): TwistId {
  if (s.day === 1) return "NONE";
  const used = new Set(s.reports.map((r) => (r as NightReport & { twist?: TwistId }).twist));
  const pool = (Object.keys(TWISTS) as TwistId[]).filter((t) => t !== "NONE" && !used.has(t));
  return shuffle(s, pool)[0] ?? "NONE";
}

function startWake(s: GameState, now: number): void {
  const living = alive(s);
  const wasBottom = new Set(s.day > 0 ? (s.residents[s.floors - 1] ?? []) : []);
  s.day += 1;
  s.phase = "WAKE";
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
    p.point = null;
    p.riding = false;
    p.peeking = false;
    p.eating = null;
    p.cranking = null;
    p.stunUntil = 0;
    p.shoveReadyAt = 0;
    place(p, [-165, 165, 0][seat] ?? 0, [130, 130, 175][seat] ?? 175);
  });
  s.winches = Array.from({ length: s.floors }, () => ({ work: 0, jam: 0, state: "IDLE" as WinchState }));
  s.taken = Array.from({ length: s.floors }, () => 0);
  const count =
    s.twist === "LEAN" ? Math.max(1, living.length - 1)
    : s.twist === "FEAST" ? living.length + RULES.SPARE_PLATES + 4
    : living.length + RULES.SPARE_PLATES;
  s.plates = Array.from({ length: count }, (_, i) => ({
    id: i, dish: Math.floor(rand(s) * 8), state: "FULL" as const,
  }));
  s.slabStop = 0;
  s.slabHere = false;
  for (const p of living) if (p.bot) prepareBotDay(s, p);
}

function startFeed(s: GameState, now: number): void {
  s.phase = "FEED";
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
  if (!s.slabHere) {
    s.slabHere = true;
    const floor = order[s.slabStop];
    s.slabNextAt = now + RULES.SLAB_STOP_MS;
    for (const p of alive(s)) {
      if (p.riding) p.floor = floor;
      // The hole is covered now, there is nothing to look down into
      if (p.floor === floor) p.peeking = false;
    }
    emit(s, now, { kind: "SLAB_ARRIVE", floor });
    return;
  }
  const floor = order[s.slabStop];
  for (const p of alive(s)) if (p.floor === floor && p.eating) stopHands(s, p);
  emit(s, now, { kind: "SLAB_LEAVE", floor });
  s.slabHere = false;
  s.slabStop += 1;
  s.slabNextAt = now + RULES.SLAB_TRAVEL_MS;
}

function startLift(s: GameState, now: number): void {
  s.winches.forEach((w) => (w.state = winchState(w)));
  const living = alive(s);
  living.forEach((p, i) => {
    stopHands(s, p);
    p.riding = false;
    p.peeking = false;
    p.stunUntil = 0;
    p.point = null;
    p.floor = 0;
    const spot = ringSpot(i, living.length, 175, 110);
    place(p, spot.x, spot.y);
  });
  const report: NightReport & { twist: TwistId } = {
    day: s.day,
    twist: s.twist,
    ledger: s.residents.map((residents, i) => ({
      floor: i + 1,
      residents,
      platesTaken: s.taken[i],
      winch: s.winches[i].state,
    })),
    ...weigh(s, living),
    climbed: 0,
    outcome: "PENDING",
  };
  if (s.twist === "TRUTH_SCALE") {
    const top = [...living].sort((a, b) => b.ateToday - a.ateToday)[0];
    if (top && top.ateToday > 1) report.heaviestId = top.id;
  }
  s.reports.push(report);
  s.phase = "LIFT";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + RULES.LIFT_MS;
  s.slabHere = false;
  for (const p of living) {
    if (!p.brain) continue;
    botReadLedger(s, p, report);
    p.brain.spoke = 0;
    p.brain.nextAt = now + 2500 + rand(s) * 9000;
  }
}

function kgEaten(p: PlayerState): number {
  return p.ateToday * RULES.KG_PLATE * (p.role === "GLUTTON" ? RULES.GLUTTON_WEIGHT : 1);
}

export function weigh(s: GameState, on: PlayerState[]): { loadKg: number; limitKg: number } {
  const loadKg = on.reduce((sum, p) => sum + RULES.KG_BODY + kgEaten(p), 0);
  const winch = s.winches.reduce(
    (sum, w) => sum + (w.state === "JAMMED" ? RULES.KG_WINCH_JAM : w.state === "IDLE" ? RULES.KG_WINCH_IDLE : 0),
    0
  );
  return { loadKg, limitKg: on.length * (RULES.KG_BODY + RULES.KG_PLATE) + RULES.KG_GRACE - winch };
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

function startReckoning(s: GameState, now: number): void {
  const report = s.reports[s.reports.length - 1];
  const heavy = report.loadKg > report.limitKg;
  const thrown = byId(s, verdict(s));
  if (thrown) {
    report.thrownId = thrown.id;
    report.thrownRole = thrown.role;
    kill(s, now, thrown, "THROWN");
    emit(s, now, { kind: "THROWN", floor: 0, targetId: thrown.id });
    for (const p of alive(s)) {
      if (!p.brain) continue;
      // Everyone who defended a glutton, or pushed an innocent, is remembered
      for (const q of alive(s)) {
        if (q === p) continue;
        const pushed = q.point === thrown.id;
        const delta = thrown.role === "GLUTTON" ? (pushed ? -14 : 8) : pushed ? 8 : -4;
        p.brain.suspicion[q.id] = Math.max(0, (p.brain.suspicion[q.id] ?? 0) + delta);
      }
    }
  }
  if (!heavy) {
    report.outcome = "CLEAN";
    report.climbed = RULES.CLIMB_CLEAN;
  } else if (thrown) {
    report.outcome = "LIGHTENED";
    report.climbed = RULES.CLIMB_LIGHTENED;
  } else {
    report.outcome = "STALLED";
    for (const p of alive(s)) p.life = Math.max(1, p.life - RULES.LIFE_STALL);
  }
  s.height = Math.min(RULES.SURFACE, s.height + report.climbed);
  s.phase = "RECKONING";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + RULES.RECKONING_MS;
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
  for (const q of s.players) if (q.point === p.id) q.point = null;
  emit(s, now, { kind: "DEATH", floor: 0, targetId: p.id });
}

function end(s: GameState, now: number, winner: GameState["winner"], reason: string): void {
  s.phase = "ENDED";
  s.phaseStartedAt = now;
  s.phaseEndsAt = 0;
  s.winner = winner;
  s.winReason = reason;
}

function checkWin(s: GameState, now: number, dayOver: boolean): boolean {
  const living = alive(s);
  const gluttons = living.filter((p) => p.role === "GLUTTON").length;
  const inmates = living.length - gluttons;
  if (inmates === 0) end(s, now, "GLUTTONS", "NOBODY WAS LEFT TO RIDE THE LIFT");
  else if (gluttons === 0) end(s, now, "INMATES", "THE LAST GLUTTON IS GONE. THE LIFT RUNS LIGHT");
  else if (dayOver && s.height >= RULES.SURFACE) end(s, now, "INMATES", "THE LIFT REACHED THE SURFACE");
  else if (gluttons >= inmates) end(s, now, "GLUTTONS", "THE GLUTTONS OUTNUMBER THE HUNGRY");
  else if (dayOver && s.day >= RULES.MAX_DAYS) end(s, now, "GLUTTONS", "THE LIFT NEVER REACHED THE SURFACE");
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
      const room = RULES.WINCH_WORK_MS - w.work - w.jam;
      const dt = Math.min(room, now - Math.max(s.accruedAt, p.stunUntil));
      if (dt > 0) {
        if (p.cranking === "JAM") {
          const before = w.jam;
          w.jam += dt;
          if (before < RULES.JAM_WORK_MS && w.jam >= RULES.JAM_WORK_MS) p.stats.jams += 1;
        } else {
          w.work += dt;
          p.stats.cranked += dt;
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
    for (const p of s.players) if (p.cranking && winchDone(s.winches[p.floor - 1])) p.cranking = null;
  }
  s.accruedAt = now;
}

function winchEta(s: GameState): number {
  let eta = Infinity;
  if (s.phase !== "FEED") return eta;
  s.winches.forEach((w, i) => {
    const hands = s.players.filter((p) => p.alive && p.cranking && p.floor === i + 1).length;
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
    } else if (s.phase === "LIFT") startReckoning(s, t);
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
    p.ateToday += 1;
    p.stats.plates += 1;
    p.life = Math.min(RULES.LIFE_MAX, p.life + RULES.LIFE_PER_PLATE);
    s.taken[p.floor - 1] += 1;
    emit(s, t, { kind: "ATE", floor: p.floor, actorId: p.id });
    if (p.ateToday > 1) for (const w of witnesses(s, p, t)) botWitness(w, p, "ATE_EXTRA", 32);
  }
}

/** Bots that could see `p` just now: same cell, or looking down from above. */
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

const CLAIM_TEXT: Record<ClaimKind, string[]> = {
  ATE_EXTRA: ["{T} ATE MORE THAN ONE. I SAW IT.", "ASK {T} WHERE MY PLATE WENT.", "{T} IS HEAVY."],
  JAMMED: ["{T} JAMMED OUR WINCH.", "I CRANKED. {T} BROKE IT.", "THE WINCH WAS {T}."],
  SHOVED_ME: ["{T} SHOVED ME.", "{T} TRIED TO PUT ME DOWN THE HOLE."],
  TRUST: ["{T} IS CLEAN.", "LEAVE {T} ALONE.", "I TRUST {T}."],
  I_ATE_ONE: ["ONE PLATE. THAT'S ALL I TOOK.", "I ATE ONE. COUNT IT."],
  I_ATE_NOTHING: ["I ATE NOTHING TODAY.", "I WENT HUNGRY FOR YOU PEOPLE."],
  I_CRANKED: ["I CRANKED THAT WINCH MYSELF.", "MY WINCH WAS UP. CHECK IT."],
};

export function claim(s: GameState, p: PlayerState, now: number, kind: ClaimKind, targetId?: string): void {
  const target = byId(s, targetId);
  const lines = CLAIM_TEXT[kind];
  const text = lines[Math.floor(rand(s) * lines.length)].replaceAll("{T}", target?.name ?? "SOMEBODY");
  say(s, p, now, text, { kind, targetId });
}

export function say(s: GameState, p: PlayerState, now: number, text: string, c?: ChatLine["claim"]): void {
  const floor = !p.alive && s.phase !== "ENDED" ? -1 : s.phase === "FEED" ? p.floor : 0;
  const repeat = c && s.chat.some(
    (l) => l.day === s.day && l.fromId === p.id && l.claim?.kind === c.kind && l.claim.targetId === c.targetId
  );
  s.chat.push({ id: ++s.seq, day: s.day, at: now, fromId: p.id, fromName: p.name, floor, text, claim: c });
  if (s.chat.length > 80) s.chat.splice(0, s.chat.length - 80);
  if (s.phase === "LIFT" && p.alive && !repeat) {
    for (const b of alive(s)) if (b.brain && b !== p) botHear(s, b, p, text, c);
  }
}

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RuleError(message);
}

export function applyAction(s: GameState, playerId: string, a: Action, now: number): void {
  const p = byId(s, playerId);
  need(p, "YOU ARE NOT IN THIS PIT");

  switch (a.type) {
    case "LOOK":
      need(s.phase === "LOBBY", "TOO LATE TO CHANGE CLOTHES");
      p.look = Math.max(0, Math.min(11, Math.floor(a.look)));
      return;
    case "FILL_BOTS":
      need(s.phase === "LOBBY" && p.id === s.hostId, "ONLY THE HOST DECIDES");
      s.fillBots = a.on;
      syncBots(s);
      return;
    case "START":
      need(s.phase === "LOBBY" && p.id === s.hostId, "ONLY THE HOST DROPS THE SLAB");
      startMatch(s, now);
      return;
    case "REMATCH":
      need(s.phase === "ENDED" && p.id === s.hostId, "ONLY THE HOST CAN RESTART");
      s.phase = "LOBBY";
      s.day = 0;
      s.height = 0;
      s.phaseStartedAt = now;
      s.players = s.players.filter((x) => !x.bot || s.fillBots);
      s.players.forEach((x, i) => {
        Object.assign(x, newPlayer(x.id, x.name, x.session, x.look, x.bot));
        if (x.bot) x.brain = newBrain(s);
        lobbySpot(x, i);
      });
      s.chat = [];
      s.events = [];
      s.reports = [];
      s.winner = null;
      syncBots(s);
      return;
    case "SAY": {
      const text = a.text.replace(/\s+/g, " ").trim().slice(0, 140);
      need(text, "SAY SOMETHING");
      const last = s.chat.filter((l) => l.fromId === p.id).slice(-3);
      need(last.length < 3 || now - last[0].at > 3000, "SLOW DOWN");
      say(s, p, now, text);
      return;
    }
  }

  need(p.alive, "THE DEAD ONLY WATCH");

  if (a.type === "MOVE") {
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || p.stunUntil > now || p.bot) return;
    const c = clampWalk(a.x, a.y, s.phase === "LIFT" || s.phase === "RECKONING" || p.riding);
    place(p, c.x, c.y);
    return;
  }

  if (a.type === "POINT") {
    need(s.phase === "LIFT", "SAVE IT FOR THE LIFT");
    need(a.target === null || a.target === "NOBODY" || (a.target !== p.id && byId(s, a.target)?.alive), "PICK SOMEONE ELSE");
    p.point = a.target;
    if (alive(s).every((x) => x.point)) {
      s.phaseEndsAt = Math.min(s.phaseEndsAt, now + RULES.LIFT_LAST_CALL_MS);
    }
    return;
  }
  if (a.type === "CLAIM") {
    need(s.phase === "LIFT", "SAVE IT FOR THE LIFT");
    const aboutOther = ["ATE_EXTRA", "JAMMED", "SHOVED_ME", "TRUST"].includes(a.kind);
    need(!aboutOther || (a.targetId !== p.id && byId(s, a.targetId)), "NAME SOMEBODY");
    const last = s.chat.filter((l) => l.fromId === p.id).slice(-3);
    need(last.length < 3 || now - last[0].at > 3000, "SLOW DOWN");
    claim(s, p, now, a.kind, aboutOther ? a.targetId : undefined);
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
  need(p.stunUntil <= now, "YOU ARE ON THE FLOOR");
  const here = slabAt(s, p.floor);
  const at = whereIs(p, now);

  switch (a.type) {
    case "EAT": {
      if (p.eating) return;
      need(here, "THE SLAB IS NOT HERE");
      need(p.riding || inHole(at.x, at.y, ROOM.SLAB_REACH + 20), "GET CLOSER TO THE SLAB");
      const plate =
        s.plates.find((x) => x.id === a.plateId && x.state === "FULL") ?? s.plates.find((x) => x.state === "FULL");
      need(plate, "ONLY BONES LEFT");
      p.cranking = null;
      plate.state = "BEING_EATEN";
      p.eating = { plateId: plate.id, endsAt: now + RULES.EAT_MS };
      return;
    }
    case "CRANK": {
      need(!a.jam || p.role === "GLUTTON", "YOU WOULD NEVER");
      need(!p.riding && atWinch(at.x, at.y), "GET TO THE WINCH");
      need(!winchDone(s.winches[p.floor - 1]), "THE WINCH IS UP");
      stopHands(s, p);
      p.peeking = false;
      p.cranking = a.jam ? "JAM" : "RAISE";
      return;
    }
    case "PEEK":
      if (here || p.riding || !atEdge(at.x, at.y)) return;
      p.peeking = true;
      return;
    case "RIDE":
      if (a.on === p.riding) return;
      need(here, p.riding ? "HOLD ON UNTIL IT STOPS" : "THE SLAB IS NOT HERE");
      need(a.on ? inHole(at.x, at.y, ROOM.SLAB_REACH + 20) : true, "GET CLOSER TO THE SLAB");
      stopHands(s, p);
      halt(p, now);
      p.riding = a.on;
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
      need(p.shoveReadyAt <= now, "CATCH YOUR BREATH");
      need((!p.riding && !t.riding) || here, "HOLD ON UNTIL IT STOPS");
      // Humans report what they saw; bots' spots are known exactly
      const from = p.bot ? at : { x: a.x, y: a.y };
      const to = t.bot ? whereIs(t, now) : { x: a.tx, y: a.ty };
      need([from.x, from.y, to.x, to.y].every(Number.isFinite), "NOBODY THERE");
      need(Math.hypot(from.x - to.x, from.y - to.y) <= RULES.SHOVE_REACH + 30, "TOO FAR");
      shove(s, p, t, from, to, now);
    }
  }
}

function shove(
  s: GameState, p: PlayerState, t: PlayerState,
  from: { x: number; y: number }, to: { x: number; y: number }, now: number
): void {
  stopHands(s, p);
  stopHands(s, t);
  p.shoveReadyAt = now + RULES.SHOVE_COOLDOWN_MS;
  p.stats.shoves += 1;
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
    botWitness(t, p, "SHOVED_ME", 40);
    t.brain.nextAt = Math.max(t.brain.nextAt, t.stunUntil + 200);
  }
  for (const w of witnesses(s, p, now)) if (w !== t) botWitness(w, p, null, falls ? 45 : 12);
  if (!falls || slabAt(s, p.floor)) return;

  emit(s, now, { kind: "FALL", floor: t.floor, actorId: p.id, targetId: t.id });
  t.stats.falls += 1;
  if (t.floor >= s.floors) {
    kill(s, now, t, "FELL", p.id);
    checkWin(s, now, false);
    return;
  }
  t.floor += 1;
  emit(s, now, { kind: "FALL", floor: t.floor, actorId: p.id, targetId: t.id });
  t.life -= RULES.LIFE_FALL;
  t.stunUntil = now + RULES.FALL_STUN_MS;
  const spot = clampWalk(rand(s) < 0.5 ? -150 : 150, 60 + rand(s) * 80, false);
  place(t, spot.x, spot.y);
  if (t.brain) t.brain.nextAt = t.stunUntil + 200;
  if (t.life <= 0) {
    kill(s, now, t, "FELL", p.id);
    checkWin(s, now, false);
  }
}

/** Send a bot walking; it goes around the hole. */
export function walkTo(p: PlayerState, x: number, y: number, now: number, onLift: boolean): void {
  const from = whereIs(p, now);
  p.path = layPath(from, clampWalk(x, y, onLift), now, onLift);
  p.x = p.path[p.path.length - 1].x;
  p.y = p.path[p.path.length - 1].y;
}

/* ---------- what a player may see ---------- */

function doing(p: PlayerState, now: number): Doing {
  if (p.stunUntil > now) return "STUNNED";
  if (p.eating) return "EAT";
  if (p.cranking) return "CRANK";
  if (p.riding) return "RIDE";
  return p.peeking ? "PEEK" : "IDLE";
}

export function viewFor(s: GameState, playerId: string, now: number, roomId: string): PitView | null {
  const me = byId(s, playerId);
  if (!me) return null;
  const over = s.phase === "ENDED";
  const ghost = !me.alive;
  const slabF = s.phase === "FEED" || s.phase === "WAKE" ? slabFloor(s) : 0;
  const myFloor = ghost && s.phase === "FEED" ? slabF : me.floor;
  const dark = s.twist === "BLACKOUT";
  const cells = s.phase === "FEED" || s.phase === "WAKE";
  const canSeeFloor = (f: number) =>
    !cells || f === myFloor || ((ghost || (me.peeking && !dark)) && f === myFloor + 1);

  const players: PlayerView[] = s.players.map((p) => {
    const seen = p === me || (p.alive && canSeeFloor(p.floor));
    const at = p.path.length ? p.path[0] : p;
    return {
      id: p.id,
      name: p.name,
      bot: p.bot,
      look: p.look,
      alive: p.alive,
      life: p === me || seen || over ? p.life : null,
      floor: seen ? p.floor : null,
      doing: seen ? doing(p, now) : "IDLE",
      riding: seen && p.riding,
      x: seen ? at.x : 0,
      y: seen ? at.y : 0,
      path: seen ? p.path : [],
      stunUntil: seen ? p.stunUntil : 0,
      point: s.phase === "LIFT" || s.phase === "RECKONING" ? p.point : null,
      role:
        p === me || over || !p.alive || ghost || (me.role === "GLUTTON" && p.role === "GLUTTON") ? p.role : null,
      death: over || p === me || !p.death ? p.death : { cause: p.death.cause, day: p.death.day },
      stats: over ? p.stats : null,
    };
  });

  const w = s.winches[myFloor - 1];
  const plateVisible =
    cells && (slabF === myFloor || (slabF === myFloor + 1 && canSeeFloor(slabF)) || (me.riding && me.alive));
  const night = s.phase === "LIFT" || s.phase === "RECKONING" || over;

  return {
    roomId,
    code: s.code,
    hostId: s.hostId,
    serverNow: now,
    phase: s.phase,
    phaseStartedAt: s.phaseStartedAt,
    phaseEndsAt: s.phaseEndsAt,
    day: s.day,
    maxDays: RULES.MAX_DAYS,
    height: s.height,
    surface: RULES.SURFACE,
    floors: s.floors,
    twist: s.twist,
    fillBots: s.fillBots,
    players,
    floorViews: Array.from({ length: s.floors }, (_, i) => ({
      floor: i + 1,
      // As of this morning: who fell or rode since is for you to find out
      heads: s.residents[i]?.length ?? 0,
      isMine: i + 1 === myFloor,
    })),
    slab: { floor: slabF, here: s.slabHere, nextAt: s.slabNextAt, plates: plateVisible ? s.plates : null },
    winch: w ? { progress: Math.min(1, (w.work + w.jam) / RULES.WINCH_WORK_MS), done: winchDone(w) } : { progress: 0, done: false },
    me: {
      id: me.id,
      role: me.role,
      alive: me.alive,
      life: me.life,
      floor: myFloor,
      ateToday: me.ateToday,
      doing: doing(me, now),
      riding: me.riding,
      eatEndsAt: me.eating?.endsAt ?? 0,
      cranking: me.cranking,
      stunUntil: me.stunUntil,
      shoveReadyAt: me.shoveReadyAt,
      point: me.point,
    },
    report: night ? (s.reports[s.reports.length - 1] ?? null) : null,
    reports: s.reports,
    fingersNeeded: fingersNeeded(alive(s).length),
    chat: s.chat.filter((l) => {
      if (over) return true;
      if (l.floor === -1) return ghost;
      if (l.floor === 0) return true;
      return ghost || (l.day === s.day && s.phase === "FEED" && Math.abs(l.floor - me.floor) <= 1);
    }),
    events: s.events.filter((e) => e.floor === 0 || canSeeFloor(e.floor) || e.targetId === me.id || e.actorId === me.id),
    starvedLastNight: s.players
      .filter((p) => p.death?.cause === "STARVED" && p.death.day === s.day - 1)
      .map((p) => p.name),
    winner: s.winner,
    winReason: s.winReason,
  };
}
