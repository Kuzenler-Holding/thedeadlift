import {
  internalMutationGeneric,
  type DataModelFromSchemaDefinition,
  type GenericMutationCtx,
  type MutationBuilder,
} from "convex/server";
import { v } from "convex/values";
import type schema from "./schema";
import {
  BOT_REACTION_GRACE_MS,
  getTablePerimeterSpot,
  formatFloorCode,
  GAME_CONFIG,
  type QuickPingText,
} from "../src/config/game";
import {
  addBloodyFloor,
  clamp,
  computeMeleeSpot,
  computeShoveKnockback,
  consumeManifestPlate,
  executePassRationDownCore,
  executeQuickPingCore,
  getPlateLabel,
  getStats,
  getThermalMode,
  handleKillAndLoot,
  isSelfDefenseAction,
  logEvent,
  markVictimDishesGhost,
  markVictimManifestGhost,
  maybeFinalizeOnAliveCount,
  reconcileLockdownReadySkip,
  resolveThermalForPlayer,
  syncManifestForDish,
  type ManifestEntry,
  type PlayerDoc,
  type PlayerId,
  type RoomDoc,
  type TableDishDoc,
} from "./game";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type MutationCtx = GenericMutationCtx<DataModel>;

const internalMutation = internalMutationGeneric as MutationBuilder<
  DataModel,
  "internal"
>;

const CHATTER_ABOVE = [
  "STOP HOARDING UP THERE. LEAVE SOMETHING ON THE SLAB.",
  "WE HEARD THE ALARM. YOU'RE BLEEDING US DRY.",
  "ONE PLATE EACH. THAT'S ALL IT TAKES.",
  "KEEP TAKING EXTRA AND SOMEONE'S WINCHING UP TO YOUR CELL.",
  "ANYTHING LEFT ON THE SLAB OR DID YOU SCRAPE IT CLEAN?",
] as const;

const CHATTER_BELOW = [
  "DON'T BLAME US — THE TOP LEVELS ALREADY STRIPPED IT.",
  "KEEP YOUR HANDS OFF THE CONTRABAND TRAY.",
  "WE LEFT A RATION. DON'T WASTE IT.",
  "SAVE YOUR STRENGTH. GAS BLACKOUT HITS HARDER THAN HUNGER.",
  "STOP POUNDING THE PIPES. NOTHING LEFT TO SEND DOWN.",
] as const;

const CHATTER_CELL = [
  "SPLIT IT CLEAN. NO THERMAL ALARM.",
  "WATCH THE CAMERA TALLY. SOMEONE'S PEEPING THIS LEVEL.",
  "EAT YOUR OWN PLATE. DON'T BREAK THE CODE.",
  "KEEP YOUR DISTANCE UNTIL LOCKDOWN CLEARS.",
  "IF THAT CONTRABAND TRAY REACHES THE BOTTOM AGAIN, WE ALL LOSE.",
  "HEAR THE HYDRAULICS? SLAB IS DROPPING FAST.",
] as const;

const CHATTER_LOCKDOWN = [
  "VENTILATION JUST HUMMED. BLACKOUT IN SECONDS.",
  "WHOEVER TRIGGERED THAT ALARM BETTER PRAY FOR A GOOD RESHUFFLE.",
  "STOMACH'S EMPTY. NEXT FLOOR BETTER BE TOP HALF.",
  "CHECK YOUR POCKETS. GAS DOESN'T CARE WHO ATE YESTERDAY.",
  "SOMEBODY'S RIGGING A WINCH CABLE IN THE SHAFT.",
] as const;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function appendUniqueId(list: PlayerId[] | undefined, id: PlayerId): PlayerId[] {
  const current = list ?? [];
  return current.includes(id) ? current : [...current, id];
}

async function postBotIntercom(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  now: number
): Promise<void> {
  const aliveBots = players.filter((p) => p.isBot && p.alive && p.floor > 0);
  if (aliveBots.length === 0) return;

  const speaker = pick(aliveBots);
  const options: {
    targetFloor: number;
    lines: readonly string[];
  }[] = [
    {
      targetFloor: speaker.floor,
      lines: room.phase === "LOCKDOWN" ? CHATTER_LOCKDOWN : CHATTER_CELL,
    },
  ];
  if (speaker.floor > 1) {
    options.push({ targetFloor: speaker.floor - 1, lines: CHATTER_ABOVE });
  }
  if (speaker.floor < room.totalFloors) {
    options.push({ targetFloor: speaker.floor + 1, lines: CHATTER_BELOW });
  }

  const chosen = pick(options);
  await ctx.db.insert("messages", {
    roomId: room._id,
    day: room.day,
    floor: chosen.targetFloor,
    isDeadChannel: false,
    senderName: speaker.nickname,
    senderFloor: speaker.floor,
    text: pick(chosen.lines),
    createdAt: now,
  });
}


function consumeBotTableDish(
  room: RoomDoc,
  bot: PlayerDoc,
  preferOwn: boolean
): {
  tableDishes: RoomDoc["tableDishes"];
  dish: TableDishDoc | null;
  index: number;
} {
  const dishes = room.tableDishes;
  if (!dishes || dishes.length === 0) {
    return { tableDishes: dishes, dish: null, index: -1 };
  }
  const available = dishes
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => !d.eaten);
  if (available.length === 0) {
    return { tableDishes: dishes, dish: null, index: -1 };
  }

  const safeAvailable = available.filter(
    ({ d }) => d.poisonedByPlayerId !== bot._id
  );
  const pool = safeAvailable.length > 0 ? safeAvailable : available;

  let chosen: { d: TableDishDoc; idx: number } | undefined;
  if (preferOwn) {
    chosen = pool.find(({ d }) => d.ownerId === bot._id);
  } else {
    chosen = pool.find(({ d }) => d.ownerId && d.ownerId !== bot._id);
  }
  if (!chosen) {
    chosen = pick(pool);
  }

  const nextDishes = dishes.map((d, idx) =>
    idx === chosen!.idx
      ? {
          ...d,
          eaten: true,
          eatenBy: bot.nickname,
          eatenFloor: bot.floor,
          poisoned: false,
          poisonedByPlayerId: undefined,
        }
      : d
  );
  room.tableDishes = nextDishes;
  return { tableDishes: nextDishes, dish: chosen.d, index: chosen.idx };
}

