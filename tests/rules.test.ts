import { describe, expect, it } from "vitest";
import {
  accusationOutcome,
  isScoringToday,
  fadedReputation,
  ledgerWinner,
  selectShorted,
  settleLedger,
  shortedPlateCount,
  strikeHp,
  witnessedThieves,
} from "../src/lib/rules";

describe("ledger settling", () => {
  it("gives each living inmate at most one point, for their own side", () => {
    const out = settleLedger([
      { alive: true, alignment: "RAVAGERS", crimeToday: true, deedToday: true },
      { alive: true, alignment: "RAVAGERS", deedToday: true },
      { alive: true, alignment: "ORDER", crimeToday: true },
      { alive: true, alignment: "ORDER", deedToday: true },
      { alive: false, alignment: "ORDER", deedToday: true },
      { alive: false, alignment: "RAVAGERS", crimeToday: true },
    ]);
    expect(out).toMatchObject({ order: 1, ravagers: 1 });
    expect(out.scorers).toHaveLength(2);
  });

  it("voids a caught RAVAGER's day but not an ORDER deed", () => {
    expect(isScoringToday({ alignment: "RAVAGERS", crimeToday: true, caughtToday: true })).toBe(false);
    expect(isScoringToday({ alignment: "ORDER", deedToday: true, caughtToday: true })).toBe(true);
  });
});

describe("ledger winner", () => {
  const base = { aliveRavagers: 1 };
  it("goes to the side with more points, ties to the ORDER", () => {
    expect(ledgerWinner({ ...base, orderPoints: 6, ravagerPoints: 4 })).toBe("ORDER_WIN");
    expect(ledgerWinner({ ...base, orderPoints: 6, ravagerPoints: 9 })).toBe("RAVAGERS_WIN");
    expect(ledgerWinner({ ...base, orderPoints: 5, ravagerPoints: 5 })).toBe("ORDER_WIN");
  });
  it("goes to the ORDER when no RAVAGER survived", () => {
    expect(ledgerWinner({ ...base, aliveRavagers: 0, orderPoints: 0, ravagerPoints: 9 })).toBe("ORDER_WIN");
  });
});

it("accusations reward the right call and cost the wrong one", () => {
  expect(accusationOutcome(true)).toEqual({ right: true, accuserTrustDelta: 10 });
  expect(accusationOutcome(false)).toEqual({ right: false, accuserTrustDelta: -15 });
});

describe("short rations", () => {
  it("sends every plate on day 1 and never rounds up", () => {
    for (const n of [2, 3, 5, 7, 8, 11, 12]) {
      expect(shortedPlateCount(1, n)).toBe(0);
      expect(shortedPlateCount(4, n)).toBe(Math.floor(n * 0.25));
      expect(shortedPlateCount(30, n)).toBe(Math.floor(n * 0.25));
    }
  });

  it.each([5, 7, 8, 12])("rotates fairly across %i inmates", (n) => {
    const inmates = Array.from({ length: n }, () => ({ timesShorted: 0 }));
    for (let day = 2; day <= 30; day++) {
      for (const p of selectShorted(inmates, day)) p.timesShorted++;
      const times = inmates.map((p) => p.timesShorted);
      expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(1);
    }
  });
});

it("only counts thefts a viewer could have seen", () => {
  const dish = { eaten: true, eatenBy: "A", eatenFloor: 2, ownerLabel: "B", itemCategory: "FOOD" };
  const dishes = [
    dish,
    { ...dish, eatenBy: "C", eatenFloor: 3 },
    { ...dish, eatenBy: "D", ownerLabel: "D" },
  ];
  expect([...witnessedThieves(dishes, { nickname: "B", floor: 2 })]).toEqual(["A"]);
  expect([
    ...witnessedThieves([], { nickname: "B", floor: 1 }, ["CCTV PROOF // E CAUGHT STEALING SOUP ON LVL 03"]),
  ]).toEqual(["E"]);
});

it("nobody dies from a blow on Day 1", () => {
  expect(strikeHp(20, 30, 1)).toBe(1);
  expect(strikeHp(20, 30, 2)).toBe(0);
  expect(strikeHp(100, 30, 1)).toBe(70);
});

it("reputation fades one step a day", () => {
  expect(fadedReputation("FLAGGED")).toBe("SUSPECT");
  expect(fadedReputation("SUSPECT")).toBe("CLEAN");
  expect(fadedReputation(undefined)).toBe("CLEAN");
});
