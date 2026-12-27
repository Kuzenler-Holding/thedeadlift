import { expect, test } from "vitest";
import { alive } from "@/game/engine";
import { playOut } from "./playOut";

const MATCHES = Number(process.env.MATCHES ?? 300);
const SIZES = (process.env.SIZES ?? "4,6,8,10,12").split(",").map(Number);

for (const n of SIZES) {
  test(`${n} players`, () => {
    const c: Record<string, number> = {};
    const add = (k: string, v = 1) => (c[k] = (c[k] ?? 0) + v);
    for (let i = 0; i < MATCHES; i++) {
      const s = playOut(n, i * 7919 + 1);
      if (s.winner === "INMATES") add("win");
      if (s.winner === "BAIT") add("bait");
      add("days", s.day);
      add("ms", s.phaseStartedAt);
      add("dead", s.players.length - alive(s).length);
      add(`why ${s.winReason}`);
      for (const p of s.players) if (p.death) add(`cause ${p.death.cause}`);
      for (const r of s.reports) {
        add("nights");
        if (r.load !== "HOLDS") add("heavy");
        add(`night ${r.outcome}`);
        if (r.thrownId) add(r.thrownRole === "GLUTTON" ? "hit" : "miss");
      }
      const d1 = s.reports[0];
      if (d1?.thrownId) add("thrownDay1");
    }
    const per = (k: string) => +((c[k] ?? 0) / MATCHES).toFixed(2);
    const pct = (k: string, of = MATCHES) => `${Math.round(((c[k] ?? 0) / of) * 100)}%`;
    const group = (prefix: string, f: (k: string) => string | number) =>
      Object.fromEntries(Object.keys(c).filter((k) => k.startsWith(prefix)).map((k) => [k.slice(prefix.length), f(k)]));
    console.log(
      `\n${n}p inmates ${pct("win")} | bait ${pct("bait")} | days ${per("days")} | ${(c.ms / MATCHES / 60000).toFixed(1)} min | deaths ${per("dead")}` +
        ` | throws hit ${pct("hit", (c.hit ?? 0) + (c.miss ?? 0))} | heavy nights ${pct("heavy", c.nights)} | day-1 throw ${pct("thrownDay1")}`,
      "\n  causes/match", group("cause ", per), "\n  nights/match", group("night ", per), "\n ", group("why ", (k) => pct(k))
    );
    expect(c.win ?? 0).toBeGreaterThan(0);
  });
}
