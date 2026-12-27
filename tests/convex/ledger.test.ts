import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { shortedPlateCount } from "../../src/lib/rules";
import { lobby, scenario, setupFakes, teardownFakes } from "../helpers";

beforeEach(() => setupFakes(9));
afterEach(teardownFakes);

type Scene = Awaited<ReturnType<typeof scenario>>;

/** Thief on LVL 01 slot 0 takes the plate of the inmate below. */
async function steal(s: Scene, fields: Record<string, unknown> = {}) {
  const thief = await s.at(1, 0);
  const owner = await s.at(2, 0);
  await s.patch(thief._id, { hunger: 10, ...fields });
  const dish = (await s.room()).tableDishes.find((d: any) => d.ownerId === owner._id);
  await s.call("takeRation", thief, { dishId: dish.id });
  return { thief, owner };
}

async function blackout(s: Scene) {
  await s.phase("LOCKDOWN", { thermalEndsAt: undefined });
  await s.advance();
}

const totals = async (s: Scene) => {
  const r = await s.room();
  return [r.ledgerOrder ?? 0, r.ledgerRavagers ?? 0];
};

describe("pit ledger", () => {
  it("banks a RAVAGER crime only at the blackout, once", async () => {
    const s = await scenario(4);
    const { thief } = await steal(s, { alignment: "RAVAGERS" });
    expect((await s.state(thief)).self).toMatchObject({ scoringToday: true, ledgerPoints: 0 });
    expect((await s.state(thief)).ledger).toEqual({ order: 0, ravagers: 0 });
    await blackout(s);
    expect((await s.state(thief)).ledger).toEqual({ order: 0, ravagers: 1 });
    expect((await s.get(thief)).ledgerPoints).toBe(1);
  });

  it("scores nothing for ORDER theft", async () => {
    const s = await scenario(4);
    await steal(s);
    await blackout(s);
    expect(await totals(s)).toEqual([0, 0]);
  });

  it("voids a solo-cell theft", async () => {
    const s = await scenario(5);
    const all = await s.players();
    const solo = all.find((p) => all.filter((q) => q.floor === p.floor).length === 1)!;
    const owner = all.find((p) => p.floor !== solo.floor)!;
    await s.patch(solo._id, { alignment: "RAVAGERS", hunger: 10 });
    await s.patch(s.roomId, { slabFloor: solo.floor });
    const dish = (await s.room()).tableDishes.find((d: any) => d.ownerId === owner._id);
    await s.call("takeRation", solo, { dishId: dish.id });
    expect((await s.get(solo)).caughtToday).toBe(true);
    await blackout(s);
    expect(await totals(s)).toEqual([0, 0]);
  });

  it("voids a theft proven by CCTV and counts the proof as a deed", async () => {
    const s = await scenario(4);
    const { thief } = await steal(s, { alignment: "RAVAGERS" });
    const watcher = await s.at(2, 0);
    await s.call("peekCctv", watcher);
    expect((await s.get(thief)).caughtToday).toBe(true);
    await blackout(s);
    expect(await totals(s)).toEqual([1, 0]);
  });

  it("counts lowering food, not a timed-out dump", async () => {
    const s = await scenario(4);
    const giver = await s.at(1, 0);
    const slow = await s.at(1, 1);
    await s.patch(giver._id, { pocketRations: 1 });
    await s.patch(slow._id, { pendingThermal: true });
    await s.call("passRationDown", giver);
    await blackout(s);
    expect((await s.get(giver)).ledgerPoints).toBe(1);
    expect((await s.get(slow)).ledgerPoints).toBe(0);
  });

  it("counts a sealed plate as a crime", async () => {
    const s = await scenario(4);
    const p = await s.at(1, 0);
    await s.patch(p._id, { alignment: "RAVAGERS", pendingThermal: true });
    await s.phase("LOCKDOWN", { thermalEndsAt: undefined });
    await s.call("resolveThermal", p, { choice: "SEAL" });
    await s.advance();
    expect(await totals(s)).toEqual([0, 1]);
  });

  it.each(["ORDER", "RAVAGERS"] as const)("counts a warrant on a suspect (%s)", async (alignment) => {
    const s = await scenario(4);
    const enforcer = await s.at(1, 0);
    await s.patch(enforcer._id, { subRole: "ENFORCER", alignment });
    await s.patch((await s.at(1, 1))._id, { repTier: "FLAGGED" });
    await s.call("issueWarrant", enforcer);
    await blackout(s);
    expect(await totals(s)).toEqual(alignment === "ORDER" ? [1, 0] : [0, 0]);
  });

  it("counts framed plates as a crime", async () => {
    const s = await scenario(4);
    const p = await s.at(1, 0);
    await s.patch(p._id, { alignment: "RAVAGERS", subRole: "SABOTEUR", energy: 100 });
    const food = (await s.room()).tableDishes.filter((d: any) => d.itemCategory !== "DRINK");
    await s.call("frameDishes", p, { dishIdA: food[0].id, dishIdB: food[1].id });
    await blackout(s);
    expect(await totals(s)).toEqual([0, 1]);
  });

  it("gives the keeper of a pact a deed and nothing to a breaker", async () => {
    const pact = (day: number, from: any, to: any) => ({
      id: "p1", day, fromId: from._id, toId: to._id, fromName: from.nickname, toName: to.nickname, fromFloor: from.floor, toFloor: to.floor,
      kind: "HOLD_THIEF", status: "ACTIVE",
    });
    const s = await scenario(4);
    const to = await s.at(1, 0);
    const from = await s.at(2, 0);
    await s.patch(s.roomId, { activePacts: [pact((await s.room()).day, from, to)] });
    await blackout(s);
    expect((await s.get(to)).ledgerPoints).toBe(1);
    expect(await totals(s)).toEqual([1, 0]);

    teardownFakes();
    setupFakes(10);
    const b = await scenario(4);
    const breaker = await b.at(1, 0);
    const partner = await b.at(2, 0);
    await b.patch(b.roomId, { activePacts: [pact((await b.room()).day, partner, breaker)] });
    await steal(b, { alignment: "RAVAGERS" });
    await blackout(b);
    expect((await b.get(breaker)).ledgerPoints).toBe(0);
  });

  it("gives nothing to someone who dies at the blackout", async () => {
    const s = await scenario(5);
    const giver = await s.at(1, 0);
    await s.patch(giver._id, { pocketRations: 1 });
    await s.call("passRationDown", giver);
    await s.patch(giver._id, { hp: 1, hunger: 0 });
    await blackout(s);
    expect(await s.get(giver)).toMatchObject({ alive: false, ledgerPoints: 0 });
    expect(await totals(s)).toEqual([0, 0]);
  });

  it("settles the last day before judging an early ending", async () => {
    const s = await scenario(4);
    const { thief } = await steal(s, { alignment: "RAVAGERS" });
    for (const p of await s.players()) {
      if (p._id !== thief._id) await s.patch(p._id, { alive: false });
    }
    await s.phase("PRE_DROP");
    await s.advance();
    expect((await s.room()).winnerType).toBe("LAST_ALIVE");
    expect(await totals(s)).toEqual([0, 1]);
    expect((await s.get(thief)).ledgerPoints).toBe(1);
  });

  it.each([
    [2, 2, "ORDER_WIN"],
    [2, 3, "RAVAGERS_WIN"],
  ])("judges the final day on averages (ORDER %i, RAVAGERS %i)", async (order, ravagers, winner) => {
    const s = await scenario(4);
    await s.patch((await s.at(1, 0))._id, { alignment: "RAVAGERS", ledgerPoints: 2 });
    await s.patch((await s.at(2, 0))._id, { alignment: "RAVAGERS", ledgerPoints: 1 });
    await s.patch(s.roomId, { day: 5, ledgerOrder: order, ledgerRavagers: ravagers });
    await s.phase("PURGE");
    await s.advance();
    expect((await s.room()).winnerType).toBe(winner);
    const end = await s.state(await s.at(1, 0));
    const winners = end.dossier.filter((d: any) => d.isWinner);
    // personal payout: ORDER needs a scored day, RAVAGERS need two
    expect(winners).toHaveLength(winner === "RAVAGERS_WIN" ? 1 : 0);
  });
});

