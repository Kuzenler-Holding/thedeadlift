import { advance, applyAction, createGame, joinGame, nextWake } from "@/game/engine";
import { newBrain } from "@/game/bots";
import type { GameState } from "@/game/types";

/** A lobby of exactly `players`, all driven by brains, already started. */
export function startBots(players: number, seed: number): GameState {
  const s = createGame({ code: "SIM", name: "HOST", session: "h", look: 0, fillBots: false, seed, now: 0 });
  for (let i = 1; i < players; i++) joinGame(s, { name: `P${i}`, session: `s${i}`, look: i, now: 0 });
  // Brains before START, so nobody spends day one without a plan
  for (const p of s.players) {
    p.bot = true;
    p.brain = newBrain(s);
  }
  applyAction(s, "p1", { type: "START" }, 0);
  return s;
}

export function playOut(players: number, seed: number, each?: (s: GameState) => void): GameState {
  const s = startBots(players, seed);
  for (let guard = 0; s.phase !== "ENDED"; guard++) {
    if (guard > 50_000) throw new Error("match never ended");
    advance(s, nextWake(s));
    each?.(s);
  }
  return s;
}
