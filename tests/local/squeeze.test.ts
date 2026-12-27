import { describe, expect, it } from "vitest";
import { squeeze, unsqueeze } from "../../convex/squeeze";
import { pack, unpack } from "../../convex/store";
import { ROOM_VERSION } from "@/lib/roomVersion";
import { advance, applyAction, createGame, joinGame, nextWake } from "@/game/engine";

/** Every stage of a few whole matches. */
function matches(): string[] {
  const out: string[] = [];
  for (const [people, bots] of [[4, true], [8, false], [12, false]] as const) {
    let now = 1.8e12;
    const s = createGame({ code: "AAAAAA", name: "ŞÜKRÜ 1", session: "s1-".padEnd(36, "x"), look: 1, fillBots: bots, seed: 5, now });
    for (let i = 2; i <= people; i++) joinGame(s, { name: `NET${i}`, session: `s${i}-`.padEnd(36, "y"), look: i, now });
    applyAction(s, "p1", { type: "START" }, now);
    for (let last = "", n = 0; s.phase !== "ENDED" && n < 5000; n++) {
      now = nextWake(s);
      advance(s, now);
      const key = `${s.day}${s.phase}${s.stage}`;
      if (key !== last) out.push(JSON.stringify(s));
      last = key;
    }
  }
  return out;
}

describe("squeezing a match into its row", () => {
  it("gives back exactly what went in", () => {
    let seed = 7;
    const dice = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const odd = ["", "a", "abcd", "aaaaaaaaaaaaaaaaaaaa", "abcabcabcabcabc", "x".repeat(300), "x".repeat(70_000), "ğüşıöç 🍖".repeat(40)];
    for (let i = 0; i < 300; i++) odd.push(Array.from({ length: dice(400) }, () => "abcğ{\":,1"[dice(9)]).join(""));
    // A repeat further back than two bytes can say
    const noise = Array.from({ length: 70_000 }, () => String.fromCharCode(33 + dice(90))).join("");
    odd.push(`remember me${noise}remember me`);
    for (const text of [...odd, ...matches()]) expect(unsqueeze(squeeze(text, 5), 5)).toBe(text);
  });

  it("makes a match less than a quarter of its size", () => {
    const all = matches();
    const before = all.reduce((n, x) => n + x.length, 0) / all.length;
    const after = all.reduce((n, x) => n + pack(JSON.parse(x)).byteLength, 0) / all.length;
    expect(after).toBeLessThan(before / 4);
  });

  it("still opens what this version wrote: if this fails, raise ROOM_VERSION and pin a new sample", () => {
    const pinned = Uint8Array.from(atob("BgXzB39BQkNERUYiQgcMlMWew5xLUsOcIuQGJzcwXAEgXX0="), (c) => c.charCodeAt(0));
    expect(unsqueeze(pinned.buffer, ROOM_VERSION)).toBe(
      '{"code":"ABCDEF","players":[{"id":"p1","name":"ŞÜKRÜ","life":70}],"chat":[]}'
    );
  });

  it("does not open what another version wrote", () => {
    expect(unsqueeze(squeeze("{}", 4), 5)).toBeNull();
    expect(unpack(squeeze("{}", 4))).toBeNull();
    expect(unpack({ phase: "FEED" })).toBeNull();
    expect(unpack(new ArrayBuffer(0))).toBeNull();
  });
});
