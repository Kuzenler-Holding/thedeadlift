import { afterEach, it } from "vitest";
import { getHostileTargets } from "../src/config/game";
import { lobby, mut, setupFakes, teardownFakes } from "./helpers";

// Bot-only matches, report only. `npm run sim`.
// Env: SIM_SIZES=5,8,12  SIM_DAYS=5  SIM_SEEDS=100  SIM_SEED_BASE=1  SIM_RAW=1
const env: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};
const SIZES = (env.SIM_SIZES ?? "5,8,12").split(",").map(Number);
const DAYS = Number(env.SIM_DAYS ?? 5);
const SEEDS = Number(env.SIM_SEEDS ?? 100);
const BASE = Number(env.SIM_SEED_BASE ?? 1);

afterEach(teardownFakes);

const tally = (into: Record<string, number>, key: string) => (into[key] = (into[key] ?? 0) + 1);
const pct = (counts: Record<string, number>, total: number) =>
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${((100 * v) / total).toFixed(0)}%`)
    .join(", ");

it.each(SIZES)("balance report: %i inmates", async (count) => {
  const winners: Record<string, number> = {};
  const causes: Record<string, number> = {};
  const survivors: number[][] = [];
  const raw: [string, number, number, number][] = [];
  let deaths = 0;
  let hostile = 0;

  for (let seed = BASE; seed < BASE + SEEDS; seed++) {
    setupFakes(seed * 7919 + count);
    const m = await lobby({ count, allBots: false });
    if (DAYS !== 5) {
      await m.t.mutation(mut("game:setMaxDays"), { roomId: m.roomId, sessionId: m.host, maxDays: DAYS });
    }
    await m.start();
    for (const p of await m.players()) await m.patch(p._id, { isBot: true });
    let counted = 0;
    const record = async () => {
      const room = await m.room();
      if ((room.phase === "PURGE" || room.phase === "ENDED") && counted < room.day) {
        counted = room.day;
        (survivors[room.day - 1] ??= []).push((await m.players()).filter((p) => p.alive).length);
      }
    };
    const room = await m.runUntil((r) => r.phase === "ENDED", record);
    const players = await m.players();
    tally(winners, room.winnerType);
    hostile += room.totalHostileActs;
    const alive = players.filter((p) => p.alive);
    const ravagers = alive.filter((p) => p.alignment === "RAVAGERS").length;
    raw.push([room.winnerType, room.totalHostileActs, ravagers, alive.length - ravagers]);
    for (const p of players) {
      if (p.alive) continue;
      deaths++;
      tally(causes, String(p.deathReason).replace(/ \(.*\)$/, ""));
    }
    teardownFakes();
  }

  const perDay = survivors
    .map((v, i) => `D${i + 1} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)} (n=${v.length})`)
    .join(" · ");
  const { parity, dominance } = getHostileTargets(count, DAYS);
  console.log(
    [
      `\n=== ${count} inmates, ${DAYS} days, ${SEEDS} matches from seed ${BASE} ===`,
      `targets: parity ${parity}, dominance ${dominance}`,
      `winners: ${pct(winners, SEEDS)}`,
      `mean alive after day (matches still running): ${perDay}`,
      `deaths per match ${(deaths / SEEDS).toFixed(2)}: ${pct(causes, deaths)}`,
      `team hostile acts per match ${(hostile / SEEDS).toFixed(1)}`,
      ...(env.SIM_RAW ? [`RAW ${JSON.stringify({ count, days: DAYS, raw })}`] : []),
    ].join("\n")
  );
});
