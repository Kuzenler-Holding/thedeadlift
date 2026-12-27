/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { vi } from "vitest";
import schema from "../convex/schema";
import * as game from "../convex/game";
import * as bots from "../convex/bots";
import * as downtime from "../convex/downtime";

const modules = {
  "../convex/game.ts": async () => game,
  "../convex/bots.ts": async () => bots,
  "../convex/downtime.ts": async () => downtime,
  "../convex/_generated/api.js": async () => ({}),
};

export const mut = (name: string) => makeFunctionReference<"mutation", any, any>(name);
export const qry = (name: string) => makeFunctionReference<"query", any, any>(name);

export function seedRandom(seed: number) {
  let a = seed >>> 0;
  vi.spyOn(Math, "random").mockImplementation(() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

export function setupFakes(seed: number) {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  seedRandom(seed);
}
export function teardownFakes() {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
}

export interface LobbyOptions {
  count: number;
  /** Turn every seat into a bot after start so the match plays itself. */
  allBots?: boolean;
  smuggler?: boolean;
  fillWithBots?: boolean;
}

export async function lobby(opts: LobbyOptions) {
  const t = convexTest(schema, modules);
  const host = "s0";
  const { roomId, code } = await t.mutation(mut("game:createRoom"), {
    nickname: "P0",
    sessionId: host,
    fillWithBots: Boolean(opts.fillWithBots),
  });
  for (let i = 1; i < opts.count; i++) {
    await t.mutation(mut("game:joinRoom"), { code, nickname: `P${i}`, sessionId: `s${i}` });
  }
  if (opts.smuggler) {
    await t.mutation(mut("game:setSmugglerEnabled"), { roomId, sessionId: host, enabled: true });
  }

  const room = async (): Promise<any> => await t.run(async (ctx) => await ctx.db.get(roomId));
  const players = async (): Promise<any[]> =>
    await t.run(async (ctx) => await ctx.db.query("players").collect());
  const events = async (): Promise<any[]> =>
    await t.run(async (ctx) => await ctx.db.query("events").collect());
  const patch = async (id: any, fields: Record<string, unknown>) =>
    await t.run(async (ctx) => await ctx.db.patch(id, fields));
  const call = async (name: string, player: { sessionId: string }, args: object = {}) =>
    await t.mutation(mut(`game:${name}`), { roomId, sessionId: player.sessionId, ...args });
  const state = async (player: { sessionId: string }): Promise<any> =>
    await t.query(qry("game:getRoomState"), { roomId, sessionId: player.sessionId });

  /** Fire the next scheduled function(s). False when nothing is pending. */
  const step = async () => {
    if (vi.getTimerCount() === 0) return false;
    await vi.advanceTimersToNextTimerAsync();
    await t.finishInProgressScheduledFunctions();
    return true;
  };
  const runUntil = async (done: (r: any) => boolean, onStep?: () => Promise<void>) => {
    for (let i = 0; i < 4000; i++) {
      const r = await room();
      if (done(r)) return r;
      if (!(await step())) throw new Error(`STUCK in ${r.phase} day ${r.day}: nothing scheduled`);
      await onStep?.();
    }
    throw new Error("STUCK: step limit reached");
  };
  const start = async () => {
    await t.mutation(mut("game:startMatch"), { roomId, sessionId: host });
    if (opts.allBots) {
      for (const p of await players()) await patch(p._id, { isBot: true });
    }
  };

  return { t, roomId, code, host, room, players, events, patch, call, state, step, runUntil, start };
}

export type Match = Awaited<ReturnType<typeof lobby>>;

/**
 * A running match of humans parked in DROP on LVL 01, with scheduled ticks
 * cleared and vitals normalised so scenarios are deterministic.
 */
export async function scenario(count = 4, opts: Partial<LobbyOptions> = {}) {
  const m = await lobby({ count, ...opts });
  await m.start();
  await m.runUntil((r) => r.phase === "DROP");
  const now = Date.now();
  vi.clearAllTimers(); // also rewinds the fake clock
  vi.setSystemTime(now);
  for (const p of await m.players()) {
    await m.patch(p._id, {
      alignment: "ORDER",
      subRole: "HONEST_HAND",
      role: "INMATE",
      hunger: 60,
      energy: 100,
    });
  }
  /** Seat of floor/slot, re-read from the database. */
  const at = async (floor: number, slot = 0) =>
    (await m.players()).find((p) => p.floor === floor && p.slotIndex === slot)!;
  const get = async (p: { _id: any }) => (await m.players()).find((q) => q._id === p._id)!;
  const phase = async (name: string, extra: object = {}) =>
    await m.patch(m.roomId, { phase: name, ...extra });
  const advance = async () =>
    await m.t.mutation(mut("game:advancePhase"), {
      roomId: m.roomId,
      expectedToken: (await m.room()).phaseToken,
    });
  return { ...m, at, get, phase, advance };
}
