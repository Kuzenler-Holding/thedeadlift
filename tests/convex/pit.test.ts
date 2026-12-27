import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import schema from "../../convex/schema";
import { pack, seatsOf, unpack } from "../../convex/store";
import { ROOM_VERSION } from "@/lib/roomVersion";
import { createGame } from "@/game/engine";
import { ROOM, RULES } from "@/game/rules";
import type { Action, GameState, PitView } from "@/game/types";

const modules = {
  ...import.meta.glob("../../convex/*.ts"),
  // convex-test only uses this path to find the functions root
  "../../convex/_generated/api.js": async () => ({}),
};
const m = (name: string) => makeFunctionReference<"mutation", any, any>(`pit:${name}`);
const q = (name: string) => makeFunctionReference<"query", any, any>(`pit:${name}`);
const A = "session-aaaa", B = "session-bbbb", C = "session-cccc", D = "session-dddd";

beforeEach(() => { vi.useFakeTimers({ now: 1_800_000_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

/** A room with these people in it. Their browsers call `here` for as long as they are in `awake`. */
async function room(people = [A, B], fillBots = true) {
  const t = convexTest(schema, modules);
  const { pitId } = await t.mutation(m("create"), { v: ROOM_VERSION, name: "ANA", session: A, look: 1, fillBots });
  const view = (session: string): Promise<PitView> => t.query(q("view"), { pitId, session });
  const code = (await view(A)).code;
  const join = (session: string, name = `X${session.slice(-2)}`) =>
    t.mutation(m("join"), { v: ROOM_VERSION, code: code.toLowerCase(), name, session, look: 2 });
  for (const p of people.slice(1)) await join(p);
  const act = (session: string, action: Action, at?: { x: number; y: number }) =>
    t.mutation(m("act"), { pitId, session, action, at });
  const here = (session: string, extra: object = { back: true }) => t.mutation(m("here"), { pitId, session, ...extra });
  const awake = new Set(people);
  let clock = 0;
  const run = async (ms: number) => {
    for (let left = ms; left > 0; left -= 250) {
      vi.advanceTimersByTime(250);
      await t.finishInProgressScheduledFunctions();
      if ((clock += 250) % 10_000 === 0) for (const p of awake) await here(p);
    }
  };
  const until = async (ok: (v: PitView) => boolean, who = A) => {
    for (let i = 0; i < 4000; i++) {
      const v = await view(who);
      if (ok(v)) return v;
      await run(250);
    }
    throw new Error("never happened");
  };
  const state = (): Promise<GameState> => t.run(async (ctx: any) => unpack((await ctx.db.get(pitId)).state)!);
  /** Rewrites the stored match, for cases that would take a whole match to reach. */
  const edit = (fn: (s: GameState) => void) =>
    t.run(async (ctx: any) => {
      const s = unpack((await ctx.db.get(pitId)).state)!;
      fn(s);
      await ctx.db.patch(pitId, { state: pack(s) });
      // Real changes store both together, so an edit has to as well
      const rows = await ctx.db.query("pitSeats").collect();
      for (const x of seatsOf(s)) {
        const row = rows.find((o: any) => o.pitId === pitId && o.playerId === x.playerId);
        if (row) await ctx.db.patch(row._id, x);
      }
    });
  const pending = () =>
    t.run(async (ctx: any) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((j: any) => j.state.kind === "pending").length
    );
  const seat = (session: string): Promise<any> =>
    t.run(async (ctx: any) => (await ctx.db.query("pitSeats").collect()).find((x: any) => x.session === session));
  return { t, pitId, code, view, act, join, here, awake, run, until, state, edit, pending, seat };
}

const named = (v: PitView, id: string) => v.players.find((p) => p.id === id)!;

describe("playing", () => {
  test("a hosted match runs to the end on scheduled ticks alone, and can start again", async () => {
    const { view, act, run } = await room();
    expect((await view(B)).players).toHaveLength(8);
    await act(A, { type: "START" });
    const phases = new Set<string>();
    for (let i = 0; i < 1200; i++) {
      await run(1000);
      const v = await view(A);
      phases.add(v.phase);
      if (v.phase === "ENDED") break;
    }
    expect([...phases]).toEqual(expect.arrayContaining(["FEED", "LIFT", "RECKONING", "ENDED"]));
    await act(A, { type: "REMATCH" });
    expect((await view(B)).phase).toBe("LOBBY");
  });

  test("strangers get nothing; rule errors reach the player as text", async () => {
    const { t, pitId, view, act } = await room();
    expect(await t.query(q("view"), { pitId, session: "someone-else" })).toBeNull();
    await expect(act("someone-else", { type: "START" })).rejects.toThrow(/NOT IN THIS PIT/);
    await expect(act(B, { type: "START" })).rejects.toThrow(/ONLY THE HOST/);
    await expect(t.mutation(m("join"), { v: ROOM_VERSION, code: "NOPE22", name: "X", session: C, look: 0 })).rejects.toThrow(/NO PIT/);
    expect(JSON.stringify(await view(B))).not.toContain(A);
  });

  test("a room id that is no room id is an empty room, not a crash", async () => {
    const { t, seat } = await room();
    for (const pitId of ["", "garbage", (await seat(A))._id]) {
      const me = { pitId, session: A };
      expect(await t.query(q("view"), me)).toBeNull();
      expect(await t.query(q("rejoin"), me)).toBe(false);
      expect(await t.query(q("positions"), { ...me, floor: 0 })).toEqual([]);
      expect(await t.mutation(m("here"), me)).toBeNull();
      expect(await t.mutation(m("leave"), me)).toBeNull();
      expect(await t.mutation(m("move"), { ...me, x: 0, y: 0, vx: 0, vy: 0, facing: "UP", floor: 0 })).toBeNull();
      await expect(t.mutation(m("act"), { ...me, action: { type: "START" } })).rejects.toThrow(/GONE/);
    }
  });

  test("a room for friends starts with voices, solo starts without", async () => {
    const { view } = await room();
    expect((await view(A)).comms).toBe("VOICE");
    expect(createGame({ code: "AAAAAA", name: "", session: A, look: 0, fillBots: true, seed: 1, now: Date.now() }).comms).toBe("TEXT");
  });

  test("a page from before the last release is asked to reload; a match from before it is over, not a crash", async () => {
    const { t, pitId, code, act, here, pending } = await room();
    const me = { name: "OLD", session: C, look: 0 };
    await expect(t.mutation(m("create"), { ...me, fillBots: true })).rejects.toThrow(/RELOAD/);
    await expect(t.mutation(m("join"), { ...me, code })).rejects.toThrow(/RELOAD/);
    // V4 kept the match as a plain object, had no seat rows, and left a tick on its way
    await t.run(async (ctx: any) => {
      await ctx.db.patch(pitId, { state: { phase: "FEED", players: [{ id: "p1", session: A }], accruedAt: 1 }, wakeAt: 1, tickToken: 7 });
      for (const x of await ctx.db.query("pitSeats").collect()) await ctx.db.delete(x._id);
    });
    const seat = { pitId, session: A };
    expect(await t.mutation(makeFunctionReference<"mutation", any, any>("pit:tick"), { pitId, token: 7 })).toBeNull();
    expect(await t.query(q("view"), seat)).toBeNull();
    expect(await t.query(q("rejoin"), seat)).toBe(false);
    expect(await t.query(q("positions"), { ...seat, floor: 1 })).toEqual([]);
    expect(await t.mutation(m("move"), { ...seat, x: 0, y: 0, vx: 0, vy: 0, facing: "UP", floor: 1 })).toBeNull();
    expect(await here(A)).toBeNull();
    expect(await t.mutation(m("leave"), seat)).toBeNull();
    await expect(act(A, { type: "EAT" })).rejects.toThrow(/GONE/);
    await expect(t.mutation(m("join"), { ...me, v: ROOM_VERSION, code })).rejects.toThrow(/GONE/);
    expect(await pending()).toBe(0);
  });

  test("oversized names, sessions and speeches are refused", async () => {
    const { t, act, join } = await room();
    await expect(join("s".repeat(65))).rejects.toThrow(/BAD SESSION/);
    await expect(join(C, "N".repeat(41))).rejects.toThrow(/TOO LONG/);
    await expect(t.mutation(m("create"), { v: ROOM_VERSION, name: "A", session: "s".repeat(700_000), look: 1, fillBots: false })).rejects.toThrow(/BAD SESSION/);
    await expect(act(A, { type: "SAY", text: "x".repeat(501) })).rejects.toThrow(/SHORTER/);
  });
});

describe("who is here", () => {
  test("a closed tab hands the body to a brain and the host seat to somebody present; coming back undoes the first", async () => {
    const { view, act, run, awake, here, until, state } = await room([A, B, C]);
    await act(A, { type: "START" });
    await until((v) => v.phase === "FEED");
    const me = (await view(A)).me;
    awake.delete(A);
    await run(36_000);
    const v = await view(B);
    expect(named(v, me.id).away).toBe(true);
    expect(v.hostId).toBe(v.me.id);
    expect((await state()).players[0].brain).not.toBeNull();
    // A hidden tab that still ticks does not take the body back, one on screen does
    await here(A, { back: false });
    expect(named(await view(B), me.id).away).toBe(true);
    await here(A);
    const back = await view(A);
    expect([back.me.id, back.me.role, back.me.job, named(back, me.id).away]).toEqual([me.id, me.role, me.job, false]);
    expect((await state()).players[0].brain).toBeNull();
  });

  test("a phone that locks for 10 seconds, or a reload, costs nothing", async () => {
    const { view, act, run, awake, here, until } = await room();
    await act(A, { type: "START" });
    const id = (await view(B)).me.id;
    await until((v) => v.phase === "FEED");
    // Worst case: the lock came right before the next call was due
    awake.delete(B);
    await run(20_000);
    await here(B);
    expect(named(await view(A), id).away).toBe(false);
    await here(B, { bye: true });
    await run(6_000);
    await here(B);
    await run(12_000);
    expect(named(await view(A), id).away).toBe(false);
    // The same goodbye without a return: gone well before 25 s
    await here(B, { bye: true });
    await run(18_000);
    expect(named(await view(A), id).away).toBe(true);
  });

  test("when everybody leaves at once the match stands still, and goes on where it stopped", async () => {
    const { view, act, run, awake, here, until, state, pending } = await room([A, B, C]);
    await act(A, { type: "START" });
    await until((v) => v.phase === "LIFT" && v.stage === "TALK");
    awake.clear();
    await run(100_000);
    const stopped = await state();
    expect(stopped.players.filter((p) => !p.bot).every((p) => p.away)).toBe(true);
    expect(await pending()).toBe(0);
    await run(600_000);
    expect(await state()).toEqual(stopped);

    await here(B);
    awake.add(B);
    const v = await view(B);
    expect([v.phase, v.stage, v.day]).toEqual([stopped.phase, stopped.stage, stopped.day]);
    expect(v.phaseEndsAt - Date.now()).toBe(stopped.phaseEndsAt - stopped.clock);
    expect(v.players.filter((p) => p.away)).toHaveLength(2);
    expect(await pending()).toBeGreaterThan(0);
    await until((x) => x.day === stopped.day + 1 || x.phase === "ENDED", B);
  });

  test("a host who vanishes from the lobby loses the seat, then the place", async () => {
    const { view, run, awake, act, join } = await room([A, B]);
    awake.delete(A);
    await run(36_000);
    let v = await view(B);
    expect([v.hostId, v.players[0].away]).toEqual([v.me.id, true]);
    await run(40_000);
    v = await view(B);
    expect(v.players.filter((p) => !p.bot).map((p) => p.id)).toEqual([v.me.id]);
    expect(await view(A)).toBeNull();
    await act(B, { type: "START" });
    await expect(join(A)).rejects.toThrow(/ALREADY STARTED/);
  });

  test("an empty lobby belongs to the next one in", async () => {
    const { view, run, awake, join, act } = await room([A, B]);
    awake.clear();
    await run(120_000);
    await join(C);
    const v = await view(C);
    expect(v.hostId).toBe(v.me.id);
    await act(C, { type: "START" });
    expect((await view(C)).phase).toBe("WAKE");
  });

  test("at the end screen somebody else can go again, without the ones who left", async () => {
    const { view, run, awake, act, edit, until, state } = await room([A, B, C]);
    await act(A, { type: "START" });
    await until((v) => v.phase === "FEED");
    awake.delete(A);
    await run(5_000);
    await edit((s) => { s.phase = "ENDED"; s.winner = "GLUTTONS"; });
    await run(36_000);
    const v = await view(B);
    expect(v.hostId).toBe(v.me.id);
    await act(B, { type: "REMATCH" });
    const names = (await state()).players.filter((p) => !p.bot).map((p) => p.session);
    expect(names).toEqual([B, C]);
  });

  test("QUIT, then the link again: the same body while the match runs, and no way back after it", async () => {
    const { t, pitId, view, act, until, join, edit } = await room([A, B, C]);
    await act(A, { type: "START" });
    await until((v) => v.phase === "FEED");
    const me = (await view(B)).me;
    await t.mutation(m("leave"), { pitId, session: B });
    expect(named(await view(A), me.id).away).toBe(true);
    expect(await t.query(q("rejoin"), { pitId, session: B })).toBe(true);
    expect(await t.query(q("rejoin"), { pitId, session: D })).toBe(false);
    await join(B, "SOMEBODY ELSE");
    expect(await view(B)).toMatchObject({ me: { id: me.id, role: me.role, floor: me.floor } });
    expect(named(await view(A), me.id).away).toBe(false);
    await edit((s) => { s.phase = "RECKONING"; s.phaseEndsAt = Date.now(); s.snapped = RULES.CABLES; });
    await until((v) => v.phase === "ENDED");
    expect(await t.query(q("rejoin"), { pitId, session: B })).toBe(false);
  });
});

describe("walking", () => {
  const step = (r: Awaited<ReturnType<typeof room>>, session: string, x: number, y: number, floor: number) =>
    r.t.mutation(m("move"), { pitId: r.pitId, session, x, y, vx: 0, vy: 0, facing: "UP", floor });
  const see = (r: Awaited<ReturnType<typeof room>>, session: string, floor: number) =>
    r.t.query(q("positions"), { pitId: r.pitId, session, floor });

  test("is visible in the same room only, and to the dead", async () => {
    const r = await room([A, B, C, D], false);
    await step(r, A, 120, 150, 0);
    expect((await see(r, B, 0))[0].x).toBe(120);
    await r.act(A, { type: "START" });
    await r.until((v) => v.phase === "FEED");
    const floor: Record<string, number> = {};
    for (const p of [A, B, C, D]) {
      floor[p] = (await r.view(p)).me.floor;
      await step(r, p, 200, 150, floor[p]);
    }
    for (const p of [A, B, C, D]) {
      for (const f of [-1, 0, 1, 2, 3, ROOM.LIFT_FLOOR]) {
        const mates = Object.values(floor).filter((x) => x === f).length;
        expect(await see(r, p, f)).toHaveLength(f === floor[p] ? mates : 0);
      }
    }
    await r.edit((s) => { s.players[0].alive = false; });
    expect(await see(r, A, -1)).toHaveLength(4);
    expect(await step(r, A, 0, 150, floor[A])).toBeNull();
  });

  test("the LOOKOUT reads the level below only while looking down it", async () => {
    const r = await room([A, B, C, D], false);
    await r.act(A, { type: "START" });
    await r.until((v) => v.phase === "FEED");
    await r.edit((s) => s.players.forEach((p, i) => { p.floor = i ? 2 : 1; p.job = i ? "NONE" : "LOOKOUT"; }));
    await step(r, B, 100, 150, 2);
    expect(await see(r, A, 2)).toEqual([]);
    await r.act(A, { type: "PEEK", on: true }, { x: -150, y: 60 });
    const seat = await r.seat(A);
    expect(await r.t.query(q("channel"), { seat: seat._id })).toMatchObject({ floor: 1, spy: 2, day: 1, alive: true });
    expect(await see(r, A, 2)).toHaveLength(1);
    await r.act(A, { type: "PEEK", on: false });
    expect(await see(r, A, 2)).toEqual([]);
  });

  test("the relay learns who somebody is only from their own seat key", async () => {
    const r = await room();
    const v = await r.view(B);
    const key = (await r.here(B)).seat;
    expect(await r.t.query(q("channel"), { seat: key })).toEqual({ pitId: r.pitId, id: v.me.id, day: 0, floor: 0, alive: true, spy: -1, voice: { say: "all", hear: ["all"], wall: [] } });
    for (const guess of [v.me.id, r.pitId, B, "", "x"]) expect(await r.t.query(q("channel"), { seat: guess })).toBeNull();
    expect(JSON.stringify([v, await r.view(A)])).not.toContain(key);
  });

  test("nobody crosses the cell faster than legs allow, but a new floor is no crime", async () => {
    const r = await room([A, B, C, D], false);
    await r.act(A, { type: "START" });
    await r.until((v) => v.phase === "FEED");
    const floor = (await r.view(A)).me.floor;
    const at = async () => (await see(r, A, floor)).find((x: any) => x.playerId === "p1");
    await step(r, A, -250, 180, floor);
    expect((await at()).x).toBe(-250);
    vi.advanceTimersByTime(100);
    await step(r, A, 280, 180, floor);
    expect((await at()).x).toBeLessThan(-150);
    vi.advanceTimersByTime(3000);
    await step(r, A, 280, 180, floor);
    expect((await at()).x).toBe(280);
    // Same rule for the spot that comes with an action
    const actFrom = async (x: number, y: number) => {
      await r.act(A, { type: "PEEK", on: false }, { x, y });
      return (await r.state()).players[0].x;
    };
    vi.advanceTimersByTime(100);
    expect(await actFrom(-150, 60)).toBeGreaterThan(100);
    vi.advanceTimersByTime(3500);
    expect(await actFrom(-150, 60)).toBe(-150);
  });
});

describe("cost", () => {
  test("bots talking to nobody in particular do not wake the pit every second", async () => {
    const { t, pitId, act, until } = await room([A, B, C, D]);
    await act(A, { type: "START" });
    await until((v) => v.stage === "TALK");
    const token = () => t.run(async (ctx: any) => (await ctx.db.get(pitId)).tickToken as number);
    const jobs = () => t.run(async (ctx: any) => (await ctx.db.system.query("_scheduled_functions").collect()).length);
    const [w0, j0] = [await token(), await jobs()];
    await until((v) => v.stage !== "TALK");
    // A minute, four bots, four quiet people
    expect(await token() - w0).toBeLessThan(30);
    expect(await jobs() - j0).toBeLessThan(30);
  });
});
