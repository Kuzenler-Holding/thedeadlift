import {
  internalMutationGeneric,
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
import { v, type GenericId } from "convex/values";
import type schema from "./schema";
import {
  BOT_CALLSIGNS,
  CELL_WORLD,
  calcRationsForDay,
  calcTotalFloors,
  clampToCellWalkable,
  dishNormToWorld,
  formatDayCode,
  formatFloorCode,
  GAME_CONFIG,
  generateDailyTableDishes,
  LOADOUT_ITEMS,
  MAX_DAYS_OPTIONS,
} from "../src/config/game";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type QueryCtx = GenericQueryCtx<DataModel>;
type MutationCtx = GenericMutationCtx<DataModel>;

const query = queryGeneric as QueryBuilder<DataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<DataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<
  DataModel,
  "internal"
>;

type RoomId = GenericId<"rooms">;
type PlayerId = GenericId<"players">;
type RoleId = "INMATE" | "SMUGGLER";
type IntercomChannel = "ABOVE" | "CELL" | "BELOW" | "DEAD";
type ItemUseMode =
  | "STRIKE"
  | "INTIMIDATE"
  | "CONSUME"
  | "LACE_SLAB"
  | "RESTRAIN"
  | "WINCH_DROP"
  | "WINCH_RAID";

type RoomDoc = DocumentByName<DataModel, "rooms">;
type PlayerDoc = DocumentByName<DataModel, "players">;
type EventDoc = DocumentByName<DataModel, "events">;
type MessageDoc = DocumentByName<DataModel, "messages">;
type CctvPeekDoc = DocumentByName<DataModel, "cctvPeeks">;
type HallucinationDoc = DocumentByName<DataModel, "hallucinations">;

const advancePhaseRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; expectedToken: number },
  null
>("game:advancePhase");

const runBotTickRef = makeFunctionReference<
  "mutation",
  { roomId: RoomId; expectedToken: number; isFollowUp?: boolean },
  null
>("bots:runBotTick");

const HUMAN_FLOOR_BOT_GRACE_MS = 2200;

function getDropBotTickDelays(hasLiveHumanOnFloor: boolean): [number, number] {
  if (!hasLiveHumanOnFloor) {
    return [1800, 5600];
  }
  const firstDelay = Math.min(
    1800 + HUMAN_FLOOR_BOT_GRACE_MS,
    Math.max(HUMAN_FLOOR_BOT_GRACE_MS, GAME_CONFIG.DROP_FLOOR_MS - 4000)
  );
  const secondDelay = Math.min(
    7800,
    Math.max(firstDelay + 1600, GAME_CONFIG.DROP_FLOOR_MS - 2000)
  );
  return [firstDelay, secondDelay];
}

function getEffectiveMaxDays(room: RoomDoc): number {
  return room.maxDays ?? GAME_CONFIG.MAX_DAYS;
}

function pickTableDish(
  room: RoomDoc,
  player: PlayerDoc,
  dishId?: string
): { dishes: NonNullable<RoomDoc["tableDishes"]>; index: number } | null {
  const dishes = room.tableDishes;
  if (!dishes || dishes.length === 0) return null;
  if (dishId) {
    const exactIdx = dishes.findIndex((d) => d.id === dishId && !d.eaten);
    if (exactIdx !== -1) return { dishes, index: exactIdx };
  }
  const px = player.posX ?? CELL_WORLD.SPAWN_SLOTS[0].x;
  const py = player.posY ?? CELL_WORLD.SPAWN_SLOTS[0].y;
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < dishes.length; i++) {
    if (dishes[i].eaten) continue;
    const pos = dishNormToWorld(dishes[i].normX, dishes[i].normY);
    const dist = Math.hypot(pos.x - px, pos.y - py);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return null;
  return { dishes, index: bestIdx };
}

const itemValidator = v.union(
  v.literal("CROWBAR"),
  v.literal("PILLS"),
  v.literal("TAINTED_CAN"),
  v.literal("ZIP_TIES"),
  v.literal("WINCH_CABLE")
);

const intercomChannelValidator = v.union(
  v.literal("ABOVE"),
  v.literal("CELL"),
  v.literal("BELOW"),
  v.literal("DEAD")
);

const itemUseModeValidator = v.union(
  v.literal("STRIKE"),
  v.literal("INTIMIDATE"),
  v.literal("CONSUME"),
  v.literal("LACE_SLAB"),
  v.literal("RESTRAIN"),
  v.literal("WINCH_DROP"),
  v.literal("WINCH_RAID")
);

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

const HALLUCINATION_ALARMS = [
  "WEIGHT-SENSOR OVERRIDE // OXYGEN VENT SEALED ON YOUR LEVEL.",
  "UNSCHEDULED SLAB REVERSAL DETECTED IN CENTRAL SHAFT.",
  "CELLMATE MOTION SPIKE — METAL IMPACT IMMINENT.",
  "GAS VALVE PRESSURE LEAK REGISTERED BEHIND FLOOR GRATE.",
] as const;

const HALLUCINATION_INTERCOMS = [
  "THEY'RE GOING TO JUMP YOU WHEN THE SLAB LOCKS.",
  "YOUR CELLMATE LACED THE TOP RATION PLATE.",
  "DON'T CLOSE YOUR EYES DURING BLACKOUT. WATCH THEIR HANDS.",
  "I HEARD THEM SCRAPING A CROWBAR BEHIND THE DRAIN.",
  "NOTHING LEFT ON THE SLAB. STOP WAITING.",
] as const;

function sanitizeNickname(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, "")
    .slice(0, 16)
    .trim();
  return cleaned || "INMATE";
}

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

async function getRoom(
  ctx: QueryCtx | MutationCtx,
  roomId: RoomId
): Promise<RoomDoc | null> {
  return await ctx.db.get(roomId);
}

async function getRoomPlayers(
  ctx: QueryCtx | MutationCtx,
  roomId: RoomId
): Promise<PlayerDoc[]> {
  return await ctx.db
    .query("players")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .collect();
}

async function getPlayerBySession(
  ctx: QueryCtx | MutationCtx,
  roomId: RoomId,
  sessionId: string
): Promise<PlayerDoc | null> {
  return await ctx.db
    .query("players")
    .withIndex("by_room_session", (q) =>
      q.eq("roomId", roomId).eq("sessionId", sessionId)
    )
    .first();
}

async function logEvent(
  ctx: MutationCtx,
  entry: {
    roomId: RoomId;
    day: number;
    type: EventDoc["type"];
    text: string;
    floor?: number;
    visibleOnlyTo?: PlayerId;
    createdAt: number;
  }
): Promise<void> {
  await ctx.db.insert("events", entry);
}

async function spawnHallucinationForPlayer(
  ctx: MutationCtx,
  room: RoomDoc,
  player: PlayerDoc,
  allPlayers: PlayerDoc[],
  now: number
): Promise<void> {
  const isAlarm = Math.random() < 0.45;
  if (isAlarm) {
    const text =
      HALLUCINATION_ALARMS[
        Math.floor(Math.random() * HALLUCINATION_ALARMS.length)
      ];
    await ctx.db.insert("hallucinations", {
      roomId: room._id,
      targetPlayerId: player._id,
      day: room.day,
      kind: "ALARM",
      text,
      floor: player.floor,
      createdAt: now,
    });
    return;
  }

  const validChannels: ("ABOVE" | "CELL" | "BELOW")[] = ["CELL"];
  if (player.floor > 1) validChannels.push("ABOVE");
  if (player.floor < room.totalFloors) validChannels.push("BELOW");
  const channel =
    validChannels[Math.floor(Math.random() * validChannels.length)];

  const others = allPlayers.filter((p) => p._id !== player._id && p.alive);
  const fakeSender =
    others.length > 0
      ? others[Math.floor(Math.random() * others.length)].nickname
      : "STATIC";
  const text =
    HALLUCINATION_INTERCOMS[
      Math.floor(Math.random() * HALLUCINATION_INTERCOMS.length)
    ];

  await ctx.db.insert("hallucinations", {
    roomId: room._id,
    targetPlayerId: player._id,
    day: room.day,
    kind: "INTERCOM",
    channel,
    senderName: fakeSender,
    text,
    floor: player.floor,
    createdAt: now,
  });
}

