/**
 * What inmates do while the Slab is elsewhere (specs/DOWNTIME_V5.md, DEC-024).
 * Mirrored by the offline engine in src/lib/localEngine.ts.
 */
import {
  internalMutationGeneric,
  makeFunctionReference,
  mutationGeneric,
  type DataModelFromSchemaDefinition,
  type GenericMutationCtx,
  type MutationBuilder,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import { ACTIVITY_SPOTS, formatFloorCode, GAME_CONFIG } from "../src/config/game";
import {
  ACTIVITY_WORDS,
  BONES_PICKS,
  bonesWinner,
  chooseBotDowntime,
  downtimeBlocker,
  downtimeMark,
  fadedReputation,
  freeActionBlocker,
  isInterrupted,
  neighbourFloor,
  roomActivityBlocker,
  roomActivityOutcome,
  stolenPlateCounts,
  witnessedThieves,
} from "../src/lib/rules";
import type { BonesPick, FreeAction, LookDirection } from "../src/types/game";
import type schema from "./schema";
import {
  activityVitals,
  assertBudget,
  assertFree,
  cancelActivityCore,
  isBusy,
  liveBones,
  startActivityCore,
} from "./activity";
import { clamp, getStats, logEvent, type PlayerDoc, type PlayerId, type RoomDoc } from "./game";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type MutationCtx = GenericMutationCtx<DataModel>;
type Bones = NonNullable<RoomDoc["bones"]>[number];
type Stage = "OFFERED" | "PICKING";

const mutation = mutationGeneric as MutationBuilder<DataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<DataModel, "internal">;

const botBonesRef = makeFunctionReference<"mutation", { roomId: RoomDoc["_id"]; bonesId: string }>(
  "downtime:botBones"
);
const expireBonesRef = makeFunctionReference<
  "mutation",
  { roomId: RoomDoc["_id"]; bonesId: string; stage: Stage }
>("downtime:expireBones");

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function loadPlayers(ctx: MutationCtx, roomId: RoomDoc["_id"]): Promise<PlayerDoc[]> {
  return (await ctx.db
    .query("players")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .collect()) as PlayerDoc[];
}

async function load(
  ctx: MutationCtx,
  args: { roomId: RoomDoc["_id"]; sessionId: string }
): Promise<{ room: RoomDoc; players: PlayerDoc[]; player: PlayerDoc; now: number }> {
  const room = (await ctx.db.get(args.roomId)) as RoomDoc | null;
  if (!room) throw new ConvexError("ROOM NOT FOUND");
  const players = await loadPlayers(ctx, room._id);
  const player = players.find((p) => p.sessionId === args.sessionId);
  if (!player) throw new ConvexError("INMATE NOT FOUND");
  return { room, players, player, now: Date.now() };
}

async function tell(
  ctx: MutationCtx,
  room: RoomDoc,
  to: PlayerDoc,
  text: string,
  now: number
): Promise<void> {
  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text,
    floor: to.floor,
    visibleOnlyTo: to._id,
    createdAt: now,
  });
}

function spent(p: PlayerDoc, action: FreeAction) {
  const used = [...(p.freeActionsUsed ?? []), action];
  p.freeActionsUsed = used;
  return { freeActionsUsed: used, ...(action === "REST" ? { restedToday: true } : {}) };
}

function cellmateOf(players: PlayerDoc[], p: PlayerDoc): PlayerDoc {
  const mate = players.find((q) => q._id !== p._id && q.alive && q.floor === p.floor);
  if (!mate) throw new ConvexError("NO LIVING CELLMATE");
  return mate;
}

// ---------------------------------------------------------------------------
// Cores (also used by bots)
// ---------------------------------------------------------------------------

export async function lookCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  direction: LookDirection | null,
  now: number
): Promise<void> {
  if (!direction) {
    if (p.look) await ctx.db.patch(p._id, { look: undefined });
    p.look = undefined;
    return;
  }
  const blocked = downtimeBlocker(room, p, now);
  if (blocked) throw new ConvexError(blocked);
  if (liveBones(room, players, p._id, now)?.status === "PICKING") {
    throw new ConvexError("FINISH THE BONES THROW FIRST");
  }
  if (neighbourFloor(p.floor, direction, room.totalFloors) === null) {
    throw new ConvexError("THERE IS NO LEVEL THERE");
  }
  await cancelActivityCore(ctx, p);
  p.look = { direction, mark: downtimeMark(room, p) };
  await ctx.db.patch(p._id, { look: p.look });
}

