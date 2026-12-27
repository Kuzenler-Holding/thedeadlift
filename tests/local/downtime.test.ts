// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localRulesForTests as rules, type LocalRulesRoom } from "../../src/lib/localEngine";
import { GAME_CONFIG } from "../../src/config/game";
import { setupFakes, teardownFakes } from "../helpers";

beforeEach(() => setupFakes(9));
afterEach(teardownFakes);

/** Two inmates per level; the Slab is on LVL 01, so LVL 02 and 03 wait. */
function stage(): LocalRulesRoom {
  const players = Array.from({ length: 6 }, (_, i) => ({
    ...rules.createFreshPlayer({
      id: `p${i}`, nickname: `P${i}`, isBot: false, isHost: i === 0, item: "PILLS",
      chosenPlate: "IRON_SKILLET", preferredDish: "STEW", joinedAt: i,
    } as any),
    floor: Math.floor(i / 2) + 1,
    slotIndex: i % 2,
  }));
  return {
    phase: "DROP", day: 2, maxDays: 5, phaseToken: 1, totalFloors: 3, slabFloor: 1,
    players, events: [], cctvPeeks: [], messages: [], hallucinations: [], activePacts: [],
    bloodyFloors: [], readyPlayerIds: [], bones: [], ledgerOrder: 0, ledgerRavagers: 0,
    smugglerEnabled: false, winnerTags: [], ...rules.buildDailyDishesAndManifest(2, players),
  } as unknown as LocalRulesRoom;
}

const now = () => Date.now();
const texts = (room: LocalRulesRoom, to: string) =>
  room.events.filter((e) => e.visibleOnlyTo === to).map((e) => e.text);

describe("local room activities", () => {
  it("takes effect once, spends a use, and ignores a stale or repeated finish", () => {
    const room = stage();
    const p = room.players[2];
    p.energy = 40;
    const id = rules.startActivityCore(room, p, "REST", now());
    expect(p.energy).toBe(40);
    rules.finishActivityCore(room, p, "other", now());
    rules.finishActivityCore(room, p, id, now());
    rules.finishActivityCore(room, p, id, now());
    expect(p.energy).toBe(55);
    expect(p.freeActionsUsed).toEqual(["REST"]);
    expect(() => rules.startActivityCore(room, p, "REST", now())).toThrow("ALREADY DONE");
  });

  it.each([
    ["the Slab arrives", (r: LocalRulesRoom) => (r.slabFloor = 2)],
    ["the phase changes", (r: LocalRulesRoom) => (r.phase = "LOCKDOWN")],
    ["a blow lands", (r: LocalRulesRoom) => (r.players[2].hp -= 5)],
    ["they walk away", (r: LocalRulesRoom) => (r.players[2].posX = 0)],
  ])("cancels at no cost when %s", (_name, disturb) => {
    const room = stage();
    const p = room.players[2];
    const id = rules.startActivityCore(room, p, "SEARCH", now());
    disturb(room);
    const before = [p.hunger, p.energy];
    rules.finishActivityCore(room, p, id, now());
    expect([p.hunger, p.energy]).toEqual(before);
    expect(p.freeActionsUsed).toEqual([]);
  });

  it("allows three actions a day", () => {
    const room = stage();
    const p = room.players[2];
    p.freeActionsUsed = ["REST", "SEARCH", "LISTEN"];
    p.bloodStained = true;
    expect(() => rules.startActivityCore(room, p, "WASH", now())).toThrow("NO ACTIONS LEFT");
  });
});

describe("local neighbours", () => {
  it("shows an eyewitness who took a plate", () => {
    const room = stage();
    const [thief, owner, watcher] = room.players;
    rules.lookCore(room, watcher, "ABOVE", now());
    rules.applyDishTheftSideEffects(room, thief, owner.id, "SOUP", now(), "VANISHED");
    expect(texts(room, watcher.id)).toContain("EYEWITNESS // P0 TOOK SOUP ON LVL 01.");
  });

  it.each([
    [false, GAME_CONFIG.VOUCH_TRUST_GAIN],
    [true, -GAME_CONFIG.VOUCH_TRUST_LOSS],
  ])("settles a vouch at the blackout (caught %s)", (caught, delta) => {
    const room = stage();
    const target = room.players[0];
    const voucher = room.players[2];
    target.repTier = "FLAGGED";
    const trust = voucher.trust;
    rules.vouchCore(room, voucher, target, now());
    expect(target.repTier).toBe("SUSPECT");
    Object.assign(target, { stoleToday: caught, caughtToday: caught });
    rules.settleLedgerForRoom(room);
    rules.settleLedgerForRoom(room);
    expect(voucher.trust).toBe(Math.min(100, trust + delta));
  });

  it("patches up and shares, which is a deed only for the hungry", () => {
    const room = stage();
    const [, , a, b] = room.players;
    b.hp = 70;
    b.hunger = 30;
    a.pocketRations = 1;
    rules.patchUpCore(room, a, now());
    rules.shareFoodCore(room, a, now());
    expect([b.hp, b.pocketRations, a.pocketRations, a.deedToday]).toEqual([82, 1, 0, true]);
  });
});

describe("local bones", () => {
  function wager() {
    const room = stage();
    const [, , a, b] = room.players;
    a.energy = b.energy = 50;
    const id = rules.offerBonesCore(room, a, now());
    return { room, a, b, id };
  }

  it("moves the stake once both have thrown", () => {
    const { room, a, b, id } = wager();
    rules.respondBonesCore(room, b, true, now());
    rules.pickBonesCore(room, a, "SKULL", now());
    rules.pickBonesCore(room, b, "RIB", now());
    rules.expireBonesCore(room, id, "PICKING", now());
    expect([a.energy, b.energy]).toEqual([60, 40]);
    expect([a.freeActionsUsed, b.freeActionsUsed]).toEqual([["BONES"], ["BONES"]]);
  });

  it("counts a missing throw as a loss, and nothing when neither throws", () => {
    const one = wager();
    rules.respondBonesCore(one.room, one.b, true, now());
    rules.pickBonesCore(one.room, one.b, "FIST", now());
    rules.expireBonesCore(one.room, one.id, "PICKING", now());
    expect([one.a.energy, one.b.energy]).toEqual([40, 60]);

    const none = wager();
    rules.respondBonesCore(none.room, none.b, true, now());
    rules.expireBonesCore(none.room, none.id, "PICKING", now());
    expect([none.a.energy, none.b.energy, none.a.freeActionsUsed]).toEqual([50, 50, []]);
  });

  it("ignores a stale answer timer and lapses when the Slab arrives", () => {
    const { room, a, b, id } = wager();
    rules.respondBonesCore(room, b, true, now());
    rules.expireBonesCore(room, id, "OFFERED", now());
    expect(room.bones[0].status).toBe("PICKING");
    room.slabFloor = 2;
    expect(() => rules.pickBonesCore(room, a, "RIB", now())).toThrow();
    rules.expireBonesCore(room, id, "PICKING", now());
    expect([room.bones.length, a.energy, b.energy]).toEqual([0, 50, 50]);
  });
});
