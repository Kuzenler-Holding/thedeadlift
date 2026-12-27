import {
  internalMutationGeneric,
  internalQueryGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
  type DataModelFromSchemaDefinition,
  type DocumentByName,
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
  applyAction,
  byId,
  comeBack,
  createGame,
  goAway,
  joinGame,
  leaveGame,
  nextWake,
  present,
} from "../src/game/engine";
import { viewFor } from "../src/game/view";
import { ROOM, clampWalk } from "../src/game/rules";
import { ROOM_VERSION, TOO_OLD } from "../src/lib/roomVersion";
import type { Action, GameState, PitView, PlayerState } from "../src/game/types";
import { catchUp, nextTick, picture, shadowFloors, sharedFloors, shiftTime } from "./pace";
import { pack, running, seatsOf, syncFloor, unpack, type Seat } from "./store";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type QCtx = GenericQueryCtx<DataModel>;
type MCtx = GenericMutationCtx<DataModel>;
type PitRow = DocumentByName<DataModel, "pits">;
type PitId = GenericId<"pits">;
const query = queryGeneric as QueryBuilder<DataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<DataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<DataModel, "internal">;
const internalQuery = internalQueryGeneric as QueryBuilder<DataModel, "internal">;

const tickRef = makeFunctionReference<"mutation", { pitId: PitId; token: number }, null>("pit:tick");

const STALE_MS = 24 * 60 * 60 * 1000;
/** Browsers call `here` every 10 s. Two missed calls and a bit: a brain takes over. */
const GONE_MS = 25_000;
/** A closing tab says so, but so does a reload. This is how long a reload may take. */
const BYE_MS = 8_000;
/** In the lobby an absent player first loses the host seat, and this much later their place. */
const LOBBY_KEEP_MS = 30_000;
const NEVER = Number.MAX_SAFE_INTEGER;

/* ---------- small helpers ---------- */

function guarded<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof RuleError) throw new ConvexError(err.message);
    throw err;
  }
}

/** Ids arrive from browsers that may have kept a wrong one: that is an empty room, not a crash. */
async function findPit(ctx: QCtx, raw: string): Promise<PitRow | null> {
  const id = ctx.db.normalizeId("pits", raw);
  return id && (await ctx.db.get(id));
}

async function findSeat(ctx: QCtx, raw: string, session: string) {
  const pitId = ctx.db.normalizeId("pits", raw);
  if (!pitId || !session) return null;
  return await ctx.db
    .query("pitSeats")
    .withIndex("by_pit_session", (q) => q.eq("pitId", pitId).eq("session", session))
    .first();
}

const positionOf = (ctx: QCtx, pitId: PitId, playerId: string) =>
  ctx.db
    .query("pitPositions")
    .withIndex("by_pit_player", (q) => q.eq("pitId", pitId).eq("playerId", playerId))
    .first();

function checkIdentity(a: { session: string; name: string; code?: string; v?: number }): void {
  if (a.v !== ROOM_VERSION) throw new ConvexError(TOO_OLD);
  if (a.session.length < 8 || a.session.length > 64) throw new ConvexError("BAD SESSION");
  if (a.name.length > 40) throw new ConvexError("THAT NAME IS TOO LONG");
  if ((a.code?.length ?? 0) > 12) throw new ConvexError("NO PIT WITH THAT CODE");
}

type Spot = { x: number; y: number };

/** As far towards `to` as legs could have carried them in `ms`. Honest browsers never notice. */
function onFoot(from: Spot, to: Spot, ms: number): Spot {
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const max = 60 + (Math.max(0, ms) / 1000) * ROOM.SPEED * 1.3;
  if (far <= max) return to;
  return { x: from.x + ((to.x - from.x) * max) / far, y: from.y + ((to.y - from.y) * max) / far };
}

/* ---------- the one way to touch a match ---------- */