async function assignFloorsForAlive(
  ctx: MutationCtx,
  allPlayers: PlayerDoc[]
): Promise<number> {
  const alive = shuffleInPlace(allPlayers.filter((p) => p.alive));
  const dead = allPlayers.filter((p) => !p.alive);
  const totalFloors = calcTotalFloors(alive.length);
  const soloFloor =
    alive.length % 2 === 1
      ? 1 + Math.floor(Math.random() * totalFloors)
      : -1;

  let cursor = 0;
  for (let floor = 1; floor <= totalFloors; floor++) {
    const seats = floor === soloFloor ? 1 : 2;
    for (let slotIndex = 0; slotIndex < seats && cursor < alive.length; slotIndex++) {
      const inmate = alive[cursor++];
      const spawn = CELL_WORLD.SPAWN_SLOTS[slotIndex] ?? CELL_WORLD.SPAWN_SLOTS[0];
      await ctx.db.patch(inmate._id, {
        floor,
        slotIndex,
        restrainedUntil: 0,
        intimidatedUntil: 0,
        posX: spawn.x,
        posY: spawn.y,
        facing: spawn.facing,
        pose: "IDLE",
        poseUntil: 0,
      });
    }
  }

  for (const corpse of dead) {
    if (corpse.floor !== 0) {
      await ctx.db.patch(corpse._id, { floor: 0, slotIndex: 0 });
    }
  }

  return totalFloors;
}

async function maybeEndIfLastAlive(
  ctx: MutationCtx,
  room: RoomDoc,
  now: number
): Promise<boolean> {
  const players = await getRoomPlayers(ctx, room._id);
  const alive = players.filter((p) => p.alive);
  if (alive.length > 1) return false;

  const summary =
    alive.length === 1
      ? `${alive[0].nickname} IS THE LAST INMATE BREATHING IN THE CONCRETE PIT.`
      : "NO SURVIVORS REMAIN IN THE CONCRETE PIT.";

  await ctx.db.patch(room._id, {
    phase: "ENDED",
    phaseToken: room.phaseToken + 1,
    phaseEndsAt: 0,
    winnerType: "LAST_ALIVE",
    winnerSummary: summary,
  });

  await logEvent(ctx, {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: `MATCH CONCLUDED // ${summary}`,
    createdAt: now,
  });

  return true;
}

function assertSlabActionAllowed(
  room: RoomDoc,
  player: PlayerDoc,
  now: number
): void {
  if (room.phase !== "DROP") {
    throw new Error("THE SLAB IS NOT CURRENTLY DROPPING");
  }
  if (!player.alive) {
    throw new Error("DECEASED INMATES CANNOT ACT");
  }
  if (player.floor !== room.slabFloor) {
    throw new Error("THE SLAB IS NOT LOCKED ON YOUR LEVEL");
  }
  if (now < player.restrainedUntil) {
    throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
  }
  if (now < player.intimidatedUntil) {
    throw new Error("YOU ARE INTIMIDATED BY A CROWBAR");
  }
}

export const createRoom = mutation({
  args: {
    nickname: v.string(),
    sessionId: v.string(),
    fillWithBots: v.boolean(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const nickname = sanitizeNickname(args.nickname);

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 10; attempt++) {
      const existing = await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", code))
        .first();
      if (!existing) break;
      code = generateRoomCode();
    }

    const roomId = (await ctx.db.insert("rooms", {
      code,
      phase: "LOBBY",
      phaseToken: 0,
      day: 0,
      phaseEndsAt: 0,
      fillWithBots: args.fillWithBots,
      totalFloors: 0,
      slabFloor: 0,
      rationsTotal: 0,
      rationsRemaining: 0,
      tableDishes: [],
      poisonedNextRation: false,
      contrabandIntact: true,
      smugglerDeliveries: 0,
      maxDays: GAME_CONFIG.MAX_DAYS,
      createdAt: now,
    })) as RoomId;

    const lobbySlot = CELL_WORLD.LOBBY_SLOTS[0];
    await ctx.db.insert("players", {
      roomId,
      sessionId: args.sessionId,
      nickname,
      isBot: false,
      isHost: true,
      role: "INMATE",
      alive: true,
      floor: 0,
      slotIndex: 0,
      hp: GAME_CONFIG.START_HP,
      hunger: GAME_CONFIG.START_HUNGER,
      panic: GAME_CONFIG.START_PANIC,
      item: "CROWBAR",
      itemChargesLeft: 1,
      pocketRations: 0,
      cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
      cctvUsedThisDrop: false,
      restrainedUntil: 0,
      intimidatedUntil: 0,
      poisonedPending: false,
      lastAction: "AWAITING DROP",
      posX: lobbySlot.x,
      posY: lobbySlot.y,
      facing: lobbySlot.facing,
      pose: "IDLE",
      poseUntil: 0,
      joinedAt: now,
    });

    return { roomId, code };
  },
});

export const joinRoom = mutation({
  args: {
    code: v.string(),
    nickname: v.string(),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const code = args.code.trim().toUpperCase();
    const room = (await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first()) as RoomDoc | null;

    if (!room) {
      throw new Error(`ROOM CODE ${code} NOT FOUND`);
    }

    const existing = await getPlayerBySession(ctx, room._id, args.sessionId);
    if (existing) {
      if (room.phase === "LOBBY") {
        await ctx.db.patch(existing._id, {
          nickname: sanitizeNickname(args.nickname),
        });
      }
      return { roomId: room._id, code: room.code };
    }

    if (room.phase !== "LOBBY") {
      throw new Error("CONCRETE PIT SEALED — MATCH ALREADY IN PROGRESS");
    }

    const players = await getRoomPlayers(ctx, room._id);
    if (players.length >= GAME_CONFIG.MAX_PLAYERS) {
      throw new Error(`PIT AT MAXIMUM CAPACITY (${GAME_CONFIG.MAX_PLAYERS})`);
    }

    const now = Date.now();
    const lobbySlot =
      CELL_WORLD.LOBBY_SLOTS[players.length % CELL_WORLD.LOBBY_SLOTS.length];
    await ctx.db.insert("players", {
      roomId: room._id,
      sessionId: args.sessionId,
      nickname: sanitizeNickname(args.nickname),
      isBot: false,
      isHost: false,
      role: "INMATE",
      alive: true,
      floor: 0,
      slotIndex: 0,
      hp: GAME_CONFIG.START_HP,
      hunger: GAME_CONFIG.START_HUNGER,
      panic: GAME_CONFIG.START_PANIC,
      item: "CROWBAR",
      itemChargesLeft: 1,
      pocketRations: 0,
      cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
      cctvUsedThisDrop: false,
      restrainedUntil: 0,
      intimidatedUntil: 0,
      poisonedPending: false,
      lastAction: "AWAITING DROP",
      posX: lobbySlot.x,
      posY: lobbySlot.y,
      facing: lobbySlot.facing,
      pose: "IDLE",
      poseUntil: 0,
      joinedAt: now,
    });

    return { roomId: room._id, code: room.code };
  },
});

export const setLoadout = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    item: itemValidator,
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new Error("LOADOUT CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new Error("INMATE RECORD NOT FOUND");

    await ctx.db.patch(player._id, {
      item: args.item,
      itemChargesLeft: 1,
    });
    return null;
  },
});

export const setFillWithBots = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    fillWithBots: v.boolean(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new Error("BOT FILL CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) {
      throw new Error("ONLY THE HOST CAN TOGGLE BOT FILL");
    }

    await ctx.db.patch(room._id, { fillWithBots: args.fillWithBots });
    return null;
  },
});

export const setMaxDays = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    maxDays: v.number(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phase !== "LOBBY") {
      throw new Error("FIXED DAYS CAN ONLY BE CHANGED IN LOBBY");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.isHost) {
      throw new Error("ONLY THE HOST CAN SET FIXED DAYS");
    }
    if (!MAX_DAYS_OPTIONS.includes(args.maxDays as (typeof MAX_DAYS_OPTIONS)[number])) {
      throw new Error("INVALID FIXED DAYS OPTION (USE 5, 7, OR 10)");
    }

    await ctx.db.patch(room._id, { maxDays: args.maxDays });
    return null;
  },
});

export const updatePlayerPosition = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    x: v.number(),
    y: v.number(),
    facing: v.union(
      v.literal("UP"),
      v.literal("DOWN"),
      v.literal("LEFT"),
      v.literal("RIGHT")
    ),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) return null;
    if (room.phase === "ENDED") return null;
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) return null;
    const now = Date.now();
    if (now < player.restrainedUntil) return null;

    const clamped = clampToCellWalkable(args.x, args.y);
    await ctx.db.patch(player._id, {
      posX: clamped.x,
      posY: clamped.y,
      facing: args.facing,
    });
    return null;
  },
});

