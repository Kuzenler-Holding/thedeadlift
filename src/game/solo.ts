/** Playing alone, nobody has to sit through the minutes in which there is nothing to do. */
import { advance, byId, nextWake, stopOrder } from "./engine";
import { RULES } from "./rules";
import type { GameState, PitView } from "./types";

type Feed = Pick<GameState, "floors" | "twist" | "phaseStartedAt">;

/** When the food reaches a level. Everybody can count, so this is no secret. */
export function foodAt(s: Feed, floor: number): number {
  return s.phaseStartedAt + RULES.SLAB_LEAD_MS + stopOrder(s).indexOf(floor) * (RULES.SLAB_STOP_MS + RULES.SLAB_TRAVEL_MS);
}

/** Leave this much of the wait, so the food is seen coming. */
const LEAD_IN = 3000;

/** The next moment that is worth being there for. Null when that is now. */
export function nextMoment(s: Feed & { phaseEndsAt: number }, floor: number, now: number): number | null {
  const food = foodAt(s, floor);
  if (now < food) return food - LEAD_IN - now > 4000 ? food - LEAD_IN : null;
  if (now < food + RULES.SLAB_STOP_MS) return null;
  return s.phaseEndsAt - now > 2000 ? s.phaseEndsAt : null;
}

export function canWait(view: PitView, now: number): boolean {
  return view.roomId === "LOCAL" && view.phase === "FEED" && view.me.alive && !view.me.riding && view.me.stunUntil <= now
    && nextMoment(view, view.me.floor, now) !== null;
}

/** Runs the match up to that moment and says when that is. Stops short if somebody lays hands on you. */
export function fastForward(s: GameState, id: string, now: number): number {
  const me = byId(s, id)!;
  const to = s.phase === "FEED" && me.alive && !me.riding ? nextMoment(s, me.floor, now) : null;
  if (to === null) return now;
  const known = s.seq;
  while (nextWake(s) <= to) {
    advance(s, nextWake(s));
    if (s.phase !== "FEED" || s.events.some((e) => e.id > known && e.targetId === id)) return s.clock;
  }
  return to;
}