/** Humans' spots live in pitPositions. They report about once a second, so walk them on from there. */
function putWhereSeen(
  s: GameState, p: PlayerState | undefined, r: DocumentByName<DataModel, "pitPositions"> | null, now: number
): void {
  // A spot reported from another cell, or from before a shove landed, is stale
  if (!p || !r || p.brain || !p.alive || syncFloor(s, p.floor) !== r.floor || r.updatedAt <= p.stunUntil) return;
  const age = Math.min(1200, Math.max(0, now - r.updatedAt)) / 1000;
  const c = clampWalk(r.x + r.vx * age, r.y + r.vy * age, r.floor === ROOM.LIFT_FLOOR || p.riding);
  p.x = c.x;
  p.y = c.y;
}

/**
 * Everything that changes a match goes through here: wake it up if it stood still, let go of
 * whoever is gone, catch up with the clock, do the thing, store it.
 */
async function change(
  ctx: MCtx,
  row: PitRow,
  now: number,
  fn: (s: GameState) => void | Promise<void>,
  /** `heard`: the session behind this call, so they are clearly here. */
  how: { tick?: boolean; heard?: string } = {}
): Promise<void> {
  const s = unpack(row.state);
  if (!s) throw new ConvexError("THIS PIT IS GONE");
  const seats = seatsOf(s);
  if (row.wakeAt === 0 && running(s)) shiftTime(s, now - s.clock);
  const before = how.tick ? picture(s, now) : "";

  // Bots need to know who stands near the hole, but only when one of them is about to look
  const look = new Set([...(nextWake(s) <= now ? sharedFloors(s) : []), ...(how.tick ? shadowFloors(s) : [])]);
  for (const floor of look) {
    const rows = await ctx.db
      .query("pitPositions")
      .withIndex("by_pit_floor", (q) => q.eq("pitId", row._id).eq("floor", floor))
      .collect();
    for (const r of rows) putWhereSeen(s, byId(s, r.playerId), r, now);
  }

  const back = how.heard && s.players.find((p) => p.session === how.heard);
  if (back) comeBack(s, back.id, now);
  // Usually an empty range, which costs nothing and conflicts with nobody's heartbeat
  const gone = await ctx.db
    .query("pitSeats")
    .withIndex("by_pit_gone", (q) => q.eq("pitId", row._id).lt("goneAt", now))
    .collect();
  for (const seat of gone) {
    if (seat.session === how.heard) continue;
    const p = byId(s, seat.playerId);
    if (!p) await ctx.db.delete(seat._id);
    else if (s.phase === "LOBBY" && p.away) leaveGame(s, p.id, now);
    else goAway(s, p.id, now);
  }

  // With nobody left the match stands still from here on
  if (present(s).length) catchUp(s, now);
  await fn(s);

  const at = nextTick(s, now);
  if (how.tick && !gone.length && Number.isFinite(at) && picture(s, now) === before) {
    // Nobody would see a difference: leave the row alone and look again later
    await ctx.scheduler.runAt(Math.max(now + 30, at), tickRef, { pitId: row._id, token: row.tickToken });
    return;
  }
  let { wakeAt, tickToken } = row;
  if (!Number.isFinite(at)) {
    tickToken += 1;
    wakeAt = 0;
  } else if (how.tick || wakeAt <= now || at < wakeAt) {
    // Otherwise the tick that is already on its way comes early enough
    tickToken += 1;
    wakeAt = Math.max(now + 30, at);
    await ctx.scheduler.runAt(wakeAt, tickRef, { pitId: row._id, token: tickToken });
  }
  await ctx.db.patch(row._id, { state: pack(s), wakeAt, tickToken, touchedAt: now });
  await syncSeats(ctx, row._id, seats, s, now);
}

