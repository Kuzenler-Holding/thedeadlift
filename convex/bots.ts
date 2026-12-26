import {
  internalMutationGeneric,
  type DataModelFromSchemaDefinition,
  type DocumentByName,
  type GenericMutationCtx,
  type MutationBuilder,
} from "convex/server";
import { v } from "convex/values";
import type schema from "./schema";
import {
  CELL_WORLD,
  clampToCellWalkable,
  formatFloorCode,
  GAME_CONFIG,
  getTablePerimeterSpot,
} from "../src/config/game";

type DataModel = DataModelFromSchemaDefinition<typeof schema>;
type MutationCtx = GenericMutationCtx<DataModel>;
type RoomDoc = DocumentByName<DataModel, "rooms">;
type PlayerDoc = DocumentByName<DataModel, "players">;

const internalMutation = internalMutationGeneric as MutationBuilder<
  DataModel,
  "internal"
>;

const CHATTER_ABOVE = [
  "STOP HOARDING UP THERE. LEAVE SOMETHING ON THE SLAB.",
  "WE HEARD THE WEIGHT ALARM. YOU'RE BLEEDING US DRY.",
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
  "SPLIT IT CLEAN WHEN THE SLAB LOCKS. NO WEIGHT ALARM.",
  "WATCH THE CAMERA TALLY. SOMEONE'S PEEPING THIS LEVEL.",
  "DON'T GET GREEDY. MY LUNGS CAN'T TAKE ANOTHER OXYGEN DROP.",
  "KEEP YOUR DISTANCE UNTIL LOCKDOWN CLEARS.",
  "IF THAT CONTRABAND TRAY REACHES THE BOTTOM AGAIN, WE ALL LOSE.",
  "HEAR THE HYDRAULICS? SLAB IS DROPPING FAST.",
] as const;