function laceBotTableDish(
  room: RoomDoc,
  bot: PlayerDoc
): {
  tableDishes: RoomDoc["tableDishes"];
  dish: TableDishDoc | null;
} {
  const dishes = room.tableDishes;
  if (!dishes || dishes.length === 0) {
    return { tableDishes: dishes, dish: null };
  }
  const available = dishes
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => !d.eaten && !d.poisoned);
  if (available.length === 0) {
    return { tableDishes: dishes, dish: null };
  }
  const rivalPool = available.filter(
    ({ d }) => d.ownerId && d.ownerId !== bot._id
  );
  const chosen = rivalPool.length > 0 ? pick(rivalPool) : pick(available);
  const nextDishes = dishes.map((d, idx) =>
    idx === chosen.idx
      ? { ...d, poisoned: true, poisonedByPlayerId: bot._id }
      : d
  );
  room.tableDishes = nextDishes;
  return { tableDishes: nextDishes, dish: chosen.d };
}

export const runBotTick = internalMutation({
  args: {
    roomId: v.id("rooms"),
    expectedToken: v.number(),
    isFollowUp: v.optional(v.boolean()),
    floorStartedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room || room.phaseToken !== args.expectedToken) {
      return null;
    }
    if (
      room.phase !== "PRE_DROP" &&
      room.phase !== "DROP" &&
      room.phase !== "LOCKDOWN"
    ) {
      return null;
    }

    const now = Date.now();
    const isFollowUp = args.isFollowUp ?? false;
    let players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();

    // PRE_DROP: occasional contextual Quick Pings from bots
    if (room.phase === "PRE_DROP") {
      const aliveBots = players.filter((p) => p.isBot && p.alive && p.floor > 0);
      const tableDishes = room.tableDishes ?? [];
      const manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];
      const anyMarked = players.some(
        (p) => p.alive && (p.scar || p.bloodStained)
      );
      let pinged = 0;

      for (const bot of aliveBots) {
        if (pinged >= 2) break;
        if (Math.random() > 0.35) continue;

        let chosenPing: QuickPingText | null = null;
        const ownsSlabPlate =
          tableDishes.length > 0
            ? tableDishes.some((d) => !d.eaten && d.ownerId === bot._id)
            : manifest.some(
                (m) => m.status === "ON_SLAB" && m.ownerId === bot._id
              );
        if (ownsSlabPlate && bot.floor >= Math.ceil(room.totalFloors / 2)) {
          chosenPing = "SAVE MINE";
        } else if (room.smugglerDeliveries >= 1 && bot.role !== "SMUGGLER") {
          chosenPing = "CRACK TRAY";
        } else if (bot.hunger < 45) {
          chosenPing = "MERCY";
        } else if (anyMarked) {
          chosenPing = "CODE BREAKER?";
        }

        if (chosenPing) {
          await executeQuickPingCore(ctx, room, bot, chosenPing, now + pinged * 2);
          pinged += 1;
        }
      }
      return null;
    }

    let rationsRemaining = room.rationsRemaining;
    let manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];
    let poisonedNextRation = room.poisonedNextRation;
    let poisonedByPlayerId = room.poisonedByPlayerId;
    let contrabandIntact = room.contrabandIntact;
    let scrapedFloor = room.scrapedFloor;
    let hoistLockedFloor = room.hoistLockedFloor;
    let bloodyFloors = room.bloodyFloors ?? [];
    let matchEnded = false;

    if (room.phase === "DROP") {
      // Bot CCTV peeks (KEEPER peeks more eagerly; Solo Cell peeks free even at 0 charges)
      const watcherBots = players.filter((p) => {
        if (!p.isBot || !p.alive || p.floor === room.slabFloor || p.cctvUsedThisDrop) {
          return false;
        }
        const isSolo =
          players.filter((q) => q.alive && q.floor === p.floor).length === 1;
        return isSolo || p.cctvChargesLeft > 0;
      });
      if (watcherBots.length > 0) {
        const keeper = watcherBots.find((p) => p.role === "KEEPER");
        const watcher = keeper && Math.random() < 0.65 ? keeper : pick(watcherBots);
        const peekChance = watcher.role === "KEEPER" ? 0.65 : 0.25;
        if (Math.random() < peekChance) {
          const isSolo =
            players.filter((q) => q.alive && q.floor === watcher.floor).length === 1;
          const st = getStats(watcher);
          watcher.cctvChargesLeft = isSolo
            ? watcher.cctvChargesLeft
            : watcher.cctvChargesLeft - 1;
          watcher.cctvUsedThisDrop = true;
          watcher.stats = { ...st, cctvScans: st.cctvScans + 1 };
          await ctx.db.patch(watcher._id, {
            cctvChargesLeft: watcher.cctvChargesLeft,
            cctvUsedThisDrop: true,
            stats: watcher.stats,
          });
          await ctx.db.insert("cctvPeeks", {
            roomId: room._id,
            viewerId: watcher._id,
            targetFloor: room.slabFloor,
            expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
          });
        }
      }

      const hasLiveHumanOnSlabFloor = players.some(
        (p) => !p.isBot && p.alive && p.floor === room.slabFloor
      );
      const floorStart =
        args.floorStartedAt ?? room.phaseEndsAt - GAME_CONFIG.DROP_FLOOR_MS;
      const floorElapsedMs = now - floorStart;
      const allowBotSlabActions =
        !hasLiveHumanOnSlabFloor || floorElapsedMs >= BOT_REACTION_GRACE_MS;

      const floorBots = allowBotSlabActions
        ? players.filter(
            (p) =>
              p.isBot &&
              p.alive &&
              p.floor === room.slabFloor &&
              now >= p.restrainedUntil &&
              now >= p.intimidatedUntil &&
              now >= (p.shovedUntil ?? 0) &&
              (!isFollowUp ||
                (p.intimidatedUntil > 0 && p.lastAction === "INTIMIDATED") ||
                ((p.shovedUntil ?? 0) > 0 && p.lastAction.startsWith("SHOVED")) ||
                (rationsRemaining === 0 && scrapedFloor !== p.floor))
          )
        : [];

      for (const bot of floorBots) {
        if (matchEnded || !bot.alive) break;
        if (
          now < bot.restrainedUntil ||
          now < bot.intimidatedUntil ||
          now < (bot.shovedUntil ?? 0)
        ) {
          continue;
        }

        const cellmate = players.find(
          (p) => p._id !== bot._id && p.alive && p.floor === bot.floor
        );

        // 1. Tactical item usage during DROP
        if (bot.itemChargesLeft > 0) {
          if (
            bot.item === "PILLS" &&
            (bot.panic >= 50 ||
              bot.hp <= 55 ||
              bot.poisonedPending ||
              bot.poisonedLingering)
          ) {
            bot.itemChargesLeft -= 1;
            bot.panic = clamp(
              bot.panic - GAME_CONFIG.PILLS_PANIC_RELIEF,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.hp = clamp(
              bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            const cured = Boolean(bot.poisonedPending || bot.poisonedLingering);
            bot.poisonedPending = false;
            bot.poisonedLingering = false;
            bot.lastAction = cured ? "TOOK PILLS (CURED)" : "TOOK PILLS";
            await ctx.db.patch(bot._id, {
              itemChargesLeft: bot.itemChargesLeft,
              panic: bot.panic,
              hp: bot.hp,
              poisonedPending: false,
              poisonedLingering: false,
              lastAction: bot.lastAction,
            });
          } else if (
            bot.item === "ZIP_TIES" &&
            cellmate &&
            rationsRemaining <= 1 &&
            bot.hunger < 65 &&
            Math.random() < 0.55
          ) {
            const until = Math.max(
              room.phaseEndsAt,
              now + GAME_CONFIG.DROP_FLOOR_MS
            );
            bot.itemChargesLeft -= 1;
            bot.lastAction = "ZIP-TIED CELLMATE";
            cellmate.restrainedUntil = until;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.attackedByIdsToday = appendUniqueId(
              cellmate.attackedByIdsToday,
              bot._id
            );
            cellmate.lastAction = "RESTRAINED";

            const melee = computeMeleeSpot(cellmate);
            await ctx.db.patch(bot._id, {
              itemChargesLeft: bot.itemChargesLeft,
              lastAction: bot.lastAction,
              posX: melee.x,
              posY: melee.y,
              facing: melee.facing,
              pose: "STRIKE",
              poseUntil: now + 900,
            });
            await ctx.db.patch(cellmate._id, {
              restrainedUntil: until,
              panic: cellmate.panic,
              attackedByIdsToday: cellmate.attackedByIdsToday,
              lastAction: cellmate.lastAction,
              pose: "RESTRAINED",
              poseUntil: until,
            });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `${bot.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(bot.floor)} (${Math.round((until - now) / 1000)}S).`,
              floor: bot.floor,
              createdAt: now,
            });
          } else if (
            bot.item === "CROWBAR" &&
            cellmate &&
            rationsRemaining <= 1 &&
            bot.hunger < 55 &&
            Math.random() < 0.4
          ) {
            bot.itemChargesLeft = 0;
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.lastAction = "INTIMIDATED CELLMATE";
            cellmate.intimidatedUntil = now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.CROWBAR_INTIMIDATE_VICTIM_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.lastAction = "INTIMIDATED";

            const melee = computeMeleeSpot(cellmate);
            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
              panic: bot.panic,
              lastAction: bot.lastAction,
              posX: melee.x,
              posY: melee.y,
              facing: melee.facing,
              pose: "STRIKE",
              poseUntil: now + 900,
            });
            await ctx.db.patch(cellmate._id, {
              intimidatedUntil: cellmate.intimidatedUntil,
              panic: cellmate.panic,
              lastAction: cellmate.lastAction,
            });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `THREAT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR (${Math.round(GAME_CONFIG.CROWBAR_INTIMIDATE_MS / 1000)}S).`,
              floor: bot.floor,
              createdAt: now,
            });
          } else if (
            bot.item === "TAINTED_CAN" &&
            rationsRemaining >= 2 &&
            room.slabFloor < room.totalFloors &&
            bot.role !== "KEEPER" &&
            Math.random() < 0.45
          ) {
            const laced = laceBotTableDish(room, bot);
            if (laced.dish) {
              bot.itemChargesLeft -= 1;
              bot.lastAction = `LACED ${laced.dish.label}`;
              const spot = getTablePerimeterSpot(laced.dish.normX, laced.dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
              await ctx.db.patch(room._id, { tableDishes: laced.tableDishes });
              await ctx.db.patch(bot._id, {
                itemChargesLeft: bot.itemChargesLeft,
                lastAction: bot.lastAction,
                posX: spot.x,
                posY: spot.y,
                facing: spot.facing,
                pose: "EAT",
                poseUntil: now + 800,
              });
            } else if (!poisonedNextRation) {
              bot.itemChargesLeft -= 1;
              bot.lastAction = "LACED THE SLAB";
              poisonedNextRation = true;
              poisonedByPlayerId = bot._id;
              await ctx.db.patch(room._id, {
                poisonedNextRation: true,
                poisonedByPlayerId: bot._id,
              });
              await ctx.db.patch(bot._id, {
                itemChargesLeft: bot.itemChargesLeft,
                lastAction: bot.lastAction,
                pose: "EAT",
                poseUntil: now + 800,
              });
            }
          }
        }

        // 1b. Occasional SHOVE over the last plate
        if (
          cellmate &&
          cellmate.alive &&
          !bot.shoveUsedThisDrop &&
          rationsRemaining === 1 &&
          bot.hunger < 55 &&
          bot.hp > 35 &&
          bot.role !== "KEEPER" &&
          Math.random() < 0.3
        ) {
          const selfDef = isSelfDefenseAction(bot, cellmate);
          const recoil =
            now >= cellmate.restrainedUntil &&
            cellmate.hp >= GAME_CONFIG.SHOVE_HIGH_HP_THRESHOLD
              ? GAME_CONFIG.SHOVE_RECOIL_HIGH_HP
              : GAME_CONFIG.SHOVE_RECOIL_HP;
          const vicHp = clamp(
            cellmate.hp - GAME_CONFIG.SHOVE_DROP_DMG,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          const attkHp = clamp(bot.hp - recoil, 0, GAME_CONFIG.MAX_TEMP_HP);
          const st = getStats(bot);
          const melee = computeMeleeSpot(cellmate);

          bot.shoveUsedThisDrop = true;
          bot.hp = attkHp;
          bot.panic = clamp(
            bot.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          bot.codeBroken = Boolean(bot.codeBroken) || !selfDef;
          bot.stats = { ...st, damageDealt: st.damageDealt + GAME_CONFIG.SHOVE_DROP_DMG };
          bot.lastAction = `SHOVED ${cellmate.nickname}`;
          bot.posX = melee.x;
          bot.posY = melee.y;
          bot.facing = melee.facing;

          await ctx.db.patch(bot._id, {
            shoveUsedThisDrop: true,
            hp: bot.hp,
            panic: bot.panic,
            codeBroken: bot.codeBroken,
            stats: bot.stats,
            lastAction: bot.lastAction,
            posX: melee.x,
            posY: melee.y,
            facing: melee.facing,
            pose: "STRIKE",
            poseUntil: now + 700,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `THUD ON ${formatFloorCode(bot.floor)} — ${bot.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, 2S LOCK, -${recoil} RECOIL).`,
            floor: bot.floor,
            createdAt: now,
          });

          if (vicHp <= 0) {
            await handleKillAndLoot(
              ctx,
              { ...room, manifest, bloodyFloors },
              bot,
              cellmate,
              `SHOVE IMPACT (${bot.nickname})`,
              now + 1
            );
            cellmate.alive = false;
            cellmate.hp = 0;
            manifest = markVictimManifestGhost(manifest, cellmate);
            room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
            bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
          } else {
            const kb = computeShoveKnockback(cellmate);
            const shovedUntil = now + GAME_CONFIG.SHOVE_KNOCKBACK_MS;
            cellmate.hp = vicHp;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.SHOVE_VICTIM_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.shovedUntil = shovedUntil;
            cellmate.posX = kb.x;
            cellmate.posY = kb.y;
            cellmate.facing = kb.facing;
            cellmate.attackedByIdsToday = appendUniqueId(
              cellmate.attackedByIdsToday,
              bot._id
            );
            cellmate.lastAction = `SHOVED (-${GAME_CONFIG.SHOVE_DROP_DMG} HP)`;
            await ctx.db.patch(cellmate._id, {
              hp: cellmate.hp,
              panic: cellmate.panic,
              shovedUntil,
              posX: kb.x,
              posY: kb.y,
              facing: kb.facing,
              pose: "RESTRAINED",
              poseUntil: shovedUntil,
              attackedByIdsToday: cellmate.attackedByIdsToday,
              lastAction: cellmate.lastAction,
            });
          }

          if (attkHp <= 0) {
            bot.alive = false;
            manifest = markVictimManifestGhost(manifest, bot);
            room.tableDishes = markVictimDishesGhost(room.tableDishes, bot);
            await ctx.db.patch(bot._id, {
              hp: 0,
              alive: false,
              pendingThermal: false,
              lastAction: "COLLAPSED",
              deathReason: "SHOVE RECOIL COLLAPSE",
            });
            await ctx.db.patch(room._id, { manifest, tableDishes: room.tableDishes });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "DEATH",
              text: `FLATLINE DETECTED — ${formatFloorCode(bot.floor)} // ${bot.nickname} COLLAPSED FROM RECOIL.`,
              floor: bot.floor,
              createdAt: now + 2,
            });
          }

          matchEnded = await maybeFinalizeOnAliveCount(ctx, room, now + 3);
          if (matchEnded) return null;
          if (!bot.alive) continue;
        }

        // 2. Smart 2D Dish Ration consumption / hoarding / scraping
        const isGlutton = bot.role === "GLUTTON";
        const isKeeper = bot.role === "KEEPER";
        const wantsRation =
          (isGlutton && (bot.gluttonQuota ?? 0) < GAME_CONFIG.GLUTTON_QUOTA && bot.hunger < 100) ||
          bot.hunger < 75 ||
          (!isKeeper && bot.hunger < 90 && Math.random() < 0.35);

        const ownPlateOnSlab =
          room.tableDishes && room.tableDishes.length > 0
            ? room.tableDishes.some((d) => !d.eaten && d.ownerId === bot._id)
            : manifest.some(
                (m) => m.status === "ON_SLAB" && m.ownerId === bot._id
              );
        const canEatClean = !isKeeper || ownPlateOnSlab || bot.hunger <= 35;

        if (rationsRemaining > 0 && wantsRation && bot.hunger < GAME_CONFIG.MAX_HUNGER && canEatClean) {
          const preferOwn = !isGlutton;
          const { tableDishes: nextDishes, dish, index } = consumeBotTableDish(
            room,
            bot,
            preferOwn
          );
          const dishPoisoned = Boolean(dish?.poisoned);
          const globalPoisoned = Boolean(poisonedNextRation);
          const gotPoisoned = dishPoisoned || globalPoisoned;

          let isOwnDish = false;
          let isRivalDish = false;
          let rivalOwnerId: PlayerId | undefined;
          let dishLabel = "RATION PLATE";
          let baseHungerGain: number = GAME_CONFIG.RATION_HUNGER_GAIN;
          let hpGain = 0;
          let panicDelta = 0;

          if (dish && index !== -1) {
            manifest = syncManifestForDish(manifest, index, bot.floor);
            dishLabel = dish.label;
            baseHungerGain = dish.hungerGain;
            hpGain = dish.hpGain;
            panicDelta = dish.panicDelta;
            if (dish.ownerId === bot._id) {
              isOwnDish = true;
            } else if (dish.ownerId) {
              isRivalDish = true;
              rivalOwnerId = dish.ownerId;
            }
          } else {
            const consumed = consumeManifestPlate(manifest, bot, preferOwn);
            manifest = consumed.updated;
            isOwnDish = consumed.isOwnPlate;
            isRivalDish = consumed.isRivalPlate;
            rivalOwnerId = consumed.plate?.ownerId;
            if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
          }

          rationsRemaining =
            nextDishes && nextDishes.length > 0
              ? nextDishes.filter((d) => !d.eaten).length
              : Math.max(0, rationsRemaining - 1);
          if (globalPoisoned) {
            poisonedNextRation = false;
            poisonedByPlayerId = undefined;
          }
          if (gotPoisoned) {
            bot.poisonedPending = true;
          }

          const ownPlateBonus =
            GAME_CONFIG.OWN_PLATE_HUNGER_GAIN - GAME_CONFIG.RATION_HUNGER_GAIN;
          const totalHungerGain = baseHungerGain + (isOwnDish ? ownPlateBonus : 0);
          bot.hunger = clamp(bot.hunger + totalHungerGain, 0, GAME_CONFIG.MAX_HUNGER);
          if (hpGain > 0 && bot.hp < GAME_CONFIG.MAX_HP) {
            bot.hp = Math.min(GAME_CONFIG.MAX_HP, bot.hp + hpGain);
          }
          bot.panic = clamp(bot.panic + panicDelta, 0, GAME_CONFIG.MAX_PANIC);

          if (isOwnDish) {
            bot.panic = clamp(
              bot.panic - GAME_CONFIG.OWN_PLATE_PANIC_RELIEF,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            bot.lastAction = "ATE OWN DISH";
          } else if (isRivalDish && rivalOwnerId) {
            bot.codeBroken = true;
            if (isGlutton) bot.gluttonQuota = (bot.gluttonQuota ?? 0) + 1;
            bot.lastAction = "ATE RIVAL DISH";
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "ALARM",
              text: `THEFT RECEIPT // YOUR ${dishLabel} WAS EATEN ON ${formatFloorCode(bot.floor)}.`,
              floor: bot.floor,
              visibleOnlyTo: rivalOwnerId,
              createdAt: now + 1,
            });
          } else {
            bot.panic = clamp(bot.panic + 10, 0, GAME_CONFIG.MAX_PANIC);
            bot.lastAction = "ATE EMPTY SEAT DISH";
          }

          const spot = dish ? getTablePerimeterSpot(dish.normX, dish.normY) : null;
          if (spot) {
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;
          }

          await ctx.db.patch(room._id, {
            rationsRemaining,
            manifest,
            tableDishes: nextDishes,
            poisonedNextRation,
            poisonedByPlayerId,
          });
          await ctx.db.patch(bot._id, {
            hunger: bot.hunger,
            hp: bot.hp,
            panic: bot.panic,
            poisonedPending: bot.poisonedPending,
            codeBroken: bot.codeBroken,
            gluttonQuota: bot.gluttonQuota,
            lastAction: bot.lastAction,
            posX: bot.posX,
            posY: bot.posY,
            facing: bot.facing,
            pose: "EAT",
            poseUntil: now + 1400,
          });
        } else if (
          rationsRemaining > 1 &&
          !bot.pendingThermal &&
          !isKeeper &&
          bot.hp > 30 &&
          ((isGlutton && (bot.gluttonQuota ?? 0) < GAME_CONFIG.GLUTTON_QUOTA && Math.random() < 0.45) ||
            (bot.pocketRations === 0 && Math.random() < 0.14))
        ) {
          // Hoard unsealed extra dish -> arms Thermal Containment Override (no flat -10 HP drop)
          const { tableDishes: nextDishes, dish, index } = consumeBotTableDish(
            room,
            bot,
            false
          );
          const dishPoisoned = Boolean(dish?.poisoned);
          const globalPoisoned = Boolean(poisonedNextRation);
          const gotPoisoned = dishPoisoned || globalPoisoned;

          let isRivalDish = false;
          let rivalOwnerId: PlayerId | undefined;
          let dishLabel = "RATION PLATE";

          if (dish && index !== -1) {
            manifest = syncManifestForDish(manifest, index, bot.floor);
            dishLabel = dish.label;
            if (dish.ownerId && dish.ownerId !== bot._id) {
              isRivalDish = true;
              rivalOwnerId = dish.ownerId;
            }
          } else {
            const consumed = consumeManifestPlate(manifest, bot, false);
            manifest = consumed.updated;
            isRivalDish = consumed.isRivalPlate;
            rivalOwnerId = consumed.plate?.ownerId;
            if (consumed.plate) dishLabel = getPlateLabel(consumed.plate.plateId);
          }

          rationsRemaining =
            nextDishes && nextDishes.length > 0
              ? nextDishes.filter((d) => !d.eaten).length
              : Math.max(0, rationsRemaining - 1);
          if (globalPoisoned) {
            poisonedNextRation = false;
            poisonedByPlayerId = undefined;
          }
          if (gotPoisoned) {
            bot.poisonedPending = true;
          }
          const spot = dish ? getTablePerimeterSpot(dish.normX, dish.normY) : null;
          if (spot) {
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;
          }
          const st = getStats(bot);
          bot.pendingThermal = true;
          bot.weightPenalty = true;
          bot.stats = { ...st, hoardsTriggered: st.hoardsTriggered + 1 };
          bot.lastAction = "STASHED UNSEALED PLATE";

          if (isRivalDish && rivalOwnerId) {
            bot.codeBroken = true;
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "ALARM",
              text: `THEFT RECEIPT // YOUR ${dishLabel} WAS PULLED FROM ${formatFloorCode(bot.floor)}.`,
              floor: bot.floor,
              visibleOnlyTo: rivalOwnerId,
              createdAt: now + 1,
            });
          }

          await ctx.db.patch(room._id, {
            rationsRemaining,
            manifest,
            tableDishes: nextDishes,
            poisonedNextRation,
            poisonedByPlayerId,
            weightAlarmFloor: bot.floor,
            weightAlarmAt: now,
          });
          await ctx.db.patch(bot._id, {
            pendingThermal: true,
            weightPenalty: true,
            codeBroken: bot.codeBroken,
            poisonedPending: bot.poisonedPending,
            stats: bot.stats,
            lastAction: bot.lastAction,
            posX: bot.posX,
            posY: bot.posY,
            facing: bot.facing,
            pose: "EAT",
            poseUntil: now + 1100,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "ALARM",
            text: `WEIGHT-SENSOR SPIKE ON ${formatFloorCode(bot.floor)} // UNSEALED PLATE DETECTED — THERMAL OVERRIDE ARMED FOR LOCKDOWN.`,
            floor: bot.floor,
            createdAt: now,
          });
        } else if (
          rationsRemaining === 0 &&
          scrapedFloor !== bot.floor &&
          bot.hunger < 75
        ) {
          // Empty Slab -> SCRAPE TRAY!
          const crowbarBonus =
            bot.item === "CROWBAR" && bot.itemChargesLeft > 0
              ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
              : 0;
          const hungerGain = GAME_CONFIG.SCRAPE_HUNGER_GAIN + crowbarBonus;
          const st = getStats(bot);
          const scrapeSpot = getTablePerimeterSpot(0, 0.45);
          scrapedFloor = bot.floor;
          bot.hunger = clamp(bot.hunger + hungerGain, 0, GAME_CONFIG.MAX_HUNGER);
          bot.panic = clamp(
            bot.panic + GAME_CONFIG.SCRAPE_PANIC_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          bot.posX = scrapeSpot.x;
          bot.posY = scrapeSpot.y;
          bot.facing = scrapeSpot.facing;
          bot.stats = { ...st, scrapsTaken: st.scrapsTaken + 1 };
          bot.lastAction = `SCRAPED TRAY (+${hungerGain} HGR)`;
          await ctx.db.patch(room._id, { scrapedFloor });
          await ctx.db.patch(bot._id, {
            hunger: bot.hunger,
            panic: bot.panic,
            stats: bot.stats,
            lastAction: bot.lastAction,
            posX: scrapeSpot.x,
            posY: scrapeSpot.y,
            facing: scrapeSpot.facing,
            pose: "EAT",
            poseUntil: now + 700,
          });
        }

        // 3. Contraband Tray decision (non-Smugglers only)
        const urgency = room.smugglerDeliveries >= 1 ? 0.5 : 0;
        const contrabandBreachChance =
          Math.min(0.85, (bot.hp < 70 || bot.hunger < 40 ? 0.35 : 0.15) + urgency);
        if (
          contrabandIntact &&
          bot.alive &&
          bot.role !== "SMUGGLER" &&
          Math.random() < contrabandBreachChance
        ) {
          contrabandIntact = false;
          const st = getStats(bot);
          const healedHp =
            bot.hp < GAME_CONFIG.MAX_HP
              ? Math.min(
                  GAME_CONFIG.MAX_HP,
                  bot.hp + GAME_CONFIG.CONTRA_BREACH_HP
                )
              : bot.hp;
          bot.hp = healedHp;
          bot.panic = clamp(
            bot.panic + GAME_CONFIG.CONTRA_BREACH_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          bot.pocketRations += 1;
          bot.weightPenalty = true;
          bot.stats = { ...st, traysBreached: st.traysBreached + 1 };
          bot.lastAction = "BREACHED CONTRABAND";

          await ctx.db.patch(room._id, {
            contrabandIntact: false,
            contrabandBreachedFloor: bot.floor,
            contrabandBreachedBy: bot.nickname,
          });
          const clocheSpot = getTablePerimeterSpot(0, 0.25);
          await ctx.db.patch(bot._id, {
            hp: bot.hp,
            panic: bot.panic,
            pocketRations: bot.pocketRations,
            weightPenalty: true,
            stats: bot.stats,
            lastAction: bot.lastAction,
            posX: clocheSpot.x,
            posY: clocheSpot.y,
            facing: clocheSpot.facing,
            pose: "EAT",
            poseUntil: now + 1100,
          });
          for (const mate of players) {
            if (mate._id !== bot._id && mate.alive && mate.floor === bot.floor) {
              mate.panic = clamp(
                mate.panic + GAME_CONFIG.CONTRA_BREACH_CELLMATE_PANIC,
                0,
                GAME_CONFIG.MAX_PANIC
              );
              await ctx.db.patch(mate._id, { panic: mate.panic });
            }
          }
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "BREACH",
            text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(bot.floor)} BY ${bot.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 SEALED RATION, +${GAME_CONFIG.CONTRA_BREACH_PANIC} PANIC).`,
            floor: bot.floor,
            createdAt: now + 2,
          });
        }
      }

      if (Math.random() < 0.5) {
        await postBotIntercom(ctx, room, players, now + 3);
      }
      return null;
    }

    // LOCKDOWN phase bot actions
    const aliveBots = players.filter((p) => p.isBot && p.alive);
    const thermalMode = getThermalMode(room.day);

    for (const bot of aliveBots) {
      if (matchEnded || !bot.alive) break;

      // 1. Resolve Thermal Containment Override dilemma first
      if (bot.pendingThermal) {
        let choice: "DUMP" | "FORCE_EAT" | "SEAL" = "DUMP";
        if (
          bot.role === "GLUTTON" &&
          (bot.gluttonQuota ?? 0) < GAME_CONFIG.GLUTTON_QUOTA &&
          bot.hp > 20
        ) {
          choice = "SEAL";
        } else if (bot.hunger <= 45 && bot.hp > 15) {
          choice = "FORCE_EAT";
        } else if (
          bot.role !== "KEEPER" &&
          bot.hp > 45 &&
          bot.pocketRations === 0 &&
          Math.random() < (thermalMode === "SCORCH" ? 0.3 : 0.25)
        ) {
          choice = "SEAL";
        } else if (bot.hunger <= 65 && bot.hp > 25 && Math.random() < 0.5) {
          choice = "FORCE_EAT";
        } else {
          choice = "DUMP";
        }

        await resolveThermalForPlayer(ctx, room, bot, players, choice, now);
        // Refresh player array to reflect death/ration transfer accurately
        players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", room._id))
          .collect();
        matchEnded = await maybeFinalizeOnAliveCount(ctx, room, now + 1);
        if (matchEnded) return null;
        const freshBot = players.find((p) => p._id === bot._id);
        if (!freshBot || !freshBot.alive) continue;
        Object.assign(bot, freshBot);
      }

      // 2. Eat pocket ration if hungry
      if (bot.pocketRations > 0 && bot.hunger <= 55) {
        bot.pocketRations -= 1;
        bot.hunger = clamp(
          bot.hunger + GAME_CONFIG.RATION_HUNGER_GAIN,
          0,
          GAME_CONFIG.MAX_HUNGER
        );
        bot.lastAction = "ATE POCKET RATION";
        await ctx.db.patch(bot._id, {
          pocketRations: bot.pocketRations,
          hunger: bot.hunger,
          lastAction: bot.lastAction,
        });
      }

      // 3. Use PILLS (panic / low HP / lingering poison cure)
      if (
        bot.item === "PILLS" &&
        bot.itemChargesLeft > 0 &&
        (bot.panic >= 50 || bot.hp <= 55 || bot.poisonedLingering)
      ) {
        bot.itemChargesLeft -= 1;
        bot.panic = clamp(
          bot.panic - GAME_CONFIG.PILLS_PANIC_RELIEF,
          0,
          GAME_CONFIG.MAX_PANIC
        );
        bot.hp = clamp(
          bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
          0,
          GAME_CONFIG.MAX_TEMP_HP
        );
        const cured = Boolean(bot.poisonedPending || bot.poisonedLingering);
        bot.poisonedPending = false;
        bot.poisonedLingering = false;
        bot.lastAction = cured ? "TOOK PILLS (CURED)" : "TOOK PILLS";
        await ctx.db.patch(bot._id, {
          itemChargesLeft: bot.itemChargesLeft,
          panic: bot.panic,
          hp: bot.hp,
          poisonedPending: false,
          poisonedLingering: false,
          lastAction: bot.lastAction,
        });
      }

      // 4. Free PASS RATION DOWN (especially generous/KEEPER bots)
      if (
        bot.pocketRations > 0 &&
        bot.hunger >= 70 &&
        bot.floor < room.totalFloors &&
        now >= bot.restrainedUntil &&
        Math.random() < (bot.role === "KEEPER" ? 0.65 : 0.35)
      ) {
        const belowExists = players.some(
          (p) => p.alive && p.floor === bot.floor + 1
        );
        if (belowExists) {
          const recipient = await executePassRationDownCore(
            ctx,
            room,
            bot,
            players,
            now
          );
          bot.pocketRations -= 1;
          recipient.pocketRations += 1;
        }
      }

      // 5. WINCH CABLE (LOCK / SNAG / RAID)
      if (bot.item === "WINCH_CABLE" && bot.itemChargesLeft > 0) {
        if (bot.floor === 1 && hoistLockedFloor !== 1 && Math.random() < 0.55) {
          bot.itemChargesLeft -= 1;
          hoistLockedFloor = 1;
          bot.lastAction = "HOIST-LOCKED LVL 01";
          await ctx.db.patch(bot._id, {
            itemChargesLeft: bot.itemChargesLeft,
            lastAction: bot.lastAction,
          });
          await ctx.db.patch(room._id, { hoistLockedFloor: 1 });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "SYSTEM",
            text: "HOIST LOCK ENGAGED // LVL 01 CABLE SHAFT SEALED FOR THIS CYCLE.",
            floor: 1,
            createdAt: now + 1,
          });
        } else if (bot.floor > 1 && hoistLockedFloor !== bot.floor - 1) {
          const above = players.filter(
            (p) => p.alive && p.floor === bot.floor - 1
          );
          const carriers = above.filter((p) => p.pocketRations > 0);
          if (carriers.length > 0 && Math.random() < 0.55) {
            const victim = pick(carriers);
            bot.itemChargesLeft -= 1;
            bot.pocketRations += 1;
            bot.lastAction = `SNAGGED ${formatFloorCode(victim.floor)}`;
            victim.pocketRations -= 1;
            victim.panic = clamp(
              victim.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            victim.attackedByIdsToday = appendUniqueId(
              victim.attackedByIdsToday,
              bot._id
            );
            victim.lastAction = "SNAGGED BY WINCH";
            await ctx.db.patch(bot._id, {
              itemChargesLeft: bot.itemChargesLeft,
              pocketRations: bot.pocketRations,
              lastAction: bot.lastAction,
            });
            await ctx.db.patch(victim._id, {
              pocketRations: victim.pocketRations,
              panic: victim.panic,
              attackedByIdsToday: victim.attackedByIdsToday,
              lastAction: victim.lastAction,
            });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `WINCH SNAG // ${formatFloorCode(bot.floor)} HOOKED 1 POCKET RATION FROM ${formatFloorCode(victim.floor)}.`,
              floor: victim.floor,
              createdAt: now + 1,
            });
          } else if (
            above.length > 0 &&
            (bot.floor >= room.totalFloors || bot.hunger < 45) &&
            Math.random() < 0.45
          ) {
            const target = pick(above);
            const oldFloor = bot.floor;
            const oldSlot = bot.slotIndex;
            const newFloor = target.floor;
            const newSlot = target.slotIndex;

            bot.itemChargesLeft -= 1;
            bot.floor = newFloor;
            bot.slotIndex = newSlot;
            bot.lastAction = `WINCH RAIDED ${formatFloorCode(newFloor)}`;

            target.floor = oldFloor;
            target.slotIndex = oldSlot;
            target.panic = clamp(
              target.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            target.attackedByIdsToday = appendUniqueId(
              target.attackedByIdsToday,
              bot._id
            );
            target.lastAction = `DRAGGED TO ${formatFloorCode(oldFloor)}`;

            await ctx.db.patch(bot._id, {
              itemChargesLeft: bot.itemChargesLeft,
              floor: bot.floor,
              slotIndex: bot.slotIndex,
              lastAction: bot.lastAction,
            });
            await ctx.db.patch(target._id, {
              floor: target.floor,
              slotIndex: target.slotIndex,
              panic: target.panic,
              attackedByIdsToday: target.attackedByIdsToday,
              lastAction: target.lastAction,
            });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `WINCH RAID // ${bot.nickname} ASCENDED TO ${formatFloorCode(newFloor)} — SWAPPED WITH ${target.nickname}.`,
              floor: newFloor,
              createdAt: now + 1,
            });
          }
        }
      }

      // 6. CROWBAR STRIKE or unarmed BRAWL (self-defense or desperate)
      const cellmate = players.find(
        (p) => p._id !== bot._id && p.alive && p.floor === bot.floor
      );
      if (cellmate && now >= bot.restrainedUntil) {
        const underAttack = (bot.attackedByIdsToday ?? []).includes(cellmate._id);
        const wantsViolence =
          underAttack ||
          (bot.role !== "KEEPER" &&
            (bot.panic >= 60 ||
              bot.hunger < 30 ||
              (cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD && bot.hunger < 50)));

        if (
          bot.item === "CROWBAR" &&
          bot.itemChargesLeft > 0 &&
          wantsViolence &&
          Math.random() < (underAttack ? 0.65 : 0.24)
        ) {
          const selfDef = isSelfDefenseAction(bot, cellmate);
          const newHp = clamp(
            cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          const attkPanic = clamp(
            bot.panic + GAME_CONFIG.CROWBAR_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          const st = getStats(bot);
          bot.itemChargesLeft = 0;
          bot.panic = attkPanic;
          bot.bloodStained = true;
          bot.codeBroken = Boolean(bot.codeBroken) || !selfDef;
          bot.stats = {
            ...st,
            damageDealt: st.damageDealt + GAME_CONFIG.CROWBAR_DAMAGE,
          };
          bot.lastAction = "CROWBAR STRIKE";
          bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);

          await ctx.db.patch(room._id, { bloodyFloors });
          const melee = computeMeleeSpot(cellmate);
          bot.posX = melee.x;
          bot.posY = melee.y;
          bot.facing = melee.facing;
          await ctx.db.patch(bot._id, {
            itemChargesLeft: 0,
            panic: attkPanic,
            bloodStained: true,
            codeBroken: bot.codeBroken,
            stats: bot.stats,
            lastAction: bot.lastAction,
            posX: melee.x,
            posY: melee.y,
            facing: melee.facing,
            pose: "STRIKE",
            poseUntil: now + 900,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `METALLIC IMPACT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
            floor: bot.floor,
            createdAt: now + 2,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "SYSTEM",
            text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(bot.floor)}).`,
            floor: bot.floor,
            visibleOnlyTo: bot._id,
            createdAt: now + 2,
          });

          if (newHp <= 0) {
            await handleKillAndLoot(
              ctx,
              { ...room, manifest, bloodyFloors },
              bot,
              cellmate,
              `BLUNT TRAUMA (CROWBAR — ${bot.nickname})`,
              now + 2
            );
            cellmate.alive = false;
            cellmate.hp = 0;
            manifest = markVictimManifestGhost(manifest, cellmate);
            room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
            matchEnded = await maybeFinalizeOnAliveCount(ctx, room, now + 3);
            if (matchEnded) return null;
          } else {
            cellmate.hp = newHp;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.attackedByIdsToday = appendUniqueId(
              cellmate.attackedByIdsToday,
              bot._id
            );
            cellmate.lastAction = `STRUCK (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
            await ctx.db.patch(cellmate._id, {
              hp: cellmate.hp,
              panic: cellmate.panic,
              attackedByIdsToday: cellmate.attackedByIdsToday,
              lastAction: cellmate.lastAction,
            });
          }
        } else if (
          !bot.brawlUsedThisLockdown &&
          wantsViolence &&
          bot.hp > 25 &&
          Math.random() < (underAttack ? 0.5 : 0.2)
        ) {
          const selfDef = isSelfDefenseAction(bot, cellmate);
          const recoil =
            now < cellmate.restrainedUntil ||
            cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
              ? 0
              : GAME_CONFIG.BRAWL_RECOIL_HP;
          const vicHp = clamp(
            cellmate.hp - GAME_CONFIG.BRAWL_LOCKDOWN_DMG,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          const attkHp = clamp(bot.hp - recoil, 0, GAME_CONFIG.MAX_TEMP_HP);
          const st = getStats(bot);
          const melee = computeMeleeSpot(cellmate);

          bot.brawlUsedThisLockdown = true;
          bot.hp = attkHp;
          bot.panic = clamp(
            bot.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
            0,
            GAME_CONFIG.MAX_PANIC
          );
          bot.bloodStained = true;
          bot.codeBroken = Boolean(bot.codeBroken) || !selfDef;
          bot.stats = {
            ...st,
            damageDealt: st.damageDealt + GAME_CONFIG.BRAWL_LOCKDOWN_DMG,
          };
          bot.lastAction = `BRAWLED ${cellmate.nickname}`;
          bot.posX = melee.x;
          bot.posY = melee.y;
          bot.facing = melee.facing;
          bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);

          await ctx.db.patch(room._id, { bloodyFloors });
          await ctx.db.patch(bot._id, {
            brawlUsedThisLockdown: true,
            hp: bot.hp,
            panic: bot.panic,
            bloodStained: true,
            codeBroken: bot.codeBroken,
            stats: bot.stats,
            lastAction: bot.lastAction,
            posX: melee.x,
            posY: melee.y,
            facing: melee.facing,
            pose: "STRIKE",
            poseUntil: now + 900,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "VIOLENCE",
            text: `STRUGGLE ON ${formatFloorCode(bot.floor)} — ${bot.nickname} BRAWLED ${cellmate.nickname} (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP${recoil > 0 ? `, -${recoil} RECOIL` : ""}).`,
            floor: bot.floor,
            createdAt: now + 2,
          });
          await logEvent(ctx, {
            roomId: room._id,
            day: room.day,
            type: "SYSTEM",
            text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(bot.floor)}).`,
            floor: bot.floor,
            visibleOnlyTo: bot._id,
            createdAt: now + 2,
          });

          if (vicHp <= 0) {
            await handleKillAndLoot(
              ctx,
              { ...room, manifest, bloodyFloors },
              bot,
              cellmate,
              `BRAWL TRAUMA (${bot.nickname})`,
              now + 2
            );
            cellmate.alive = false;
            cellmate.hp = 0;
            manifest = markVictimManifestGhost(manifest, cellmate);
            room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
          } else {
            cellmate.hp = vicHp;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.BRAWL_VICTIM_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.attackedByIdsToday = appendUniqueId(
              cellmate.attackedByIdsToday,
              bot._id
            );
            cellmate.lastAction = `BRAWLED (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP)`;
            await ctx.db.patch(cellmate._id, {
              hp: cellmate.hp,
              panic: cellmate.panic,
              attackedByIdsToday: cellmate.attackedByIdsToday,
              lastAction: cellmate.lastAction,
            });
          }

          if (attkHp <= 0) {
            bot.alive = false;
            manifest = markVictimManifestGhost(manifest, bot);
            room.tableDishes = markVictimDishesGhost(room.tableDishes, bot);
            await ctx.db.patch(bot._id, {
              hp: 0,
              alive: false,
              pendingThermal: false,
              lockdownReady: false,
              lastAction: "COLLAPSED",
              deathReason: "BRAWL COUNTER-INJURY",
            });
            await ctx.db.patch(room._id, { manifest, tableDishes: room.tableDishes });
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "DEATH",
              text: `FLATLINE DETECTED — ${formatFloorCode(bot.floor)} // ${bot.nickname} COLLAPSED IN BRAWL.`,
              floor: bot.floor,
              createdAt: now + 2,
            });
          }

          matchEnded = await maybeFinalizeOnAliveCount(ctx, room, now + 3);
          if (matchEnded) return null;
        }
      }

      // Mark bot visually ready once done acting in LOCKDOWN
      if (bot.alive && !bot.pendingThermal && !bot.lockdownReady) {
        bot.lockdownReady = true;
        await ctx.db.patch(bot._id, { lockdownReady: true });
      }
    }

    if (Math.random() < 0.6) {
      await postBotIntercom(ctx, room, players, now + 3);
    }

    const freshRoom = await ctx.db.get(room._id);
    if (freshRoom && freshRoom.phase === "LOCKDOWN") {
      await reconcileLockdownReadySkip(ctx, freshRoom, now + 4);
    }

    return null;
  },
});
