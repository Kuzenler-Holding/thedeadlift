import { afterEach, it } from "vitest";
import { lobby, setupFakes, teardownFakes } from "./helpers";

// Bot-only matches, report only. `npm run sim` (SIM_SEEDS overrides the count).
const SEEDS = Number((globalThis as any).process?.env?.SIM_SEEDS ?? 60);

afterEach(teardownFakes);

const tally = (into: Record<string, number>, key: string) => (into[key] = (into[key] ?? 0) + 1);
const pct = (counts: Record<string, number>, total: number) =>
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${((100 * v) / total).toFixed(0)}%`)
    .join(", ");

it.each([5, 8, 12])("balance report: %i inmates", async (count) => {
  const winners: Record<string, number> = {};
  const causes: Record<string, number> = {};
  const survivors: number[][] = [];
  let deaths = 0;
  let hostile = 0;

  for (let seed = 1; seed <= SEEDS; seed++) {
    setupFakes(seed * 7919 + count);
    const m = await lobby({ count, allBots: true });
    await m.start();
    let counted = 0;
    const record = async () => {
      const room = await m.room();
      const done = room.phase === "ENDED";
      if ((room.phase === "PURGE" || done) && counted < room.day) {
        // Matches that end early count 0 or 1 survivors on the remaining days
        if (done || room.phase === "PURGE") {
          counted = room.day;
          (survivors[room.day - 1] ??= []).push((await m.players()).filter((p) => p.alive).length);
        }
      }
    };
    const room = await m.runUntil((r) => r.phase === "ENDED", record);
    tally(winners, room.winnerType);
    hostile += room.totalHostileActs;
    for (const p of await m.players()) {
      if (p.alive) continue;
      deaths++;
      tally(causes, String(p.deathReason).replace(/ \(.*\)$/, ""));
    }
    teardownFakes();
  }

  const perDay = survivors
    .map((v, i) => `D${i + 1} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)} (n=${v.length})`)
    .join(" · ");
  console.log(
    [
      `\n=== ${count} inmates, ${SEEDS} matches ===`,
      `winners: ${pct(winners, SEEDS)}`,
      `mean alive after day (matches still running): ${perDay}`,
      `deaths per match ${(deaths / SEEDS).toFixed(2)}: ${pct(causes, deaths)}`,
      `hostile acts per match ${(hostile / SEEDS).toFixed(1)}`,
    ].join("\n")
  );
});