/** Writes only the seats that really changed. */
async function syncSeats(ctx: MCtx, pitId: PitId, before: Seat[], s: GameState, now: number): Promise<void> {
  const old = new Map(before.map((x) => [x.playerId, x]));
  for (const seat of seatsOf(s)) {
    const was = old.get(seat.playerId);
    old.delete(seat.playerId);
    if (was && JSON.stringify(seat) === JSON.stringify(was)) continue;
    const row = was && (await findSeat(ctx, pitId, seat.session));
    if (!row) {
      await ctx.db.insert("pitSeats", { pitId, ...seat, goneAt: now + GONE_MS });
      continue;
    }
    const goneAt = !seat.away ? now + GONE_MS : s.phase === "LOBBY" ? now + LOBBY_KEEP_MS : NEVER;
    await ctx.db.patch(row._id, { ...seat, ...(seat.away !== was.away ? { goneAt } : {}) });
  }
  for (const { session } of old.values()) {
    const row = await findSeat(ctx, pitId, session);
    if (row) await ctx.db.delete(row._id);
  }
}

/* ---------- rooms ---------- */

export const create = mutation({
  args: { name: v.string(), session: v.string(), look: v.number(), fillBots: v.boolean(), v: v.optional(v.number()) },
  handler: async (ctx, args): Promise<{ pitId: string }> => {
    checkIdentity(args);
    const now = Date.now();
    for (const old of await ctx.db
      .query("pits")
      .withIndex("by_touched", (q) => q.lt("touchedAt", now - STALE_MS))
      .take(3)) {
      for (const r of await ctx.db
        .query("pitPositions")
        .withIndex("by_pit_player", (q) => q.eq("pitId", old._id))
        .collect()) await ctx.db.delete(r._id);
      for (const r of await ctx.db
        .query("pitSeats")
        .withIndex("by_pit_session", (q) => q.eq("pitId", old._id))
        .collect()) await ctx.db.delete(r._id);
      await ctx.db.delete(old._id);
    }
    let code = generateRoomCode();
    for (let i = 0; i < 5; i++) {
      const clash = await ctx.db.query("pits").withIndex("by_code", (q) => q.eq("code", code)).first();
      if (!clash) break;
      code = generateRoomCode();
    }
    const s = guarded(() => createGame({ ...args, comms: "VOICE", code, now, seed: Math.floor(Math.random() * 2 ** 31) }));
    const pitId = await ctx.db.insert("pits", { code, state: pack(s), wakeAt: 0, tickToken: 0, touchedAt: now });
    await syncSeats(ctx, pitId, [], s, now);
    return { pitId };
  },
});

export const join = mutation({
  args: { code: v.string(), name: v.string(), session: v.string(), look: v.number(), v: v.optional(v.number()) },
  handler: async (ctx, args): Promise<{ pitId: string }> => {
    checkIdentity(args);
    const row = await ctx.db
      .query("pits")
      .withIndex("by_code", (q) => q.eq("code", args.code.trim().toUpperCase()))
      .first();
    if (!row) throw new ConvexError("NO PIT WITH THAT CODE");
    const now = Date.now();
    await change(ctx, row, now, (s) => {
      const me = guarded(() => joinGame(s, { ...args, now }));
      // The first one through the door of an empty room runs it
      if (!present(s).some((p) => p.id === s.hostId)) s.hostId = me.id;
    }, { heard: args.session });
    return { pitId: row._id };
  },
});

export const leave = mutation({
  args: { pitId: v.string(), session: v.string() },
  handler: async (ctx, { pitId, session }): Promise<null> => {
    const row = await findPit(ctx, pitId);
    if (!row || !unpack(row.state)) return null;
    const now = Date.now();
    await change(ctx, row, now, (s) => {
      const me = s.players.find((p) => session && p.session === session);
      if (me) leaveGame(s, me.id, now);
    });
    return null;
  },
});

/* ---------- playing ---------- */

const nullableNumber = v.union(v.number(), v.null());

