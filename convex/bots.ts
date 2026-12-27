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
  type PactKind,
  type QuickPingText,
} from "../src/config/game";
import { witnessedThieves } from "../src/lib/rules";
import {
  addBloodyFloor,
  applyDishTheftSideEffects,
  calcDrinkPotencyPct,
  clamp,
  computeMeleeSpot,
  computeShoveKnockback,
  consumeManifestPlate,
  evaluateAttackGate,
  executeAccuseCore,
  executeFrameDishesCore,
  executeIssueWarrantCore,
  executePassRationDownCore,
  executeProposePactCore,
  executeQuickPingCore,
  executeRespondPactCore,
  executeRestAtBunkCore,
  flagThievesCaughtOnCctv,
  getPlateLabel,
  getStats,
  getThermalMode,
  handleKillAndLoot,
  isSmugglerModeActive,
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
  "KEEP YOUR HANDS OFF THE CENTER CARAFE.",
  "WE LEFT A RATION. DON'T WASTE IT.",
  "SAVE YOUR STRENGTH. GAS BLACKOUT HITS HARDER THAN HUNGER.",
  "STOP POUNDING THE PIPES. NOTHING LEFT TO SEND DOWN.",
] as const;

const CHATTER_CELL = [
  "SPLIT IT CLEAN. NO THERMAL ALARM.",
  "WATCH THE CAMERA TALLY. SOMEONE'S PEEPING THIS LEVEL.",
  "EAT YOUR OWN PLATE. DON'T BREAK THE CODE.",
  "KEEP YOUR DISTANCE UNTIL LOCKDOWN CLEARS.",
  "PROPOSE A PACT IF YOU WANT YOUR PLATE SAVED.",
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

function isDrinkDish(d: TableDishDoc): boolean {
  return d.itemCategory === "DRINK";
}

async function processBotPacts(
  ctx: MutationCtx,
  room: RoomDoc,
  players: PlayerDoc[],
  bots: PlayerDoc[],
  now: number,
  maxProposals = 2
): Promise<void> {
  // 1. Respond to any PENDING pacts targeting bots
  const pendingForBots = (room.activePacts ?? []).filter(
    (p) => p.day === room.day && p.status === "PENDING"
  );
  for (const pact of pendingForBots) {
    const targetBot = bots.find((b) => b._id === pact.toId && b.alive);
    if (!targetBot) continue;
    // A broken promise voids a RAVAGER's day, so they rarely give one
    const acceptChance = targetBot.alignment === "ORDER" ? 0.78 : 0.3;
    const accept = Math.random() < acceptChance;
    try {
      await executeRespondPactCore(ctx, room, targetBot, pact.id, accept, now);
    } catch {
      // Ignore stale/invalid pact errors
    }
  }

  // 2. Propose up to maxProposals new vertical pacts
  let proposed = 0;
  for (const bot of bots) {
    if (proposed >= maxProposals) break;
    if (!bot.alive || bot.floor <= 0 || now < bot.restrainedUntil) continue;
    if ((bot.energy ?? GAME_CONFIG.START_ENERGY) < 25) continue;
    if ((room.activePacts ?? []).some((p) => p.day === room.day && p.fromId === bot._id)) {
      continue;
    }
    if (Math.random() > 0.3) continue;

    const adj = players.filter(
      (p) =>
        p.alive &&
        p._id !== bot._id &&
        Math.abs(p.floor - bot.floor) === 1
    );
    if (adj.length === 0) continue;
    const target = pick(adj);
    const kind: PactKind =
      bot.floor > target.floor
        ? Math.random() < 0.65
          ? "SAVE_MY_PLATE"
          : "SEND_DRINK"
        : Math.random() < 0.65
        ? "HOLD_THIEF"
        : "SAVE_MY_PLATE";
    try {
      await executeProposePactCore(ctx, room, bot, target, kind, now + proposed);
      proposed += 1;
    } catch {
      // Ignore validation edge cases
    }
  }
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
  mode: "DRINK" | "OWN" | "RIVAL" | "FOOD_ANY"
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
  if (mode === "DRINK") {
    chosen = pool.find(({ d }) => isDrinkDish(d));
    if (!chosen) return { tableDishes: dishes, dish: null, index: -1 };
  } else {
    const foodPool = pool.filter(({ d }) => !isDrinkDish(d));
    if (foodPool.length === 0) {
      return { tableDishes: dishes, dish: null, index: -1 };
    }
    if (mode === "OWN") {
      chosen = foodPool.find(({ d }) => d.ownerId === bot._id);
      if (!chosen) return { tableDishes: dishes, dish: null, index: -1 };
    } else if (mode === "RIVAL") {
      const rivals = foodPool.filter(({ d }) => d.ownerId && d.ownerId !== bot._id);
      chosen = rivals.length > 0 ? pick(rivals) : undefined;
      if (!chosen) return { tableDishes: dishes, dish: null, index: -1 };
    } else {
      chosen =
        foodPool.find(({ d }) => !d.ownerId) ??
        foodPool.find(({ d }) => d.ownerId && d.ownerId !== bot._id) ??
        pick(foodPool);
    }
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
    ({ d }) => !isDrinkDish(d) && d.ownerId && d.ownerId !== bot._id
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

    // PRE_DROP: occasional contextual Quick Pings & vertical Pact proposals/responses
    if (room.phase === "PRE_DROP") {
      const aliveBots = players.filter((p) => p.isBot && p.alive && p.floor > 0);
      await processBotPacts(ctx, room, players, aliveBots, now, aliveBots.length);

      const tableDishes = room.tableDishes ?? [];
      const manifest = (room.manifest as ManifestEntry[] | undefined) ?? [];
      const anyMarked = players.some(
        (p) => p.alive && (p.repTier === "FLAGGED" || p.scar || p.bloodStained)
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
        } else if (
          isSmugglerModeActive(room, players.length) &&
          room.smugglerDeliveries >= 1 &&
          bot.subRole !== "SMUGGLER"
        ) {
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
      // Waiting-floor bots: respond/propose pacts & REST AT BUNK when energy < 55
      const waitingBots = players.filter(
        (p) => p.isBot && p.alive && p.floor > 0 && p.floor !== room.slabFloor
      );
      await processBotPacts(ctx, room, players, waitingBots, now, 0);

      for (const wb of waitingBots) {
        if (
          !wb.restedToday &&
          now >= wb.restrainedUntil &&
          (wb.energy ?? GAME_CONFIG.START_ENERGY) < 55 &&
          Math.random() < 0.7
        ) {
          try {
            await executeRestAtBunkCore(ctx, room, wb, now);
          } catch {
            // Skip if cap/constraint changed
          }
        }
      }

      // Bot CCTV peeks (WITNESS/KEEPER peeks eagerly; enforces energy cost & catches thieves)
      const watcherBots = waitingBots.filter((p) => {
        if (p.cctvUsedThisDrop) return false;
        const cost =
          (p.trust ?? GAME_CONFIG.START_TRUST) >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
            ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
            : GAME_CONFIG.ENERGY_COST_CCTV;
        if ((p.energy ?? GAME_CONFIG.START_ENERGY) < cost) return false;
        const isSolo =
          players.filter((q) => q.alive && q.floor === p.floor).length === 1;
        return isSolo || p.cctvChargesLeft > 0;
      });
      if (watcherBots.length > 0) {
        const witness = watcherBots.find(
          (p) => p.subRole === "WITNESS" || p.role === "KEEPER"
        );
        const watcher = witness && Math.random() < 0.65 ? witness : pick(watcherBots);
        const peekChance =
          watcher.subRole === "WITNESS" || watcher.role === "KEEPER" ? 0.65 : 0.25;
        if (Math.random() < peekChance) {
          const isSolo =
            players.filter((q) => q.alive && q.floor === watcher.floor).length === 1;
          const cost =
            (watcher.trust ?? GAME_CONFIG.START_TRUST) >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
              ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
              : GAME_CONFIG.ENERGY_COST_CCTV;
          const st = getStats(watcher);
          watcher.cctvChargesLeft = isSolo
            ? watcher.cctvChargesLeft
            : watcher.cctvChargesLeft - 1;
          watcher.cctvUsedThisDrop = true;
          watcher.energy = clamp(
            (watcher.energy ?? GAME_CONFIG.START_ENERGY) - cost,
            0,
            GAME_CONFIG.MAX_ENERGY
          );
          watcher.stats = { ...st, cctvScans: st.cctvScans + 1 };
          await ctx.db.patch(watcher._id, {
            cctvChargesLeft: watcher.cctvChargesLeft,
            cctvUsedThisDrop: true,
            energy: watcher.energy,
            stats: watcher.stats,
          });
          await ctx.db.insert("cctvPeeks", {
            roomId: room._id,
            viewerId: watcher._id,
            targetFloor: room.slabFloor,
            expiresAt: now + GAME_CONFIG.CCTV_DURATION_MS,
          });
          await flagThievesCaughtOnCctv(
            ctx,
            room,
            room.slabFloor,
            watcher._id,
            players,
            now
          );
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

      const smugglerActive = isSmugglerModeActive(room, players.length);

      for (const bot of floorBots) {
        if (matchEnded) break;
        if (!bot.alive) continue;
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

        // 0. ENFORCER Justice Warrant vs FLAGGED cellmate
        if (
          bot.subRole === "ENFORCER" &&
          !bot.warrantUsedToday &&
          cellmate &&
          cellmate.repTier === "FLAGGED"
        ) {
          try {
            matchEnded = await executeIssueWarrantCore(ctx, room, bot, players, now);
            if (matchEnded) return null;
            bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
            room.bloodyFloors = bloodyFloors;
            manifest = (room.manifest as ManifestEntry[] | undefined) ?? manifest;
            if (!cellmate.alive) {
              manifest = markVictimManifestGhost(manifest, cellmate);
              room.manifest = manifest;
              room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
            }
          } catch {
            // Skip if warrant invalid
          }
        }

        // 0b. SABOTEUR 1x/match Plate Frame (-25 ENR)
        if (
          bot.subRole === "SABOTEUR" &&
          !bot.frameUsed &&
          (bot.energy ?? GAME_CONFIG.START_ENERGY) >= GAME_CONFIG.ENERGY_COST_LACE &&
          Math.random() < 0.7
        ) {
          const uneatenFood = (room.tableDishes ?? []).filter(
            (d) => !d.eaten && !isDrinkDish(d)
          );
          if (uneatenFood.length >= 2) {
            const first = uneatenFood.find((d) => d.ownerId === bot._id) ?? uneatenFood[0];
            const second = uneatenFood.find((d) => d.id !== first.id);
            if (second) {
              try {
                await executeFrameDishesCore(ctx, room, bot, first.id, second.id, now);
                manifest = (room.manifest as ManifestEntry[] | undefined) ?? manifest;
              } catch {
                // Skip if framing failed
              }
            }
          }
        }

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
            bot.item === "TAINTED_CAN" &&
            rationsRemaining >= 2 &&
            room.slabFloor < room.totalFloors &&
            bot.alignment === "RAVAGERS" &&
            (bot.energy ?? GAME_CONFIG.START_ENERGY) >= GAME_CONFIG.ENERGY_COST_LACE &&
            Math.random() < 0.45
          ) {
            const laced = laceBotTableDish(room, bot);
            if (laced.dish) {
              bot.itemChargesLeft -= 1;
              bot.energy = clamp(
                (bot.energy ?? GAME_CONFIG.START_ENERGY) - GAME_CONFIG.ENERGY_COST_LACE,
                0,
                GAME_CONFIG.MAX_ENERGY
              );
              bot.lastAction = `LACED ${laced.dish.label}`;
              const spot = getTablePerimeterSpot(laced.dish.normX, laced.dish.normY);
              bot.posX = spot.x;
              bot.posY = spot.y;
              bot.facing = spot.facing;
              await ctx.db.patch(room._id, { tableDishes: laced.tableDishes });
              await ctx.db.patch(bot._id, {
                itemChargesLeft: bot.itemChargesLeft,
                energy: bot.energy,
                lastAction: bot.lastAction,
                posX: spot.x,
                posY: spot.y,
                facing: spot.facing,
                pose: "EAT",
                poseUntil: now + 800,
              });
            }
          }
        }

        // 1b. V3 Restrained SHOVE (strictly gated by evaluateAttackGate + energy)
        if (
          cellmate &&
          cellmate.alive &&
          !bot.shoveUsedThisDrop &&
          bot.hp > 35
        ) {
          const gate = evaluateAttackGate(
            room,
            bot,
            cellmate,
            GAME_CONFIG.ENERGY_COST_SHOVE
          );
          const hasEnergy =
            (bot.energy ?? GAME_CONFIG.START_ENERGY) >= gate.energyCost;
          const wantsShove =
            gate.allowed &&
            hasEnergy &&
            ((gate.reason === "PROVEN JUSTICE" && Math.random() < 0.45) ||
              (gate.reason === "GRUDGE TOKEN" && Math.random() < 0.5) ||
              (gate.reason === "STARVATION RAGE" &&
                bot.alignment === "RAVAGERS" &&
                rationsRemaining <= 2 &&
                Math.random() < 0.35) ||
              (gate.isAmbush && Math.random() < 0.25));

          if (wantsShove) {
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
            bot.energy = clamp(
              (bot.energy ?? GAME_CONFIG.START_ENERGY) - gate.energyCost,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
            bot.trust = clamp(
              (bot.trust ?? GAME_CONFIG.START_TRUST) - gate.trustPenalty,
              0,
              GAME_CONFIG.MAX_TRUST
            );
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.SHOVE_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (gate.isUnprovoked) {
              bot.unprovokedStrikes = (bot.unprovokedStrikes ?? 0) + 1;
              bot.codeBroken = true;
            }
            if (gate.isAmbush) {
              bot.hostileActs = (bot.hostileActs ?? 0) + 1;
              bot.crimeToday = true;
              bot.bloodStained = true;
              bot.repTier = "FLAGGED";
              bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
              room.bloodyFloors = bloodyFloors;
              await ctx.db.patch(room._id, {
                bloodyFloors,
              });
            }
            bot.stats = {
              ...st,
              damageDealt: st.damageDealt + GAME_CONFIG.SHOVE_DROP_DMG,
            };
            bot.lastAction = gate.isAmbush
              ? `AMBUSHED ${cellmate.nickname}`
              : `SHOVED ${cellmate.nickname}`;
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;

            await ctx.db.patch(bot._id, {
              shoveUsedThisDrop: true,
              hp: bot.hp,
              energy: bot.energy,
              trust: bot.trust,
              panic: bot.panic,
              unprovokedStrikes: bot.unprovokedStrikes ?? 0,
              hostileActs: bot.hostileActs ?? 0,
              crimeToday: Boolean(bot.crimeToday),
              bloodStained: Boolean(bot.bloodStained),
              repTier: bot.repTier ?? "CLEAN",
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
              text: `THUD ON ${formatFloorCode(bot.floor)} — ${bot.nickname} SHOVED ${cellmate.nickname} (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, -${recoil} RECOIL).`,
              floor: bot.floor,
              createdAt: now,
            });
            if (gate.isAmbush) {
              await logEvent(ctx, {
                roomId: room._id,
                day: room.day,
                type: "SYSTEM",
                text: `RECEIPT // HANDS BLOOD-STAINED (SHOVE ON ${formatFloorCode(bot.floor)}).`,
                floor: bot.floor,
                visibleOnlyTo: bot._id,
                createdAt: now + 1,
              });
            }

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
              room.manifest = manifest;
              room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
              bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
              room.bloodyFloors = bloodyFloors;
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
              if (gate.isUnprovoked || gate.isAmbush) {
                cellmate.grudgeTargetIds = appendUniqueId(
                  cellmate.grudgeTargetIds,
                  bot._id
                );
              }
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
                grudgeTargetIds: cellmate.grudgeTargetIds ?? [],
                lastAction: cellmate.lastAction,
              });
            }

            if (attkHp <= 0) {
              bot.alive = false;
              manifest = markVictimManifestGhost(manifest, bot);
              room.manifest = manifest;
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
        }

        // 2a. Grab scarce hub Drink when energy < 55
        if (
          (bot.energy ?? GAME_CONFIG.START_ENERGY) < 55 &&
          (room.tableDishes ?? []).some((d) => !d.eaten && isDrinkDish(d))
        ) {
          const drank = consumeBotTableDish(room, bot, "DRINK");
          if (drank.dish) {
            const potency = bot.shortedToday
              ? 1
              : calcDrinkPotencyPct(room.slabFloor, room.totalFloors) / 100;
            const enrGain = Math.round((drank.dish.energyGain ?? 0) * potency);
            const hpGain = Math.round((drank.dish.hpGain ?? 0) * potency);
            const trGain = Math.round((drank.dish.trustDelta ?? 0) * potency);
            bot.energy = clamp(
              (bot.energy ?? GAME_CONFIG.START_ENERGY) + enrGain,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
            bot.hp = hpGain > 0 ? Math.min(GAME_CONFIG.MAX_TEMP_HP, bot.hp + hpGain) : bot.hp;
            bot.trust = clamp(
              (bot.trust ?? GAME_CONFIG.START_TRUST) + trGain,
              0,
              GAME_CONFIG.MAX_TRUST
            );
            if (drank.dish.poisoned) bot.poisonedPending = true;
            bot.lastAction = `DRANK ${drank.dish.label}`;
            const spot = getTablePerimeterSpot(drank.dish.normX, drank.dish.normY);
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;
            rationsRemaining = (drank.tableDishes ?? []).filter((d) => !d.eaten).length;
            await ctx.db.patch(room._id, {
              rationsRemaining,
              tableDishes: drank.tableDishes,
            });
            await ctx.db.patch(bot._id, {
              energy: bot.energy,
              hp: bot.hp,
              trust: bot.trust,
              poisonedPending: bot.poisonedPending,
              lastAction: bot.lastAction,
              posX: spot.x,
              posY: spot.y,
              facing: spot.facing,
              pose: "EAT",
              poseUntil: now + 900,
            });
          }
        }

        // 2b. V3 Circular Banquet Plate choice (ORDER = own first, RAVAGERS = steal for quota)
        const isGlutton = bot.subRole === "GLUTTON" || bot.role === "GLUTTON";
        const isRavager = bot.alignment === "RAVAGERS";
        // Ravagers mind their cellmates: a seen theft can be accused, a solo one is proof
        const hasCellmate = players.some(
          (p) => p.alive && p._id !== bot._id && p.floor === bot.floor
        );
        const someoneBelow = players.some((p) => p.alive && p.floor === bot.floor + 1);
        const ownPlateOnSlab = (room.tableDishes ?? []).some(
          (d) => !d.eaten && !isDrinkDish(d) && d.ownerId === bot._id
        );
        const rivalPlateOnSlab = (room.tableDishes ?? []).some(
          (d) => !d.eaten && !isDrinkDish(d) && d.ownerId && d.ownerId !== bot._id
        );
        const anyEmptyFood = (room.tableDishes ?? []).some(
          (d) => !d.eaten && !isDrinkDish(d) && !d.ownerId
        );

        // Set a plate aside: to lower it (deed, or a RAVAGER's bluff) or to seal it
        const stashOwn =
          ownPlateOnSlab &&
          !bot.pendingThermal &&
          rationsRemaining > 0 &&
          (isRavager
            ? !bot.crimeToday && bot.hp > 40 && Math.random() < 0.9
            : someoneBelow && bot.hunger >= 60 && Math.random() < 0.4);
        const wantsSteal =
          isRavager &&
          !bot.crimeToday &&
          Math.random() < (!hasCellmate ? 0.1 : isGlutton ? 0.5 : 0.35);

        let eatMode: "OWN" | "RIVAL" | "FOOD_ANY" | null = null;
        if (!stashOwn && bot.hunger < GAME_CONFIG.MAX_HUNGER) {
          if (isRavager && rivalPlateOnSlab && wantsSteal) {
            eatMode = "RIVAL";
          } else if (ownPlateOnSlab) {
            eatMode = "OWN";
          } else if (anyEmptyFood && bot.hunger < 75) {
            eatMode = "FOOD_ANY";
          } else if (rivalPlateOnSlab && bot.hunger < 35) {
            eatMode = "RIVAL";
          }
        }

        if (eatMode && rationsRemaining > 0) {
          const { tableDishes: nextDishes, dish, index } = consumeBotTableDish(
            room,
            bot,
            eatMode
          );
          if (dish && index !== -1) {
            const dishPoisoned = Boolean(dish.poisoned);
            const globalPoisoned = Boolean(poisonedNextRation);
            const gotPoisoned = dishPoisoned || globalPoisoned;
            manifest = syncManifestForDish(manifest, index, bot.floor);
            room.manifest = manifest;
            const isOwnDish = dish.ownerId === bot._id;
            const isRivalDish = Boolean(dish.ownerId && dish.ownerId !== bot._id);
            const rivalOwnerId = isRivalDish ? dish.ownerId : undefined;
            rationsRemaining = (nextDishes ?? []).filter((d) => !d.eaten).length;
            if (globalPoisoned) {
              poisonedNextRation = false;
              poisonedByPlayerId = undefined;
            }
            if (gotPoisoned) bot.poisonedPending = true;

            let energyGain = 0;
            let hpGain = 0;
            let trustDelta = 0;
            if (isOwnDish) {
              const honestBonus = bot.subRole === "HONEST_HAND";
              hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
              energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN + (honestBonus ? 5 : 0);
              trustDelta = GAME_CONFIG.OWN_PLATE_TRUST_GAIN + (honestBonus ? 4 : 0);
              bot.panic = clamp(bot.panic - GAME_CONFIG.OWN_PLATE_PANIC_RELIEF, 0, GAME_CONFIG.MAX_PANIC);
              bot.lastAction = "ATE OWN DISH";
            } else if (isRivalDish && rivalOwnerId) {
              hpGain = GAME_CONFIG.OVEREAT_HP_GAIN;
              energyGain =
                (isRavager
                  ? GAME_CONFIG.OVEREAT_RAVAGER_ENERGY
                  : GAME_CONFIG.OVEREAT_ORDER_ENERGY) + (isGlutton ? 15 : 0);
              trustDelta = isGlutton
                ? -GAME_CONFIG.TRUST_GLUTTON_STEAL_PENALTY
                : -GAME_CONFIG.TRUST_STEAL_PENALTY;
              bot.codeBroken = true;
              bot.hostileActs = (bot.hostileActs ?? 0) + 1;
              if (isGlutton) bot.gluttonQuota = (bot.gluttonQuota ?? 0) + 1;
              bot.lastAction = "ATE RIVAL DISH";
            } else {
              hpGain = GAME_CONFIG.OWN_PLATE_HP_GAIN;
              energyGain = GAME_CONFIG.OWN_PLATE_ENERGY_GAIN;
              bot.panic = clamp(bot.panic + 10, 0, GAME_CONFIG.MAX_PANIC);
              bot.lastAction = "ATE EMPTY SEAT DISH";
            }

            const hpCap = isRivalDish ? GAME_CONFIG.MAX_TEMP_HP : GAME_CONFIG.MAX_HP;
            bot.hp = hpGain > 0 && bot.hp < hpCap ? Math.min(hpCap, bot.hp + hpGain) : bot.hp;
            bot.hunger = clamp(bot.hunger + GAME_CONFIG.OWN_PLATE_HUNGER_GAIN, 0, GAME_CONFIG.MAX_HUNGER);
            bot.energy = clamp((bot.energy ?? GAME_CONFIG.START_ENERGY) + energyGain, 0, GAME_CONFIG.MAX_ENERGY);
            bot.trust = clamp((bot.trust ?? GAME_CONFIG.START_TRUST) + trustDelta, 0, GAME_CONFIG.MAX_TRUST);

            const spot = getTablePerimeterSpot(dish.normX, dish.normY);
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;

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
              energy: bot.energy,
              trust: bot.trust,
              panic: bot.panic,
              poisonedPending: bot.poisonedPending,
              codeBroken: bot.codeBroken,
              gluttonQuota: bot.gluttonQuota,
              hostileActs: bot.hostileActs ?? 0,
              lastAction: bot.lastAction,
              posX: bot.posX,
              posY: bot.posY,
              facing: bot.facing,
              pose: "EAT",
              poseUntil: now + 1400,
            });

            if (isRivalDish && rivalOwnerId) {
              await applyDishTheftSideEffects(
                ctx,
                room,
                bot,
                rivalOwnerId,
                dish.label,
                players,
                now,
                "VANISHED"
              );
            }
          }
        } else if (
          stashOwn ||
          (rationsRemaining > 1 &&
            !bot.pendingThermal &&
            isRavager &&
            bot.hp > 45 &&
            bot.pocketRations === 0 &&
            Math.random() < (isGlutton ? 0.35 : 0.1))
        ) {
          // Tactical pocket-hoard of a FOOD plate -> arms Thermal Containment Override
          const { tableDishes: nextDishes, dish, index } = consumeBotTableDish(
            room,
            bot,
            stashOwn ? "OWN" : "RIVAL"
          );
          if (dish && index !== -1) {
            const globalPoisoned = Boolean(poisonedNextRation);
            const gotPoisoned = Boolean(dish.poisoned) || globalPoisoned;
            manifest = syncManifestForDish(manifest, index, bot.floor);
            room.manifest = manifest;
            const rivalOwnerId =
              dish.ownerId && dish.ownerId !== bot._id ? dish.ownerId : undefined;
            rationsRemaining = (nextDishes ?? []).filter((d) => !d.eaten).length;
            if (globalPoisoned) {
              poisonedNextRation = false;
              poisonedByPlayerId = undefined;
            }
            if (gotPoisoned) bot.poisonedPending = true;

            const spot = getTablePerimeterSpot(dish.normX, dish.normY);
            bot.posX = spot.x;
            bot.posY = spot.y;
            bot.facing = spot.facing;
            const st = getStats(bot);
            bot.pendingThermal = true;
            bot.weightPenalty = true;
            if (rivalOwnerId) bot.codeBroken = true;
            bot.stats = { ...st, hoardsTriggered: st.hoardsTriggered + 1 };
            bot.lastAction = "STASHED UNSEALED PLATE";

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

            if (rivalOwnerId) {
              await applyDishTheftSideEffects(
                ctx,
                room,
                bot,
                rivalOwnerId,
                dish.label,
                players,
                now,
                "PULLED"
              );
            }
            await logEvent(ctx, {
              roomId: room._id,
              day: room.day,
              type: "ALARM",
              text: `WEIGHT-SENSOR SPIKE ON ${formatFloorCode(bot.floor)} // UNSEALED PLATE DETECTED — THERMAL OVERRIDE ARMED FOR LOCKDOWN.`,
              floor: bot.floor,
              createdAt: now,
            });
          }
        } else if (
          rationsRemaining === 0 &&
          scrapedFloor !== bot.floor &&
          bot.hunger < 75
        ) {
          const shortBonus = bot.shortedToday ? GAME_CONFIG.SHORT_SCRAPE_BONUS : 0;
          const crowbarBonus =
            bot.item === "CROWBAR" && bot.itemChargesLeft > 0
              ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
              : 0;
          const hungerGain = GAME_CONFIG.SCRAPE_HUNGER_GAIN + crowbarBonus + shortBonus;
          const st = getStats(bot);
          const scrapeSpot = getTablePerimeterSpot(0, 0.45);
          scrapedFloor = bot.floor;
          bot.hunger = clamp(bot.hunger + hungerGain, 0, GAME_CONFIG.MAX_HUNGER);
          bot.panic = clamp(bot.panic + GAME_CONFIG.SCRAPE_PANIC_GAIN, 0, GAME_CONFIG.MAX_PANIC);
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

        // 3. Contraband Tray (ONLY when smugglerEnabled && N >= 10)
        if (
          smugglerActive &&
          contrabandIntact &&
          bot.alive &&
          bot.subRole !== "SMUGGLER"
        ) {
          const urgency = room.smugglerDeliveries >= 1 ? 0.5 : 0;
          const contrabandBreachChance = Math.min(
            0.85,
            (bot.hp < 70 || bot.hunger < 40 ? 0.35 : 0.15) + urgency
          );
          if (Math.random() < contrabandBreachChance) {
            contrabandIntact = false;
            const st = getStats(bot);
            const healedHp =
              bot.hp < GAME_CONFIG.MAX_HP
                ? Math.min(GAME_CONFIG.MAX_HP, bot.hp + GAME_CONFIG.CONTRA_BREACH_HP)
                : bot.hp;
            bot.hp = healedHp;
            bot.panic = clamp(bot.panic + GAME_CONFIG.CONTRA_BREACH_PANIC, 0, GAME_CONFIG.MAX_PANIC);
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
      }

      if (Math.random() < 0.5) {
        await postBotIntercom(ctx, room, players, now + 3);
      }
      return null;
    }

    // LOCKDOWN phase bot actions
    const aliveBots = players.filter((p) => p.isBot && p.alive);
    await processBotPacts(ctx, room, players, aliveBots, now, 0);
    const thermalMode = getThermalMode(room.day);

    for (const botId of aliveBots.map((b) => b._id)) {
      if (matchEnded) break;
      // Re-read: `players` is reloaded after thermal resolves; stale copies could resurrect HP
      const current = players.find((p) => p._id === botId);
      if (!current || !current.alive) continue;
      let bot: PlayerDoc = current;

      // 1. Resolve Thermal Containment Override dilemma first
      if (bot.pendingThermal) {
        let choice: "DUMP" | "FORCE_EAT" | "SEAL" = "DUMP";
        const canLower =
          bot.floor < room.totalFloors &&
          players.some((p) => p.alive && p.floor === bot.floor + 1);
        if (
          bot.alignment === "RAVAGERS" &&
          !bot.crimeToday &&
          bot.hp > 35
        ) {
          choice = "SEAL";
        } else if (bot.alignment === "ORDER" && canLower && !bot.deedToday && bot.hunger >= 45) {
          choice = "DUMP";
        } else if (
          (bot.subRole === "GLUTTON" || bot.role === "GLUTTON") &&
          (bot.gluttonQuota ?? 0) < GAME_CONFIG.GLUTTON_QUOTA &&
          bot.hp > 20
        ) {
          choice = "SEAL";
        } else if (bot.hunger <= 45 && bot.hp > 15) {
          choice = "FORCE_EAT";
        } else if (
          bot.alignment === "RAVAGERS" &&
          bot.hp > 45 &&
          bot.pocketRations === 0 &&
          Math.random() < (thermalMode === "SCORCH" ? 0.35 : 0.25)
        ) {
          choice = "SEAL";
        } else if (bot.hunger <= 65 && bot.hp > 25 && Math.random() < 0.5) {
          choice = "FORCE_EAT";
        } else {
          choice = "DUMP";
        }

        await resolveThermalForPlayer(ctx, room, bot, players, choice, now);
        players = await ctx.db
          .query("players")
          .withIndex("by_room", (q) => q.eq("roomId", room._id))
          .collect();
        matchEnded = await maybeFinalizeOnAliveCount(ctx, room, now + 1);
        if (matchEnded) return null;
        const freshBot = players.find((p) => p._id === bot._id);
        if (!freshBot || !freshBot.alive) continue;
        bot = freshBot;
      }

      // 1b. Accuse a cellmate seen taking a plate (never reads anyone's side)
      if (
        !bot.accusedToday &&
        (bot.accuseChargesLeft ?? 0) > 0 &&
        now >= bot.restrainedUntil
      ) {
        const cameraProof = (
          await ctx.db
            .query("events")
            .withIndex("by_room", (q) => q.eq("roomId", room._id))
            .collect()
        )
          .filter((e) => e.day === room.day && e.visibleOnlyTo === bot._id)
          .map((e) => e.text);
        const seen = witnessedThieves(room.tableDishes ?? [], bot, cameraProof);
        const suspects = players.filter(
          (p) => p.alive && p._id !== bot._id && seen.has(p.nickname)
        );
        const chance = bot.alignment === "ORDER" ? 0.85 : 0.2;
        if (suspects.length > 0 && Math.random() < chance) {
          await executeAccuseCore(ctx, room, bot, pick(suspects), now);
        }
      }

      // 2. Eat pocket ration if hungry
      if (bot.pocketRations > 0 && bot.hunger <= 55 && now >= bot.restrainedUntil) {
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

      // 4. Free PASS RATION DOWN (prioritize honoring SEND_DRINK pact for ORDER)
      const owesSendDrink = (room.activePacts ?? []).some(
        (p) =>
          p.day === room.day &&
          p.status === "ACTIVE" &&
          p.kind === "SEND_DRINK" &&
          p.toId === bot._id
      );
      if (
        bot.pocketRations > 0 &&
        (bot.hunger >= 70 || (owesSendDrink && bot.alignment === "ORDER")) &&
        bot.floor < room.totalFloors &&
        now >= bot.restrainedUntil &&
        (owesSendDrink && bot.alignment === "ORDER"
          ? true
          : Math.random() < (bot.alignment === "ORDER" ? 0.6 : 0.25))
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

      // 5. WINCH CABLE (LOCK / SNAG / RAID — enforces ENERGY_COST_WINCH)
      if (
        bot.item === "WINCH_CABLE" &&
        bot.itemChargesLeft > 0 &&
        now >= bot.restrainedUntil
      ) {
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
        } else if (
          bot.floor > 1 &&
          hoistLockedFloor !== bot.floor - 1 &&
          (bot.energy ?? GAME_CONFIG.START_ENERGY) >= GAME_CONFIG.ENERGY_COST_WINCH
        ) {
          const above = players.filter(
            (p) => p.alive && p.floor === bot.floor - 1
          );
          const carriers = above.filter((p) => p.pocketRations > 0);
          if (carriers.length > 0 && Math.random() < 0.55) {
            const victim = pick(carriers);
            bot.itemChargesLeft -= 1;
            bot.energy = clamp(
              (bot.energy ?? GAME_CONFIG.START_ENERGY) - GAME_CONFIG.ENERGY_COST_WINCH,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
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
            victim.grudgeTargetIds = appendUniqueId(victim.grudgeTargetIds, bot._id);
            victim.lastAction = "SNAGGED BY WINCH";
            await ctx.db.patch(bot._id, {
              itemChargesLeft: bot.itemChargesLeft,
              energy: bot.energy,
              pocketRations: bot.pocketRations,
              lastAction: bot.lastAction,
            });
            await ctx.db.patch(victim._id, {
              pocketRations: victim.pocketRations,
              panic: victim.panic,
              attackedByIdsToday: victim.attackedByIdsToday,
              grudgeTargetIds: victim.grudgeTargetIds,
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
            bot.energy = clamp(
              (bot.energy ?? GAME_CONFIG.START_ENERGY) - GAME_CONFIG.ENERGY_COST_WINCH,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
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
            target.grudgeTargetIds = appendUniqueId(target.grudgeTargetIds, bot._id);
            target.lastAction = `DRAGGED TO ${formatFloorCode(oldFloor)}`;

            await ctx.db.patch(bot._id, {
              itemChargesLeft: bot.itemChargesLeft,
              energy: bot.energy,
              floor: bot.floor,
              slotIndex: bot.slotIndex,
              lastAction: bot.lastAction,
            });
            await ctx.db.patch(target._id, {
              floor: target.floor,
              slotIndex: target.slotIndex,
              panic: target.panic,
              attackedByIdsToday: target.attackedByIdsToday,
              grudgeTargetIds: target.grudgeTargetIds,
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

      // 6. ENFORCER Justice Warrant OR gated CROWBAR STRIKE / BRAWL
      const cellmate = players.find(
        (p) => p._id !== bot._id && p.alive && p.floor === bot.floor
      );
      if (cellmate && now >= bot.restrainedUntil) {
        if (
          bot.subRole === "ENFORCER" &&
          !bot.warrantUsedToday &&
          cellmate.repTier === "FLAGGED"
        ) {
          try {
            matchEnded = await executeIssueWarrantCore(ctx, room, bot, players, now);
            if (matchEnded) return null;
            bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
            room.bloodyFloors = bloodyFloors;
            manifest = (room.manifest as ManifestEntry[] | undefined) ?? manifest;
            if (!cellmate.alive) {
              manifest = markVictimManifestGhost(manifest, cellmate);
              room.manifest = manifest;
              room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
            }
          } catch {
            // Skip if warrant invalid
          }
        }

        if (cellmate.alive) {
          const crowbarGate = evaluateAttackGate(
            room,
            bot,
            cellmate,
            GAME_CONFIG.ENERGY_COST_LACE,
            {
              isWarrant:
                bot.subRole === "ENFORCER" &&
                !bot.warrantUsedToday &&
                cellmate.repTier === "FLAGGED",
            }
          );
          const brawlGate = evaluateAttackGate(
            room,
            bot,
            cellmate,
            GAME_CONFIG.ENERGY_COST_BRAWL
          );

          const wantsStrike = (g: ReturnType<typeof evaluateAttackGate>) =>
            g.allowed &&
            (bot.energy ?? GAME_CONFIG.START_ENERGY) >= g.energyCost &&
            ((g.reason === "PROVEN JUSTICE" && Math.random() < 0.5) ||
              (g.reason === "GRUDGE TOKEN" && Math.random() < 0.55) ||
              (g.reason === "STARVATION RAGE" &&
                (bot.alignment === "RAVAGERS" || bot.hp < 60) &&
                Math.random() < 0.35) ||
              (g.isAmbush && Math.random() < 0.35));

          if (
            bot.item === "CROWBAR" &&
            bot.itemChargesLeft > 0 &&
            wantsStrike(crowbarGate)
          ) {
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
            const markBlood = crowbarGate.isAmbush || crowbarGate.isUnprovoked;
            const st = getStats(bot);
            bot.itemChargesLeft = 0;
            bot.energy = clamp(
              (bot.energy ?? GAME_CONFIG.START_ENERGY) - crowbarGate.energyCost,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
            bot.trust = clamp(
              (bot.trust ?? GAME_CONFIG.START_TRUST) - crowbarGate.trustPenalty,
              0,
              GAME_CONFIG.MAX_TRUST
            );
            bot.panic = attkPanic;
            if (crowbarGate.isUnprovoked) {
              bot.unprovokedStrikes = (bot.unprovokedStrikes ?? 0) + 1;
              bot.codeBroken = true;
            }
            if (crowbarGate.isAmbush) {
              bot.hostileActs = (bot.hostileActs ?? 0) + 1;
              bot.crimeToday = true;
            }
            if (markBlood) {
              bot.bloodStained = true;
              bot.repTier = "FLAGGED";
            }
            bot.stats = {
              ...st,
              damageDealt: st.damageDealt + GAME_CONFIG.CROWBAR_DAMAGE,
            };
            bot.lastAction = crowbarGate.isAmbush ? "AMBUSH STRIKE" : "CROWBAR STRIKE";
            bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
            room.bloodyFloors = bloodyFloors;

            await ctx.db.patch(room._id, {
              bloodyFloors,
            });
            const melee = computeMeleeSpot(cellmate);
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;
            await ctx.db.patch(bot._id, {
              itemChargesLeft: 0,
              energy: bot.energy,
              trust: bot.trust,
              panic: attkPanic,
              unprovokedStrikes: bot.unprovokedStrikes ?? 0,
              hostileActs: bot.hostileActs ?? 0,
              crimeToday: Boolean(bot.crimeToday),
              bloodStained: Boolean(bot.bloodStained),
              repTier: bot.repTier ?? "CLEAN",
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
            if (markBlood) {
              await logEvent(ctx, {
                roomId: room._id,
                day: room.day,
                type: "SYSTEM",
                text: `RECEIPT // HANDS BLOOD-STAINED (CROWBAR STRIKE ON ${formatFloorCode(bot.floor)}).`,
                floor: bot.floor,
                visibleOnlyTo: bot._id,
                createdAt: now + 2,
              });
            }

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
              room.manifest = manifest;
              room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
              bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
              room.bloodyFloors = bloodyFloors;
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
              if (markBlood) {
                cellmate.grudgeTargetIds = appendUniqueId(
                  cellmate.grudgeTargetIds,
                  bot._id
                );
              }
              cellmate.lastAction = `STRUCK (-${GAME_CONFIG.CROWBAR_DAMAGE} HP)`;
              await ctx.db.patch(cellmate._id, {
                hp: cellmate.hp,
                panic: cellmate.panic,
                attackedByIdsToday: cellmate.attackedByIdsToday,
                grudgeTargetIds: cellmate.grudgeTargetIds ?? [],
                lastAction: cellmate.lastAction,
              });
            }
          } else if (
            !bot.brawlUsedThisLockdown &&
            bot.hp > 25 &&
            wantsStrike(brawlGate)
          ) {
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
            const markBlood = brawlGate.isAmbush || brawlGate.isUnprovoked;
            const st = getStats(bot);
            const melee = computeMeleeSpot(cellmate);

            bot.brawlUsedThisLockdown = true;
            bot.hp = attkHp;
            bot.energy = clamp(
              (bot.energy ?? GAME_CONFIG.START_ENERGY) - brawlGate.energyCost,
              0,
              GAME_CONFIG.MAX_ENERGY
            );
            bot.trust = clamp(
              (bot.trust ?? GAME_CONFIG.START_TRUST) - brawlGate.trustPenalty,
              0,
              GAME_CONFIG.MAX_TRUST
            );
            bot.panic = clamp(
              bot.panic + GAME_CONFIG.BRAWL_ATTACKER_PANIC,
              0,
              GAME_CONFIG.MAX_PANIC
            );
            if (brawlGate.isUnprovoked) {
              bot.unprovokedStrikes = (bot.unprovokedStrikes ?? 0) + 1;
              bot.codeBroken = true;
            }
            if (brawlGate.isAmbush) {
              bot.hostileActs = (bot.hostileActs ?? 0) + 1;
              bot.crimeToday = true;
            }
            if (markBlood) {
              bot.bloodStained = true;
              bot.repTier = "FLAGGED";
            }
            bot.stats = {
              ...st,
              damageDealt: st.damageDealt + GAME_CONFIG.BRAWL_LOCKDOWN_DMG,
            };
            bot.lastAction = brawlGate.isAmbush
              ? `AMBUSHED ${cellmate.nickname}`
              : `BRAWLED ${cellmate.nickname}`;
            bot.posX = melee.x;
            bot.posY = melee.y;
            bot.facing = melee.facing;
            bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
            room.bloodyFloors = bloodyFloors;

            await ctx.db.patch(room._id, {
              bloodyFloors,
            });
            await ctx.db.patch(bot._id, {
              brawlUsedThisLockdown: true,
              hp: bot.hp,
              energy: bot.energy,
              trust: bot.trust,
              panic: bot.panic,
              unprovokedStrikes: bot.unprovokedStrikes ?? 0,
              hostileActs: bot.hostileActs ?? 0,
              crimeToday: Boolean(bot.crimeToday),
              bloodStained: Boolean(bot.bloodStained),
              repTier: bot.repTier ?? "CLEAN",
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
            if (markBlood) {
              await logEvent(ctx, {
                roomId: room._id,
                day: room.day,
                type: "SYSTEM",
                text: `RECEIPT // HANDS BLOOD-STAINED (BRAWL ON ${formatFloorCode(bot.floor)}).`,
                floor: bot.floor,
                visibleOnlyTo: bot._id,
                createdAt: now + 2,
              });
            }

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
              room.manifest = manifest;
              room.tableDishes = markVictimDishesGhost(room.tableDishes, cellmate);
              bloodyFloors = addBloodyFloor(bloodyFloors, bot.floor);
              room.bloodyFloors = bloodyFloors;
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
              if (markBlood) {
                cellmate.grudgeTargetIds = appendUniqueId(
                  cellmate.grudgeTargetIds,
                  bot._id
                );
              }
              cellmate.lastAction = `BRAWLED (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP)`;
              await ctx.db.patch(cellmate._id, {
                hp: cellmate.hp,
                panic: cellmate.panic,
                attackedByIdsToday: cellmate.attackedByIdsToday,
                grudgeTargetIds: cellmate.grudgeTargetIds ?? [],
                lastAction: cellmate.lastAction,
              });
            }

            if (attkHp <= 0) {
              bot.alive = false;
              manifest = markVictimManifestGhost(manifest, bot);
              room.manifest = manifest;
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
