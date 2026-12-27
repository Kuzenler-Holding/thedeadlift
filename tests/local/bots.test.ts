import { describe, expect, test } from "vitest";
import { applyAction, advance, createGame, nextWake } from "@/game/engine";
import { RULES } from "@/game/rules";
import type { GameState, PlayerState } from "@/game/types";
import { nextDay, now, toStage } from "../pit";

/** One person and seven bots, talking on the first night that has notes. */
function talking(seed: number): GameState | null {
  const s = createGame({ code: "T", name: "A0", session: "s0", look: 0, fillBots: true, seed, now: 0 });
  applyAction(s, "p1", { type: "START" }, 0);
  while (s.day < RULES.NOTES_FROM_DAY && s.phase !== "ENDED") nextDay(s);
  if (s.phase === "ENDED" || !s.players[0].alive) return null;
  toStage(s, "TALK");
  return s.twist === "SILENCE" ? null : s;
}

/** How many of `seeds` matches had the accused inmate say `kind` that night. */
function answers(set: (p: PlayerState) => void) {
  let asked = 0;
  let said = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = talking(seed);
    const p = s?.players.find((q) => q.alive && q.brain && q.role === "INMATE" && q.job === "NONE");
    if (!s || !p) continue;
    p.note = null;
    p.noteDone = false;
    set(p);
    asked++;
    applyAction(s, "p1", { type: "CLAIM", kind: "LIED", targetId: p.id }, now(s));
    while (s.phase === "LIFT" && s.stage === "TALK") advance(s, nextWake(s));
    if (s.chat.some((l) => l.day === s.day && l.fromId === p.id && l.claim?.kind === "I_HAD_A_NOTE")) said++;
  }
  expect(asked).toBeGreaterThan(10);
  return said / asked;
}

describe("what a bot says for itself", () => {
  test("whoever lied because a note said so tells people, mostly", () => {
    expect(answers((p) => { p.note = "LIE"; p.noteDone = true; })).toBeGreaterThan(0.5);
  });
  test("an inmate without a note does not make one up", () => {
    expect(answers(() => {})).toBe(0);
  });
});
