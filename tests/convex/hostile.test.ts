import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getHostileTargets } from "../../src/config/game";
import { scenario, setupFakes, teardownFakes } from "../helpers";

describe("getHostileTargets", () => {
  it("scales with the RAVAGER head count", () => {
    expect(getHostileTargets(5, 5)).toEqual({ parity: 9, dominance: 12 });
    expect(getHostileTargets(8, 5)).toEqual({ parity: 21, dominance: 28 });
    expect(getHostileTargets(12, 5)).toEqual({ parity: 33, dominance: 44 });
  });
  it("grows more slowly than the match length", () => {
    expect(getHostileTargets(8, 7)).toEqual({ parity: 22, dominance: 30 });
    expect(getHostileTargets(8, 10)).toEqual({ parity: 24, dominance: 31 });
  });
});

describe("team hostile total", () => {
  beforeEach(() => setupFakes(9));
  afterEach(teardownFakes);

  async function steal(alignment: "ORDER" | "RAVAGERS") {
    const s = await scenario(4);
    const thief = await s.at(1, 0);
    const owner = await s.at(2, 0);
    await s.patch(thief._id, { alignment, hunger: 10 });
    const dish = (await s.room()).tableDishes.find((d: any) => d.ownerId === owner._id);
    await s.call("takeRation", thief, { dishId: dish.id });
    return { s, thief };
  }

  it("ignores ORDER theft, which still costs the thief", async () => {
    const { s, thief } = await steal("ORDER");
    expect((await s.room()).totalHostileActs).toBe(0);
    expect(await s.get(thief)).toMatchObject({ hostileActs: 1, codeBroken: true });
  });

  it("counts RAVAGER theft, published only at the blackout", async () => {
    const { s, thief } = await steal("RAVAGERS");
    expect((await s.room()).totalHostileActs).toBe(1);
    expect((await s.state(thief)).totalHostileActs).toBe(0);
    await s.phase("LOCKDOWN");
    await s.advance();
    expect((await s.state(thief)).totalHostileActs).toBe(1);
  });

  it.each(["ORDER", "RAVAGERS"] as const)("applies to a sealed plate (%s)", async (alignment) => {
    const s = await scenario(4);
    const p = await s.at(1, 0);
    await s.patch(p._id, { alignment, pendingThermal: true });
    await s.phase("LOCKDOWN", { thermalEndsAt: undefined });
    await s.call("resolveThermal", p, { choice: "SEAL" });
    expect((await s.room()).totalHostileActs).toBe(alignment === "RAVAGERS" ? 1 : 0);
  });
});
