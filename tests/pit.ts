/** Small helpers for tests that need a pit in a certain state. */
import { expect } from "vitest";
import { advance, alive, applyAction, createGame, joinGame, nextWake } from "@/game/engine";
import { RULES } from "@/game/rules";
import type { GameState, PlayerState } from "@/game/types";

export function lobby(n: number, seed = 7): GameState {
  const s = createGame({ code: "T", name: "A0", session: "s0", look: 0, fillBots: false, seed, now: 0 });
  for (let i = 1; i < n; i++) joinGame(s, { name: `A${i}`, session: `s${i}`, look: i, now: 0 });
  return s;
}
/** Humans only, parked at the start of FEED. */
export function feeding(n = 6, seed = 7): GameState {
  const s = lobby(n, seed);
  applyAction(s, "p1", { type: "START" }, 0);
  advance(s, s.phaseEndsAt);
  expect(s.phase).toBe("FEED");
  return s;
}
export const now = (s: GameState) => s.accruedAt;
export const onFloor = (s: GameState, f: number) => alive(s).filter((p) => p.floor === f);
export function stand(p: PlayerState, x: number, y: number) { p.x = x; p.y = y; p.path = []; }
export function toLift(s: GameState) { while (s.phase === "WAKE" || s.phase === "FEED") advance(s, nextWake(s)); }
export const setRoles = (s: GameState, ids: string[]) =>
  s.players.forEach((p) => {
    p.role = ids.includes(p.id) ? "GLUTTON" : "INMATE";
    p.job = "NONE";
    p.jamsLeft = p.role === "GLUTTON" ? 9 : 0;
  });
export function toStage(s: GameState, stage: GameState["stage"]) {
  toLift(s);
  while (s.stage !== stage) {
    if (s.phase !== "LIFT") throw new Error(`never reached ${stage}`);
    advance(s, nextWake(s));
  }
}
/** Everyone points as told; the rest stay undecided. */
export function vote(s: GameState, target: string, by: string[]) {
  for (const id of by) applyAction(s, id, { type: "POINT", target }, now(s));
}
export const nextDay = (s: GameState) => { const d = s.day; while (s.day === d && s.phase !== "ENDED") advance(s, nextWake(s)); };
export const crankAll = (s: GameState) => s.winches.forEach((w) => { w.work = RULES.WINCH_WORK_MS; w.state = "RAISED"; });