export const startMatch = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    if (room.phase !== "LOBBY") throw new Error("MATCH ALREADY STARTED");

    const requester = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!requester || !requester.isHost) {
      throw new Error("ONLY THE HOST CAN SEAL THE PIT");
    }

    const now = Date.now();
    const existingPlayers = await getRoomPlayers(ctx, room._id);

    // Clear stale bots from any previous round
    for (const p of existingPlayers) {
      if (p.isBot) {
        await ctx.db.delete(p._id);
      }
    }

    const humans = existingPlayers.filter((p) => !p.isBot);
    const usedNames = new Set(humans.map((h) => h.nickname));

    if (room.fillWithBots) {
      const targetCount = Math.min(
        GAME_CONFIG.MAX_PLAYERS,
        Math.max(humans.length, GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)
      );
      const botsNeeded = Math.max(0, targetCount - humans.length);
      const availableCallsigns = shuffleInPlace([...BOT_CALLSIGNS]).filter(
        (name) => !usedNames.has(name)
      );
      const itemPool = LOADOUT_ITEMS.map((d) => d.id);

      for (let i = 0; i < botsNeeded; i++) {
        const callsign = availableCallsigns[i] ?? `UNIT-${i + 1}`;
        const botItem = itemPool[i % itemPool.length];
        await ctx.db.insert("players", {
          roomId: room._id,
          sessionId: `bot-${room._id}-${i}-${now}`,
          nickname: callsign,
          isBot: true,
          isHost: false,
          role: "INMATE",
          alive: true,
          floor: 0,
          slotIndex: 0,
          hp: GAME_CONFIG.START_HP,
          hunger: GAME_CONFIG.START_HUNGER,
          panic: GAME_CONFIG.START_PANIC,
          item: botItem,
          itemChargesLeft: 1,
          pocketRations: 0,
          cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
          cctvUsedThisDrop: false,
          restrainedUntil: 0,
          intimidatedUntil: 0,
          poisonedPending: false,
          lastAction: "ASSIGNED TO CELL",
          joinedAt: now + i + 1,
        });
      }
    }

    const allPlayers = await getRoomPlayers(ctx, room._id);
    if (allPlayers.length < GAME_CONFIG.MIN_PLAYERS) {
      throw new Error(
        `NEED AT LEAST ${GAME_CONFIG.MIN_PLAYERS} INMATES (ENABLE BOT FILL OR INVITE MORE)`
      );
    }
    if (allPlayers.length > GAME_CONFIG.MAX_PLAYERS) {
      throw new Error(`MAXIMUM ${GAME_CONFIG.MAX_PLAYERS} INMATES ALLOWED`);
    }

    // Clear old logs/messages/cctv/hallucinations
    const oldEvents = await ctx.db
      .query("events")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldEvents) await ctx.db.delete(doc._id);

    const oldMessages = await ctx.db
      .query("messages")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldMessages) await ctx.db.delete(doc._id);

    const oldCctv = await ctx.db
      .query("cctvPeeks")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldCctv) await ctx.db.delete(doc._id);

    for (const p of allPlayers) {
      const oldHalls = await ctx.db
        .query("hallucinations")
        .withIndex("by_player", (q) => q.eq("targetPlayerId", p._id))
        .collect();
      for (const h of oldHalls) await ctx.db.delete(h._id);
    }

    // Reset vitals and pick 1 random SMUGGLER
    const smugglerIndex = Math.floor(Math.random() * allPlayers.length);
    const smuggler = allPlayers[smugglerIndex];

    for (let i = 0; i < allPlayers.length; i++) {
      const p = allPlayers[i];
      const role: RoleId = i === smugglerIndex ? "SMUGGLER" : "INMATE";
      await ctx.db.patch(p._id, {
        role,
        alive: true,
        hp: GAME_CONFIG.START_HP,
        hunger: GAME_CONFIG.START_HUNGER,
        panic: GAME_CONFIG.START_PANIC,
        itemChargesLeft: 1,
        pocketRations: 0,
        cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
        cctvUsedThisDrop: false,
        restrainedUntil: 0,
        intimidatedUntil: 0,
        poisonedPending: false,
        lastAction: "ASSIGNED TO CELL",
        deathReason: undefined,
      });
    }

    const refreshed = await getRoomPlayers(ctx, room._id);
    const totalFloors = await assignFloorsForAlive(ctx, refreshed);
    const rationsTotal = calcRationsForDay(refreshed.length);
    const tableDishes = generateDailyTableDishes(1, rationsTotal);
    const nextToken = room.phaseToken + 1;

    await ctx.db.patch(room._id, {
      phase: "CHAPTER_CARD",
      phaseToken: nextToken,
      day: 1,
      phaseEndsAt: now + GAME_CONFIG.CHAPTER_CARD_MS,
      totalFloors,
      slabFloor: 1,
      rationsTotal,
      rationsRemaining: rationsTotal,
      tableDishes,
      poisonedNextRation: false,
      poisonedByPlayerId: undefined,
      contrabandIntact: true,
      contrabandBreachedFloor: undefined,
      contrabandBreachedBy: undefined,
      smugglerDeliveries: 0,
      weightAlarmFloor: undefined,
      weightAlarmAt: undefined,
      winnerType: undefined,
      winnerSummary: undefined,
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: 1,
      type: "SYSTEM",
      text: `${formatDayCode(1)} // CONCRETE PIT SEALED. ${refreshed.length} INMATES ACROSS ${totalFloors} LEVELS.`,
      createdAt: now,
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: 1,
      type: "SYSTEM",
      text: "COVERT DIRECTIVE: YOU ARE THE SMUGGLER. LET THE CONTRABAND TRAY REACH THE BOTTOM UNTOUCHED (2X OR 1X ON DAY 3+).",
      visibleOnlyTo: smuggler._id,
      createdAt: now + 1,
    });

    await ctx.scheduler.runAfter(
      GAME_CONFIG.CHAPTER_CARD_MS,
      advancePhaseRef,
      { roomId: room._id, expectedToken: nextToken }
    );

    return null;
  },
});

