/**
 * Pure V4 fair-play rules (specs/RULES_V4_FAIR_PLAY.md, DEC-023).
 * Shared by the Convex backend and the offline engine. No Convex imports.
 */
import { GAME_CONFIG, projectPublicLastAction, type RepTier } from "../config/game";
import type {
  BonesPick,
  ClientBonesView,
  ClientLookView,
  FreeAction,
  LookDirection,
  PlayerFacing,
  PlayerPose,
  RoomActivity,
} from "../types/game";

export interface LedgerInmate {
  alive: boolean;
  alignment?: string | null;
  crimeToday?: boolean;
  deedToday?: boolean;
  caughtToday?: boolean;
}

/** Crime (RAVAGERS) or deed (ORDER) done today and not cancelled by being caught. */
export function isScoringToday(p: Omit<LedgerInmate, "alive">): boolean {
  if (p.alignment === "RAVAGERS") return Boolean(p.crimeToday) && !p.caughtToday;
  return Boolean(p.deedToday);
}

/** Who scores at this blackout. The dead score nothing for the day. */
export function settleLedger<T extends LedgerInmate>(
  inmates: readonly T[]
): { scorers: T[]; order: number; ravagers: number } {
  const scorers = inmates.filter((p) => p.alive && isScoringToday(p));
  const ravagers = scorers.filter((p) => p.alignment === "RAVAGERS").length;
  return { scorers, ravagers, order: scorers.length - ravagers };
}

/** The side with more points wins; a tie goes to the ORDER. */
export function ledgerWinner(input: {
  orderPoints: number;
  ravagerPoints: number;
  aliveRavagers: number;
}): "ORDER_WIN" | "RAVAGERS_WIN" {
  return input.aliveRavagers > 0 && input.ravagerPoints > input.orderPoints
    ? "RAVAGERS_WIN"
    : "ORDER_WIN";
}

/** Marks fade one step at each new day, so a single mistake is not a life sentence. */
export function fadedReputation(tier: RepTier | undefined): RepTier {
  return tier === "FLAGGED" ? "SUSPECT" : "CLEAN";
}

/** HP left after a blow. Nobody is beaten to death on Day 1. */
export function strikeHp(hp: number, damage: number, day: number): number {
  const floor = day <= 1 ? Math.min(1, hp) : 0;
  return Math.max(floor, hp - damage);
}

export function accusationOutcome(targetStoleToday: boolean): {
  right: boolean;
  accuserTrustDelta: number;
} {
  return targetStoleToday
    ? { right: true, accuserTrustDelta: GAME_CONFIG.ACCUSE_RIGHT_TRUST }
    : { right: false, accuserTrustDelta: -GAME_CONFIG.ACCUSE_WRONG_TRUST };
}

export function accusationText(accuser: string, target: string, right: boolean): string {
  return right
    ? `ACCUSATION RIGHT // ${accuser} ACCUSED ${target}: ${target} TOOK A PLATE TODAY. FLAGGED.`
    : `ACCUSATION WRONG // ${accuser} ACCUSED ${target}: ${target} TOOK NO PLATE TODAY. ${accuser} IS NOW SUSPECT.`;
}

/** How many plates are not sent on this day. */
export function shortedPlateCount(day: number, alive: number): number {
  const table = GAME_CONFIG.SHORT_RATION_PCT;
  const pct = table[Math.min(Math.max(day, 1), table.length) - 1] ?? 0;
  return Math.floor(alive * pct + 1e-9);
}

/** Fair rotation: the least-shorted inmates go first, ties are random. */
export function selectShorted<T extends { timesShorted?: number }>(
  alive: readonly T[],
  day: number,
  rng: () => number = Math.random
): T[] {
  return alive
    .map((p) => ({ p, times: p.timesShorted ?? 0, tie: rng() }))
    .sort((a, b) => a.times - b.times || a.tie - b.tie)
    .slice(0, shortedPlateCount(day, alive.length))
    .map((e) => e.p);
}