describe("accusing", () => {
  async function ready() {
    const s = await scenario(4);
    const { thief } = await steal(s, { alignment: "RAVAGERS" });
    await s.phase("LOCKDOWN", { thermalEndsAt: undefined });
    const mate = await s.at(1, 1);
    const far = await s.at(2, 0);
    const accuse = (by: any, target: any) =>
      s.call("accuse", by, { targetPlayerId: String(target._id) });
    return { s, thief, mate, far, accuse };
  }

  it("catches a thief: flagged, day voided, accuser gains", async () => {
    const { s, thief, far, accuse } = await ready();
    const trust = (await s.get(far)).trust;
    await accuse(far, thief);
    expect(await s.get(thief)).toMatchObject({ repTier: "FLAGGED", caughtToday: true });
    expect(await s.get(far)).toMatchObject({ trust: trust + 10, accuseChargesLeft: 1 });
    const seen = (await s.state(thief)).events.map((e: any) => e.text).find((t: string) => t.startsWith("ACCUSATION"));
    expect(seen).toContain("ACCUSATION RIGHT");
    expect(seen).not.toMatch(/RAVAGER|ORDER/);
    await s.advance();
    expect(await totals(s)).toEqual([1, 0]);
  });

  it("punishes a wrong call", async () => {
    const { s, mate, far, accuse } = await ready();
    const trust = (await s.get(far)).trust;
    await accuse(far, mate);
    expect(await s.get(far)).toMatchObject({ trust: trust - 15, repTier: "SUSPECT" });
    expect((await s.events()).some((e) => e.text.startsWith("ACCUSATION WRONG") && !e.visibleOnlyTo)).toBe(true);
  });

  it("refuses bad accusations", async () => {
    const { s, thief, mate, far, accuse } = await ready();
    await expect(accuse(far, far)).rejects.toThrow("YOURSELF");
    await s.patch(far._id, { restrainedUntil: Date.now() + 60_000 });
    await expect(accuse(far, thief)).rejects.toThrow("RESTRAINED");
    await s.patch(far._id, { restrainedUntil: 0, accuseChargesLeft: 0 });
    await expect(accuse(far, thief)).rejects.toThrow("NO ACCUSATIONS LEFT");
    await accuse(mate, thief);
    await expect(accuse(mate, thief)).rejects.toThrow("PER DAY");
    await s.patch(far._id, { alive: false, accuseChargesLeft: 2 });
    await expect(accuse(far, thief)).rejects.toThrow("DEAD");
    await expect(accuse(thief, far)).rejects.toThrow("DEAD");
    await s.phase("DROP");
    await expect(accuse(thief, mate)).rejects.toThrow("LOCKDOWN");
  });
});