export const advancePhase = internalMutation({
  args: {
    roomId: v.id("rooms"),
    expectedToken: v.number(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room || room.phaseToken !== args.expectedToken) {
      return null;
    }
    if (room.phase === "LOBBY" || room.phase === "ENDED") {
      return null;
    }

    const now = Date.now();
    const nextToken = room.phaseToken + 1;
    const players = await getRoomPlayers(ctx, room._id);

    if (room.phase === "CHAPTER_CARD") {
      const alive = players.filter((p) => p.alive);
      if (alive.length <= 1) {
        await maybeEndIfLastAlive(ctx, room, now);
        return null;
      }

      const rationsTotal = calcRationsForDay(alive.length);
      const tableDishes =
        room.tableDishes && room.tableDishes.length > 0
          ? room.tableDishes
          : generateDailyTableDishes(room.day, rationsTotal);
      for (const p of alive) {
        await ctx.db.patch(p._id, {
          cctvUsedThisDrop: false,
          restrainedUntil: 0,
          intimidatedUntil: 0,
        });
      }

      await ctx.db.patch(room._id, {
        phase: "DROP",
        phaseToken: nextToken,
        slabFloor: 1,
        rationsTotal,
        rationsRemaining: rationsTotal,
        tableDishes,
        poisonedNextRation: false,
        poisonedByPlayerId: undefined,
        contrabandIntact: true,
        contrabandBreachedFloor: undefined,
        contrabandBreachedBy: undefined,
        weightAlarmFloor: undefined,
        weightAlarmAt: undefined,
        phaseEndsAt: now + GAME_CONFIG.DROP_FLOOR_MS,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `THE SLAB DESCENDS TO ${formatFloorCode(1)}. ${rationsTotal} RATIONS + SEALED CONTRABAND TRAY.`,
        floor: 1,
        createdAt: now,
      });

      const hasHumanOnFloor1 = alive.some((p) => !p.isBot && p.floor === 1);
      const [firstTickMs, secondTickMs] =
        getDropBotTickDelays(hasHumanOnFloor1);
      await ctx.scheduler.runAfter(firstTickMs, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
        isFollowUp: false,
      });
      await ctx.scheduler.runAfter(secondTickMs, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
        isFollowUp: true,
      });
      await ctx.scheduler.runAfter(GAME_CONFIG.DROP_FLOOR_MS, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "DROP") {
      // Expire stale CCTV peeks whenever The Slab leaves the current floor or transitions to LOCKDOWN
      const stalePeeks = await ctx.db
        .query("cctvPeeks")
        .withIndex("by_room", (q) => q.eq("roomId", room._id))
        .collect();
      for (const peek of stalePeeks) {
        await ctx.db.delete(peek._id);
      }

      if (room.slabFloor < room.totalFloors) {
        const nextFloor = room.slabFloor + 1;
        await ctx.db.patch(room._id, {
          phaseToken: nextToken,
          slabFloor: nextFloor,
          phaseEndsAt: now + GAME_CONFIG.DROP_FLOOR_MS,
        });

        const hasHumanOnNextFloor = players.some(
          (p) => !p.isBot && p.alive && p.floor === nextFloor
        );
        const [firstTickMs, secondTickMs] =
          getDropBotTickDelays(hasHumanOnNextFloor);
        await ctx.scheduler.runAfter(firstTickMs, runBotTickRef, {
          roomId: room._id,
          expectedToken: nextToken,
          isFollowUp: false,
        });
        await ctx.scheduler.runAfter(secondTickMs, runBotTickRef, {
          roomId: room._id,
          expectedToken: nextToken,
          isFollowUp: true,
        });
        await ctx.scheduler.runAfter(
          GAME_CONFIG.DROP_FLOOR_MS,
          advancePhaseRef,
          { roomId: room._id, expectedToken: nextToken }
        );
        return null;
      }

      // Bottom floor reached — check CONTRABAND TRAY delivery
      let smugglerDeliveries = room.smugglerDeliveries;
      const smuggler = players.find((p) => p.role === "SMUGGLER");

      if (room.contrabandIntact) {
        smugglerDeliveries += 1;
        if (smuggler && smuggler.alive) {
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "BREACH",
            text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED (${smugglerDeliveries}/${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}).`,
            floor: room.totalFloors,
            createdAt: now,
          });

          if (
            smugglerDeliveries >= GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED ||
            room.day >= GAME_CONFIG.SMUGGLER_LATE_DAY_THRESHOLD
          ) {
            const summary = `${smuggler.nickname} SMUGGLED THE CONTRABAND TRAY UNTOUCHED TO THE PIT FLOOR (${formatDayCode(room.day)}).`;
            await ctx.db.patch(room._id, {
              phase: "ENDED",
              phaseToken: nextToken,
              phaseEndsAt: 0,
              smugglerDeliveries,
              winnerType: "SMUGGLER",
              winnerSummary: summary,
            });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "SYSTEM",
              text: `SMUGGLER VICTORY // ${summary}`,
              createdAt: now + 1,
            });
            return null;
          }
        } else {
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "SYSTEM",
            text: `CONTRABAND TRAY REACHED ${formatFloorCode(room.totalFloors)} UNTOUCHED — SMUGGLER ALREADY DECEASED.`,
            floor: room.totalFloors,
            createdAt: now,
          });
        }
      }

      // Resolve delayed TAINTED CAN poisoning
      for (const p of players) {
        if (!p.alive || !p.poisonedPending) continue;
        const newHp = clamp(
          p.hp - GAME_CONFIG.TAINTED_CAN_DAMAGE,
          0,
          GAME_CONFIG.MAX_TEMP_HP
        );
        const newPanic = clamp(
          p.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
          0,
          GAME_CONFIG.MAX_PANIC
        );
        if (newHp <= 0) {
          await ctx.db.patch(p._id, {
            hp: 0,
            panic: newPanic,
            alive: false,
            poisonedPending: false,
            lastAction: "POISONED",
            deathReason: "TAINTED RATION POISONING",
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "DEATH",
            text: `${p.nickname} COLLAPSED ON ${formatFloorCode(p.floor)} — TAINTED RATION.`,
            floor: p.floor,
            createdAt: now + 2,
          });
        } else {
          await ctx.db.patch(p._id, {
            hp: newHp,
            panic: newPanic,
            poisonedPending: false,
            lastAction: "POISONED (-30 HP)",
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `STOMACH SEIZES — YOU ATE A TAINTED RATION (-${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP).`,
            floor: p.floor,
            visibleOnlyTo: p._id,
            createdAt: now + 2,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `VIOLENT RETCHING ECHOES FROM ${formatFloorCode(p.floor)}.`,
            floor: p.floor,
            createdAt: now + 3,
          });
        }
      }

      if (await maybeEndIfLastAlive(ctx, { ...room, phaseToken: nextToken }, now)) {
        return null;
      }

      await ctx.db.patch(room._id, {
        phase: "LOCKDOWN",
        phaseToken: nextToken,
        smugglerDeliveries,
        poisonedNextRation: false,
        poisonedByPlayerId: undefined,
        phaseEndsAt: now + GAME_CONFIG.LOCKDOWN_MS,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: "LOCKDOWN INITIATED (25S). THE SLAB HAS CLEARED THE SHAFT.",
        createdAt: now + 4,
      });

      await ctx.scheduler.runAfter(3500, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      await ctx.scheduler.runAfter(12000, runBotTickRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      await ctx.scheduler.runAfter(GAME_CONFIG.LOCKDOWN_MS, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "LOCKDOWN") {
      // Gas Blackout (PURGE)
      const alivePlayers = players.filter((p) => p.alive);
      const aliveCountPerFloor = new Map<number, number>();
      for (const p of alivePlayers) {
        aliveCountPerFloor.set(
          p.floor,
          (aliveCountPerFloor.get(p.floor) ?? 0) + 1
        );
      }

      for (const p of alivePlayers) {
        const isSolo = (aliveCountPerFloor.get(p.floor) ?? 0) === 1;
        const newHunger = clamp(
          p.hunger - GAME_CONFIG.PURGE_HUNGER_DRAIN,
          0,
          GAME_CONFIG.MAX_HUNGER
        );
        let newHp = p.hp;
        let newPanic = p.panic;

        if (newHunger === 0) {
          newHp = clamp(
            newHp - GAME_CONFIG.STARVATION_HP_DAMAGE,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
        }
        if (newHunger < GAME_CONFIG.PANIC_STARVE_HUNGER_THRESHOLD) {
          newPanic = clamp(
            newPanic + GAME_CONFIG.PANIC_STARVE_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
        }
        if (isSolo) {
          newPanic = clamp(
            newPanic + GAME_CONFIG.PANIC_SOLO_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
        }

        if (newHp <= 0) {
          await ctx.db.patch(p._id, {
            hp: 0,
            hunger: newHunger,
            panic: newPanic,
            alive: false,
            lastAction: "STARVED",
            deathReason: "STARVATION DURING GAS BLACKOUT",
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "DEATH",
            text: `${p.nickname} EXPIRED ON ${formatFloorCode(p.floor)} — STARVATION.`,
            floor: p.floor,
            createdAt: now + 1,
          });
        } else {
          await ctx.db.patch(p._id, {
            hp: newHp,
            hunger: newHunger,
            panic: newPanic,
          });
          if (newPanic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
            await spawnHallucinationForPlayer(
              ctx,
              room,
              { ...p, hp: newHp, hunger: newHunger, panic: newPanic },
              players,
              now + 2
            );
          }
        }
      }

      await ctx.db.patch(room._id, {
        phase: "PURGE",
        phaseToken: nextToken,
        phaseEndsAt: now + GAME_CONFIG.PURGE_MS,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "ALARM",
        text: `GAS BLACKOUT // VENTILATION FLOODED. ALL INMATES SUFFER -${GAME_CONFIG.PURGE_HUNGER_DRAIN} HUNGER.`,
        createdAt: now,
      });

      await ctx.scheduler.runAfter(GAME_CONFIG.PURGE_MS, advancePhaseRef, {
        roomId: room._id,
        expectedToken: nextToken,
      });
      return null;
    }

    if (room.phase === "PURGE") {
      const alive = players.filter((p) => p.alive);
      if (alive.length <= 1) {
        await maybeEndIfLastAlive(ctx, room, now);
        return null;
      }

      const effectiveMaxDays = getEffectiveMaxDays(room);
      if (room.day >= effectiveMaxDays) {
        const names = alive.map((p) => p.nickname).join(", ");
        const summary = `${alive.length} INMATES SURVIVED ALL ${effectiveMaxDays} DAYS: ${names}.`;
        await ctx.db.patch(room._id, {
          phase: "ENDED",
          phaseToken: nextToken,
          phaseEndsAt: 0,
          winnerType: "SURVIVORS",
          winnerSummary: summary,
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: `MATCH CONCLUDED // ${summary}`,
          createdAt: now,
        });
        return null;
      }

      const nextDay = room.day + 1;
      const nextTotalFloors = await assignFloorsForAlive(ctx, players);
      for (const p of alive) {
        if (p.item === "CROWBAR" && p.itemChargesLeft < 1) {
          await ctx.db.patch(p._id, { itemChargesLeft: 1 });
        }
      }
      const nextRations = calcRationsForDay(alive.length);
      const nextDishes = generateDailyTableDishes(nextDay, nextRations);

      await ctx.db.patch(room._id, {
        phase: "CHAPTER_CARD",
        phaseToken: nextToken,
        day: nextDay,
        totalFloors: nextTotalFloors,
        slabFloor: 1,
        rationsTotal: nextRations,
        rationsRemaining: nextRations,
        tableDishes: nextDishes,
        poisonedNextRation: false,
        poisonedByPlayerId: undefined,
        contrabandIntact: true,
        contrabandBreachedFloor: undefined,
        contrabandBreachedBy: undefined,
        weightAlarmFloor: undefined,
        weightAlarmAt: undefined,
        phaseEndsAt: now + GAME_CONFIG.CHAPTER_CARD_MS,
      });

      await logEvent(ctx, {
        roomId: room._id,
        day: nextDay,
        type: "SYSTEM",
        text: `${formatDayCode(nextDay)} // GAS CLEARED. ${alive.length} INMATES RESHUFFLED ACROSS ${nextTotalFloors} LEVELS.`,
        createdAt: now,
      });

      await ctx.scheduler.runAfter(
        GAME_CONFIG.CHAPTER_CARD_MS,
        advancePhaseRef,
        { roomId: room._id, expectedToken: nextToken }
      );
      return null;
    }

    return null;
  },
});

export const takeRation = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    dishId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new Error("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (room.rationsRemaining <= 0) {
      throw new Error("NO RATIONS REMAINING ON THE SLAB");
    }
    if (player.hunger >= GAME_CONFIG.MAX_HUNGER) {
      throw new Error("STOMACH FULL — USE HOARD EXTRA TO POCKET A RATION");
    }

    const chosenDish = pickTableDish(room, player, args.dishId);
    let dishPoisoned = false;
    let hungerGain: number = GAME_CONFIG.RATION_HUNGER_GAIN;
    let hpGain = 0;
    let panicDelta = 0;
    let actionLabel = "ATE RATION";
    let nextDishes = room.tableDishes;

    if (chosenDish) {
      const target = chosenDish.dishes[chosenDish.index];
      dishPoisoned = target.poisoned;
      hungerGain = target.hungerGain;
      hpGain = target.hpGain;
      panicDelta = target.panicDelta;
      actionLabel = `ATE ${target.label}`;
      nextDishes = chosenDish.dishes.map((d, idx) =>
        idx === chosenDish.index
          ? {
              ...d,
              eaten: true,
              eatenBy: player.nickname,
              eatenFloor: player.floor,
              poisoned: false,
            }
          : d
      );
    }

    const poisoned = dishPoisoned || room.poisonedNextRation;
    await ctx.db.patch(room._id, {
      rationsRemaining: room.rationsRemaining - 1,
      tableDishes: nextDishes,
      poisonedNextRation: !dishPoisoned && room.poisonedNextRation ? false : room.poisonedNextRation,
      poisonedByPlayerId: !dishPoisoned && room.poisonedNextRation ? undefined : room.poisonedByPlayerId,
    });

    await ctx.db.patch(player._id, {
      hunger: clamp(player.hunger + hungerGain, 0, GAME_CONFIG.MAX_HUNGER),
      hp: hpGain > 0 ? clamp(player.hp + hpGain, 0, Math.max(GAME_CONFIG.MAX_HP, player.hp)) : player.hp,
      panic: panicDelta !== 0 ? clamp(player.panic + panicDelta, 0, GAME_CONFIG.MAX_PANIC) : player.panic,
      poisonedPending: player.poisonedPending || poisoned,
      lastAction: actionLabel,
      pose: "EAT",
      poseUntil: now + 1200,
    });

    return null;
  },
});