/**
 * Names of inmates a viewer knows took someone's plate today: cellmates whose
 * theft happened on the viewer's level, plus thieves proven by their own camera.
 */
export function witnessedThieves(
  dishes: readonly {
    eaten: boolean;
    eatenBy?: string;
    eatenFloor?: number;
    ownerLabel?: string;
    itemCategory?: string;
  }[],
  viewer: { nickname: string; floor: number },
  cameraEventTexts: readonly string[] = []
): Set<string> {
  const seen = new Set<string>();
  for (const d of dishes) {
    if (!d.eaten || d.itemCategory === "DRINK" || !d.eatenBy || !d.ownerLabel) continue;
    if (d.eatenFloor !== viewer.floor) continue;
    if (d.eatenBy !== viewer.nickname && d.eatenBy !== d.ownerLabel) seen.add(d.eatenBy);
  }
  for (const text of cameraEventTexts) {
    const match =
      /^CCTV PROOF \/\/ (.+?) (?:CAUGHT STEALING|STOLE) /.exec(text) ??
      /^EYEWITNESS \/\/ (.+?) TOOK /.exec(text);
    if (match && match[1] !== viewer.nickname) seen.add(match[1]);
  }
  return seen;
}

// ---------------------------------------------------------------------------
// Downtime (specs/DOWNTIME_V5.md)
// ---------------------------------------------------------------------------

/** Where an inmate was when something timed started. */
export interface DowntimeMark {
  phase: string;
  day: number;
  floor: number;
  slabFloor: number;
  hp: number;
  hits: number;
}

export interface DowntimeRoom {
  phase: string;
  day: number;
  slabFloor: number;
}

export interface DowntimeInmate {
  alive: boolean;
  floor: number;
  hp: number;
  restrainedUntil: number;
  shovedUntil?: number;
  pendingThermal?: boolean;
  attackedByIdsToday?: readonly unknown[];
}

export function downtimeMark(room: DowntimeRoom, p: DowntimeInmate): DowntimeMark {
  return {
    phase: room.phase,
    day: room.day,
    floor: p.floor,
    slabFloor: room.slabFloor,
    hp: p.hp,
    hits: p.attackedByIdsToday?.length ?? 0,
  };
}

/** Why no downtime choice is open right now, or null. */
export function downtimeBlocker(
  room: DowntimeRoom,
  p: DowntimeInmate,
  now: number
): string | null {
  if (!p.alive) return "THE DEAD CANNOT ACT";
  if (room.phase !== "DROP" && room.phase !== "LOCKDOWN") {
    return "ONLY WHILE YOU WAIT OR DURING LOCKDOWN";
  }
  if (room.phase === "DROP" && room.slabFloor === p.floor) return "THE SLAB IS ON YOUR LEVEL";
  if (now < p.restrainedUntil) return "YOU ARE RESTRAINED BY ZIP-TIES";
  if (p.pendingThermal) return "DEAL WITH THE HOT PLATE FIRST";
  return null;
}

/** Phase change, slab arrival, a hit or death ends anything timed. */
export function isInterrupted(
  mark: DowntimeMark,
  room: DowntimeRoom,
  p: DowntimeInmate,
  now: number
): boolean {
  return (
    !p.alive ||
    room.phase !== mark.phase ||
    room.day !== mark.day ||
    p.floor !== mark.floor ||
    (room.phase === "DROP" && mark.slabFloor < p.floor && room.slabFloor >= p.floor) ||
    now < p.restrainedUntil ||
    now < (p.shovedUntil ?? 0) ||
    p.hp < mark.hp ||
    (p.attackedByIdsToday?.length ?? 0) > mark.hits
  );
}