export async function patchUpCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  now: number
): Promise<void> {
  assertFree(room, players, p, now);
  assertBudget(p, "PATCH_UP");
  const mate = cellmateOf(players, p);
  if (mate.hp >= GAME_CONFIG.MAX_HP) throw new ConvexError("YOUR CELLMATE IS NOT HURT");
  const energy = p.energy ?? GAME_CONFIG.START_ENERGY;
  if (energy < GAME_CONFIG.PATCH_ENERGY_COST) throw new ConvexError("TOO TIRED TO HELP");
  p.energy = energy - GAME_CONFIG.PATCH_ENERGY_COST;
  p.trust = clamp(
    (p.trust ?? GAME_CONFIG.START_TRUST) + GAME_CONFIG.PATCH_TRUST_GAIN,
    0,
    GAME_CONFIG.MAX_TRUST
  );
  p.lastAction = `PATCHED UP ${mate.nickname}`;
  mate.hp = Math.min(GAME_CONFIG.MAX_HP, mate.hp + GAME_CONFIG.PATCH_HP_GAIN);
  await ctx.db.patch(p._id, {
    energy: p.energy,
    trust: p.trust,
    lastAction: p.lastAction,
    ...spent(p, "PATCH_UP"),
  });
  await ctx.db.patch(mate._id, { hp: mate.hp });
  await tell(ctx, room, mate, `${p.nickname} PATCHED YOU UP // +${GAME_CONFIG.PATCH_HP_GAIN} HP.`, now);
  await tell(ctx, room, p, `YOU PATCHED UP ${mate.nickname} // +${GAME_CONFIG.PATCH_TRUST_GAIN} TRUST.`, now);
}

export async function shareFoodCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  now: number
): Promise<void> {
  assertFree(room, players, p, now);
  assertBudget(p, "SHARE_FOOD");
  const mate = cellmateOf(players, p);
  if (p.pocketRations <= 0) throw new ConvexError("NO POCKET RATION TO SHARE");
  const deed = mate.hunger < GAME_CONFIG.SHARE_DEED_HUNGER;
  if (deed) p.deedToday = true;
  p.pocketRations -= 1;
  mate.pocketRations += 1;
  p.trust = clamp(
    (p.trust ?? GAME_CONFIG.START_TRUST) + GAME_CONFIG.SHARE_TRUST_GAIN,
    0,
    GAME_CONFIG.MAX_TRUST
  );
  const stats = getStats(p);
  p.stats = { ...stats, rationsShared: stats.rationsShared + 1 };
  p.lastAction = `SHARED FOOD WITH ${mate.nickname}`;
  await ctx.db.patch(p._id, {
    pocketRations: p.pocketRations,
    trust: p.trust,
    stats: p.stats,
    lastAction: p.lastAction,
    ...(deed ? { deedToday: true } : {}),
    ...spent(p, "SHARE_FOOD"),
  });
  await ctx.db.patch(mate._id, { pocketRations: mate.pocketRations });
  await tell(ctx, room, mate, `${p.nickname} SHARED A POCKET RATION WITH YOU.`, now);
  await tell(ctx, room, p, `YOU SHARED A RATION WITH ${mate.nickname} // +${GAME_CONFIG.SHARE_TRUST_GAIN} TRUST.`, now);
}

