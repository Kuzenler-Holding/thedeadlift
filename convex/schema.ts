import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /**
   * One row per match. `state` is the engine's JSON (src/game/types.ts GameState), deflated by
   * convex/store.ts: every write is read again by every player, so its size is most of the bill.
   * Contains secrets: never return it raw. To look inside: `npx convex run pit:dump '{"code":"ABC123"}'`.
   */
  pits: defineTable({
    code: v.string(),
    state: v.any(),
    /** When the scheduled tick fires (0 = nobody is here, the match stands still), and the token that makes older ticks no-ops. */
    wakeAt: v.number(),
    tickToken: v.number(),
    touchedAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_touched", ["touchedAt"]),

  /**
   * One small row per human. Walking, the heartbeat and the relay read this instead of the big
   * `pits` row, and never re-run anybody's game query. Its id is the player's key to the relay.
   */
  pitSeats: defineTable({
    pitId: v.id("pits"),
    session: v.string(),
    playerId: v.string(),
    /** Unless they are heard from before this moment, they count as gone. */
    goneAt: v.number(),
    /* The rest mirrors the match and is kept up to date by `save`. */
    away: v.boolean(),
    alive: v.boolean(),
    riding: v.boolean(),
    day: v.number(),
    /** Movement channel they walk on. */
    floor: v.number(),
    /** Extra channel they may read right now (LOOKOUT looking down); -1 = none. */
    spyFloor: v.number(),
    /** Where their voice goes and what they hear (src/lib/voiceRules.ts). null = no microphones in this room. */
    voice: v.union(v.null(), v.object({ say: v.string(), hear: v.array(v.string()), wall: v.array(v.string()) })),
  })
    .index("by_pit_session", ["pitId", "session"])
    .index("by_pit_gone", ["pitId", "goneAt"]),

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
