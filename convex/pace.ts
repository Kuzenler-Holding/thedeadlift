/**
 * When a match has to be looked at again, and whether anybody would notice the difference.
 * Every write of the match is read back by every player, so the rule is: write what somebody
 * can see, when they can see it, and let bots think in private.
 */
import { advance, alive, nextWake, present } from "../src/game/engine";
import { viewFor } from "../src/game/view";
import type { GameState, PlayerState } from "../src/game/types";
import { running } from "./store";

/** What bots do lands on this grid. Phases, the slab and meals stay exactly on time. */
const BOT_GRID_MS = 1000;
/** Bots who share a cell with people have to look up this often: people move without telling the match. */
const LOOK_UP_MS = 2000;

/**
 * Everything the people who are here can see. Left out: where people stand, which reaches browsers
 * by the relay or `positions`.
 */
export function picture(s: GameState, now: number): string {
  return JSON.stringify(
    present(s).map((p) => {
      const v = viewFor(s, p.id, now, "");
      if (!v) return null;
      const players = v.players.map((q) => (q.bot || q.away ? q : { ...q, x: 0, y: 0 }));
      return { ...v, players };
    })
  );
}

/** Levels where a brain and a living person can meet. */
export function sharedFloors(s: GameState): number[] {
  if (s.phase !== "FEED") return [];
  const living = alive(s);
  const people = new Set(living.filter((p) => !p.brain).map((p) => p.floor));
  return [...new Set(living.filter((p) => p.brain && people.has(p.floor)).map((p) => p.floor))];
}

/** Levels with people on them whose shadows somebody is watching: only the match itself can show those move. */
export function shadowFloors(s: GameState): number[] {
  if (s.phase !== "FEED" || s.twist === "BLACKOUT") return [];
  const living = alive(s).filter((p) => !p.brain);
  const below = living.filter((p) => p.peeking && p.job !== "LOOKOUT").map((p) => p.floor + 1);
  return [...new Set(below)].filter((f) => living.some((p) => p.floor === f));
}

/** Next thing that has to happen on the dot. */
function onTheDot(s: GameState): number {
  return nextWake({ ...s, players: s.players.map((p) => (p.brain ? { ...p, brain: null, eating: null } : p)) });
}

/** Plays the match ahead in private and stops at the first thing anybody would see. */
export function nextTick(s: GameState, now: number): number {
  if (!running(s) || !present(s).length) return Infinity;
  const limit = now + (shadowFloors(s).length ? BOT_GRID_MS : sharedFloors(s).length ? LOOK_UP_MS : Infinity);
  const ahead = JSON.parse(JSON.stringify(s)) as GameState;
  let seen: string | null = null;
  for (;;) {
    const dot = onTheDot(ahead);
    const t = nextWake(ahead);
    if (t >= dot || t > limit) return Math.min(dot, limit);
    seen ??= picture(ahead, now);
    advance(ahead, t);
    if (picture(ahead, now) !== seen) return Math.min(dot, Math.ceil(t / BOT_GRID_MS) * BOT_GRID_MS);
  }
}

/**
 * Catches the match up to `now`. Bots are up to a second late, so what they began in between begins
 * now: a walk starts where it is seen to start, and whoever is shoved lies, or hangs, for the full time.
 */
export function catchUp(s: GameState, now: number): void {
  const since = s.clock;
  const seq = s.seq;
  advance(s, now);
  for (const p of s.players) {
    const start = p.brain && p.path.length > 1 ? p.path[0].t : now;
    if (start > since && start < now) for (const q of p.path) q.t += now - start;
  }
  for (const e of s.events) {
    const hit = e.id > seq && (e.kind === "SHOVE" || e.kind === "HANG") && s.players.find((p) => p.id === e.targetId);
    if (!hit || hit.stunUntil <= e.at) continue;
    hit.stunUntil += now - e.at;
    if (hit.hangUntil) hit.hangUntil += now - e.at;
  }
}

/** The match stood still while nobody was there. Move every clock in it. */
export function shiftTime(s: GameState, by: number): void {
  s.phaseStartedAt += by;
  s.phaseEndsAt += by;
  s.stageStartedAt += by;
  s.slabNextAt += by;
  s.clock += by;
  for (const p of s.players as PlayerState[]) {
    for (const q of p.path) q.t += by;
    if (p.eating) p.eating.endsAt += by;
    p.stunUntil += by;
    p.shoveReadyAt += by;
    if (p.hangUntil) p.hangUntil += by;
    if (p.brain) p.brain.nextAt += by;
  }
}
