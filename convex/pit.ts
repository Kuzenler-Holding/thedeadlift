import {
  internalMutationGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
  type DataModelFromSchemaDefinition,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type MutationBuilder,
  type QueryBuilder,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import type schema from "./schema";
import { generateRoomCode } from "../src/config/game";
import {
  RuleError,
  advance,
  applyAction,
  createGame,
  joinGame,
  leaveGame,
  nextWake,
} from "../src/game/engine";
import { viewFor } from "../src/game/view";
import { ROOM, clampWalk } from "../src/game/rules";
import type { Action, GameState, PitView } from "../src/game/types";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type MCtx = GenericMutationCtx<DataModel>;
const query = queryGeneric as QueryBuilder<DataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<DataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<DataModel, "internal">;

const tickRef = makeFunctionReference<"mutation", { pitId: GenericId<"pits">; token: number }, null>("pit:tick");

/** Bot decisions are batched onto this grid so a match costs a few ticks per second at most. */
const TICK_GRID_MS = 250;
const STALE_MS = 24 * 60 * 60 * 1000;

function guarded<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof RuleError) throw new ConvexError(err.message);
    throw err;
  }
}

async function load(ctx: GenericQueryCtx<DataModel>, pitId: GenericId<"pits">) {
  const row = await ctx.db.get(pitId);
  return row ? { row, state: row.state as GameState } : null;
}

/** Humans' spots live in pitPositions; bots need them to judge who stands near the hole. */
async function pullPositions(ctx: MCtx, pitId: GenericId<"pits">, s: GameState): Promise<void> {
  if (s.phase !== "FEED" && s.phase !== "LIFT") return;
  const rows = await ctx.db
    .query("pitPositions")
    .withIndex("by_pit_player", (q) => q.eq("pitId", pitId))
    .collect();
  for (const r of rows) {
    const p = s.players.find((x) => x.id === r.playerId);
    // A spot reported from another cell, or from before a shove landed, is stale
    if (p && !p.brain && p.alive && syncFloor(s, p.floor) === r.floor && r.updatedAt > p.stunUntil) {
      p.x = r.x;
      p.y = r.y;
    }
  }
}

async function save(
  ctx: MCtx,
  pitId: GenericId<"pits">,
  prev: { wakeAt: number; tickToken: number },
  s: GameState,
  now: number,
  fromTick: boolean
): Promise<void> {
  const due = nextWake(s);
  let { wakeAt, tickToken } = prev;
  // Reschedule only when needed: the pending tick is still right if it fires early enough
  if (!Number.isFinite(due)) {
    tickToken += 1;
    wakeAt = 0;
  } else {
    const at = Math.max(now + 30, Math.ceil(due / TICK_GRID_MS) * TICK_GRID_MS);
    if (fromTick || wakeAt === 0 || at < wakeAt) {
      tickToken += 1;
      wakeAt = at;
      await ctx.scheduler.runAt(at, tickRef, { pitId, token: tickToken });
    }
  }
  await ctx.db.patch(pitId, { state: s, wakeAt, tickToken, touchedAt: now });
}

async function change(
  ctx: MCtx,
  pitId: GenericId<"pits">,
  session: string,
  fn: (s: GameState, playerId: string, now: number) => void
): Promise<void> {
  const found = await load(ctx, pitId);
  if (!found) throw new ConvexError("THIS PIT IS GONE");
  const { row, state } = found;
  const me = session && state.players.find((p) => p.session === session);
  if (!me) throw new ConvexError("YOU ARE NOT IN THIS PIT");
  const now = Date.now();
  await pullPositions(ctx, pitId, state);
  advance(state, now);
  guarded(() => fn(state, me.id, now));
  await save(ctx, pitId, row, state, now, false);
}

