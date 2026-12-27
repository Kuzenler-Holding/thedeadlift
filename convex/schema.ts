import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /**
   * One row per match. `state` is the engine's plain JSON (src/game/types.ts GameState);
   * only the engine reads or writes inside it. Contains secrets: never return it raw.
   */
  pits: defineTable({
    code: v.string(),
    state: v.any(),
    /** When the scheduled tick fires, and the token that makes older ticks no-ops. */
    wakeAt: v.number(),
    tickToken: v.number(),
    touchedAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_touched", ["touchedAt"]),

  /**
   * One small row per human: who they are and when they were last heard from. Walking and the
   * heartbeat read this instead of the big `pits` row, and never re-run anybody's game query.
   */
  pitSeats: defineTable({
    pitId: v.id("pits"),
    session: v.string(),
    playerId: v.string(),
    seenAt: v.number(),
    /** Movement-sync channel the player may write to, and whether they are alive. Kept by `save`. */
    floor: v.number(),
    alive: v.boolean(),
    /** Extra channel they may read right now (LOOKOUT looking down); -1 = none. */
    spyFloor: v.number(),
  })
    .index("by_pit", ["pitId"])
    .index("by_pit_session", ["pitId", "session"]),

  /** Walking lives apart from `pits`, so a step never re-runs everyone's game query. */
  pitPositions: defineTable({
    pitId: v.id("pits"),
    playerId: v.string(),
    floor: v.number(),
    x: v.number(),
    y: v.number(),
    vx: v.number(),
    vy: v.number(),
    facing: v.string(),
    updatedAt: v.number(),
  })
    .index("by_pit_floor", ["pitId", "floor"])
    .index("by_pit_player", ["pitId", "playerId"]),
});