export const hoardRation = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    dishId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new Error("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (room.rationsRemaining <= 0) {
      throw new Error("NO RATIONS REMAINING ON THE SLAB");
    }

    const chosenDish = pickTableDish(room, player, args.dishId);
    let dishPoisoned = false;
    let actionLabel = "HOARDED RATION";
    let nextDishes = room.tableDishes;

    if (chosenDish) {
      const target = chosenDish.dishes[chosenDish.index];
      dishPoisoned = target.poisoned;
      actionLabel = `POCKETED ${target.label}`;
      nextDishes = chosenDish.dishes.map((d, idx) =>
        idx === chosenDish.index
          ? {
              ...d,
              eaten: true,
              eatenBy: player.nickname,
              eatenFloor: player.floor,
              poisoned: false,
            }
          : d
      );
    }

    const poisoned = dishPoisoned || room.poisonedNextRation;
    await ctx.db.patch(room._id, {
      rationsRemaining: room.rationsRemaining - 1,
      tableDishes: nextDishes,
      poisonedNextRation: !dishPoisoned && room.poisonedNextRation ? false : room.poisonedNextRation,
      poisonedByPlayerId: !dishPoisoned && room.poisonedNextRation ? undefined : room.poisonedByPlayerId,
      weightAlarmFloor: player.floor,
      weightAlarmAt: now,
    });

    await ctx.db.patch(player._id, {
      pocketRations: player.pocketRations + 1,
      poisonedPending: player.poisonedPending || poisoned,
      lastAction: actionLabel,
      pose: "EAT",
      poseUntil: now + 900,
    });

    const players = await getRoomPlayers(ctx, room._id);
    for (const p of players) {
      if (!p.alive) continue;
      const onAlarmFloor = p.floor === player.floor;
      const newHp = onAlarmFloor
        ? clamp(p.hp - GAME_CONFIG.HOARD_OXYGEN_DAMAGE, 0, GAME_CONFIG.MAX_TEMP_HP)
        : p.hp;
      const newPanic = clamp(
        p.panic + GAME_CONFIG.PANIC_ALARM_GAIN,
        0,
        GAME_CONFIG.MAX_PANIC
      );

      if (newHp <= 0) {
        await ctx.db.patch(p._id, {
          hp: 0,
          panic: newPanic,
          alive: false,
          lastAction: "SUFFOCATED",
          deathReason: "OXYGEN DROP (WEIGHT-SENSOR ALARM)",
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "DEATH",
          text: `${p.nickname} COLLAPSED ON ${formatFloorCode(p.floor)} — OXYGEN DROP.`,
          floor: p.floor,
          createdAt: now + 1,
        });
      } else {
        await ctx.db.patch(p._id, {
          hp: newHp,
          panic: newPanic,
        });
        if (
          newPanic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD &&
          p.panic < GAME_CONFIG.HIGH_PANIC_THRESHOLD
        ) {
          await spawnHallucinationForPlayer(
            ctx,
            room,
            { ...p, hp: newHp, panic: newPanic },
            players,
            now + 2
          );
        }
      }
    }

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "ALARM",
      text: `WEIGHT-SENSOR ALARM ON ${formatFloorCode(player.floor)} // OXYGEN DROP (-${GAME_CONFIG.HOARD_OXYGEN_DAMAGE} HP ON LEVEL, +${GAME_CONFIG.PANIC_ALARM_GAIN} PANIC PIT-WIDE).`,
      floor: player.floor,
      createdAt: now,
    });

    await maybeEndIfLastAlive(ctx, room, now + 3);
    return null;
  },
});

export const eatPocketRation = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
      throw new Error("CAN ONLY EAT POCKET RATIONS DURING DROP OR LOCKDOWN");
    }
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new Error("INMATE CANNOT ACT");
    if (player.pocketRations <= 0) throw new Error("NO POCKET RATIONS LEFT");
    if (player.hunger >= GAME_CONFIG.MAX_HUNGER) {
      throw new Error("ALREADY AT FULL HUNGER");
    }

    await ctx.db.patch(player._id, {
      pocketRations: player.pocketRations - 1,
      hunger: clamp(
        player.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
        0,
        GAME_CONFIG.MAX_HUNGER
      ),
      lastAction: "ATE POCKET RATION",
    });

    return null;
  },
});