export async function vouchCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  target: PlayerDoc | undefined,
  now: number
): Promise<void> {
  assertFree(room, players, p, now);
  assertBudget(p, "VOUCH");
  if (!target || !target.alive) throw new ConvexError("NO SUCH INMATE");
  if (Math.abs(target.floor - p.floor) !== 1) {
    throw new ConvexError("YOU CAN ONLY VOUCH FOR A NEIGHBOUR ABOVE OR BELOW");
  }
  if ((target.repTier ?? "CLEAN") === "CLEAN") throw new ConvexError("THEIR NAME IS ALREADY CLEAN");
  const energy = p.energy ?? GAME_CONFIG.START_ENERGY;
  if (energy < GAME_CONFIG.VOUCH_ENERGY_COST) throw new ConvexError("TOO TIRED TO VOUCH");
  p.energy = energy - GAME_CONFIG.VOUCH_ENERGY_COST;
  p.vouchedFor = target._id;
  p.lastAction = `VOUCHED FOR ${target.nickname}`;
  target.repTier = fadedReputation(target.repTier);
  await ctx.db.patch(p._id, {
    energy: p.energy,
    vouchedFor: target._id,
    lastAction: p.lastAction,
    ...spent(p, "VOUCH"),
  });
  await ctx.db.patch(target._id, { repTier: target.repTier });
  await tell(ctx, room, target, `${p.nickname} VOUCHED FOR YOU.`, now);
  await tell(ctx, room, p, `YOU VOUCHED FOR ${target.nickname}. IF THEY ARE CAUGHT STEALING TODAY, IT COSTS YOU.`, now);
}

async function saveBones(ctx: MutationCtx, room: RoomDoc, bones: Bones[]): Promise<void> {
  room.bones = bones;
  await ctx.db.patch(room._id, { bones });
}

export async function offerBonesCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  now: number
): Promise<void> {
  assertFree(room, players, p, now);
  assertBudget(p, "BONES");
  const mate = cellmateOf(players, p);
  if (p.bonesOffered) throw new ConvexError("ONE BONES OFFER A DAY");
  if (liveBones(room, players, p._id, now) || liveBones(room, players, mate._id, now)) {
    throw new ConvexError("A WAGER IS ALREADY ON");
  }
  if (downtimeBlocker(room, mate, now)) throw new ConvexError("YOUR CELLMATE CANNOT PLAY NOW");
  if (freeActionBlocker(mate.freeActionsUsed, "BONES")) {
    throw new ConvexError("YOUR CELLMATE IS DONE FOR TODAY");
  }
  const enough = (q: PlayerDoc) => (q.energy ?? GAME_CONFIG.START_ENERGY) >= GAME_CONFIG.BONES_STAKE;
  if (!enough(p) || !enough(mate)) {
    throw new ConvexError(`BOTH NEED ${GAME_CONFIG.BONES_STAKE} ENERGY`);
  }
  const bones: Bones = {
    id: `bones-${p._id}-${now}`,
    day: room.day,
    fromId: p._id,
    toId: mate._id,
    status: "OFFERED",
    endsAt: now + GAME_CONFIG.BONES_ANSWER_MS,
    fromMark: downtimeMark(room, p),
    toMark: downtimeMark(room, mate),
  };
  p.bonesOffered = true;
  await ctx.db.patch(p._id, { bonesOffered: true });
  await saveBones(ctx, room, [
    ...(room.bones ?? []).filter((b) => b.fromId !== p._id && b.toId !== p._id),
    bones,
  ]);
  const args = { roomId: room._id, bonesId: bones.id };
  if (p.isBot || mate.isBot) await ctx.scheduler.runAfter(1500, botBonesRef, args);
  await ctx.scheduler.runAfter(GAME_CONFIG.BONES_ANSWER_MS, expireBonesRef, {
    ...args,
    stage: "OFFERED",
  });
}

export async function respondBonesCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  accept: boolean,
  now: number
): Promise<void> {
  const bones = liveBones(room, players, p._id, now);
  if (!bones || bones.status !== "OFFERED" || bones.toId !== p._id || now > bones.endsAt) {
    throw new ConvexError("NO WAGER WAITING FOR YOU");
  }
  const from = players.find((q) => q._id === bones.fromId)!;
  if (!accept) {
    await saveBones(ctx, room, (room.bones ?? []).filter((b) => b.id !== bones.id));
    await tell(ctx, room, from, `${p.nickname} PASSED ON THE BONES.`, now);
    return;
  }
  assertFree(room, players, p, now);
  assertBudget(p, "BONES");
  assertBudget(from, "BONES");
  const enough = (q: PlayerDoc) => (q.energy ?? GAME_CONFIG.START_ENERGY) >= GAME_CONFIG.BONES_STAKE;
  if (!enough(p) || !enough(from)) {
    throw new ConvexError(`BOTH NEED ${GAME_CONFIG.BONES_STAKE} ENERGY`);
  }
  await cancelActivityCore(ctx, from);
  if (from.look) await ctx.db.patch(from._id, { look: undefined });
  from.look = undefined;
  const endsAt = now + GAME_CONFIG.BONES_PICK_MS;
  await saveBones(
    ctx,
    room,
    (room.bones ?? []).map((b) => (b.id === bones.id ? { ...b, status: "PICKING" as const, endsAt } : b))
  );
  const args = { roomId: room._id, bonesId: bones.id };
  if (from.isBot || p.isBot) await ctx.scheduler.runAfter(800, botBonesRef, args);
  await ctx.scheduler.runAfter(GAME_CONFIG.BONES_PICK_MS, expireBonesRef, {
    ...args,
    stage: "PICKING",
  });
}

