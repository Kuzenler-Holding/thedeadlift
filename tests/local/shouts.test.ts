import { describe, expect, test } from "vitest";
import { advance, applyAction, createGame, nextWake } from "@/game/engine";
import { SHOUTS } from "@/game/lines";
import { viewFor } from "@/game/view";
import { LOCALES, MESSAGES } from "@/i18n";

/** One person and seven bots, up to the first lift. Looks at the match after every step. */
function firstDay(seed: number, look: (s: ReturnType<typeof createGame>) => void) {
  const s = createGame({ code: "T", name: "A0", session: "s0", look: 0, fillBots: true, seed, now: 0 });
  applyAction(s, "p1", { type: "START" }, 0);
  while (s.phase === "WAKE" || s.phase === "FEED") {
    look(s);
    advance(s, nextWake(s));
  }
  return s;
}
const shouts = (s: ReturnType<typeof createGame>) => s.chat.filter((l) => l.spec?.kind === "SHOUT");

describe("voices in the shaft by day", () => {
  test("every language has all of them", () => {
    for (const l of LOCALES) expect(MESSAGES[l].chat.shouts, l).toHaveLength(SHOUTS.length);
    expect([...MESSAGES.en.chat.shouts]).toEqual([...SHOUTS]);
  });

  test("bots shout now and then, never more than twice from one level", () => {
    let total = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = firstDay(seed, () => {});
      const said = shouts(s);
      total += said.length;
      for (let f = 1; f <= s.floors; f++) expect(said.filter((l) => l.floor === f).length).toBeLessThanOrEqual(2);
      expect(new Set(said.map((l) => l.fromId)).size).toBe(said.length);
    }
    expect(total).toBeGreaterThan(12);
  });

  test("a number is the truth from an inmate, and only after their own table has gone", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = firstDay(seed, () => {});
      for (const l of shouts(s)) {
        if (l.spec?.kind !== "SHOUT" || !SHOUTS[l.spec.idx].includes("{N}")) continue;
        const by = s.players.find((p) => p.id === l.fromId)!;
        const c = s.counts[l.floor - 1];
        const truth = SHOUTS[l.spec.idx].includes("came") ? c.came : c.left;
        if (by.role === "INMATE") expect(l.spec.n).toBe(truth);
        else expect(l.spec.n).not.toBe(truth);
      }
    }
  });

  test("other cells hear a voice and nothing that says whose", () => {
    let heard = 0;
    for (let seed = 1; seed <= 8; seed++)
      firstDay(seed, (s) => {
        const me = s.players[0];
        if (s.phase !== "FEED" || me.job === "EAR" || !me.alive) return;
        for (const l of viewFor(s, me.id, s.clock, "r")!.chat) {
          if (l.floor === me.floor || l.spec?.kind !== "SHOUT") continue;
          heard++;
          expect([l.fromId, l.spec.style, Math.abs(l.floor - me.floor)]).toEqual(["", undefined, 1]);
        }
      });
    expect(heard).toBeGreaterThan(0);
  });
});
