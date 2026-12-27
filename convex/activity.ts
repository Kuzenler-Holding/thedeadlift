/**
 * Room activities and the guards around them (specs/DOWNTIME_V5.md).
 * Imports nothing from game.ts at runtime, so game.ts can use it.
 */
import { makeFunctionReference, type DataModelFromSchemaDefinition, type GenericMutationCtx } from "convex/server";
import { ConvexError } from "convex/values";
import { ACTIVITY_SPOTS, GAME_CONFIG } from "../src/config/game";
import {
  ACTIVITY_WORDS,
  downtimeBlocker,
  downtimeMark,
  freeActionBlocker,
  isInterrupted,
  liveWager,
  lookedFloor,
  roomActivityBlocker,
} from "../src/lib/rules";
import type { FreeAction, RoomActivity } from "../src/types/game";
import type schema from "./schema";
import type { PlayerDoc, PlayerId, RoomDoc } from "./game";

type MutationCtx = GenericMutationCtx<DataModelFromSchemaDefinition<typeof schema>>;

export const finishActivityRef = makeFunctionReference<
  "mutation",
  { playerId: PlayerId; activityId: string }
>("downtime:finishActivity");

export function activityVitals(p: PlayerDoc) {
  return {
    hp: p.hp,
    hunger: p.hunger,
    energy: p.energy ?? GAME_CONFIG.START_ENERGY,
    bloodStained: p.bloodStained,
    repTier: p.repTier,
  };
}

export function assertNotLooking(room: RoomDoc, p: PlayerDoc, now: number): void {
  if (lookedFloor(room, p, now) !== null) throw new ConvexError("LOOK BACK FIRST");
}

export function liveBones(room: RoomDoc, players: PlayerDoc[], id: PlayerId, now: number) {
  return liveWager(room, room.bones, id, (who) => players.find((p) => p._id === who), now);
}

export function isBusy(room: RoomDoc, p: PlayerDoc, now: number): boolean {
  return Boolean(p.activity && !isInterrupted(p.activity.mark, room, p, now));
}

/** Waiting, able, and hands free. */
export function assertFree(room: RoomDoc, players: PlayerDoc[], p: PlayerDoc, now: number): void {
  const blocked = downtimeBlocker(room, p, now);
  if (blocked) throw new ConvexError(blocked);
  assertNotLooking(room, p, now);
  if (isBusy(room, p, now)) throw new ConvexError("FINISH WHAT YOU ARE DOING FIRST");
  if (liveBones(room, players, p._id, now)?.status === "PICKING") {
    throw new ConvexError("FINISH THE BONES THROW FIRST");
  }
}

export function assertBudget(p: PlayerDoc, action: FreeAction): void {
  const blocked = freeActionBlocker(p.freeActionsUsed, action);
  if (blocked) throw new ConvexError(blocked);
}

export async function startActivityCore(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  p: PlayerDoc,
  kind: RoomActivity,
  now: number
): Promise<void> {
  assertFree(room, players, p, now);
  assertBudget(p, kind);
  const blocked = roomActivityBlocker(kind, activityVitals(p));
  if (blocked) throw new ConvexError(blocked);

  const spot = ACTIVITY_SPOTS[kind];
  p.posX = spot.x;
  p.posY = spot.y;
  p.facing = spot.facing;
  p.lastAction = ACTIVITY_WORDS[kind].doing;
  p.activity = {
    id: `${kind}-${now}`,
    kind,
    endsAt: now + GAME_CONFIG.ACTIVITY_MS,
    mark: downtimeMark(room, p),
  };
  await ctx.db.patch(p._id, {
    posX: spot.x,
    posY: spot.y,
    facing: spot.facing,
    pose: "IDLE",
    lastAction: p.lastAction,
    activity: p.activity,
  });
  await ctx.scheduler.runAfter(GAME_CONFIG.ACTIVITY_MS, finishActivityRef, {
    playerId: p._id,
    activityId: p.activity.id,
  });
}

export async function cancelActivityCore(ctx: MutationCtx, p: PlayerDoc): Promise<void> {
  if (!p.activity) return;
  p.activity = undefined;
  // The dead keep their last line
  if (p.alive) p.lastAction = "WAITING";
  await ctx.db.patch(p._id, { activity: undefined, lastAction: p.lastAction });
}
