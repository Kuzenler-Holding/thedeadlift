import { expect } from "vitest";
import { ledgerWinner } from "../src/lib/rules";
import type { Match } from "./helpers";

const within = (v: number, lo: number, hi: number, what: string) =>
  expect(v >= lo && v <= hi, `${what}=${v}`).toBe(true);

/** Returns an observer to call after every scheduler step. */
export function invariantChecker(m: Match) {
  let lastToken = -1;
  let lastPhase = "";
  let lastFloorsTotal = 0;
  const floorsBeforeReshuffle = new Map<string, number>();
  const corpses = new Map<string, string>();

  return async () => {
    const room = await m.room();
    const players = await m.players();
    const alive = players.filter((p) => p.alive);
    const where = `day ${room.day} ${room.phase} floor ${room.slabFloor}`;

    expect(room.phaseToken, where).toBeGreaterThanOrEqual(lastToken);
    if (room.phase !== lastPhase && lastPhase) expect(room.phaseToken, where).toBeGreaterThan(lastToken);

    for (const p of players) {
      within(p.hp, 0, 115, `${where} hp`);
      within(p.hunger, 0, 100, `${where} hunger`);
      within(p.energy, 0, 100, `${where} energy`);
      within(p.trust, 0, 100, `${where} trust`);
      within(p.panic, 0, 100, `${where} panic`);
      expect(p.pocketRations, where).toBeGreaterThanOrEqual(0);
      expect(p.itemChargesLeft, where).toBeGreaterThanOrEqual(0);
      const frozen = JSON.stringify([p.alive, p.hunger, p.energy, p.pocketRations, p.lastAction, p.stats]);
      const before = corpses.get(p._id);
      if (before) expect(frozen, `${where} dead ${p.nickname} acted`).toBe(before);
      else if (!p.alive) corpses.set(p._id, frozen);
    }

    if (room.phase !== "ENDED") {
      expect(alive.length, where).toBeGreaterThanOrEqual(2);
      const seats = new Set<string>();
      for (const p of alive) {
        within(p.floor, 1, room.totalFloors, `${where} floor`);
        within(p.slotIndex, 0, 1, `${where} slot`);
        const seat = `${p.floor}:${p.slotIndex}`;
        expect(seats.has(seat), `${where} duplicate seat ${seat}`).toBe(false);
        seats.add(seat);
      }
    }

    if (room.phase === "CHAPTER_CARD" && lastPhase !== "CHAPTER_CARD") {
      expect(room.totalFloors, where).toBe(Math.ceil(alive.length / 2));
      const solos = Array.from({ length: room.totalFloors }, (_, i) => i + 1).filter(
        (f) => alive.filter((p) => p.floor === f).length === 1
      );
      expect(solos.length, where).toBe(alive.length % 2);
      if (room.day > 1 && room.totalFloors >= 3) {
        for (const p of alive) {
          const prev = floorsBeforeReshuffle.get(p._id);
          expect(prev === 1 && p.floor === 1, `${where} ${p.nickname} LVL01 twice`).toBe(false);
          expect(
            prev === lastFloorsTotal && p.floor === room.totalFloors,
            `${where} ${p.nickname} bottom twice`
          ).toBe(false);
        }
      }
    }
    if (room.phase === "PURGE") {
      for (const p of alive) floorsBeforeReshuffle.set(p._id, p.floor);
      lastFloorsTotal = room.totalFloors;
    }

    if (room.phase === "ENDED") checkOutcome(room, players);
    lastToken = room.phaseToken;
    lastPhase = room.phase;
  };
}

/** winnerType must follow DEC-014 / DEC-023. Takes a room doc or a client state. */
export function checkOutcome(room: any, players: any[]) {
  const alive = players.filter((p) => p.alive);
  const order = alive.filter((p) => p.alignment === "ORDER").length;
  const ravagerMembers = players.filter((p) => p.alignment === "RAVAGERS").length;
  const byLedger = ledgerWinner({
    orderPoints: room.ledger?.order ?? room.ledgerOrder ?? 0,
    ravagerPoints: room.ledger?.ravagers ?? room.ledgerRavagers ?? 0,
    orderMembers: players.length - ravagerMembers,
    ravagerMembers,
    aliveRavagers: alive.length - order,
  });
  // Nobody can bank more than one point per day
  for (const p of players) within(p.ledgerPoints ?? 0, 0, room.day, "ledgerPoints");
  switch (room.winnerType) {
    case "SMUGGLER":
      expect(players.find((p) => p.role === "SMUGGLER")?.alive).toBe(true);
      break;
    case "ALL_DEAD":
      expect(alive.length).toBe(0);
      break;
    case "LAST_ALIVE":
      expect(alive.length).toBe(1);
      break;
    case "RAVAGERS_WIN":
      if (order === 0) expect(room.day).toBeGreaterThanOrEqual(3);
      else {
        expect(room.day).toBe(room.maxDays);
        expect(byLedger).toBe("RAVAGERS_WIN");
      }
      break;
    case "ORDER_WIN":
      expect(room.day).toBe(room.maxDays);
      expect(alive.length).toBeGreaterThan(1);
      expect(byLedger).toBe("ORDER_WIN");
      break;
    default:
      throw new Error(`unexpected winnerType ${room.winnerType}`);
  }
}