export function freeActionBlocker(
  used: readonly string[] | undefined,
  action: FreeAction
): string | null {
  if (used?.includes(action)) return "ALREADY DONE TODAY";
  if ((used?.length ?? 0) >= GAME_CONFIG.FREE_ACTIONS_PER_DAY) return "NO ACTIONS LEFT TODAY";
  return null;
}

export function freeActionsLeft(used: readonly string[] | undefined): number {
  return Math.max(0, GAME_CONFIG.FREE_ACTIONS_PER_DAY - (used?.length ?? 0));
}

export interface ActivityInmate {
  hp: number;
  hunger: number;
  energy: number;
  bloodStained?: boolean;
  repTier?: RepTier;
}

export function roomActivityBlocker(kind: RoomActivity, p: ActivityInmate): string | null {
  if (kind === "REST" && p.energy >= GAME_CONFIG.BUNK_REST_CAP) {
    return `ALREADY WELL-RESTED (${GAME_CONFIG.BUNK_REST_CAP} ENR CAP)`;
  }
  if (kind === "WASH") {
    if (!p.bloodStained && (p.repTier ?? "CLEAN") === "CLEAN") return "NOTHING TO WASH OFF";
    if (p.energy < GAME_CONFIG.WASH_ENERGY_COST) return "TOO TIRED TO WASH";
  }
  if (kind === "LISTEN" && p.energy < GAME_CONFIG.LISTEN_ENERGY_COST) return "TOO TIRED TO LISTEN";
  return null;
}

export const ACTIVITY_WORDS: Record<RoomActivity, { doing: string; done: string }> = {
  REST: { doing: "RESTING AT BUNK", done: "RESTED AT BUNK" },
  WASH: { doing: "WASHING UP", done: "WASHED UP" },
  SEARCH: { doing: "SEARCHING THE DRAIN", done: "SEARCHED THE DRAIN" },
  LISTEN: { doing: "LISTENING AT THE GRATE", done: "LISTENED AT THE GRATE" },
};

/** Plates taken by someone other than their owner today, above and below a floor. */
export function stolenPlateCounts(
  dishes: readonly {
    eaten: boolean;
    eatenBy?: string;
    eatenFloor?: number;
    ownerLabel?: string;
    itemCategory?: string;
  }[],
  floor: number
): { above: number; below: number } {
  let above = 0;
  let below = 0;
  for (const d of dishes) {
    if (!d.eaten || d.itemCategory === "DRINK" || !d.ownerLabel || d.eatenBy === d.ownerLabel) continue;
    if ((d.eatenFloor ?? floor) < floor) above++;
    else if ((d.eatenFloor ?? floor) > floor) below++;
  }
  return { above, below };
}

