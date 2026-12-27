import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAME_CONFIG } from "../../src/config/game";
import { scenario, setupFakes, teardownFakes } from "../helpers";

beforeEach(() => setupFakes(21));
afterEach(teardownFakes);

type S = Awaited<ReturnType<typeof scenario>>;

const use = (s: S, p: any, mode: string, extra: object = {}) => s.call("useItem", p, { mode, ...extra });
const give = (s: S, p: any, item: string, charges: number) =>
  s.patch(p._id, { item, itemChargesLeft: charges });
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function seatsAreSound(s: S) {
  const alive = (await s.players()).filter((p) => p.alive);
  const seats = alive.map((p) => `${p.floor}:${p.slotIndex}`);
  expect(new Set(seats).size).toBe(seats.length);
  for (let f = 1; f <= (await s.room()).totalFloors; f++) {
    expect(alive.filter((p) => p.floor === f).length).toBe(2);
  }
}

describe("WINCH CABLE", () => {
  async function setup(floor: number) {
    const s = await scenario(6);
    await s.phase("LOCKDOWN");
    const actor = await s.at(floor);
    await give(s, actor, "WINCH_CABLE", 1);
    return { s, actor };
  }

  it("raid swaps seats and keeps two per floor", async () => {
    const { s, actor } = await setup(2);
    await use(s, actor, "WINCH_RAID");
    expect((await s.get(actor)).floor).toBe(1);
    await seatsAreSound(s);
  });

  it("snag moves one pocket ration", async () => {
    const { s, actor } = await setup(2);
    const victim = await s.at(1);
    await s.patch(victim._id, { pocketRations: 1 });
    await use(s, actor, "WINCH_SNAG");
    expect((await s.get(actor)).pocketRations).toBe(1);
    expect((await s.get(victim)).pocketRations).toBe(0);
    await seatsAreSound(s);
  });

  it("snag with nothing to take refunds", async () => {
    const { s, actor } = await setup(2);
    await use(s, actor, "WINCH_SNAG");
    expect(await s.get(actor)).toMatchObject({ itemChargesLeft: 1, energy: 100 });
  });

  it("raid and snag are refused on LVL 01", async () => {
    const { s, actor } = await setup(1);
    await expect(use(s, actor, "WINCH_RAID")).rejects.toThrow("NO LEVEL ABOVE");
    await expect(use(s, actor, "WINCH_SNAG")).rejects.toThrow("NO LEVEL ABOVE");
  });

  it("hoist lock is LVL 01 only and blocks LVL 02", async () => {
    const { s, actor } = await setup(1);
    const below = await s.at(2);
    await give(s, below, "WINCH_CABLE", 1);
    await expect(use(s, below, "WINCH_LOCK")).rejects.toThrow("ONLY AVAILABLE ON LVL 01");
    await use(s, actor, "WINCH_LOCK");
    await expect(use(s, below, "WINCH_RAID")).rejects.toThrow("HOIST-LOCKED");
  });
});

describe("TAINTED CAN", () => {
  async function poisonPlate() {
    const s = await scenario(4);
    const lacer = await s.at(1, 0);
    const eater = await s.at(1, 1);
    await give(s, lacer, "TAINTED_CAN", 1);
    const dish = (await s.room()).tableDishes.find((d: any) => d.ownerId === eater._id);
    await use(s, lacer, "LACE_SLAB", { dishId: dish.id });
    await s.call("takeRation", eater, { dishId: dish.id });
    return { s, eater };
  }
  const dropToLockdown = async (s: S) => {
    await s.phase("DROP", { slabFloor: (await s.room()).totalFloors });
    await s.advance();
  };

  it("damages only at lockdown, then lingers each purge until PILLS", async () => {
    const { s, eater } = await poisonPlate();
    const hp = (await s.get(eater)).hp;
    expect((await s.get(eater)).poisonedPending).toBe(true);
    await dropToLockdown(s);
    expect(await s.get(eater)).toMatchObject({
      hp: hp - GAME_CONFIG.TAINTED_CAN_DAMAGE,
      poisonedPending: false,
      poisonedLingering: true,
    });

    await s.advance(); // purge
    const afterPurge = hp - GAME_CONFIG.TAINTED_CAN_DAMAGE - GAME_CONFIG.TAINTED_CAN_DOT_DAMAGE;
    expect((await s.get(eater)).hp).toBe(afterPurge);

    await s.phase("DROP");
    await give(s, eater, "PILLS", 2);
    await use(s, eater, "CONSUME");
    expect(await s.get(eater)).toMatchObject({
      poisonedLingering: false,
      hp: afterPurge + GAME_CONFIG.PILLS_HP_GAIN,
      itemChargesLeft: 1,
    });
  });

  it("PILLS before lockdown prevent the damage", async () => {
    const { s, eater } = await poisonPlate();
    await give(s, eater, "PILLS", 2);
    await use(s, eater, "CONSUME");
    const hp = (await s.get(eater)).hp;
    await dropToLockdown(s);
    expect((await s.get(eater)).hp).toBe(hp);
  });
});