async function settleBones(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  bones: Bones,
  now: number
): Promise<void> {
  const from = players.find((p) => p._id === bones.fromId)!;
  const to = players.find((p) => p._id === bones.toId)!;
  await saveBones(
    ctx,
    room,
    (room.bones ?? []).map((b) => (b.id === bones.id ? { ...bones, status: "DONE" as const } : b))
  );
  const winner = bonesWinner(bones.fromPick, bones.toPick);
  if (winner === null) return;
  const energy = (p: PlayerDoc) => p.energy ?? GAME_CONFIG.START_ENERGY;
  if (energy(from) < GAME_CONFIG.BONES_STAKE || energy(to) < GAME_CONFIG.BONES_STAKE) return;

  if (winner === 0) {
    for (const p of [from, to]) {
      p.trust = clamp(
        (p.trust ?? GAME_CONFIG.START_TRUST) + GAME_CONFIG.BONES_DRAW_TRUST,
        0,
        GAME_CONFIG.MAX_TRUST
      );
    }
  } else {
    const [won, lost] = winner === 1 ? [from, to] : [to, from];
    won.energy = clamp(energy(won) + GAME_CONFIG.BONES_STAKE, 0, GAME_CONFIG.MAX_ENERGY);
    lost.energy = clamp(energy(lost) - GAME_CONFIG.BONES_STAKE, 0, GAME_CONFIG.MAX_ENERGY);
  }
  for (const [p, other] of [[from, to], [to, from]]) {
    p.lastAction = "THREW BONES";
    await ctx.db.patch(p._id, {
      energy: p.energy,
      trust: p.trust,
      lastAction: p.lastAction,
      ...spent(p, "BONES"),
    });
    await tell(
      ctx,
      room,
      p,
      winner === 0
        ? `BONES // DRAW WITH ${other.nickname}: +${GAME_CONFIG.BONES_DRAW_TRUST} TRUST.`
        : (winner === 1) === (p === from)
          ? `BONES // YOU BEAT ${other.nickname}: +${GAME_CONFIG.BONES_STAKE} ENR.`
          : `BONES // ${other.nickname} BEAT YOU: -${GAME_CONFIG.BONES_STAKE} ENR.`,
      now
    );
  }
}

export async function pickBonesCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  choice: BonesPick,
  now: number
): Promise<void> {
  const bones = liveBones(room, players, p._id, now);
  if (!bones || bones.status !== "PICKING" || now > bones.endsAt) {
    throw new ConvexError("NO THROW TO MAKE");
  }
  const side = bones.fromId === p._id ? "fromPick" : "toPick";
  if (bones[side]) throw new ConvexError("YOU ALREADY THREW");
  const next: Bones = { ...bones, [side]: choice };
  if (next.fromPick && next.toPick) {
    await settleBones(ctx, room, players, next, now);
  } else {
    await saveBones(ctx, room, (room.bones ?? []).map((b) => (b.id === next.id ? next : b)));
  }
}