/** What a finished room activity changes, and the private line it reports. */
export function roomActivityOutcome(
  kind: RoomActivity,
  p: ActivityInmate,
  roll: number,
  stolen: { above: number; below: number }
): { changes: Partial<ActivityInmate>; text: string } {
  const gain = (value: number, add: number, max: number) => Math.min(max, value + add);
  if (kind === "REST") {
    const energy = Math.max(
      p.energy,
      Math.min(GAME_CONFIG.BUNK_REST_CAP, p.energy + GAME_CONFIG.BUNK_REST_ENERGY)
    );
    return { changes: { energy }, text: `RESTED AT BUNK // +${energy - p.energy} ENR.` };
  }
  if (kind === "WASH") {
    return {
      changes: {
        energy: p.energy - GAME_CONFIG.WASH_ENERGY_COST,
        bloodStained: false,
        repTier: fadedReputation(p.repTier),
      },
      text: `WASHED UP // -${GAME_CONFIG.WASH_ENERGY_COST} ENR. YOU LOOK LESS GUILTY.`,
    };
  }
  if (kind === "LISTEN") {
    return {
      changes: { energy: p.energy - GAME_CONFIG.LISTEN_ENERGY_COST },
      text: `THROUGH THE GRATE // PLATES STOLEN TODAY: ${stolen.above} ABOVE YOU, ${stolen.below} BELOW.`,
    };
  }
  if (roll < GAME_CONFIG.SEARCH_SCRAPS_CHANCE) {
    return {
      changes: { hunger: gain(p.hunger, GAME_CONFIG.SEARCH_HUNGER_GAIN, GAME_CONFIG.MAX_HUNGER) },
      text: `SEARCH // OLD SCRAPS: +${GAME_CONFIG.SEARCH_HUNGER_GAIN} HGR.`,
    };
  }
  if (roll < GAME_CONFIG.SEARCH_SCRAPS_CHANCE + GAME_CONFIG.SEARCH_PEP_CHANCE) {
    return {
      changes: { energy: gain(p.energy, GAME_CONFIG.SEARCH_ENERGY_GAIN, GAME_CONFIG.MAX_ENERGY) },
      text: `SEARCH // STASHED PEP: +${GAME_CONFIG.SEARCH_ENERGY_GAIN} ENR.`,
    };
  }
  return {
    changes: { hp: Math.max(Math.min(1, p.hp), p.hp - GAME_CONFIG.SEARCH_CUT_HP) },
    text: `SEARCH // CUT YOUR HAND: -${GAME_CONFIG.SEARCH_CUT_HP} HP.`,
  };
}

const BEATS: Record<BonesPick, BonesPick> = { SKULL: "RIB", RIB: "FIST", FIST: "SKULL" };
export const BONES_PICKS: readonly BonesPick[] = ["SKULL", "RIB", "FIST"];

/**
 * 1 when the first wins, -1 when the second wins, 0 for a draw, null when
 * neither picked (nothing changes hands). No pick loses to any pick.
 */
export function bonesWinner(
  a: BonesPick | null | undefined,
  b: BonesPick | null | undefined
): 1 | -1 | 0 | null {
  if (!a && !b) return null;
  if (!a) return -1;
  if (!b) return 1;
  if (a === b) return 0;
  return BEATS[a] === b ? 1 : -1;
}

export function neighbourFloor(
  floor: number,
  direction: LookDirection,
  totalFloors: number
): number | null {
  const next = direction === "ABOVE" ? floor - 1 : floor + 1;
  return next >= 1 && next <= totalFloors ? next : null;
}

export function eyewitnessText(thief: string, dish: string, floorCode: string): string {
  return `EYEWITNESS // ${thief} TOOK ${dish} ON ${floorCode}.`;
}

/** Trust change for a voucher, judged at the blackout. */
export function vouchTrustDelta(target: {
  stoleToday?: boolean;
  caughtToday?: boolean;
}): number {
  return target.stoleToday && target.caughtToday
    ? -GAME_CONFIG.VOUCH_TRUST_LOSS
    : GAME_CONFIG.VOUCH_TRUST_GAIN;
}

export type BotDowntimeChoice =
  | { type: "ACTIVITY"; kind: RoomActivity }
  | { type: "PATCH_UP" }
  | { type: "SHARE_FOOD" }
  | { type: "BONES" }
  | { type: "VOUCH"; targetId: string }
  | { type: "LOOK"; direction: LookDirection };

/**
 * What a bot does with a quiet moment. It is given only what a person in its
 * seat can see: its own vitals and side, the cellmate, and neighbours' marks.
 */
