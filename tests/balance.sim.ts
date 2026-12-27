import { expect, test } from "vitest";
import { advance, alive, applyAction, createGame, joinGame, nextWake } from "@/game/engine";
import { newBrain } from "@/game/bots";
import type { GameState } from "@/game/types";

/** Full bot-only match; the host seat gets a brain as well. */
export function playOut(players: number, seed: number): GameState {
  const s = createGame({ code: "SIM", name: "HOST", session: "h", look: 0, fillBots: players >= 8, seed, now: 0 });
  for (let i = s.players.length; i < players; i++) joinGame(s, { name: `P${i}`, session: `s${i}`, look: i });
  if (players < 8) s.fillBots = false;
  applyAction(s, "p1", { type: "START" }, 0);
  for (const p of s.players) {
    p.bot = true;
    p.brain ??= newBrain(s);
  }
  for (let guard = 0; s.phase !== "ENDED"; guard++) {
    if (guard > 50_000) throw new Error("match never ended");
    advance(s, nextWake(s));
  }
  return s;
}

const MATCHES = 300;
for (const n of [4, 6, 8, 10, 12]) {
  test(`${n} players`, () => {
    let inmates = 0, days = 0, dead = 0, ms = 0;
    const why: Record<string, number> = {}, causes: Record<string, number> = {}, nights: Record<string, number> = {};
    let threwGlutton = 0, thrown = 0;
    for (let i = 0; i < MATCHES; i++) {
      const s = playOut(n, i * 7919 + 1);
      if (s.winner === "INMATES") inmates++;
      days += s.day; ms += s.phaseStartedAt;
      dead += s.players.length - alive(s).length;
      why[s.winReason] = (why[s.winReason] ?? 0) + 1;
      for (const p of s.players) if (p.death) causes[p.death.cause] = (causes[p.death.cause] ?? 0) + 1;
      for (const r of s.reports) {
        nights[r.outcome] = (nights[r.outcome] ?? 0) + 1;
        if (r.thrownId) { thrown++; if (r.thrownRole === "GLUTTON") threwGlutton++; }
      }
    }
    const pct = (x: number) => `${Math.round((x / MATCHES) * 100)}%`;
    console.log(`\n${n}p inmates ${pct(inmates)} | days ${(days / MATCHES).toFixed(1)} | ${(ms / MATCHES / 60000).toFixed(1)} min | deaths ${(dead / MATCHES).toFixed(1)} | throws hit glutton ${Math.round((threwGlutton / thrown) * 100)}%`,
      "\n  causes/match", Object.fromEntries(Object.entries(causes).map(([k, v]) => [k, (v / MATCHES).toFixed(2)])),
      "\n  nights/match", Object.fromEntries(Object.entries(nights).map(([k, v]) => [k, (v / MATCHES).toFixed(2)])),
      "\n ", Object.fromEntries(Object.entries(why).map(([k, v]) => [k, pct(v)])));
    expect(inmates).toBeGreaterThan(0);
  });
}