describe("short rations in a match", () => {
  it.each([5, 8, 11])("rotates the missing plates among %i inmates", async (count) => {
    const m = await lobby({ count, allBots: true });
    await m.start();
    let checked = 0;
    let before = new Map<string, number>();
    await m.runUntil((r) => r.phase === "ENDED", async () => {
      const r = await m.room();
      if (r.phase !== "CHAPTER_CARD" || r.day === checked) return;
      checked = r.day;
      const alive = (await m.players()).filter((p) => p.alive);
      const short = alive.filter((p) => p.shortedToday);
      expect(short).toHaveLength(shortedPlateCount(r.day, alive.length));
      for (const p of short) {
        expect(r.tableDishes.some((d: any) => d.ownerId === p._id)).toBe(false);
        expect(r.manifest.some((e: any) => e.ownerId === p._id)).toBe(false);
        for (const q of alive.filter((q) => !q.shortedToday)) {
          expect(before.get(p._id) ?? 0).toBeLessThanOrEqual(before.get(q._id) ?? 0);
        }
      }
      before = new Map(alive.map((p) => [p._id, p.timesShorted ?? 0]));
    });
    expect(checked).toBeGreaterThan(1);
  });

  it("pays a shorted inmate more for scraping and pours a full drink", async () => {
    const s = await scenario(4);
    const p = await s.at(1, 0);
    await s.patch(p._id, { shortedToday: true, hunger: 20, item: "PILLS" });
    const view = await s.state(p);
    expect(view.slab.tableDishes.find((d: any) => d.itemCategory === "DRINK").effectivePotencyPct).toBe(100);
    await s.patch(s.roomId, { rationsRemaining: 0 });
    await s.call("scrapeTray", p);
    expect((await s.get(p)).hunger).toBe(40);
  });
});
