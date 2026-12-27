import { afterEach, it } from "vitest";
import { lobby, setupFakes, teardownFakes, mut } from "./helpers";

// Who wins, by role, item and starting floor. Report only (`npm run sim`).
const env = (globalThis as any).process?.env ?? {};
const SEEDS = Number(env.SIM_SEEDS ?? 60);
const SIZES = String(env.SIM_SIZES ?? "5,8,12").split(",").map(Number);
const BASE = Number(env.SIM_BASE ?? 0);
const DAYS = Number(env.SIM_DAYS ?? 5);
// SIM_ABLATE=1: every bot is barred from each downtime action on a coin flip, so users and non-users can be compared
const ABLATE = Boolean(env.SIM_ABLATE);
const ACTIONS = ["LOOK", "REST", "WASH", "SEARCH", "LISTEN", "PATCH_UP", "SHARE_FOOD", "BONES", "VOUCH"];
const coin = (...n: number[]) => {
  let h = 2166136261;
  for (const x of n) h = Math.imul(h ^ x, 16777619) ^ (h >>> 13);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  return ((h ^ (h >>> 15)) >>> 0) % 2 === 0;
};
const ITEMS = ["CROWBAR", "PILLS", "TAINTED_CAN", "ZIP_TIES", "WINCH_CABLE"] as const;

afterEach(teardownFakes);

const mean = (raw: unknown[][], points: number, members: number) =>
  (raw.reduce((sum, r) => sum + (r[points] as number) / (r[members] as number), 0) / raw.length).toFixed(2);

interface Row { n: number; win: number; alive: number; score: number }

it.each(SIZES)(`fairness report: %i inmates, ${DAYS} days`, async (count) => {
  const table: Record<string, Row> = {};
  const add = (key: string, d: any) => {
    const row = (table[key] ??= { n: 0, win: 0, alive: 0, score: 0 });
    row.n++;
    if (d.isWinner) row.win++;
    if (d.alive) row.alive++;
    row.score += d.score;
  };
  const deathDays: Record<string, number> = {};
  const winners: Record<string, number> = {};
  // [ledgerOrder, ledgerRavagers, order members, ravager members, alive ravagers, winner]
  const raw: unknown[][] = [];
  let survived = 0;
  let accusations = 0;
  let accusedRight = 0;
  // action -> [allowed wins, allowed n, banned wins, banned n]
  const ablation: Record<string, number[]> = Object.fromEntries(ACTIONS.map((a) => [a, [0, 0, 0, 0]]));
  for (let seed = 1; seed <= SEEDS; seed++) {
    setupFakes((BASE + seed) * 104729 + count);
    const m = await lobby({ count, allBots: true });
    for (let i = 0; i < count; i++) {
      await m.call("setLoadout", { sessionId: `s${i}` }, { item: ITEMS[Math.floor(Math.random() * ITEMS.length)] });
    }
    if (DAYS !== 5) await m.call("setMaxDays", { sessionId: "s0" }, { maxDays: DAYS });
    await m.start();
    const skips = new Map<string, string[]>();
    if (env.SIM_BAN) for (const p of await m.players()) await m.patch(p._id, { botSkips: String(env.SIM_BAN).split(",") });
    if (ABLATE) {
      let i = 0;
      for (const p of await m.players()) {
        const botSkips = ACTIONS.filter((_, a) => coin(BASE + seed, i, a, count));
        skips.set(String(p._id), botSkips);
        await m.patch(p._id, { botSkips });
        i++;
      }
    }
    const first = new Map((await m.players()).map((p) => [String(p._id), p]));
    const dead = new Set<string>();
    await m.runUntil((r) => r.phase === "ENDED", async () => {
      const day = (await m.room()).day;
      for (const p of await m.players()) {
        if (!p.alive && !dead.has(String(p._id))) {
          dead.add(String(p._id));
          deathDays[`D${day}`] = (deathDays[`D${day}`] ?? 0) + 1;
        }
      }
    });
    const end = await m.state({ sessionId: "s0" });
    winners[end.winnerType] = (winners[end.winnerType] ?? 0) + 1;
    const last = await m.players();
    survived += last.filter((p) => p.alive).length;
    for (const e of await m.events()) {
      if (!e.text.startsWith("ACCUSATION")) continue;
      accusations++;
      if (e.text.startsWith("ACCUSATION RIGHT")) accusedRight++;
    }
    const room = await m.room();
    const ravagers = last.filter((p) => p.alignment === "RAVAGERS");
    raw.push([
      room.ledgerOrder, room.ledgerRavagers, count - ravagers.length, ravagers.length,
      ravagers.filter((p) => p.alive).length, end.winnerType,
      last.map((p) => [p.alignment === "RAVAGERS" ? 1 : 0, p.ledgerPoints, p.unprovokedStrikes ?? 0]),
    ]);
    for (const d of end.dossier) {
      const p = first.get(d.playerId)!;
      add(`team ${p.alignment}`, d);
      add(`role ${p.subRole}`, d);
      add(`item ${p.item}`, d);
      add(`day-1 floor ${p.floor}`, d);
      add("all", d);
      if (env.SIM_BAN) for (const p of await m.players()) await m.patch(p._id, { botSkips: String(env.SIM_BAN).split(",") });
    if (ABLATE) {
        for (const a of ACTIONS) {
          const at = skips.get(String(d.playerId))!.includes(a) ? 2 : 0;
          if (d.isWinner) ablation[a][at]++;
          ablation[a][at + 1]++;
        }
      }
    }
    teardownFakes();
  }
  console.log(
    [
      `\n=== ${count} inmates, ${DAYS} days, ${SEEDS} matches from ${BASE} === ${JSON.stringify(winners)}`,
      `survivors ${((100 * survived) / (SEEDS * count)).toFixed(0)}%, Day 1 deaths ${deathDays.D1 ?? 0}, deaths by day ${JSON.stringify(deathDays)}`,
      `ledger per member: ORDER ${mean(raw, 0, 2)}, RAVAGERS ${mean(raw, 1, 3)}; accusations ${(accusations / SEEDS).toFixed(1)}/match, ${((100 * accusedRight) / Math.max(1, accusations)).toFixed(0)}% right`,
      ...(env.SIM_RAW ? [`RAW ${JSON.stringify(raw)}`] : []),
      ...(ABLATE
        ? ACTIONS.map((a) => {
            const [w, n, bw, bn] = ablation[a];
            return `ACTION ${a.padEnd(10)} may ${((100 * w) / n).toFixed(1)}% (n=${n})  barred ${((100 * bw) / bn).toFixed(1)}% (n=${bn})  diff ${((100 * w) / n - (100 * bw) / bn).toFixed(1)}`;
          })
        : []),
      ...Object.entries(table)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, r]) =>
          `${k.padEnd(22)} n=${String(r.n).padEnd(4)} win ${((100 * r.win) / r.n).toFixed(0).padStart(3)}%  alive ${((100 * r.alive) / r.n).toFixed(0).padStart(3)}%  score ${(r.score / r.n).toFixed(0)}`
        ),
    ].join("\n")
  );
});