export function chooseBotDowntime(
  input: {
    alignment?: string | null;
    self: ActivityInmate & { pocketRations: number };
    used: readonly string[] | undefined;
    skips?: readonly string[];
    floor: number;
    totalFloors: number;
    cellmate?: { hp: number; hunger: number; energy: number; used?: readonly string[] } | null;
    neighbours: readonly { id: string; repTier?: RepTier; seenStealing: boolean }[];
  },
  rng: () => number = Math.random
): BotDowntimeChoice | null {
  const { self, cellmate, used, skips } = input;
  const may = (action: string) => !skips?.includes(action);
  if (rng() > 0.45) return null;

  const order = input.alignment !== "RAVAGERS";
  const options: { weight: number; choice: BotDowntimeChoice }[] = [];
  const offer = (action: FreeAction, weight: number, choice: BotDowntimeChoice) => {
    if (weight > 0 && may(action) && !freeActionBlocker(used, action)) {
      options.push({ weight, choice });
    }
  };
  const room = (kind: RoomActivity, weight: number) => {
    if (!roomActivityBlocker(kind, self)) offer(kind, weight, { type: "ACTIVITY", kind });
  };

  room("REST", self.energy < 60 ? 4 : 0);
  room("WASH", self.energy >= 25 ? 3 : 0);
  room("SEARCH", self.hp > 30 && (self.hunger < 60 || self.energy < 40) ? 2 : 0.3);
  room("LISTEN", self.energy >= 60 ? 0.6 : 0);

  if (cellmate) {
    if (cellmate.hp <= 100 - GAME_CONFIG.PATCH_HP_GAIN / 2 && self.energy >= GAME_CONFIG.PATCH_ENERGY_COST + 10) {
      offer("PATCH_UP", order ? 2.5 : 1, { type: "PATCH_UP" });
    }
    if (self.pocketRations > 0 && cellmate.hunger < GAME_CONFIG.SHARE_DEED_HUNGER && self.hunger >= 40) {
      offer("SHARE_FOOD", order ? 3 : 0.6, { type: "SHARE_FOOD" });
    }
    if (
      self.energy >= 30 &&
      cellmate.energy >= GAME_CONFIG.BONES_STAKE &&
      !freeActionBlocker(cellmate.used, "BONES")
    ) {
      offer("BONES", 0.8, { type: "BONES" });
    }
  }
  const trusted = input.neighbours.find(
    (n) => (n.repTier ?? "CLEAN") !== "CLEAN" && !n.seenStealing
  );
  if (trusted && self.energy >= GAME_CONFIG.VOUCH_ENERGY_COST + 20) {
    offer("VOUCH", 0.7, { type: "VOUCH", targetId: trusted.id });
  }
  // Looking costs nothing; the ORDER does it to find thieves
  if (may("LOOK")) {
    for (const direction of ["ABOVE", "BELOW"] as const) {
      if (neighbourFloor(input.floor, direction, input.totalFloors) !== null) {
        options.push({ weight: order ? 1.2 : 0.4, choice: { type: "LOOK", direction } });
      }
    }
  }

  let pick = rng() * options.reduce((sum, o) => sum + o.weight, 0);
  for (const o of options) {
    pick -= o.weight;
    if (pick <= 0) return o.choice;
  }
  return null;
}

export interface Looker extends DowntimeInmate {
  look?: { direction: LookDirection; mark: DowntimeMark } | null;
}

/** Floor an inmate is looking into right now, or null. */
export function lookedFloor(
  room: DowntimeRoom & { totalFloors: number },
  p: Looker,
  now: number
): number | null {
  if (!p.look || isInterrupted(p.look.mark, room, p, now)) return null;
  return neighbourFloor(p.floor, p.look.direction, room.totalFloors);
}

export interface Wager<TId> {
  id: string;
  day: number;
  fromId: TId;
  toId: TId;
  status: "OFFERED" | "PICKING" | "DONE";
  endsAt: number;
  fromPick?: BonesPick | null;
  toPick?: BonesPick | null;
  fromMark: DowntimeMark;
  toMark: DowntimeMark;
}