export const crackContrabandTray = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new Error("INMATE NOT FOUND");

    assertSlabActionAllowed(room, player, now);

    if (!room.contrabandIntact) {
      throw new Error("CONTRABAND TRAY ALREADY BREACHED");
    }

    const healedHp =
      player.hp < GAME_CONFIG.MAX_HP
        ? Math.min(GAME_CONFIG.MAX_HP, player.hp + GAME_CONFIG.CONTRA_BREACH_HP)
        : player.hp;

    await ctx.db.patch(room._id, {
      contrabandIntact: false,
      contrabandBreachedFloor: player.floor,
      contrabandBreachedBy: player.nickname,
    });

    await ctx.db.patch(player._id, {
      hp: healedHp,
      pocketRations: player.pocketRations + 1,
      lastAction: "BREACHED CONTRABAND",
      pose: "EAT",
      poseUntil: now + 900,
    });

    await logEvent(ctx, {
      roomId: room._id,
      day: room.day,
      type: "BREACH",
      text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(player.floor)} BY ${player.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 POCKET RATION).`,
      floor: player.floor,
      createdAt: now,
    });

    return null;
  },
});

export const useItem = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    mode: itemUseModeValidator,
    dishId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
      throw new Error("ITEMS CAN ONLY BE USED DURING DROP OR LOCKDOWN");
    }

    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new Error("INMATE CANNOT ACT");
    if (player.itemChargesLeft <= 0) throw new Error("NO ITEM CHARGES LEFT");

    const mode: ItemUseMode = args.mode;
    const players = await getRoomPlayers(ctx, room._id);

    if (mode === "CONSUME") {
      if (player.item !== "PILLS") throw new Error("PILLS NOT EQUIPPED");
      const newHp = clamp(
        player.hp + GAME_CONFIG.PILLS_HP_GAIN,
        0,
        GAME_CONFIG.MAX_TEMP_HP
      );
      await ctx.db.patch(player._id, {
        itemChargesLeft: 0,
        panic: 0,
        hp: newHp,
        lastAction: "TOOK PILLS",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `PILLS CONSUMED // PANIC CLEARED TO 0, +${GAME_CONFIG.PILLS_HP_GAIN} TEMP HP.`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now,
      });
      return null;
    }

    if (mode === "LACE_SLAB") {
      if (player.item !== "TAINTED_CAN") {
        throw new Error("TAINTED CAN NOT EQUIPPED");
      }
      assertSlabActionAllowed(room, player, now);
      if (room.rationsRemaining <= 0) {
        throw new Error("NO RATIONS ON THE SLAB TO LACE");
      }

      const chosenDish = pickTableDish(room, player, args.dishId);
      if (chosenDish) {
        const nextDishes = chosenDish.dishes.map((d, idx) =>
          idx === chosenDish.index ? { ...d, poisoned: true } : d
        );
        await ctx.db.patch(room._id, {
          tableDishes: nextDishes,
          poisonedByPlayerId: player._id,
        });
      } else {
        await ctx.db.patch(room._id, {
          poisonedNextRation: true,
          poisonedByPlayerId: player._id,
        });
      }
      await ctx.db.patch(player._id, {
        itemChargesLeft: 0,
        lastAction: "LACED THE SLAB",
        pose: "EAT",
        poseUntil: now + 800,
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "SYSTEM",
        text: `TAINTED CAN APPLIED // NEXT RATION TAKEN FROM THE SLAB DEALS -${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP AT LOCKDOWN.`,
        floor: player.floor,
        visibleOnlyTo: player._id,
        createdAt: now,
      });
      return null;
    }

    if (mode === "RESTRAIN") {
      if (player.item !== "ZIP_TIES") throw new Error("ZIP-TIES NOT EQUIPPED");
      assertSlabActionAllowed(room, player, now);
      const cellmate = players.find(
        (p) => p._id !== player._id && p.alive && p.floor === player.floor
      );
      if (!cellmate) throw new Error("NO LIVING CELLMATE TO RESTRAIN");

      const until = Math.max(room.phaseEndsAt, now + GAME_CONFIG.DROP_FLOOR_MS);
      await ctx.db.patch(player._id, {
        itemChargesLeft: 0,
        lastAction: "ZIP-TIED CELLMATE",
        pose: "STRIKE",
        poseUntil: now + 800,
      });
      await ctx.db.patch(cellmate._id, {
        restrainedUntil: until,
        panic: clamp(
          cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
          0,
          GAME_CONFIG.MAX_PANIC
        ),
        lastAction: "RESTRAINED",
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "VIOLENCE",
        text: `${player.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(player.floor)}.`,
        floor: player.floor,
        createdAt: now,
      });
      return null;
    }

    if (mode === "STRIKE" || mode === "INTIMIDATE") {
      if (player.item !== "CROWBAR") throw new Error("CROWBAR NOT EQUIPPED");
      const cellmate = players.find(
        (p) => p._id !== player._id && p.alive && p.floor === player.floor
      );
      if (!cellmate) throw new Error("NO LIVING CELLMATE ON YOUR LEVEL");

      if (mode === "INTIMIDATE") {
        assertSlabActionAllowed(room, player, now);
        await ctx.db.patch(player._id, {
          itemChargesLeft: 0,
          lastAction: "INTIMIDATED CELLMATE",
          pose: "STRIKE",
          poseUntil: now + 900,
        });
        await ctx.db.patch(cellmate._id, {
          intimidatedUntil: now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS,
          panic: clamp(cellmate.panic + 15, 0, GAME_CONFIG.MAX_PANIC),
          lastAction: "INTIMIDATED",
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "VIOLENCE",
          text: `${player.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(player.floor)} (4S).`,
          floor: player.floor,
          createdAt: now,
        });
        return null;
      }

      // STRIKE
      if (now < player.restrainedUntil) {
        throw new Error("YOU ARE RESTRAINED BY ZIP-TIES");
      }
      await ctx.db.patch(player._id, {
        itemChargesLeft: 0,
        lastAction: "CROWBAR STRIKE",
        pose: "STRIKE",
        poseUntil: now + 900,
      });
      const newHp = clamp(
        cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
        0,
        GAME_CONFIG.MAX_TEMP_HP
      );
      const newPanic = clamp(
        cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
        0,
        GAME_CONFIG.MAX_PANIC
      );
      if (newHp <= 0) {
        await ctx.db.patch(cellmate._id, {
          hp: 0,
          panic: newPanic,
          alive: false,
          lastAction: "KILLED",
          deathReason: `BLUNT TRAUMA (CROWBAR — ${player.nickname})`,
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "DEATH",
          text: `${player.nickname} KILLED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(player.floor)}.`,
          floor: player.floor,
          createdAt: now,
        });
        await maybeEndIfLastAlive(ctx, room, now + 1);
      } else {
        await ctx.db.patch(cellmate._id, {
          hp: newHp,
          panic: newPanic,
          lastAction: "STRUCK (-35 HP)",
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "VIOLENCE",
          text: `METALLIC IMPACT ON ${formatFloorCode(player.floor)} — ${player.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
          floor: player.floor,
          createdAt: now,
        });
      }
      return null;
    }

    if (mode === "WINCH_DROP" || mode === "WINCH_RAID") {
      if (player.item !== "WINCH_CABLE") {
        throw new Error("WINCH CABLE NOT EQUIPPED");
      }
      if (room.phase !== "LOCKDOWN") {
        throw new Error("WINCH CABLE CAN ONLY BE USED DURING LOCKDOWN");
      }

      if (mode === "WINCH_DROP") {
        if (player.floor >= room.totalFloors) {
          throw new Error("NO LEVEL BELOW YOUR CELL");
        }
        if (player.pocketRations <= 0) {
          throw new Error("NEED AT LEAST 1 POCKET RATION TO DROP");
        }
        const belowInmates = players.filter(
          (p) => p.alive && p.floor === player.floor + 1
        );
        if (belowInmates.length === 0) {
          throw new Error("NO LIVING INMATES ON LEVEL BELOW");
        }
        belowInmates.sort((a, b) => a.hunger - b.hunger);
        const recipient = belowInmates[0];

        await ctx.db.patch(player._id, {
          itemChargesLeft: 0,
          pocketRations: player.pocketRations - 1,
          lastAction: "WINCH DROPPED RATION",
        });
        await ctx.db.patch(recipient._id, {
          pocketRations: recipient.pocketRations + 1,
        });
        await logEvent(ctx, {
          roomId: room._id,
          day: room.day,
          type: "SYSTEM",
          text: `WINCH DROP // ${player.nickname} LOWERED 1 POCKET RATION FROM ${formatFloorCode(player.floor)} TO ${formatFloorCode(recipient.floor)}.`,
          floor: recipient.floor,
          createdAt: now,
        });
        return null;
      }

      // WINCH_RAID
      if (player.floor <= 1) {
        throw new Error("WINCH RAID DISABLED ON LVL 01");
      }
      const aboveInmates = players.filter(
        (p) => p.alive && p.floor === player.floor - 1
      );
      if (aboveInmates.length === 0) {
        throw new Error("NO LIVING INMATES ON LEVEL ABOVE");
      }
      const target =
        aboveInmates[Math.floor(Math.random() * aboveInmates.length)];
      const actorFloor = player.floor;
      const actorSlot = player.slotIndex;
      const targetFloor = target.floor;
      const targetSlot = target.slotIndex;
      const actorSpawn = CELL_WORLD.SPAWN_SLOTS[targetSlot] ?? CELL_WORLD.SPAWN_SLOTS[0];
      const targetSpawn = CELL_WORLD.SPAWN_SLOTS[actorSlot] ?? CELL_WORLD.SPAWN_SLOTS[0];

      await ctx.db.patch(player._id, {
        itemChargesLeft: 0,
        floor: targetFloor,
        slotIndex: targetSlot,
        posX: actorSpawn.x,
        posY: actorSpawn.y,
        facing: actorSpawn.facing,
        lastAction: `WINCH RAIDED ${formatFloorCode(targetFloor)}`,
      });
      await ctx.db.patch(target._id, {
        floor: actorFloor,
        slotIndex: actorSlot,
        posX: targetSpawn.x,
        posY: targetSpawn.y,
        facing: targetSpawn.facing,
        panic: clamp(
          target.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
          0,
          GAME_CONFIG.MAX_PANIC
        ),
        lastAction: `DRAGGED TO ${formatFloorCode(actorFloor)}`,
      });
      await logEvent(ctx, {
        roomId: room._id,
        day: room.day,
        type: "VIOLENCE",
        text: `WINCH RAID // ${player.nickname} ASCENDED TO ${formatFloorCode(targetFloor)} — SWAPPED WITH ${target.nickname}.`,
        floor: targetFloor,
        createdAt: now,
      });
      return null;
    }

    throw new Error("UNSUPPORTED ITEM ACTION");
  },
});