describe("restraint and intimidation lockouts", () => {
  it("ZIP_TIES block every physical action in LOCKDOWN and expire", async () => {
    const s = await scenario(4);
    await s.phase("LOCKDOWN");
    const attacker = await s.at(1, 0);
    const victim = await s.at(2, 0);
    const binder = await s.at(2, 1);
    await give(s, binder, "ZIP_TIES", 2);
    await s.patch(victim._id, { pocketRations: 1, hunger: 10, item: "WINCH_CABLE", itemChargesLeft: 1 });
    await s.patch(attacker._id, { pocketRations: 1 });
    await use(s, binder, "RESTRAIN");

    for (const attempt of [
      () => s.call("eatPocketRation", victim),
      () => s.call("brawlCellmate", victim),
      () => use(s, victim, "WINCH_SNAG"),
      () => use(s, victim, "WINCH_RAID"),
      () => s.call("proposePact", victim, { targetPlayerId: attacker._id, kind: "SEND_DRINK" }),
    ]) {
      await expect(attempt()).rejects.toThrow("RESTRAINED");
    }

    wait(GAME_CONFIG.ZIP_TIES_LOCKDOWN_MS + 1);
    await s.call("eatPocketRation", victim);
    expect((await s.get(victim)).pocketRations).toBe(0);
  });

  it("ZIP_TIES block the slab during DROP", async () => {
    const s = await scenario(4);
    const binder = await s.at(1, 0);
    const victim = await s.at(1, 1);
    await give(s, binder, "ZIP_TIES", 2);
    await use(s, binder, "RESTRAIN");
    await expect(s.call("takeRation", victim)).rejects.toThrow("RESTRAINED");
    await expect(s.call("hoardRation", victim)).rejects.toThrow("RESTRAINED");
  });

  it("CROWBAR intimidate blocks the slab for its duration only", async () => {
    const s = await scenario(4);
    const bully = await s.at(1, 0);
    const victim = await s.at(1, 1);
    await give(s, bully, "CROWBAR", 1);
    await use(s, bully, "INTIMIDATE");
    await expect(s.call("takeRation", victim)).rejects.toThrow("INTIMIDATED");
    wait(GAME_CONFIG.CROWBAR_INTIMIDATE_MS + 1);
    await s.call("takeRation", victim);
  });

  it("CROWBAR works once a day and recharges next day", async () => {
    const s = await scenario(4);
    const bully = await s.at(1, 0);
    await give(s, bully, "CROWBAR", 1);
    await use(s, bully, "INTIMIDATE");
    await expect(use(s, bully, "INTIMIDATE")).rejects.toThrow("NO ITEM CHARGES");
    await s.phase("PURGE");
    await s.advance();
    expect((await s.get(bully)).itemChargesLeft).toBe(1);
  });
});

describe("attack gates", () => {
  async function pair() {
    const s = await scenario(4);
    const a = await s.at(1, 0);
    const b = await s.at(1, 1);
    return { s, a, b };
  }

  it("is FORCE LOCKED against an innocent on day 1", async () => {
    const { s, a } = await pair();
    await expect(s.call("shoveCellmate", a)).rejects.toThrow("FORCE LOCKED");
  });

  it.each([
    ["starvation", { hunger: 20 }, {}],
    ["grudge", "grudge", {}],
    ["proven justice", {}, { repTier: "FLAGGED" }],
    ["ambush", { alignment: "RAVAGERS" }, {}],
  ] as const)("unlocks on %s", async (name, mine, theirs) => {
    const { s, a, b } = await pair();
    await s.patch(a._id, mine === "grudge" ? { grudgeTargetIds: [b._id] } : { ...mine });
    await s.patch(b._id, { ...theirs });
    if (name === "ambush") await s.phase("DROP", { day: 2 });
    await s.call("shoveCellmate", a);
    expect((await s.get(b)).hp).toBe(GAME_CONFIG.START_HP - GAME_CONFIG.SHOVE_DROP_DMG);
  });

  it("ambush needs day 2 and 65 energy", async () => {
    const { s, a } = await pair();
    await s.patch(a._id, { alignment: "RAVAGERS" });
    await expect(s.call("shoveCellmate", a)).rejects.toThrow("FORCE LOCKED");
    await s.phase("DROP", { day: 2 });
    await s.patch(a._id, { energy: GAME_CONFIG.AMBUSH_MIN_ENERGY - 1 });
    await expect(s.call("shoveCellmate", a)).rejects.toThrow("FORCE LOCKED");
  });

  it("an ambush shove leaves a 1-day blood receipt and floor decal", async () => {
    const { s, a } = await pair();
    await s.patch(a._id, { alignment: "RAVAGERS" });
    await s.phase("DROP", { day: 2 });
    await s.call("shoveCellmate", a);
    await s.phase("PURGE");
    await s.advance();
    expect((await s.get(a)).bloodStained).toBe(true);
    expect((await s.room()).bloodyFloors).toContain(1);
  });
});