/** A bot seat uses a quiet moment, with only what a person there could see. */
export async function botDowntime(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  bot: PlayerDoc,
  now: number
): Promise<void> {
  if (downtimeBlocker(room, bot, now)) return;
  if (isBusy(room, bot, now) || liveBones(room, players, bot._id, now)) return;
  await lookCore(ctx, room, players, bot, null, now);

  const events = await ctx.db
    .query("events")
    .withIndex("by_room", (q) => q.eq("roomId", room._id))
    .collect();
  const seen = witnessedThieves(
    room.tableDishes ?? [],
    bot,
    events.filter((e) => e.day === room.day && e.visibleOnlyTo === bot._id).map((e) => e.text)
  );
  const mate = players.find((p) => p._id !== bot._id && p.alive && p.floor === bot.floor);
  const choice = chooseBotDowntime({
    alignment: bot.alignment,
    self: { ...activityVitals(bot), pocketRations: bot.pocketRations },
    used: bot.freeActionsUsed,
    skips: bot.botSkips,
    floor: bot.floor,
    totalFloors: room.totalFloors,
    cellmate: mate
      ? {
          hp: mate.hp,
          hunger: mate.hunger,
          energy: mate.energy ?? GAME_CONFIG.START_ENERGY,
          used: mate.freeActionsUsed,
        }
      : null,
    neighbours: players
      .filter((p) => p.alive && Math.abs(p.floor - bot.floor) === 1)
      .map((p) => ({ id: p._id, repTier: p.repTier, seenStealing: seen.has(p.nickname) })),
  });
  if (!choice) return;
  try {
    switch (choice.type) {
      case "ACTIVITY":
        await startActivityCore(ctx, room, players, bot, choice.kind, now);
        break;
      case "PATCH_UP":
        await patchUpCore(ctx, room, players, bot, now);
        break;
      case "SHARE_FOOD":
        await shareFoodCore(ctx, room, players, bot, now);
        break;
      case "BONES":
        await offerBonesCore(ctx, room, players, bot, now);
        break;
      case "VOUCH":
        await vouchCore(ctx, room, players, bot, players.find((p) => p._id === choice.targetId), now);
        break;
      case "LOOK":
        await lookCore(ctx, room, players, bot, choice.direction, now);
        break;
    }
  } catch (error) {
    // The moment passed; anything else is a bug
    if (!(error instanceof ConvexError)) throw error;
  }
}

// ---------------------------------------------------------------------------
// Public mutations
// ---------------------------------------------------------------------------

const seat = { roomId: v.id("rooms"), sessionId: v.string() };
const activityKind = v.union(v.literal("REST"), v.literal("WASH"), v.literal("SEARCH"), v.literal("LISTEN"));
const bonesPick = v.union(v.literal("SKULL"), v.literal("RIB"), v.literal("FIST"));

export const startActivity = mutation({
  args: { ...seat, kind: activityKind },
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await startActivityCore(ctx, room, players, player, args.kind, now);
    return null;
  },
});

export const cancelActivity = mutation({
  args: seat,
  handler: async (ctx, args) => {
    const { player } = await load(ctx, args);
    await cancelActivityCore(ctx, player);
    return null;
  },
});

export const lookAt = mutation({
  args: { ...seat, direction: v.union(v.literal("ABOVE"), v.literal("BELOW"), v.null()) },
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await lookCore(ctx, room, players, player, args.direction, now);
    return null;
  },
});

export const patchUp = mutation({
  args: seat,
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await patchUpCore(ctx, room, players, player, now);
    return null;
  },
});

export const shareFood = mutation({
  args: seat,
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await shareFoodCore(ctx, room, players, player, now);
    return null;
  },
});

export const vouch = mutation({
  args: { ...seat, targetPlayerId: v.string() },
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    const target = players.find((p) => String(p._id) === args.targetPlayerId);
    await vouchCore(ctx, room, players, player, target, now);
    return null;
  },
});

export const offerBones = mutation({
  args: seat,
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await offerBonesCore(ctx, room, players, player, now);
    return null;
  },
});

export const respondBones = mutation({
  args: { ...seat, accept: v.boolean() },
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await respondBonesCore(ctx, room, players, player, args.accept, now);
    return null;
  },
});

export const pickBones = mutation({
  args: { ...seat, pick: bonesPick },
  handler: async (ctx, args) => {
    const { room, players, player, now } = await load(ctx, args);
    await pickBonesCore(ctx, room, players, player, args.pick, now);
    return null;
  },
});

// ---------------------------------------------------------------------------
// Timers. A stale or repeated callback does nothing.
// ---------------------------------------------------------------------------

