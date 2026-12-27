import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lobby, mut, setupFakes, teardownFakes, type Match } from "../helpers";

beforeEach(() => setupFakes(5));
afterEach(teardownFakes);

const snapshot = async (m: Match) =>
  JSON.stringify([await m.room(), await m.players(), await m.events()]);

async function started(count = 4, allBots = false) {
  const m = await lobby({ count, allBots });
  await m.start();
  return m;
}

const fire = async (m: Match, name: string, token: number) =>
  await m.t.mutation(mut(name), { roomId: m.roomId, expectedToken: token });

const ticks = ["game:advancePhase", "bots:runBotTick", "game:resolveThermalTimeouts"];

describe("stale scheduled calls", () => {
  it.each(["PRE_DROP", "DROP", "LOCKDOWN", "PURGE"])("old tokens are no-ops in %s", async (phase) => {
    const m = await started(8, true);
    const room = await m.runUntil((r) => r.phase === phase);
    const before = await snapshot(m);
    for (const name of ticks) await fire(m, name, room.phaseToken - 1);
    expect(await snapshot(m)).toBe(before);
  });

  it("a duplicated advancePhase advances only once", async () => {
    const m = await started();
    const { phaseToken } = await m.room();
    await fire(m, "game:advancePhase", phaseToken);
    const after = await snapshot(m);
    await fire(m, "game:advancePhase", phaseToken);
    expect(await snapshot(m)).toBe(after);
    expect((await m.room()).phase).toBe("PRE_DROP");
  });

  it("ready-skip racing the natural timer advances once", async () => {
    const m = await started();
    const lock = await m.runUntil((r) => r.phase === "LOCKDOWN");
    for (let i = 0; i < 4; i++) await m.call("toggleReady", { sessionId: `s${i}` });
    const skipped = await m.room();
    expect(skipped.phaseToken).toBeGreaterThan(lock.phaseToken);

    await fire(m, "game:advancePhase", lock.phaseToken); // natural timer, now stale
    expect((await m.room()).phase).toBe("LOCKDOWN");

    const purge = await m.runUntil((r) => r.phase === "PURGE");
    expect(purge.phaseToken).toBe(skipped.phaseToken + 1);
    // Let the superseded 22s timer come due: the room must only move forward once per timer
    const seen: string[] = [];
    await m.runUntil((r) => r.day === 2 && r.phase === "DROP", async () => {
      const r = await m.room();
      const key = `${r.day}:${r.phase}`;
      if (seen.at(-1) !== key) seen.push(key);
    });
    expect(seen).toEqual(["1:PURGE", "2:CHAPTER_CARD", "2:PRE_DROP", "2:DROP"].filter((k) => seen.includes(k)));
  });

  it("un-ready restores the natural deadline", async () => {
    const m = await started();
    const lock = await m.runUntil((r) => r.phase === "LOCKDOWN");
    for (let i = 0; i < 4; i++) await m.call("toggleReady", { sessionId: `s${i}` });
    await m.call("toggleReady", { sessionId: "s0" });
    expect((await m.room()).phaseEndsAt).toBe(lock.phaseEndsAt);
    await m.runUntil((r) => r.phase === "PURGE");
    expect(Date.now()).toBeGreaterThanOrEqual(lock.phaseEndsAt);
  });

  it.each(["DROP", "LOCKDOWN"])("resetMatch during %s kills pending ticks", async (phase) => {
    const m = await started(8, true);
    await m.runUntil((r) => r.phase === phase);
    await m.call("resetMatch", { sessionId: m.host });
    const lobbyState = await snapshot(m);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    while (await m.step()) {}
    expect(await snapshot(m)).toBe(lobbyState);
    expect((await m.room()).phase).toBe("LOBBY");
  });
});

describe("lobby gates", () => {
  it("refuses joining mid-match", async () => {
    const m = await started();
    await expect(
      m.t.mutation(mut("game:joinRoom"), { code: m.code, nickname: "LATE", sessionId: "late" })
    ).rejects.toThrow("MATCH ALREADY IN PROGRESS");
    expect((await m.players()).length).toBe(4);
  });

  it("only the host starts, and only once", async () => {
    const m = await lobby({ count: 4 });
    await expect(m.call("startMatch", { sessionId: "s1" })).rejects.toThrow("ONLY THE HOST");
    await expect(m.call("startMatch", { sessionId: "stranger" })).rejects.toThrow("ONLY THE HOST");
    await m.start();
    await expect(m.call("startMatch", { sessionId: m.host })).rejects.toThrow("ALREADY STARTED");
  });

  it("a guest cannot reset a running match", async () => {
    const m = await started();
    await expect(m.call("resetMatch", { sessionId: "s1" })).rejects.toThrow("ONLY THE HOST");
  });
});