export const peekCctv = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    if (room.phase !== "DROP") {
      throw new Error("CCTV PEEK ONLY AVAILABLE DURING THE SLAB DROP");
    }

    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player || !player.alive) throw new Error("INMATE CANNOT ACT");
    if (player.cctvChargesLeft <= 0) throw new Error("NO CCTV CHARGES LEFT");
    if (player.cctvUsedThisDrop) {
      throw new Error("CCTV ALREADY USED DURING THIS DROP");
    }
    if (room.slabFloor === player.floor) {
      throw new Error("THE SLAB IS ALREADY ON YOUR LEVEL");
    }

    await ctx.db.patch(player._id, {
      cctvChargesLeft: player.cctvChargesLeft - 1,
      cctvUsedThisDrop: true,
      lastAction: `CCTV PEEK ${formatFloorCode(room.slabFloor)}`,
    });

    await ctx.db.insert("cctvPeeks", {
      roomId: room._id,
      viewerId: player._id,
      targetFloor: room.slabFloor,
      expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
    });

    return null;
  },
});

export const sendIntercom = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
    channel: intercomChannelValidator,
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const text = args.text.trim().slice(0, 180);
    if (!text) return null;

    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    const player = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!player) throw new Error("INMATE NOT FOUND");

    const channel: IntercomChannel = args.channel;

    if (!player.alive) {
      if (channel !== "DEAD") {
        throw new Error("DECEASED INMATES CAN ONLY USE THE DEAD CHANNEL");
      }
      await ctx.db.insert("messages", {
        roomId: room._id,
        day: room.day,
        floor: 0,
        isDeadChannel: true,
        senderName: player.nickname,
        senderFloor: 0,
        text,
        createdAt: now,
      });
      return null;
    }

    if (channel === "DEAD") {
      throw new Error("LIVING INMATES CANNOT ACCESS THE DEAD CHANNEL");
    }

    if (room.phase === "LOBBY") {
      await ctx.db.insert("messages", {
        roomId: room._id,
        day: 0,
        floor: 0,
        isDeadChannel: false,
        senderName: player.nickname,
        senderFloor: 0,
        text,
        createdAt: now,
      });
      return null;
    }

    let targetFloor = player.floor;
    if (channel === "ABOVE") {
      if (player.floor <= 1) throw new Error("NO LEVEL ABOVE LVL 01");
      targetFloor = player.floor - 1;
    } else if (channel === "BELOW") {
      if (player.floor >= room.totalFloors) {
        throw new Error("NO LEVEL BELOW BOTTOM FLOOR");
      }
      targetFloor = player.floor + 1;
    }

    await ctx.db.insert("messages", {
      roomId: room._id,
      day: room.day,
      floor: targetFloor,
      isDeadChannel: false,
      senderName: player.nickname,
      senderFloor: player.floor,
      text,
      createdAt: now,
    });

    return null;
  },
});

export const resetMatch = mutation({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) throw new Error("ROOM NOT FOUND");
    const requester = await getPlayerBySession(ctx, args.roomId, args.sessionId);
    if (!requester) throw new Error("INMATE NOT FOUND");
    if (!requester.isHost && room.phase !== "ENDED") {
      throw new Error("ONLY THE HOST CAN RESET AN ACTIVE MATCH");
    }

    const players = await getRoomPlayers(ctx, room._id);
    for (const p of players) {
      const oldHalls = await ctx.db
        .query("hallucinations")
        .withIndex("by_player", (q) => q.eq("targetPlayerId", p._id))
        .collect();
      for (const h of oldHalls) await ctx.db.delete(h._id);

      if (p.isBot) {
        await ctx.db.delete(p._id);
      } else {
        const lobbyIdx = players
          .filter((pl) => !pl.isBot)
          .findIndex((pl) => pl._id === p._id);
        const slot =
          CELL_WORLD.LOBBY_SLOTS[Math.max(0, lobbyIdx) % CELL_WORLD.LOBBY_SLOTS.length];
        await ctx.db.patch(p._id, {
          role: "INMATE",
          alive: true,
          floor: 0,
          slotIndex: 0,
          hp: GAME_CONFIG.START_HP,
          hunger: GAME_CONFIG.START_HUNGER,
          panic: GAME_CONFIG.START_PANIC,
          itemChargesLeft: 1,
          pocketRations: 0,
          cctvChargesLeft: GAME_CONFIG.CCTV_MAX_CHARGES,
          cctvUsedThisDrop: false,
          restrainedUntil: 0,
          intimidatedUntil: 0,
          poisonedPending: false,
          lastAction: "AWAITING DROP",
          deathReason: undefined,
          posX: slot.x,
          posY: slot.y,
          facing: slot.facing,
          pose: "IDLE",
          poseUntil: 0,
        });
      }
    }

    const oldEvents = await ctx.db
      .query("events")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldEvents) await ctx.db.delete(doc._id);

    const oldMessages = await ctx.db
      .query("messages")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldMessages) await ctx.db.delete(doc._id);

    const oldCctv = await ctx.db
      .query("cctvPeeks")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();
    for (const doc of oldCctv) await ctx.db.delete(doc._id);

    await ctx.db.patch(room._id, {
      phase: "LOBBY",
      phaseToken: room.phaseToken + 1,
      day: 0,
      phaseEndsAt: 0,
      totalFloors: 0,
      slabFloor: 0,
      rationsTotal: 0,
      rationsRemaining: 0,
      tableDishes: [],
      poisonedNextRation: false,
      poisonedByPlayerId: undefined,
      contrabandIntact: true,
      contrabandBreachedFloor: undefined,
      contrabandBreachedBy: undefined,
      smugglerDeliveries: 0,
      weightAlarmFloor: undefined,
      weightAlarmAt: undefined,
      winnerType: undefined,
      winnerSummary: undefined,
    });

    return null;
  },
});