export const act = mutation({
  args: {
    pitId: v.string(),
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
      v.object({ type: v.literal("GREASE") }),
      v.object({ type: v.literal("CLIMB") }),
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
    if (action.type === "SAY" && action.text.length > 500) throw new ConvexError("SHORTER. NOBODY LISTENS THAT LONG");
    const row = await findPit(ctx, pitId);
    if (!row) throw new ConvexError("THIS PIT IS GONE");
    const now = Date.now();
    await change(ctx, row, now, async (s) => {
      const me = s.players.find((p) => session && p.session === session);
      if (!me) throw new ConvexError("YOU ARE NOT IN THIS PIT");
      const onFeet = me.alive && (s.phase === "FEED" || s.phase === "LIFT");
      if (onFeet && "targetId" in action && action.targetId && action.type !== "CLAIM") {
        putWhereSeen(s, byId(s, action.targetId), await positionOf(ctx, row._id, action.targetId), now);
      }
      if (onFeet && at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
        const mine = await positionOf(ctx, row._id, me.id);
        const seen = mine && mine.floor === syncFloor(s, me.floor) && mine.updatedAt > Math.max(me.stunUntil, s.phaseStartedAt);
        const spot = onFoot(seen ? mine : me, at, now - (seen ? mine.updatedAt : Math.max(me.stunUntil, s.phaseStartedAt)));
        guarded(() => applyAction(s, me.id, { type: "MOVE", ...spot }, now));
      }
      guarded(() => applyAction(s, me.id, action as Action, now));
    }, { heard: session });
    return null;
  },
});

export const tick = internalMutation({
  args: { pitId: v.id("pits"), token: v.number() },
  handler: async (ctx, { pitId, token }): Promise<null> => {
    const row = await ctx.db.get(pitId);
    if (row && row.tickToken === token && unpack(row.state)) await change(ctx, row, Date.now(), () => {}, { tick: true });
    return null;
  },
});

export const view = query({
  args: { pitId: v.string(), session: v.string() },
  handler: async (ctx, { pitId, session }): Promise<PitView | null> => {
    const row = await findPit(ctx, pitId);
    const s = row && unpack(row.state);
    const me = session && s && s.players.find((p) => p.session === session);
    if (!s || !me) return null;
    return viewFor(s, me.id, Date.now(), row._id);
  },
});

/** For whoever runs the server, never for a browser: `npx convex run pit:dump '{"code":"ABC123"}'`. */
export const dump = internalQuery({
  args: { code: v.string() },
  handler: async (ctx, { code }): Promise<GameState | null> => {
    const row = await ctx.db.query("pits").withIndex("by_code", (q) => q.eq("code", code)).first();
    return row && unpack(row.state);
  },
});

/* ---------- who is here ---------- */

/** "I am still here", every 10 s. Whoever stops saying it is noticed by the next one who does. */
export const here = mutation({
  args: {
    pitId: v.string(), session: v.string(),
    /** The tab is on screen: take the body back if a brain has it. */
    back: v.optional(v.boolean()),
    /** The tab is closing, or reloading. */
    bye: v.optional(v.boolean()),
  },
  handler: async (ctx, { pitId, session, back, bye }): Promise<{ seat: string; serverNow: number } | null> => {
    const seat = await findSeat(ctx, pitId, session);
    if (!seat) return null;
    const now = Date.now();
    if (bye) {
      if (seat.goneAt > now + BYE_MS && !seat.away) await ctx.db.patch(seat._id, { goneAt: now + BYE_MS });
      return null;
    }
    if (!seat.away) await ctx.db.patch(seat._id, { goneAt: now + GONE_MS });
    const someoneGone = await ctx.db
      .query("pitSeats")
      .withIndex("by_pit_gone", (q) => q.eq("pitId", seat.pitId).lt("goneAt", now))
      .first();
    if (someoneGone || (seat.away && back)) {
      const row = await ctx.db.get(seat.pitId);
      if (row && unpack(row.state)) await change(ctx, row, now, () => {}, back || !seat.away ? { heard: session } : {});
    }
    return { seat: seat._id, serverNow: now };
  },
});