export const create = mutation({
  args: { name: v.string(), session: v.string(), look: v.number(), fillBots: v.boolean() },
  handler: async (ctx, args): Promise<{ pitId: string }> => {
    if (args.session.length < 8) throw new ConvexError("BAD SESSION");
    const now = Date.now();
    for (const old of await ctx.db
      .query("pits")
      .withIndex("by_touched", (q) => q.lt("touchedAt", now - STALE_MS))
      .take(3)) {
      for (const r of await ctx.db
        .query("pitPositions")
        .withIndex("by_pit_player", (q) => q.eq("pitId", old._id))
        .collect()) await ctx.db.delete(r._id);
      await ctx.db.delete(old._id);
    }
    let code = generateRoomCode();
    for (let i = 0; i < 5; i++) {
      const clash = await ctx.db.query("pits").withIndex("by_code", (q) => q.eq("code", code)).first();
      if (!clash) break;
      code = generateRoomCode();
    }
    const state = guarded(() =>
      createGame({ ...args, code, now, seed: Math.floor(Math.random() * 2 ** 31) })
    );
    const pitId = await ctx.db.insert("pits", { code, state, wakeAt: 0, tickToken: 0, touchedAt: now });
    return { pitId };
  },
});

export const join = mutation({
  args: { code: v.string(), name: v.string(), session: v.string(), look: v.number() },
  handler: async (ctx, args): Promise<{ pitId: string }> => {
    if (args.session.length < 8) throw new ConvexError("BAD SESSION");
    const row = await ctx.db
      .query("pits")
      .withIndex("by_code", (q) => q.eq("code", args.code.trim().toUpperCase()))
      .first();
    if (!row) throw new ConvexError("NO PIT WITH THAT CODE");
    const state = row.state as GameState;
    const now = Date.now();
    guarded(() => joinGame(state, { ...args, now }));
    await save(ctx, row._id, row, state, now, false);
    return { pitId: row._id };
  },
});

const nullableNumber = v.union(v.number(), v.null());

export const act = mutation({
  args: {
    pitId: v.id("pits"),
    session: v.string(),
    action: v.union(
      v.object({ type: v.literal("LOOK"), look: v.number() }),
      v.object({ type: v.literal("NAME"), name: v.string() }),
      v.object({ type: v.literal("FILL_BOTS"), on: v.boolean() }),
      v.object({ type: v.literal("START") }),
      v.object({ type: v.literal("EAT"), plateId: v.optional(v.number()) }),
      v.object({ type: v.literal("PEEK"), on: v.boolean() }),
      v.object({ type: v.literal("RIDE"), on: v.boolean() }),
      v.object({
        type: v.literal("SHOVE"), targetId: v.string(),
        x: v.number(), y: v.number(), tx: v.number(), ty: v.number(),
      }),
      v.object({ type: v.literal("POINT"), target: v.union(v.string(), v.null()) }),
      v.object({ type: v.literal("SAY"), text: v.string() }),
      v.object({
        type: v.literal("CLAIM"), kind: v.string(), targetId: v.optional(v.string()), job: v.optional(v.string()),
      }),
      v.object({ type: v.literal("COMMS"), mode: v.union(v.literal("VOICE"), v.literal("TEXT")) }),
      v.object({ type: v.literal("FORGE") }),
      v.object({ type: v.literal("PULL"), targetId: v.string() }),
      v.object({ type: v.literal("STONE"), targetId: v.string() }),
      v.object({ type: v.literal("ROT"), plateId: v.number() }),
      v.object({ type: v.literal("SWEAR"), came: nullableNumber, left: nullableNumber }),
      v.object({ type: v.literal("WEIGH"), targetId: v.string() }),
      v.object({ type: v.literal("CHECK"), targetId: v.string() }),
      v.object({ type: v.literal("READY"), on: v.boolean() }),
      v.object({ type: v.literal("SKIP") }),
      v.object({ type: v.literal("REMATCH") })
    ),
    /** Where the player stands as they act; the stored spot can be over a second old. */
    at: v.optional(v.object({ x: v.number(), y: v.number() })),
  },
  handler: async (ctx, { pitId, session, action, at }): Promise<null> => {
    await change(ctx, pitId, session, (s, id, now) => {
      if (at && (s.phase === "FEED" || s.phase === "LIFT")) {
        const me = s.players.find((p) => p.id === id);
        if (me?.alive) applyAction(s, id, { type: "MOVE", ...at }, now);
      }
      applyAction(s, id, action as Action, now);
    });
    return null;
  },
});

