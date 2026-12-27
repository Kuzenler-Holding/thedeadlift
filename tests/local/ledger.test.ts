// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localRulesForTests as rules, type LocalRulesRoom } from "../../src/lib/localEngine";
import { setupFakes, teardownFakes } from "../helpers";

beforeEach(() => setupFakes(9));
afterEach(teardownFakes);

/** Two inmates per level, DROP on LVL 01 (an odd count leaves a solo cell). */
function stage(count = 4): LocalRulesRoom {
  const players = Array.from({ length: count }, (_, i) => ({
    ...rules.createFreshPlayer({
      id: `p${i}`, nickname: `P${i}`, isBot: false, isHost: i === 0, item: "PILLS",
      chosenPlate: "IRON_SKILLET", preferredDish: "STEW", joinedAt: i,
    } as any),
    floor: Math.floor(i / 2) + 1,
    slotIndex: i % 2,
  }));
  const built = rules.buildDailyDishesAndManifest(1, players);
  return {
    phase: "DROP", day: 1, maxDays: 5, phaseToken: 1, totalFloors: Math.ceil(count / 2), slabFloor: 1,
    players, events: [], cctvPeeks: [], messages: [], hallucinations: [], activePacts: [],
    bloodyFloors: [], readyPlayerIds: [], bones: [], ledgerOrder: 0, ledgerRavagers: 0, smugglerEnabled: false,
    winnerTags: [], ...built,
  } as unknown as LocalRulesRoom;
}

const theft = (room: LocalRulesRoom, thief: number, owner: number) =>
  rules.applyDishTheftSideEffects(room, room.players[thief], room.players[owner].id, "PLATE", Date.now(), "VANISHED");

describe("local ledger", () => {
  it("banks once and ignores ORDER theft", () => {
    const room = stage();
    room.players[0].alignment = "RAVAGERS";
    theft(room, 0, 2);
    theft(room, 1, 3);
    rules.settleLedgerForRoom(room);
    rules.settleLedgerForRoom(room);
    expect([room.ledgerOrder, room.ledgerRavagers, room.players[0].ledgerPoints]).toEqual([0, 1, 1]);
  });

  it("voids solo-cell theft on an odd count", () => {
    const room = stage(5);
    room.players[4].alignment = "RAVAGERS";
    theft(room, 4, 0);
    rules.settleLedgerForRoom(room);
    expect(room.ledgerRavagers).toBe(0);
  });

  it("voids a CCTV-proven theft and rewards the watcher", () => {
    const room = stage();
    room.players[0].alignment = "RAVAGERS";
    const dish = room.tableDishes.find((d) => d.ownerId === "p2")!;
    Object.assign(dish, { eaten: true, eatenBy: "P0", eatenFloor: 1 });
    theft(room, 0, 2);
    rules.flagThievesCaughtOnCctv(room, 1, "p2", Date.now());
    rules.settleLedgerForRoom(room);
    expect([room.ledgerOrder, room.ledgerRavagers]).toEqual([1, 0]);
  });

  it("counts lowering food but not a timed-out dump, and sealing as a crime", () => {
    const room = stage();
    const [giver, slow, sealer] = room.players;
    giver.pocketRations = 1;
    rules.executePassRationDownCore(room, giver, Date.now());
    slow.pendingThermal = true;
    rules.resolveThermalForPlayer(room, slow, "DUMP", Date.now(), true);
    sealer.alignment = "RAVAGERS";
    sealer.pendingThermal = true;
    rules.resolveThermalForPlayer(room, sealer, "SEAL", Date.now());
    rules.settleLedgerForRoom(room);
    expect([giver.ledgerPoints, slow.ledgerPoints, sealer.ledgerPoints]).toEqual([1, 0, 1]);
  });

  it("counts framed plates and warrants", () => {
    const room = stage();
    const [framer, suspect, enforcer] = room.players;
    Object.assign(framer, { alignment: "RAVAGERS", subRole: "SABOTEUR" });
    const food = room.tableDishes.filter((d) => d.itemCategory !== "DRINK");
    rules.executeFrameDishesCore(room, framer, food[0].id, food[1].id, Date.now());
    enforcer.subRole = "ENFORCER";
    room.players[3].repTier = "FLAGGED";
    rules.executeIssueWarrantCore(room, enforcer, Date.now());
    rules.settleLedgerForRoom(room);
    expect([framer.ledgerPoints, enforcer.ledgerPoints, suspect.ledgerPoints]).toEqual([1, 1, 0]);
  });

  it("rewards the keeper of a pact and voids a breaker", () => {
    const room = stage();
    const [a, b, c, d] = room.players;
    const pact = { id: "1", day: 1, fromFloor: 2, toFloor: 1, kind: "HOLD_THIEF", status: "ACTIVE", createdAt: 0 };
    room.activePacts = [{ ...pact, fromId: c.id, toId: a.id }, { ...pact, id: "2", fromId: d.id, toId: b.id }] as any;
    b.alignment = "RAVAGERS";
    Object.assign(room.tableDishes.find((x) => x.ownerId === c.id)!, { eaten: true, eatenBy: b.nickname, eatenFloor: 1 });
    theft(room, 1, 2);
    rules.evaluateActivePactsAtPurge(room, Date.now());
    rules.settleLedgerForRoom(room);
    expect(room.players.map((p) => p.ledgerPoints)).toEqual([1, 0, 0, 0]);
  });

  it("accuses: right, wrong and refusals", () => {
    const room = stage();
    const [thief, mate, far] = room.players;
    theft(room, 0, 2);
    const accuse = (by: typeof far, target: typeof far) =>
      rules.executeAccuseCore(room, by, target, Date.now());
    expect(() => accuse(far, thief)).toThrow("LOCKDOWN");
    room.phase = "LOCKDOWN";
    expect(() => accuse(far, far)).toThrow("YOURSELF");
    expect(accuse(far, thief)).toBe(true);
    expect(thief).toMatchObject({ repTier: "FLAGGED", caughtToday: true });
    expect(() => accuse(far, mate)).toThrow("PER DAY");
    const trust = mate.trust;
    expect(accuse(mate, far)).toBe(false);
    expect(mate.trust).toBe(trust - 15);
    rules.settleLedgerForRoom(room);
    expect(far.ledgerPoints).toBe(1);
  });

  it("settles before judging an early ending; the dead score nothing", () => {
    const room = stage();
    const [last, dead] = room.players;
    last.alignment = "RAVAGERS";
    last.crimeToday = true;
    dead.deedToday = true;
    for (const p of room.players.slice(1)) p.alive = false;
    rules.finalizeMatch(room, "LAST_ALIVE", Date.now());
    expect([room.ledgerOrder, room.ledgerRavagers, last.ledgerPoints, dead.ledgerPoints]).toEqual([0, 1, 1, 0]);
  });

  it("gives a tie to the ORDER and leaves shorted plates off the table", () => {
    const room = stage();
    room.players[0].alignment = "RAVAGERS";
    room.players[1].alignment = "RAVAGERS";
    room.ledgerOrder = 2;
    room.ledgerRavagers = 2;
    expect(rules.evaluateEndOutcomes(room, "SURVIVORS").winnerType).toBe("ORDER_WIN");
    room.players[2].shortedToday = true;
    const built = rules.buildDailyDishesAndManifest(2, room.players);
    expect(built.manifest.map((m) => m.ownerId).sort()).toEqual(["p0", "p1", "p3"]);
  });
});