/** Is there still a match for this seat to walk back into? */
export const rejoin = query({
  args: { pitId: v.string(), session: v.string() },
  handler: async (ctx, { pitId, session }): Promise<boolean> => {
    const seat = await findSeat(ctx, pitId, session);
    // Day set but standing in the lobby: that match is over
    return Boolean(seat && (seat.day === 0 || seat.floor !== ROOM.LOBBY_FLOOR));
  },
});

/** The relay asks this before it lets anybody hear anything. Only the player knows their seat id. */
export const channel = query({
  args: { seat: v.string() },
  handler: async (ctx, { seat }) => {
    const id = ctx.db.normalizeId("pitSeats", seat);
    const x = id && (await ctx.db.get(id));
    return x ? { pitId: x.pitId as string, id: x.playerId, day: x.day, floor: x.floor, alive: x.alive, spy: x.spyFloor, voice: x.voice } : null;
  },
});

/* ---------- walking ---------- */

export const move = mutation({
  args: {
    pitId: v.string(), session: v.string(),
    x: v.number(), y: v.number(), vx: v.number(), vy: v.number(),
    facing: v.union(v.literal("UP"), v.literal("DOWN"), v.literal("LEFT"), v.literal("RIGHT")),
    floor: v.number(),
  },
  handler: async (ctx, a): Promise<{ serverNow: number } | null> => {
    const seat = await findSeat(ctx, a.pitId, a.session);
    if (!seat || !seat.alive) return null;
    const now = Date.now();
    const { pitId, playerId, floor } = seat;
    if (floor !== a.floor || ![a.x, a.y, a.vx, a.vy].every(Number.isFinite)) return { serverNow: now };
    const row = await positionOf(ctx, pitId, playerId);
    // Nothing is at stake in the lobby, and a new floor is the engine's doing, not theirs
    const free = !row || row.floor !== floor || floor === ROOM.LOBBY_FLOOR;
    const to = free ? a : onFoot(row, a, now - row.updatedAt);
    const c = clampWalk(to.x, to.y, floor === ROOM.LIFT_FLOOR || seat.riding);
    const cap = (n: number) => Math.max(-220, Math.min(220, n));
    const next = { floor, x: c.x, y: c.y, vx: cap(a.vx), vy: cap(a.vy), facing: a.facing };
    if (row) await ctx.db.patch(row._id, { ...next, updatedAt: Math.max(now, row.updatedAt + 1) });
    else await ctx.db.insert("pitPositions", { pitId, playerId, ...next, updatedAt: now });
    // Browsers that loaded an older version of the game never call `here`; their steps speak for them
    if (!seat.away && seat.goneAt < now + GONE_MS / 2) await ctx.db.patch(seat._id, { goneAt: now + GONE_MS });
    return { serverNow: now };
  },
});

/** Where the others in your cell stand, for whoever cannot use the relay. `floor` -1: everywhere, the dead only. */
export const positions = query({
  args: { pitId: v.string(), session: v.string(), floor: v.number() },
  handler: async (ctx, { pitId, session, floor }) => {
    const me = await findSeat(ctx, pitId, session);
    // The living read their own cell, or the one below while the LOOKOUT looks down
    if (!me || (me.alive && (floor < 0 || (floor !== me.floor && floor !== me.spyFloor)))) return [];
    const rows =
      floor < 0
        ? await ctx.db.query("pitPositions").withIndex("by_pit_player", (q) => q.eq("pitId", me.pitId)).collect()
        : await ctx.db
            .query("pitPositions")
            .withIndex("by_pit_floor", (q) => q.eq("pitId", me.pitId).eq("floor", floor))
            .collect();
    return rows.map((r) => ({
      playerId: r.playerId, floor: r.floor, x: r.x, y: r.y, vx: r.vx, vy: r.vy,
      facing: r.facing as "UP" | "DOWN" | "LEFT" | "RIGHT", updatedAt: r.updatedAt,
    }));
  },
});