export const leave = mutation({
  args: { pitId: v.id("pits"), session: v.string() },
  handler: async (ctx, { pitId, session }): Promise<null> => {
    await change(ctx, pitId, session, (s, id, now) => leaveGame(s, id, now));
    return null;
  },
});

export const tick = internalMutation({
  args: { pitId: v.id("pits"), token: v.number() },
  handler: async (ctx, { pitId, token }): Promise<null> => {
    const found = await load(ctx, pitId);
    if (!found || found.row.tickToken !== token) return null;
    const { row, state } = found;
    const now = Date.now();
    // Everyone closed the tab: stop paying for bots playing each other
    if (!state.players.some((p) => !p.bot && !p.away)) return null;
    await pullPositions(ctx, pitId, state);
    advance(state, now);
    await save(ctx, pitId, row, state, now, true);
    return null;
  },
});

export const view = query({
  args: { pitId: v.id("pits"), session: v.string() },
  handler: async (ctx, { pitId, session }): Promise<PitView | null> => {
    const found = await load(ctx, pitId);
    const me = session && found?.state.players.find((p) => p.session === session);
    return found && me ? viewFor(found.state, me.id, Date.now(), pitId) : null;
  },
});

/* ---------- walking ---------- */

function syncFloor(s: GameState, floor: number): number {
  if (s.phase === "LOBBY" || s.phase === "ENDED") return ROOM.LOBBY_FLOOR;
  return s.phase === "LIFT" || s.phase === "RECKONING" ? ROOM.LIFT_FLOOR : floor;
}

export const move = mutation({
  args: {
    pitId: v.id("pits"), session: v.string(),
    x: v.number(), y: v.number(), vx: v.number(), vy: v.number(),
    facing: v.union(v.literal("UP"), v.literal("DOWN"), v.literal("LEFT"), v.literal("RIGHT")),
    floor: v.number(),
  },
  handler: async (ctx, a): Promise<{ serverNow: number } | null> => {
    const found = await load(ctx, a.pitId);
    const me = a.session && found?.state.players.find((p) => p.session === a.session);
    if (!found || !me || !me.alive) return null;
    const now = Date.now();
    const floor = syncFloor(found.state, me.floor);
    if (floor !== a.floor || ![a.x, a.y, a.vx, a.vy].every(Number.isFinite)) return { serverNow: now };
    const c = clampWalk(a.x, a.y, floor === ROOM.LIFT_FLOOR || me.riding);
    const cap = (n: number) => Math.max(-220, Math.min(220, n));
    const next = { floor, x: c.x, y: c.y, vx: cap(a.vx), vy: cap(a.vy), facing: a.facing };
    const row = await ctx.db
      .query("pitPositions")
      .withIndex("by_pit_player", (q) => q.eq("pitId", a.pitId).eq("playerId", me.id))
      .first();
    if (row) await ctx.db.patch(row._id, { ...next, updatedAt: Math.max(now, row.updatedAt + 1) });
    else await ctx.db.insert("pitPositions", { pitId: a.pitId, playerId: me.id, ...next, updatedAt: now });
    return { serverNow: now };
  },
});

export const positions = query({
  args: { pitId: v.id("pits"), session: v.string(), floor: v.number() },
  handler: async (ctx, { pitId, session, floor }) => {
    const found = await load(ctx, pitId);
    const me = session && found?.state.players.find((p) => p.session === session);
    if (!found || !me) return [];
    // You may read your own cell, or the one below while looking down
    const own = syncFloor(found.state, me.floor);
    if (me.alive && floor !== own && !(me.peeking && me.job === "LOOKOUT" && floor === own + 1)) return [];
    const rows = await ctx.db
      .query("pitPositions")
      .withIndex("by_pit_floor", (q) => q.eq("pitId", pitId).eq("floor", floor))
      .collect();
    return rows.map((r) => ({
      playerId: r.playerId, floor: r.floor, x: r.x, y: r.y, vx: r.vx, vy: r.vy,
      facing: r.facing as "UP" | "DOWN" | "LEFT" | "RIGHT", updatedAt: r.updatedAt,
    }));
  },
});
