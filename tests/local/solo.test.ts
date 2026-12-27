import { describe, expect, test } from "vitest";
import { advance, applyAction, createGame, nextWake } from "@/game/engine";
import { RULES } from "@/game/rules";
import { fastForward, foodAt, nextMoment } from "@/game/solo";

function feeding(seed: number) {
  const s = createGame({ code: "AAAA", name: "ME", look: 0, session: "x", fillBots: true, now: 0, seed });
  applyAction(s, "p1", { type: "START" }, 0);
  while (s.phase !== "FEED") advance(s, nextWake(s));
  return s;
}

describe("winding a solo match forward", () => {
  test("the count for the food is right on every level, also upside down", () => {
    for (const twist of ["NONE", "INVERTED"] as const) {
      const s = feeding(3);
      s.twist = twist;
      const arrived: Record<number, number> = {};
      const said = Object.fromEntries([1, 2, 3].map((f) => [f, foodAt(s, f)]));
      while (s.phase === "FEED") {
        advance(s, nextWake(s));
        for (const e of s.events) if (e.kind === "SLAB_ARRIVE") arrived[e.floor] ??= e.at;
      }
      expect(arrived).toEqual(said);
    }
  });

  test("it stops before the food, then at the lift, and earlier when somebody shoves", () => {
    let shoved = 0;
    for (let seed = 1; seed < 40; seed++) {
      const s = feeding(seed);
      const me = s.players[0];
      const start = s.clock;
      const goal = nextMoment(s, me.floor, start);
      let at = fastForward(s, "p1", start);
      if (me.floor === 1) expect([goal, at]).toEqual([null, start]);
      else if (at < goal!) {
        shoved++;
        expect(s.events.some((e) => e.targetId === "p1")).toBe(true);
        continue;
      } else expect(at).toBe(foodAt(s, me.floor) - 3000);
      if (!me.alive) continue;
      // Not while the food is there
      const here = foodAt(s, me.floor) + 100;
      advance(s, here);
      if (!me.alive || me.riding) continue;
      expect(fastForward(s, "p1", here)).toBe(here);
      const gone = foodAt(s, me.floor) + RULES.SLAB_STOP_MS + 100;
      advance(s, gone);
      if (!me.alive || s.phase !== "FEED") continue;
      const end = s.phaseEndsAt;
      at = fastForward(s, "p1", gone);
      if (at === end) expect(s.phase).toBe("LIFT");
      else expect(s.events.some((e) => e.targetId === "p1" && e.at === at)).toBe(true);
    }
    expect(shoved).toBeLessThan(20);
  });
});
