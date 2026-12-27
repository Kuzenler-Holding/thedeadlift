import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const itemValidator = v.union(
  v.literal("CROWBAR"),
  v.literal("PILLS"),
  v.literal("TAINTED_CAN"),
  v.literal("ZIP_TIES"),
  v.literal("WINCH_CABLE")
);

const phaseValidator = v.union(
  v.literal("LOBBY"),
  v.literal("CHAPTER_CARD"),
  v.literal("PRE_DROP"),
  v.literal("DROP"),
  v.literal("LOCKDOWN"),
  v.literal("PURGE"),
  v.literal("ENDED")
);

const roleValidator = v.union(
  v.literal("INMATE"),
  v.literal("SMUGGLER"),
  v.literal("GLUTTON"),
  v.literal("KEEPER")
);

const plateIdValidator = v.union(
  v.literal("IRON_SKILLET"),
  v.literal("BONE_BROTH"),
  v.literal("SALT_PORK"),
  v.literal("RICE_MASH"),
  v.literal("HARD_BISCUIT"),
  v.literal("TINNED_FIG"),
  v.literal("CANNED_PEAR"),
  v.literal("SPICED_STEW"),
  v.literal("CHARRED_ROAST"),
  v.literal("COLD_LENTILS")
);

const manifestItemValidator = v.object({
  slot: v.number(),
  plateId: plateIdValidator,
  ownerId: v.optional(v.id("players")),
  ownerLabel: v.string(),
  status: v.union(
    v.literal("ON_SLAB"),
    v.literal("TAKEN"),
    v.literal("GHOST")
  ),
  takenOnFloor: v.optional(v.number()),
});

const downtimeMarkValidator = v.object({
  phase: v.string(),
  day: v.number(),
  floor: v.number(),
  slabFloor: v.number(),
  hp: v.number(),
  hits: v.number(),
});

const bonesPickValidator = v.union(v.literal("SKULL"), v.literal("RIB"), v.literal("FIST"));

const bonesValidator = v.object({
  id: v.string(),
  day: v.number(),
  fromId: v.id("players"),
  toId: v.id("players"),
  status: v.union(v.literal("OFFERED"), v.literal("PICKING"), v.literal("DONE")),
  endsAt: v.number(),
  fromPick: v.optional(bonesPickValidator),
  toPick: v.optional(bonesPickValidator),
  fromMark: downtimeMarkValidator,
  toMark: downtimeMarkValidator,
});

const alignmentValidator = v.union(
  v.literal("ORDER"),
  v.literal("RAVAGERS")
);

const subRoleValidator = v.union(
  v.literal("WITNESS"),
  v.literal("ENFORCER"),
  v.literal("HONEST_HAND"),
  v.literal("GLUTTON"),
  v.literal("SABOTEUR"),
  v.literal("SCAVENGER"),
  v.literal("SMUGGLER")
);

const repTierValidator = v.union(
  v.literal("CLEAN"),
  v.literal("SUSPECT"),
  v.literal("FLAGGED")
);

const pactValidator = v.object({
  id: v.string(),
  day: v.number(),
  kind: v.union(
    v.literal("SAVE_MY_PLATE"),
    v.literal("SEND_DRINK"),
    v.literal("HOLD_THIEF")
  ),
  status: v.union(
    v.literal("PENDING"),
    v.literal("ACTIVE"),
    v.literal("HONORED"),
    v.literal("BROKEN")
  ),
  fromId: v.id("players"),
  fromName: v.string(),
  fromFloor: v.number(),
  toId: v.id("players"),
  toName: v.string(),
  toFloor: v.number(),
});

const playerStatsValidator = v.object({
  daysSurvived: v.number(),
  damageDealt: v.number(),
  rationsShared: v.number(),
  hoardsTriggered: v.number(),
  traysBreached: v.number(),
  scrapsTaken: v.number(),
  cctvScans: v.number(),
});