/** The wager an inmate is in, while both sides have stayed put. */
export function liveWager<TId, W extends Wager<TId>>(
  room: DowntimeRoom,
  wagers: readonly W[] | undefined,
  id: TId,
  find: (id: TId) => DowntimeInmate | undefined,
  now: number
): W | null {
  const stayed = (mark: DowntimeMark, who: TId) => {
    const p = find(who);
    return Boolean(p) && !isInterrupted(mark, room, p!, now);
  };
  return (
    wagers?.find(
      (w) =>
        w.status !== "DONE" &&
        (w.fromId === id || w.toId === id) &&
        stayed(w.fromMark, w.fromId) &&
        stayed(w.toMark, w.toId)
    ) ?? null
  );
}

export interface ViewedInmate<TId> extends Looker {
  id: TId;
  nickname: string;
  slotIndex: number;
  posX?: number;
  posY?: number;
  facing?: string;
  pose?: string;
  poseUntil?: number;
  lastAction: string;
  brawlUsedThisLockdown?: boolean;
  repTier?: RepTier;
  bloodStained?: boolean;
}

/** The private downtime parts of one viewer's room state. */
export function downtimeView<TId>(
  room: DowntimeRoom & { totalFloors: number },
  inmates: readonly ViewedInmate<TId>[],
  wagers: readonly Wager<TId>[] | undefined,
  selfId: TId,
  now: number
): { look: ClientLookView | null; watchedFrom: LookDirection[]; bones: ClientBonesView | null } {
  const find = (id: TId) => inmates.find((p) => p.id === id);
  const self = find(selfId)!;
  const floor = lookedFloor(room, self, now);
  const look: ClientLookView | null =
    floor === null
      ? null
      : {
          direction: self.look!.direction,
          floor,
          slabHere: room.phase === "DROP" && room.slabFloor === floor,
          inmates: inmates
            .filter((p) => p.floor === floor)
            .sort((a, b) => a.slotIndex - b.slotIndex)
            .map((p) => ({
              id: String(p.id),
              nickname: p.nickname,
              alive: p.alive,
              slotIndex: p.slotIndex,
              posX: p.posX ?? 0,
              posY: p.posY ?? 148,
              facing: (p.facing ?? "UP") as PlayerFacing,
              pose: (!p.alive ? "DEAD" : now < (p.poseUntil ?? 0) ? (p.pose ?? "IDLE") : "IDLE") as PlayerPose,
              poseUntil: p.poseUntil ?? 0,
              lastAction: projectPublicLastAction(p.lastAction, Boolean(p.brawlUsedThisLockdown)),
              repTier: p.repTier ?? "CLEAN",
              bloodStained: Boolean(p.bloodStained),
            })),
        };

  const watchedFrom: LookDirection[] = [];
  for (const p of inmates) {
    if (p.id === selfId || lookedFloor(room, p, now) !== self.floor) continue;
    const from = p.floor < self.floor ? "ABOVE" : "BELOW";
    if (!watchedFrom.includes(from)) watchedFrom.push(from);
  }

  const live = liveWager(room, wagers, selfId, find, now);
  const shown =
    live ??
    wagers?.find(
      (w) =>
        (w.fromId === selfId || w.toId === selfId) &&
        w.status === "DONE" &&
        w.day === room.day &&
        w.fromMark.phase === room.phase
    );
  let bones: ClientBonesView | null = null;
  if (shown) {
    const mine = shown.fromId === selfId;
    const done = shown.status === "DONE";
    const winner = done ? bonesWinner(shown.fromPick, shown.toPick) : null;
    const otherId = mine ? shown.toId : shown.fromId;
    bones = {
      status: shown.status,
      opponentId: String(otherId),
      opponentName: find(otherId)?.nickname ?? "UNKNOWN",
      offeredBySelf: mine,
      endsAt: shown.endsAt,
      ownPick: (mine ? shown.fromPick : shown.toPick) ?? null,
      opponentPick: done ? ((mine ? shown.toPick : shown.fromPick) ?? null) : null,
      result:
        winner === null ? null : winner === 0 ? "DRAW" : (winner === 1) === mine ? "WON" : "LOST",
    };
  }
  return { look, watchedFrom, bones };
}
