/**
 * Pure V4 fair-play rules (specs/RULES_V4_FAIR_PLAY.md, DEC-023).
 * Shared by the Convex backend and the offline engine. No Convex imports.
 */
import { GAME_CONFIG, type RepTier } from "../config/game";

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
    const match = /^CCTV PROOF \/\/ (.+?) (?:CAUGHT STEALING|STOLE) /.exec(text);
    if (match && match[1] !== viewer.nickname) seen.add(match[1]);
  }
  return seen;
}