const CHATTER_LOCKDOWN = [
  "VENTILATION JUST HUMMED. BLACKOUT IN SECONDS.",
  "WHOEVER SET OFF THAT WEIGHT SENSOR BETTER PRAY FOR A GOOD RESHUFFLE.",
  "STOMACH'S EMPTY. NEXT FLOOR BETTER BE TOP HALF.",
  "CHECK YOUR POCKETS. GAS DOESN'T CARE WHO ATE YESTERDAY.",
  "SOMEBODY'S RIGGING A WINCH CABLE IN THE SHAFT.",
] as const;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function checkLastAlive(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  now: number
): Promise<boolean> {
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

  await ctx.db.insert("events", {
    roomId: room._id,
    day: room.day,
    type: "SYSTEM",
    text: `MATCH CONCLUDED // ${summary}`,
    createdAt: now + 5,
  });
  return true;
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

const HUMAN_FLOOR_BOT_GRACE_MS = 2200;

function pickBotMeleeSpot(target: PlayerDoc): {
  x: number;
  y: number;
  facing: "LEFT" | "RIGHT";
} {
  const tx = target.posX ?? CELL_WORLD.SPAWN_SLOTS[0].x;
  const ty = target.posY ?? CELL_WORLD.SPAWN_SLOTS[0].y;
  const side = tx >= 0 ? -34 : 34;
  const clamped = clampToCellWalkable(tx + side, ty);
  return { x: clamped.x, y: clamped.y, facing: side < 0 ? "RIGHT" : "LEFT" };
}

function consumeBotTableDish(
  room: RoomDoc,
  bot: PlayerDoc
): {
  tableDishes: RoomDoc["tableDishes"];
  dish: NonNullable<RoomDoc["tableDishes"]>[number] | null;
} {
  const dishes = room.tableDishes;
  if (!dishes || dishes.length === 0) {
    return { tableDishes: dishes, dish: null };
  }
  const available = dishes
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => !d.eaten);
  if (available.length === 0) {
    return { tableDishes: dishes, dish: null };
  }
  const chosen = pick(available);
  const nextDishes = dishes.map((d, idx) =>
    idx === chosen.idx
      ? {
          ...d,
          eaten: true,
          eatenBy: bot.nickname,
          eatenFloor: bot.floor,
          poisoned: false,
        }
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
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.roomId);
    if (!room || room.phaseToken !== args.expectedToken) {
      return null;
    }
    if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
      return null;
    }

    const now = Date.now();
    const isFollowUp = args.isFollowUp ?? false;
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .collect();

    let rationsRemaining = room.rationsRemaining;
    let poisonedNextRation = room.poisonedNextRation;
    let poisonedByPlayerId = room.poisonedByPlayerId;
    let contrabandIntact = room.contrabandIntact;
    let matchEnded = false;

    if (room.phase === "DROP") {
      const watcherBots = players.filter(
        (p) =>
          p.isBot &&
          p.alive &&
          p.floor !== room.slabFloor &&
          p.cctvChargesLeft > 0 &&
          !p.cctvUsedThisDrop
      );
      if (watcherBots.length > 0 && Math.random() < 0.25) {
        const watcher = pick(watcherBots);
        watcher.cctvChargesLeft -= 1;
        watcher.cctvUsedThisDrop = true;
        await ctx.db.patch(watcher._id, {
          cctvChargesLeft: watcher.cctvChargesLeft,
          cctvUsedThisDrop: true,
        });
        await ctx.db.insert("cctvPeeks", {
          roomId: room._id,
          viewerId: watcher._id,
          targetFloor: room.slabFloor,
          expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
        });
      }

      const hasLiveHumanOnSlabFloor = players.some(
        (p) => !p.isBot && p.alive && p.floor === room.slabFloor
      );
      const floorElapsedMs =
        now - (room.phaseEndsAt - GAME_CONFIG.DROP_FLOOR_MS);
      const allowBotSlabActions =
        !hasLiveHumanOnSlabFloor || floorElapsedMs >= HUMAN_FLOOR_BOT_GRACE_MS;

      const floorBots = allowBotSlabActions
        ? players.filter(
            (p) =>
              p.isBot &&
              p.alive &&
              p.floor === room.slabFloor &&
              now >= p.restrainedUntil &&
              now >= p.intimidatedUntil &&
              (!isFollowUp ||
                (p.intimidatedUntil > 0 && p.lastAction === "INTIMIDATED"))
          )
        : [];

      for (const bot of floorBots) {
        if (matchEnded || !bot.alive) break;
        if (now < bot.restrainedUntil || now < bot.intimidatedUntil) continue;

        const cellmate = players.find(
          (p) => p._id !== bot._id && p.alive && p.floor === bot.floor
        );

        // 1. Tactical item usage during DROP
        if (bot.itemChargesLeft > 0) {
          if (bot.item === "PILLS" && (bot.panic >= 60 || bot.hp <= 55)) {
            bot.itemChargesLeft = 0;
            bot.panic = 0;
            bot.hp = clamp(
              bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
              0,
              GAME_CONFIG.MAX_TEMP_HP
            );
            bot.lastAction = "TOOK PILLS";
            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
              panic: 0,
              hp: bot.hp,
              lastAction: bot.lastAction,
            });
          } else if (
            bot.item === "ZIP_TIES" &&
            cellmate &&
            rationsRemaining <= 1 &&
            bot.hunger < 65 &&
            Math.random() < 0.6
          ) {
            const until = Math.max(
              room.phaseEndsAt,
              now + GAME_CONFIG.DROP_FLOOR_MS
            );
            bot.itemChargesLeft = 0;
            bot.lastAction = "ZIP-TIED CELLMATE";
            cellmate.restrainedUntil = until;
            cellmate.panic = clamp(
              cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.lastAction = "RESTRAINED";

            const melee = pickBotMeleeSpot(cellmate);
            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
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
              lastAction: cellmate.lastAction,
              pose: "RESTRAINED",
              poseUntil: until,
            });
            await ctx.db.insert("events", {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `${bot.nickname} RESTRAINED ${cellmate.nickname} WITH ZIP-TIES ON ${formatFloorCode(bot.floor)}.`,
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
            bot.lastAction = "INTIMIDATED CELLMATE";
            cellmate.intimidatedUntil = now + GAME_CONFIG.CROWBAR_INTIMIDATE_MS;
            cellmate.panic = clamp(
              cellmate.panic + 15,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            cellmate.lastAction = "INTIMIDATED";

            const melee = pickBotMeleeSpot(cellmate);
            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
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
            await ctx.db.insert("events", {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `${bot.nickname} INTIMIDATED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(bot.floor)} (4S).`,
              floor: bot.floor,
              createdAt: now,
            });
          } else if (
            bot.item === "TAINTED_CAN" &&
            rationsRemaining >= 2 &&
            room.slabFloor < room.totalFloors &&
            !poisonedNextRation &&
            Math.random() < 0.45
          ) {
            bot.itemChargesLeft = 0;
            bot.lastAction = "LACED THE SLAB";
            const dishes = room.tableDishes;
            if (dishes && dishes.some((d) => !d.eaten)) {
              const targetIdx = dishes.findIndex((d) => !d.eaten);
              room.tableDishes = dishes.map((d, idx) =>
                idx === targetIdx ? { ...d, poisoned: true } : d
              );
              await ctx.db.patch(room._id, {
                tableDishes: room.tableDishes,
                poisonedByPlayerId: bot._id,
              });
            } else {
              poisonedNextRation = true;
              poisonedByPlayerId = bot._id;
              await ctx.db.patch(room._id, {
                poisonedNextRation: true,
                poisonedByPlayerId: bot._id,
              });
            }
            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
              lastAction: bot.lastAction,
              pose: "EAT",
              poseUntil: now + 800,
            });
          }
        }

        // 2. Ration consumption / hoarding decision
        const wantsRation =
          bot.hunger < 75 || (bot.hunger < 90 && Math.random() < 0.35);
        if (rationsRemaining > 0 && wantsRation) {
          const { tableDishes: nextDishes, dish } = consumeBotTableDish(room, bot);
          const dishPoisoned = dish?.poisoned ?? false;
          const poisoned = dishPoisoned || poisonedNextRation;
          rationsRemaining -= 1;
          if (!dishPoisoned && poisonedNextRation) {
            poisonedNextRation = false;
            poisonedByPlayerId = undefined;
          }
          if (poisoned) {
            bot.poisonedPending = true;
          }
          bot.hunger = clamp(
            bot.hunger + (dish?.hungerGain ?? GAME_CONFIG.RATION_HUNGER_GAIN),
            0,
            GAME_CONFIG.MAX_HUNGER
          );
          if (dish && dish.hpGain > 0) {
            bot.hp = clamp(
              bot.hp + dish.hpGain,
              0,
              Math.max(GAME_CONFIG.MAX_HP, bot.hp)
            );
          }
          if (dish && dish.panicDelta !== 0) {
            bot.panic = clamp(
              bot.panic + dish.panicDelta,
              0,
              GAME_CONFIG.MAX_PANIC
            );
          }
          bot.lastAction = dish ? `ATE ${dish.label}` : "ATE RATION";
          const spot = dish
            ? getTablePerimeterSpot(dish.normX, dish.normY)
            : null;
          if (spot) {
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;
          }

          await ctx.db.patch(room._id, {
            rationsRemaining,
            tableDishes: nextDishes,
            poisonedNextRation,
            poisonedByPlayerId,
          });
          await ctx.db.patch(bot._id, {
            hunger: bot.hunger,
            hp: bot.hp,
            panic: bot.panic,
            poisonedPending: bot.poisonedPending,
            lastAction: bot.lastAction,
            posX: bot.posX,
            posY: bot.posY,
            facing: bot.facing,
            pose: "EAT",
            poseUntil: now + 1400,
          });
        } else if (
          rationsRemaining > 1 &&
          bot.pocketRations === 0 &&
          bot.hp > 25 &&
          Math.random() < 0.16
        ) {
          // Hoard extra -> Weight-Sensor Alarm!
          const { tableDishes: nextDishes, dish } = consumeBotTableDish(room, bot);
          const dishPoisoned = dish?.poisoned ?? false;
          const poisoned = dishPoisoned || poisonedNextRation;
          rationsRemaining -= 1;
          if (!dishPoisoned && poisonedNextRation) {
            poisonedNextRation = false;
            poisonedByPlayerId = undefined;
          }
          if (poisoned) {
            bot.poisonedPending = true;
          }
          bot.pocketRations += 1;
          bot.lastAction = dish ? `POCKETED ${dish.label}` : "HOARDED RATION";
          const spot = dish
            ? getTablePerimeterSpot(dish.normX, dish.normY)
            : null;
          if (spot) {
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;
          }

          await ctx.db.patch(room._id, {
            rationsRemaining,
            tableDishes: nextDishes,
            poisonedNextRation,
            poisonedByPlayerId,
            weightAlarmFloor: bot.floor,
            weightAlarmAt: now,
          });
          await ctx.db.patch(bot._id, {
            pocketRations: bot.pocketRations,
            poisonedPending: bot.poisonedPending,
            lastAction: bot.lastAction,
            posX: bot.posX,
            posY: bot.posY,
            facing: bot.facing,
            pose: "EAT",
            poseUntil: now + 1100,
          });

          for (const p of players) {
            if (!p.alive) continue;
            if (p.floor === bot.floor) {
              p.hp = clamp(
                p.hp - GAME_CONFIG.HOARD_OXYGEN_DAMAGE,
                0,
                GAME_CONFIG.MAX_TEMP_HP
              );
            }
            p.panic = clamp(
              p.panic + GAME_CONFIG.PANIC_ALARM_GAIN,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (p.hp <= 0) {
              p.alive = false;
              p.lastAction = "SUFFOCATED";
              p.deathReason = "OXYGEN DROP (WEIGHT-SENSOR ALARM)";
              await ctx.db.patch(p._id, {
                hp: 0,
                panic: p.panic,
                alive: false,
                lastAction: p.lastAction,
                deathReason: p.deathReason,
              });
              await ctx.db.insert("events", {
                roomId: room._id,
                day: room.day,
                type: "DEATH",
                text: `${p.nickname} COLLAPSED ON ${formatFloorCode(p.floor)} — OXYGEN DROP.`,
                floor: p.floor,
                createdAt: now + 1,
              });
            } else {
              await ctx.db.patch(p._id, { hp: p.hp, panic: p.panic });
            }
          }

          await ctx.db.insert("events", {
            roomId: room._id,
            day: room.day,
            type: "ALARM",
            text: `WEIGHT-SENSOR ALARM ON ${formatFloorCode(bot.floor)} // OXYGEN DROP (-${GAME_CONFIG.HOARD_OXYGEN_DAMAGE} HP ON LEVEL, +${GAME_CONFIG.PANIC_ALARM_GAIN} PANIC PIT-WIDE).`,
            floor: bot.floor,
            createdAt: now,
          });

          matchEnded = await checkLastAlive(ctx, room, players, now);
          if (matchEnded) return null;
        }

        // 3. Contraband Tray decision (non-Smugglers only!)
        const contrabandBreachChance =
          bot.hp < 70 || bot.hunger < 40 ? 0.4 : 0.2;
        if (
          contrabandIntact &&
          bot.alive &&
          bot.role !== "SMUGGLER" &&
          Math.random() < contrabandBreachChance
        ) {
          contrabandIntact = false;
          const healedHp =
            bot.hp < GAME_CONFIG.MAX_HP
              ? Math.min(
                  GAME_CONFIG.MAX_HP,
                  bot.hp + GAME_CONFIG.CONTRA_BREACH_HP
                )
              : bot.hp;
          bot.hp = healedHp;
          bot.pocketRations += 1;
          bot.lastAction = "BREACHED CONTRABAND";

          await ctx.db.patch(room._id, {
            contrabandIntact: false,
            contrabandBreachedFloor: bot.floor,
            contrabandBreachedBy: bot.nickname,
          });
          const clocheSpot = getTablePerimeterSpot(0, 0.25);
          await ctx.db.patch(bot._id, {
            hp: bot.hp,
            pocketRations: bot.pocketRations,
            lastAction: bot.lastAction,
            posX: clocheSpot.x,
            posY: clocheSpot.y,
            facing: clocheSpot.facing,
            pose: "EAT",
            poseUntil: now + 1100,
          });
          await ctx.db.insert("events", {
            roomId: room._id,
            day: room.day,
            type: "BREACH",
            text: `CONTRABAND TRAY BREACHED ON ${formatFloorCode(bot.floor)} BY ${bot.nickname} (+${GAME_CONFIG.CONTRA_BREACH_HP} HP, +1 POCKET RATION).`,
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
    for (const bot of aliveBots) {
      if (matchEnded || !bot.alive) break;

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

      if (
        bot.item === "PILLS" &&
        bot.itemChargesLeft > 0 &&
        (bot.panic >= 60 || bot.hp <= 55)
      ) {
        bot.itemChargesLeft = 0;
        bot.panic = 0;
        bot.hp = clamp(
          bot.hp + GAME_CONFIG.PILLS_HP_GAIN,
          0,
          GAME_CONFIG.MAX_TEMP_HP
        );
        bot.lastAction = "TOOK PILLS";
        await ctx.db.patch(bot._id, {
          itemChargesLeft: 0,
          panic: 0,
          hp: bot.hp,
          lastAction: bot.lastAction,
        });
      }

      if (bot.item === "WINCH_CABLE" && bot.itemChargesLeft > 0) {
        if (
          bot.floor > 1 &&
          (bot.floor >= room.totalFloors || bot.hunger < 45) &&
          Math.random() < 0.5
        ) {
          const above = players.filter(
            (p) => p.alive && p.floor === bot.floor - 1
          );
          if (above.length > 0) {
            const target = pick(above);
            const oldFloor = bot.floor;
            const oldSlot = bot.slotIndex;
            const newFloor = target.floor;
            const newSlot = target.slotIndex;

            bot.itemChargesLeft = 0;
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
            target.lastAction = `DRAGGED TO ${formatFloorCode(oldFloor)}`;

            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
              floor: bot.floor,
              slotIndex: bot.slotIndex,
              lastAction: bot.lastAction,
            });
            await ctx.db.patch(target._id, {
              floor: target.floor,
              slotIndex: target.slotIndex,
              panic: target.panic,
              lastAction: target.lastAction,
            });
            await ctx.db.insert("events", {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `WINCH RAID // ${bot.nickname} ASCENDED TO ${formatFloorCode(newFloor)} — SWAPPED WITH ${target.nickname}.`,
              floor: newFloor,
              createdAt: now + 1,
            });
          }
        } else if (
          bot.floor < room.totalFloors &&
          bot.pocketRations > 0 &&
          bot.hunger >= 75 &&
          Math.random() < 0.35
        ) {
          const below = players
            .filter((p) => p.alive && p.floor === bot.floor + 1)
            .sort((a, b) => a.hunger - b.hunger);
          if (below.length > 0) {
            const recipient = below[0];
            bot.itemChargesLeft = 0;
            bot.pocketRations -= 1;
            bot.lastAction = "WINCH DROPPED RATION";
            recipient.pocketRations += 1;

            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
              pocketRations: bot.pocketRations,
              lastAction: bot.lastAction,
            });
            await ctx.db.patch(recipient._id, {
              pocketRations: recipient.pocketRations,
            });
            await ctx.db.insert("events", {
              roomId: room._id,
              day: room.day,
              type: "SYSTEM",
              text: `WINCH DROP // ${bot.nickname} LOWERED 1 POCKET RATION TO ${formatFloorCode(recipient.floor)}.`,
              floor: recipient.floor,
              createdAt: now + 1,
            });
          }
        }
      }

      if (
        bot.item === "CROWBAR" &&
        bot.itemChargesLeft > 0 &&
        (bot.panic >= 55 || bot.hunger < 30) &&
        Math.random() < 0.22
      ) {
        const cellmate = players.find(
          (p) => p._id !== bot._id && p.alive && p.floor === bot.floor
        );
        if (cellmate) {
          bot.itemChargesLeft = 0;
          bot.lastAction = "CROWBAR STRIKE";
          cellmate.hp = clamp(
            cellmate.hp - GAME_CONFIG.CROWBAR_DAMAGE,
            0,
            GAME_CONFIG.MAX_TEMP_HP
          );
          cellmate.panic = clamp(
            cellmate.panic + GAME_CONFIG.PANIC_ATTACK_GAIN,
            0,
            GAME_CONFIG.MAX_PANIC
          );

          const melee = pickBotMeleeSpot(cellmate);
          await ctx.db.patch(bot._id, {
            itemChargesLeft: 0,
            lastAction: bot.lastAction,
            posX: melee.x,
            posY: melee.y,
            facing: melee.facing,
            pose: "STRIKE",
            poseUntil: now + 900,
          });

          if (cellmate.hp <= 0) {
            cellmate.alive = false;
            cellmate.lastAction = "KILLED";
            cellmate.deathReason = `BLUNT TRAUMA (CROWBAR — ${bot.nickname})`;
            await ctx.db.patch(cellmate._id, {
              hp: 0,
              panic: cellmate.panic,
              alive: false,
              lastAction: cellmate.lastAction,
              deathReason: cellmate.deathReason,
            });
            await ctx.db.insert("events", {
              roomId: room._id,
              day: room.day,
              type: "DEATH",
              text: `${bot.nickname} KILLED ${cellmate.nickname} WITH A CROWBAR ON ${formatFloorCode(bot.floor)}.`,
              floor: bot.floor,
              createdAt: now + 2,
            });
            matchEnded = await checkLastAlive(ctx, room, players, now + 2);
            if (matchEnded) return null;
          } else {
            cellmate.lastAction = "STRUCK (-35 HP)";
            await ctx.db.patch(cellmate._id, {
              hp: cellmate.hp,
              panic: cellmate.panic,
              lastAction: cellmate.lastAction,
            });
            await ctx.db.insert("events", {
              roomId: room._id,
              day: room.day,
              type: "VIOLENCE",
              text: `METALLIC IMPACT ON ${formatFloorCode(bot.floor)} — ${bot.nickname} STRUCK ${cellmate.nickname} (-${GAME_CONFIG.CROWBAR_DAMAGE} HP).`,
              floor: bot.floor,
              createdAt: now + 2,
            });
          }
        }
      }
    }

    if (Math.random() < 0.6) {
      await postBotIntercom(ctx, room, players, now + 3);
    }

    return null;
  },
});