export const getRoomState = query({
  args: {
    roomId: v.id("rooms"),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await getRoom(ctx, args.roomId);
    if (!room) return null;

    const players = await getRoomPlayers(ctx, room._id);
    const selfDoc = players.find((p) => p.sessionId === args.sessionId);
    if (!selfDoc) return null;

    const now = Date.now();
    const revealAllRoles = room.phase === "ENDED";

    const toClientPlayer = (p: PlayerDoc) => ({
      id: String(p._id),
      nickname: p.nickname,
      isBot: p.isBot,
      isHost: p.isHost,
      isSelf: p._id === selfDoc._id,
      alive: p.alive,
      floor: p.floor,
      slotIndex: p.slotIndex,
      hp: p.hp,
      hunger: p.hunger,
      panic: p.panic,
      item: p.item,
      itemChargesLeft: p.itemChargesLeft,
      pocketRations: p.pocketRations,
      cctvChargesLeft: p.cctvChargesLeft,
      cctvUsedThisDrop: p.cctvUsedThisDrop,
      restrainedUntil: p.restrainedUntil,
      intimidatedUntil: p.intimidatedUntil,
      role: p._id === selfDoc._id || revealAllRoles ? p.role : null,
      deathReason: p.deathReason,
      posX: p.posX ?? CELL_WORLD.SPAWN_SLOTS[p.slotIndex % 2]?.x ?? 0,
      posY: p.posY ?? CELL_WORLD.SPAWN_SLOTS[p.slotIndex % 2]?.y ?? 148,
      facing: (p.facing ?? (p.slotIndex === 1 ? "DOWN" : "UP")) as
        | "UP"
        | "DOWN"
        | "LEFT"
        | "RIGHT",
      pose: (!p.alive
        ? "DEAD"
        : now < p.restrainedUntil
          ? "RESTRAINED"
          : now < (p.poseUntil ?? 0) && p.pose
            ? p.pose
            : "IDLE") as
        | "IDLE"
        | "WALK"
        | "EAT"
        | "STRIKE"
        | "RESTRAINED"
        | "DEAD",
      poseUntil: p.poseUntil ?? 0,
      lastAction: p.lastAction,
    });

    const sortedPlayers = [...players].sort((a, b) => a.joinedAt - b.joinedAt);
    const clientPlayers = sortedPlayers.map(toClientPlayer);
    const selfView = clientPlayers.find((p) => p.isSelf)!;

    const cctvPeeks = (await ctx.db
      .query("cctvPeeks")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect()) as CctvPeekDoc[];
    const activePeeks = cctvPeeks.filter(
      (peek) =>
        room.phase === "DROP" &&
        peek.targetFloor === room.slabFloor &&
        peek.expiresAt > now
    );
    const watchedFloors = new Set(activePeeks.map((peek) => peek.targetFloor));

    const floors = [];
    for (let f = 1; f <= room.totalFloors; f++) {
      const floorPlayers = sortedPlayers
        .filter((p) => p.floor === f)
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .map(toClientPlayer);
      const aliveOnFloor = floorPlayers.filter((p) => p.alive).length;
      floors.push({
        floor: f,
        inmates: floorPlayers,
        isSoloCell: aliveOnFloor === 1,
        hasWeightAlarm:
          room.weightAlarmFloor === f &&
          room.weightAlarmAt != null &&
          now - room.weightAlarmAt < 8000,
        isCctvWatched: watchedFloors.has(f),
      });
    }

    const cellmate =
      selfDoc.floor > 0
        ? clientPlayers.find(
            (p) => !p.isSelf && p.floor === selfDoc.floor
          ) ?? null
        : null;

    // Events (respect visibleOnlyTo secret isolation)
    const rawEvents = (await ctx.db
      .query("events")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect()) as EventDoc[];

    const events: {
      id: string;
      day: number;
      type:
        | "SYSTEM"
        | "ALARM"
        | "BREACH"
        | "VIOLENCE"
        | "DEATH"
        | "HALLUCINATION";
      text: string;
      floor?: number;
      createdAt: number;
      isHallucination?: boolean;
    }[] = rawEvents
      .filter((e) => !e.visibleOnlyTo || e.visibleOnlyTo === selfDoc._id)
      .map((e) => ({
        id: String(e._id),
        day: e.day,
        type: e.type,
        text: e.text,
        floor: e.floor,
        createdAt: e.createdAt,
      }));

    // Strict Vertical Intercom filtering
    const rawMessages = (await ctx.db
      .query("messages")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect()) as MessageDoc[];

    const messages: Record<
      IntercomChannel,
      {
        id: string;
        channel: IntercomChannel;
        senderName: string;
        senderFloor: number;
        text: string;
        createdAt: number;
        isHallucination?: boolean;
      }[]
    > = {
      ABOVE: [],
      CELL: [],
      BELOW: [],
      DEAD: [],
    };

    for (const m of rawMessages) {
      if (!selfDoc.alive) {
        if (m.isDeadChannel) {
          messages.DEAD.push({
            id: String(m._id),
            channel: "DEAD",
            senderName: m.senderName,
            senderFloor: m.senderFloor,
            text: m.text,
            createdAt: m.createdAt,
          });
        }
        continue;
      }

      if (m.isDeadChannel) continue;

      if (room.phase === "LOBBY") {
        if (m.floor === 0 && m.senderFloor === 0) {
          messages.CELL.push({
            id: String(m._id),
            channel: "CELL",
            senderName: m.senderName,
            senderFloor: 0,
            text: m.text,
            createdAt: m.createdAt,
          });
        }
        continue;
      }

      if (m.day !== room.day) continue;

      const myFloor = selfDoc.floor;
      if (m.senderFloor === myFloor && m.floor === myFloor) {
        messages.CELL.push({
          id: String(m._id),
          channel: "CELL",
          senderName: m.senderName,
          senderFloor: m.senderFloor,
          text: m.text,
          createdAt: m.createdAt,
        });
      } else if (
        myFloor > 1 &&
        ((m.senderFloor === myFloor && m.floor === myFloor - 1) ||
          (m.senderFloor === myFloor - 1 && m.floor === myFloor))
      ) {
        messages.ABOVE.push({
          id: String(m._id),
          channel: "ABOVE",
          senderName: m.senderName,
          senderFloor: m.senderFloor,
          text: m.text,
          createdAt: m.createdAt,
        });
      } else if (
        myFloor < room.totalFloors &&
        ((m.senderFloor === myFloor && m.floor === myFloor + 1) ||
          (m.senderFloor === myFloor + 1 && m.floor === myFloor))
      ) {
        messages.BELOW.push({
          id: String(m._id),
          channel: "BELOW",
          senderName: m.senderName,
          senderFloor: m.senderFloor,
          text: m.text,
          createdAt: m.createdAt,
        });
      }
    }

    // Merge targeted Panic Hallucinations ONLY for self when panic >= 65
    if (selfDoc.alive && selfDoc.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD) {
      const hallucinations = (await ctx.db
        .query("hallucinations")
        .withIndex("by_player", (q) => q.eq("targetPlayerId", selfDoc._id))
        .collect()) as HallucinationDoc[];

      for (const h of hallucinations) {
        if (h.kind === "ALARM") {
          events.push({
            id: `hall-${String(h._id)}`,
            day: h.day,
            type: "HALLUCINATION",
            text: h.text,
            floor: h.floor,
            createdAt: h.createdAt,
            isHallucination: true,
          });
        } else if (h.kind === "INTERCOM" && h.channel) {
          messages[h.channel].push({
            id: `hall-${String(h._id)}`,
            channel: h.channel,
            senderName: h.senderName ?? "STATIC",
            senderFloor:
              h.channel === "ABOVE"
                ? Math.max(1, selfDoc.floor - 1)
                : h.channel === "BELOW"
                ? Math.min(room.totalFloors, selfDoc.floor + 1)
                : selfDoc.floor,
            text: h.text,
            createdAt: h.createdAt,
            isHallucination: true,
          });
        }
      }
    }

    events.sort((a, b) => a.createdAt - b.createdAt);
    const trimmedEvents = events.slice(-40);

    for (const ch of ["ABOVE", "CELL", "BELOW", "DEAD"] as const) {
      messages[ch].sort((a, b) => a.createdAt - b.createdAt);
      if (messages[ch].length > 40) {
        messages[ch] = messages[ch].slice(-40);
      }
    }

    // Active CCTV feed for viewer
    const myPeeks = activePeeks
      .filter((peek) => peek.viewerId === selfDoc._id)
      .sort((a, b) => b.expiresAt - a.expiresAt);
    const latestPeek = myPeeks[0] ?? null;
    const activeCctv = latestPeek
      ? {
          targetFloor: latestPeek.targetFloor,
          expiresAt: latestPeek.expiresAt,
          inmates: sortedPlayers
            .filter((p) => p.floor === latestPeek.targetFloor)
            .sort((a, b) => a.slotIndex - b.slotIndex)
            .map((p) => ({
              id: String(p._id),
              nickname: p.nickname,
              hp: p.hp,
              alive: p.alive,
              lastAction: p.lastAction,
            })),
          rationsRemaining: room.rationsRemaining,
          contrabandIntact: room.contrabandIntact,
        }
      : null;

    const aliveCount = sortedPlayers.filter((p) => p.alive).length;

    return {
      mode: "CONVEX" as const,
      roomId: String(room._id),
      code: room.code,
      phase: room.phase,
      day: room.day,
      maxDays: getEffectiveMaxDays(room),
      phaseEndsAt: room.phaseEndsAt,
      serverNow: now,
      fillWithBots: room.fillWithBots,
      totalFloors: room.totalFloors,
      aliveCount,
      totalCount: sortedPlayers.length,
      smugglerDeliveries: room.smugglerDeliveries,
      winnerType: room.winnerType ?? null,
      winnerSummary: room.winnerSummary ?? null,
      self: selfView,
      cellmate,
      floors,
      players: clientPlayers,
      slab: {
        currentFloor: room.slabFloor,
        rationsTotal: room.rationsTotal,
        rationsRemaining: room.rationsRemaining,
        contrabandIntact: room.contrabandIntact,
        contrabandBreachedFloor: room.contrabandBreachedFloor ?? null,
        contrabandBreachedBy: room.contrabandBreachedBy ?? null,
        weightAlarmFloor: room.weightAlarmFloor ?? null,
        weightAlarmAt: room.weightAlarmAt ?? null,
        tableDishes: (room.tableDishes ?? []).map((d) => ({
          id: d.id,
          kind: d.kind as
            | "ROAST_FOWL"
            | "RIB_ROAST"
            | "STEW_POT"
            | "BREAD_LOAF"
            | "FRUIT_BOWL"
            | "CAKE_TIER"
            | "WINE_DECANT"
            | "CANNED_HASH",
          label: d.label,
          normX: d.normX,
          normY: d.normY,
          hungerGain: d.hungerGain,
          hpGain: d.hpGain,
          panicDelta: d.panicDelta,
          eaten: d.eaten,
          eatenBy: d.eatenBy,
          eatenFloor: d.eatenFloor,
        })),
      },
      events: trimmedEvents,
      messages,
      activeCctv,
    };
  },
});