describe("kill loot (DEC-014)", () => {
  async function kill(mine: object, theirs: object) {
    const s = await scenario(4);
    await s.phase("LOCKDOWN");
    const a = await s.at(1, 0);
    const b = await s.at(1, 1);
    await s.patch(a._id, { hunger: 10, item: "CROWBAR", itemChargesLeft: 0, ...mine });
    await s.patch(s.roomId, { day: 2 }); // nobody can be killed on Day 1
    await s.patch(b._id, { hp: 5, ...theirs });
    await s.call("brawlCellmate", a);
    expect(await s.get(b)).toMatchObject({ alive: false, pocketRations: 0, itemChargesLeft: 0 });
    return await s.get(a);
  }

  it("takes pocket rations and an unspent item into an empty slot", async () => {
    const a = await kill({ item: "TAINTED_CAN" }, { pocketRations: 2, item: "ZIP_TIES", itemChargesLeft: 2 });
    expect(a).toMatchObject({ pocketRations: 2, item: "ZIP_TIES", itemChargesLeft: 1, weightPenalty: true, repTier: "FLAGGED" });
  });

  it.each(["CROWBAR", "TAINTED_CAN"])("never transfers a %s", async (item) => {
    const a = await kill({ item: "PILLS" }, { item, itemChargesLeft: 1 });
    expect(a).toMatchObject({ item: "PILLS", itemChargesLeft: 0 });
  });
});

describe("SMUGGLER", () => {
  async function delivery(alive: boolean) {
    const s = await scenario(10, { smuggler: true });
    const smuggler = await s.at(1, 0);
    await s.patch(smuggler._id, { subRole: "SMUGGLER", role: "SMUGGLER", alive, hp: alive ? 100 : 0 });
    for (const p of await s.players()) {
      if (p._id !== smuggler._id) await s.patch(p._id, { subRole: "HONEST_HAND", role: "INMATE" });
    }
    await s.phase("DROP", { slabFloor: 5, contrabandIntact: true, smugglerDeliveries: 1 });
    await s.advance();
    return { s, smuggler };
  }

  it("wins on the second intact delivery", async () => {
    const { s } = await delivery(true);
    expect((await s.room()).winnerType).toBe("SMUGGLER");
  });

  it("cannot win once dead, and the public log does not say so", async () => {
    const { s } = await delivery(false);
    expect((await s.room()).phase).toBe("LOCKDOWN");
    const line = (await s.events()).find((e) => e.text.startsWith("CONTRABAND TRAY REACHED"));
    expect(line).toMatchObject({ type: "BREACH" });
    expect(line.text).toContain("UNTOUCHED (2/2)");
  });
});

describe("floor reshuffle", () => {
  it("soft biases never force a back-to-back LVL 01 / bottom", async () => {
    const s = await scenario(12);
    for (let day = 0; day < 4; day++) {
      // Flagged players prefer low floors, trusted ones high floors: maximum soft pressure
      for (const p of await s.players()) {
        await s.patch(p._id, p.floor <= 3 ? { repTier: "FLAGGED" } : { repTier: "CLEAN", trust: 90 });
      }
      const before = await s.players();
      await s.phase("PURGE", { day: 1 });
      await s.advance();
      for (const p of await s.players()) {
        const prev = before.find((q) => q._id === p._id)!.floor;
        expect(prev === 1 && p.floor === 1).toBe(false);
        expect(prev === 6 && p.floor === 6).toBe(false);
      }
    }
  });
});