export const finishActivity = internalMutation({
  args: { playerId: v.id("players"), activityId: v.string() },
  handler: async (ctx, args) => {
    const p = (await ctx.db.get(args.playerId)) as PlayerDoc | null;
    const act = p?.activity;
    if (!p || !act || act.id !== args.activityId) return null;
    const room = (await ctx.db.get(p.roomId)) as RoomDoc | null;
    if (!room) return null;
    const now = Date.now();

    const row = await ctx.db
      .query("playerPositions")
      .withIndex("by_player", (q) => q.eq("playerId", p._id))
      .first();
    const spot = ACTIVITY_SPOTS[act.kind];
    const walkedOff = Boolean(
      row &&
        row.updatedAt > act.endsAt - GAME_CONFIG.ACTIVITY_MS &&
        Math.hypot(row.x - spot.x, row.y - spot.y) > GAME_CONFIG.ACTIVITY_REACH
    );
    const vitals = activityVitals(p);
    if (
      walkedOff ||
      isInterrupted(act.mark, room, p, now) ||
      freeActionBlocker(p.freeActionsUsed, act.kind) ||
      roomActivityBlocker(act.kind, vitals)
    ) {
      await cancelActivityCore(ctx, p);
      return null;
    }

    const { changes, text } = roomActivityOutcome(
      act.kind,
      vitals,
      act.kind === "SEARCH" ? Math.random() : 0,
      stolenPlateCounts(room.tableDishes ?? [], p.floor)
    );
    await ctx.db.patch(p._id, {
      ...changes,
      activity: undefined,
      lastAction: ACTIVITY_WORDS[act.kind].done,
      ...spent(p, act.kind),
    });
    await tell(ctx, room, p, text, now);
    return null;
  },
});

export const botBones = internalMutation({
  args: { roomId: v.id("rooms"), bonesId: v.string() },
  handler: async (ctx, args) => {
    const room = (await ctx.db.get(args.roomId)) as RoomDoc | null;
    const bones = room?.bones?.find((b) => b.id === args.bonesId);
    if (!room || !bones || bones.status === "DONE") return null;
    const players = await loadPlayers(ctx, room._id);
    const now = Date.now();
    const to = players.find((p) => p._id === bones.toId)!;
    if (bones.status === "OFFERED") {
      if (!to.isBot || liveBones(room, players, to._id, now)?.id !== bones.id) return null;
      const accept =
        !to.botSkips?.includes("BONES") &&
        (to.energy ?? GAME_CONFIG.START_ENERGY) >= 20 &&
        !freeActionBlocker(to.freeActionsUsed, "BONES") &&
        Math.random() < 0.6;
      try {
        if (accept) {
          await cancelActivityCore(ctx, to);
          await lookCore(ctx, room, players, to, null, now);
        }
        await respondBonesCore(ctx, room, players, to, accept, now);
      } catch (error) {
        if (!(error instanceof ConvexError)) throw error;
      }
      return null;
    }
    for (const id of [bones.fromId, bones.toId]) {
      const p = players.find((q) => q._id === id)!;
      if (!p.isBot) continue;
      try {
        await pickBonesCore(ctx, room, players, p, BONES_PICKS[Math.floor(Math.random() * BONES_PICKS.length)], now);
      } catch (error) {
        if (!(error instanceof ConvexError)) throw error;
      }
    }
    return null;
  },
});

export const expireBones = internalMutation({
  args: {
    roomId: v.id("rooms"),
    bonesId: v.string(),
    stage: v.union(v.literal("OFFERED"), v.literal("PICKING")),
  },
  handler: async (ctx, args) => {
    const room = (await ctx.db.get(args.roomId)) as RoomDoc | null;
    const bones = room?.bones?.find((b) => b.id === args.bonesId);
    if (!room || !bones || bones.status !== args.stage) return null;
    const players = await loadPlayers(ctx, room._id);
    const now = Date.now();
    if (args.stage === "PICKING" && liveBones(room, players, bones.fromId, now)?.id === bones.id) {
      await settleBones(ctx, room, players, bones, now);
    } else {
      await saveBones(ctx, room, (room.bones ?? []).filter((b) => b.id !== bones.id));
    }
    return null;
  },
});
