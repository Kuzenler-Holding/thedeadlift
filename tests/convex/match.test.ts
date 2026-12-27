import { afterEach, describe, expect, it } from "vitest";
import { lobby, setupFakes, teardownFakes, type LobbyOptions } from "../helpers";
import { invariantChecker } from "../invariants";

afterEach(teardownFakes);

async function playToEnd(seed: number, opts: LobbyOptions) {
  setupFakes(seed);
  const m = await lobby(opts);
  await m.start();
  const check = invariantChecker(m);
  await check();
  const room = await m.runUntil((r) => r.phase === "ENDED", check);
  expect((await m.players()).length).toBe(opts.count);
  expect(room.winnerType).toBeTruthy();
}

describe("bot matches run to ENDED with invariants intact", () => {
  for (const count of [4, 5, 8, 12]) {
    it.each([1, 2, 3, 4, 5, 6])(`${count} inmates, seed %i`, async (seed) => {
      await playToEnd(seed * 101 + count, { count, allBots: true });
    });
  }
  it.each([7, 8, 9])("12 inmates with SMUGGLER, seed %i", async (seed) => {
    await playToEnd(seed, { count: 12, allBots: true, smuggler: true });
  });
  it("one host plus bot fill seats 8", async () => {
    setupFakes(11);
    const m = await lobby({ count: 1, fillWithBots: true });
    await m.start();
    const check = invariantChecker(m);
    await m.runUntil((r) => r.phase === "ENDED", check);
    expect((await m.players()).length).toBe(8);
  });
});