export default defineSchema({
  rooms: defineTable({
    code: v.string(),
    phase: phaseValidator,
    phaseToken: v.number(),
    day: v.number(),
    phaseEndsAt: v.number(),
    fillWithBots: v.boolean(),
    totalFloors: v.number(),
    slabFloor: v.number(),
    rationsTotal: v.number(),
    rationsRemaining: v.number(),
    poisonedNextRation: v.boolean(),
    poisonedByPlayerId: v.optional(v.id("players")),
    contrabandIntact: v.boolean(),
    contrabandBreachedFloor: v.optional(v.number()),
    contrabandBreachedBy: v.optional(v.string()),
    smugglerDeliveries: v.number(),
    weightAlarmFloor: v.optional(v.number()),
    weightAlarmAt: v.optional(v.number()),
    winnerType: v.optional(
      v.union(
        v.literal("SURVIVORS"),
        v.literal("LAST_ALIVE"),
        v.literal("SMUGGLER"),
        v.literal("ALL_DEAD"),
        v.literal("GLUTTON_DOMINANT"),
        v.literal("ORDER_WIN"),
        v.literal("RAVAGERS_WIN")
      )
    ),
    winnerSummary: v.optional(v.string()),
    maxDays: v.optional(v.number()),
    tableDishes: v.optional(
      v.array(
        v.object({
          id: v.string(),
          kind: v.string(),
          label: v.string(),
          normX: v.number(),
          normY: v.number(),
          hungerGain: v.number(),
          hpGain: v.number(),
          panicDelta: v.number(),
          eaten: v.boolean(),
          eatenBy: v.optional(v.string()),
          eatenFloor: v.optional(v.number()),
          poisoned: v.boolean(),
          // Additive Wave 3 2D dish ownership & targeted poison fields
          ownerId: v.optional(v.id("players")),
          ownerLabel: v.optional(v.string()),
          poisonedByPlayerId: v.optional(v.id("players")),
          // Additive V3 circular feast / drink fields
          itemCategory: v.optional(
            v.union(v.literal("FOOD"), v.literal("DRINK"))
          ),
          energyGain: v.optional(v.number()),
          trustDelta: v.optional(v.number()),
        })
      )
    ),
    createdAt: v.number(),
    // Additive V2.0 optional fields (safe migration for live rows)
    lobbyPreset: v.optional(
      v.union(v.literal("PURIST"), v.literal("HYBRID"))
    ),
    commsMode: v.optional(
      v.union(v.literal("OPEN_DISCORD"), v.literal("STRICT_SHAFT"))
    ),
    thermalEndsAt: v.optional(v.number()),
    lockdownOriginalEndsAt: v.optional(v.number()),
    scrapedFloor: v.optional(v.number()),
    hoistLockedFloor: v.optional(v.number()),
    bloodyFloors: v.optional(v.array(v.number())),
    manifest: v.optional(v.array(manifestItemValidator)),
    readyPlayerIds: v.optional(v.array(v.id("players"))),
    winnerTags: v.optional(v.array(v.string())),
    // Additive V3 optional fields
    /** @deprecated unused since DEC-023; live rows may hold it. */
    totalHostileActs: v.optional(v.number()),
    /** @deprecated unused since DEC-023; live rows may hold it. */
    publicHostileActs: v.optional(v.number()),
    // Pit Ledger (DEC-023): settled at blackout
    ledgerOrder: v.optional(v.number()),
    ledgerRavagers: v.optional(v.number()),
    // Downtime (DEC-024)
    bones: v.optional(v.array(bonesValidator)),
    smugglerEnabled: v.optional(v.boolean()),
    activePacts: v.optional(v.array(pactValidator)),
  }).index("by_code", ["code"]),

  players: defineTable({
    roomId: v.id("rooms"),
    sessionId: v.string(),
    nickname: v.string(),
    isBot: v.boolean(),
    isHost: v.boolean(),
    role: roleValidator,
    alive: v.boolean(),
    floor: v.number(),
    slotIndex: v.number(),
    hp: v.number(),
    hunger: v.number(),
    panic: v.number(),
    item: itemValidator,
    itemChargesLeft: v.number(),
    pocketRations: v.number(),
    cctvChargesLeft: v.number(),
    cctvUsedThisDrop: v.boolean(),
    restrainedUntil: v.number(),
    intimidatedUntil: v.number(),
    poisonedPending: v.boolean(),
    lastAction: v.string(),
    deathReason: v.optional(v.string()),
    posX: v.optional(v.number()),
    posY: v.optional(v.number()),
    facing: v.optional(v.string()),
    pose: v.optional(v.string()),
    poseUntil: v.optional(v.number()),
    joinedAt: v.number(),
    // Additive V2.0 optional fields (safe migration for live rows)
    chosenPlate: v.optional(plateIdValidator),
    preferredDish: v.optional(v.string()),
    scar: v.optional(
      v.union(v.literal("SCORCHED"), v.literal("FROSTBIT"))
    ),
    bloodStained: v.optional(v.boolean()),
    poisonedLingering: v.optional(v.boolean()),
    codeBroken: v.optional(v.boolean()),
    gluttonQuota: v.optional(v.number()),
    weightPenalty: v.optional(v.boolean()),
    attackedByIdsToday: v.optional(v.array(v.id("players"))),
    prevFloor: v.optional(v.number()),
    pendingThermal: v.optional(v.boolean()),
    shovedUntil: v.optional(v.number()),
    shoveUsedThisDrop: v.optional(v.boolean()),
    brawlUsedThisLockdown: v.optional(v.boolean()),
    lockdownReady: v.optional(v.boolean()),
    score: v.optional(v.number()),
    stats: v.optional(playerStatsValidator),
    // Additive V3 optional fields
    alignment: v.optional(alignmentValidator),
    subRole: v.optional(subRoleValidator),
    energy: v.optional(v.number()),
    trust: v.optional(v.number()),
    repTier: v.optional(repTierValidator),
    hostileActs: v.optional(v.number()),
    unprovokedStrikes: v.optional(v.number()),
    restedToday: v.optional(v.boolean()),
    grudgeTargetIds: v.optional(v.array(v.id("players"))),
    stolenFromCount: v.optional(v.number()),
    frameUsed: v.optional(v.boolean()),
    warrantUsedToday: v.optional(v.boolean()),
    // Rules V4 (DEC-023)
    crimeToday: v.optional(v.boolean()),
    deedToday: v.optional(v.boolean()),
    caughtToday: v.optional(v.boolean()),
    stoleToday: v.optional(v.boolean()),
    ledgerPoints: v.optional(v.number()),
    accuseChargesLeft: v.optional(v.number()),
    accusedToday: v.optional(v.boolean()),
    shortedToday: v.optional(v.boolean()),
    timesShorted: v.optional(v.number()),
    // Downtime (DEC-024)
    freeActionsUsed: v.optional(
      v.array(
        v.union(
          v.literal("REST"),
          v.literal("WASH"),
          v.literal("SEARCH"),
          v.literal("LISTEN"),
          v.literal("PATCH_UP"),
          v.literal("SHARE_FOOD"),
          v.literal("BONES"),
          v.literal("VOUCH")
        )
      )
    ),
    activity: v.optional(
      v.object({
        id: v.string(),
        kind: v.union(v.literal("REST"), v.literal("WASH"), v.literal("SEARCH"), v.literal("LISTEN")),
        endsAt: v.number(),
        mark: downtimeMarkValidator,
      })
    ),
    look: v.optional(
      v.object({
        direction: v.union(v.literal("ABOVE"), v.literal("BELOW")),
        mark: downtimeMarkValidator,
      })
    ),
    vouchedFor: v.optional(v.id("players")),
    bonesOffered: v.optional(v.boolean()),
    /** Balance sims only: downtime choices this bot never makes. */
    botSkips: v.optional(v.array(v.string())),
  })
    .index("by_room", ["roomId"])
    .index("by_room_session", ["roomId", "sessionId"])
    .index("by_room_floor", ["roomId", "floor"]),

  events: defineTable({
    roomId: v.id("rooms"),
    day: v.number(),
    type: v.union(
      v.literal("SYSTEM"),
      v.literal("ALARM"),
      v.literal("BREACH"),
      v.literal("VIOLENCE"),
      v.literal("DEATH")
    ),
    text: v.string(),
    floor: v.optional(v.number()),
    visibleOnlyTo: v.optional(v.id("players")),
    createdAt: v.number(),
  }).index("by_room", ["roomId"]),

  messages: defineTable({
    roomId: v.id("rooms"),
    day: v.number(),
    floor: v.number(), // 0 for DEAD spectator channel, else 1..N
    isDeadChannel: v.boolean(),
    senderName: v.string(),
    senderFloor: v.number(),
    text: v.string(),
    createdAt: v.number(),
  }).index("by_room", ["roomId"]),

  cctvPeeks: defineTable({
    roomId: v.id("rooms"),
    viewerId: v.id("players"),
    targetFloor: v.number(),
    expiresAt: v.number(),
  })
    .index("by_room", ["roomId"])
    .index("by_viewer", ["viewerId"]),

  hallucinations: defineTable({
    roomId: v.id("rooms"),
    targetPlayerId: v.id("players"),
    day: v.number(),
    kind: v.union(v.literal("ALARM"), v.literal("INTERCOM")),
    channel: v.optional(
      v.union(v.literal("ABOVE"), v.literal("CELL"), v.literal("BELOW"))
    ),
    senderName: v.optional(v.string()),
    text: v.string(),
    floor: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_player", ["targetPlayerId"]),

  playerPositions: defineTable({
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    floor: v.number(),
    x: v.number(),
    y: v.number(),
    vx: v.number(),
    vy: v.number(),
    facing: v.string(),
    updatedAt: v.number(),
  })
    .index("by_room", ["roomId"])
    .index("by_room_floor", ["roomId", "floor"])
    .index("by_player", ["playerId"]),
});
