// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLocalGameSession } from "../../src/lib/localEngine";
import type { ClientRoomState } from "../../src/types/game";
import { setupFakes, teardownFakes } from "../helpers";
import { checkOutcome } from "../invariants";

afterEach(() => {
  cleanup();
  teardownFakes();
});

const COVERT_ACTION =
  /LACED|AMBUSH|TENDED|STASHED|FORCE-ATE|PACT ->|CCTV|SNAG|CURED|POISONED \(|OWN DISH|RIVAL DISH|EMPTY SEAT DISH|RESTED/;

async function session(seed: number) {
  setupFakes(seed);
  const hook = renderHook(() => useLocalGameSession());
  const run = async (fn: () => unknown) => {
    await act(async () => {
      await fn();
    });
  };
  const tick = (ms = 500) => run(() => vi.advanceTimersByTimeAsync(ms));
  const room = () => hook.result.current.room!;
  await run(() => hook.result.current.createRoom("SOLO", true));
  const runUntil = async (done: (r: ClientRoomState) => boolean, each?: () => unknown) => {
    for (let i = 0; i < 4000; i++) {
      if (done(room())) return room();
      await tick();
      await each?.();
    }
    throw new Error(`STUCK in ${room().phase} day ${room().day}`);
  };
  return { hook, run, tick, room, runUntil, actions: () => hook.result.current.actions };
}

/** Fire one random host action; refusals are part of the game. */
async function poke(s: Awaited<ReturnType<typeof session>>) {
  const r = s.room();
  if (r.phase === "ENDED" || Math.random() > 0.3) return;
  const a = s.actions();
  const near = r.players.filter((p) => !p.isSelf && p.alive && Math.abs(p.floor - r.self.floor) <= 1);
  const mate = near[Math.floor(Math.random() * near.length)];
  const moves: (() => unknown)[] = [
    () => a.takeRation?.(),
    () => a.hoardRation?.(),
    () => a.resolveThermal?.("SEAL"),
    () => a.shoveCellmate?.(),
    () => a.brawlCellmate?.(),
    () => a.useItem?.("STRIKE"),
    () => a.eatPocketRation?.(),
    () => a.passRationDown?.(),
    () => a.restAtBunk?.(),
    () => a.peekCctv?.(),
    () => a.toggleReady?.(),
    () => mate && a.accuse?.(mate.id),
    () => a.startActivity?.("SEARCH"),
    () => a.startActivity?.("LISTEN"),
    () => a.lookAt?.("BELOW"),
    () => a.lookAt?.(null),
    () => a.patchUp?.(),
    () => a.shareFood?.(),
    () => a.offerBones?.(),
    () => a.respondBones?.(true),
    () => a.pickBones?.("FIST"),
    () => mate && a.vouch?.(mate.id),
    () => a.sendQuickPing?.("MERCY"),
    () => mate && a.proposePact?.(mate.id, "SAVE_MY_PLATE"),
  ];
  await s.run(moves[Math.floor(Math.random() * moves.length)]);
}

function auditSecrets(r: ClientRoomState) {
  if (r.phase === "ENDED") return;
  const where = `day ${r.day} ${r.phase}`;
  const others = [...r.players, ...r.floors.flatMap((f) => f.inmates), r.cellmate].filter(
    (p) => p && !p.isSelf
  );
  for (const p of others as any[]) {
    expect([p.role, p.alignment, p.subRole, p.trust], where).toEqual([null, null, null, null]);
    for (const key of [
      "hostileActs", "poisonedPending", "poisonedLingering", "pendingThermal", "codeBroken",
      "gluttonQuota", "restedToday", "attackGateReason", "frameUsed", "warrantUsedToday",
      "accuseChargesLeft", "accusedToday", "scoringToday", "ledgerPoints",
      "freeActionsLeft", "freeActionsUsed", "activity",
    ]) {
      expect(p[key], `${where} ${p.nickname}.${key}`).toBeUndefined();
    }
    expect(p.lastAction, where).not.toMatch(COVERT_ACTION);
    if (p.item === "TAINTED_CAN") expect(p.itemChargesLeft, where).toBe(1);
  }
  for (const p of r.activeCctv?.inmates ?? []) {
    if (p.id !== r.self.id) expect(p.lastAction, where).not.toMatch(COVERT_ACTION);
  }
  for (const d of r.slab.tableDishes) {
    if (d.eatenBy && d.eatenBy !== r.self.nickname) expect(d.eatenFloor, where).toBe(r.self.floor);
  }
  for (const e of r.events) {
    if (e.isHallucination) continue;
    expect(e.text, where).not.toMatch(/AMBUSH ON|PROVEN JUSTICE|GRUDGE TOKEN|STARVATION RAGE/);
  }
  for (const m of Object.values(r.messages).flat()) {
    expect(m.text, where).not.toContain("[PING]");
  }
  for (const pact of r.activePacts ?? []) {
    if (pact.status !== "BROKEN") expect([pact.fromId, pact.toId], where).toContain(r.self.id);
  }
}

function invariants() {
  let phase = "";
  let day = 0;
  let ledger = JSON.stringify({ order: 0, ravagers: 0 });
  let prevTotalFloors = 0;
  const prevFloors = new Map<string, number>();

  return (r: ClientRoomState) => {
    const where = `day ${r.day} ${r.phase}`;
    const alive = r.players.filter((p) => p.alive);
    expect(r.day, where).toBeGreaterThanOrEqual(day);
    for (const p of r.players) {
      for (const [name, value, max] of [
        ["hp", p.hp, 115], ["hunger", p.hunger, 100], ["panic", p.panic, 100], ["energy", p.energy!, 100],
      ] as const) {
        expect(value >= 0 && value <= max, `${where} ${name}=${value}`).toBe(true);
      }
    }
    if (r.phase !== "ENDED") {
      expect(alive.length, where).toBeGreaterThanOrEqual(2);
      const seats = alive.map((p) => `${p.floor}:${p.slotIndex}`);
      expect(new Set(seats).size, where).toBe(seats.length);
      for (const p of alive) {
        expect(p.floor >= 1 && p.floor <= r.totalFloors && p.slotIndex <= 1, where).toBe(true);
      }
      // the public team totals only move at the blackout
      if (r.phase !== "PURGE" && r.day === day) expect(JSON.stringify(r.ledger), where).toBe(ledger);
    }
    if (r.phase === "CHAPTER_CARD" && phase !== "CHAPTER_CARD") {
      expect(r.totalFloors, where).toBe(Math.ceil(alive.length / 2));
      if (r.day > 1 && r.totalFloors >= 3) {
        for (const p of alive) {
          const prev = prevFloors.get(p.id);
          expect(prev === 1 && p.floor === 1, `${where} LVL01 twice`).toBe(false);
          expect(prev === prevTotalFloors && p.floor === r.totalFloors, `${where} bottom twice`).toBe(false);
        }
      }
    }
    if (r.phase === "PURGE") {
      for (const p of alive) prevFloors.set(p.id, p.floor);
      prevTotalFloors = r.totalFloors;
    }
    if (r.phase === "ENDED") checkOutcome(r, r.players);
    phase = r.phase;
    day = r.day;
    ledger = JSON.stringify(r.ledger);
  };
}

describe("local solo matches", () => {
  it.each([1, 2, 3, 4, 5, 6])("seed %i runs to ENDED with invariants and no leaks", async (seed) => {
    const s = await session(seed * 37);
    await s.run(() => s.actions().startMatch());
    expect(s.room().players.length).toBe(8);
    const check = invariants();
    const end = await s.runUntil(
      (r) => r.phase === "ENDED",
      async () => {
        check(s.room());
        auditSecrets(s.room());
        await poke(s);
      }
    );
    expect(end.winnerType).toBeTruthy();
    check(end);
  });

  it.each(["DROP", "LOCKDOWN"])("reset during %s leaves a quiet lobby", async (phase) => {
    const s = await session(8);
    await s.run(() => s.actions().startMatch());
    await s.runUntil((r) => r.phase === phase);
    await s.run(() => s.actions().resetMatch());
    await s.tick(120_000);
    expect(s.room()).toMatchObject({ phase: "LOBBY", day: 0, ledger: { order: 0, ravagers: 0 } });
    expect(s.room().players.length).toBe(1);
    expect(vi.getTimerCount()).toBe(1); // only the snapshot refresh interval
  });

  it("unmounting mid-match leaves no timers", async () => {
    const s = await session(9);
    await s.run(() => s.actions().startMatch());
    await s.runUntil((r) => r.phase === "DROP");
    s.hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
