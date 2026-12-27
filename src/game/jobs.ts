/** What a player can do with their job right now, and what is still missing. Read by the key on screen and by the marks in the picture. */
import { NIGHT_PICKS, RULES, type Job } from "./rules";
import type { PitView } from "./types";

/** When a job does something: by hand in the cells, by hand on the lift, or by itself. */
export type JobWhen = "DAY" | "NIGHT" | "ALWAYS";

export type JobWhy =
  | "IN_THE_CELLS" | "ON_THE_LIFT" | "WHEN_THEY_TALK" | "NOT_NOW"
  | "TO_THE_EDGE" | "TO_THE_TABLE" | "WAIT_FOR_FOOD" | "EMPTY_PLATE" | "FOOD_GONE" | "TABLE_IN_THE_WAY" | "GET_OFF"
  | "CLOSER" | "NOBODY_HERE" | "LAST_LEVEL" | "TOP_LEVEL" | "PICK" | "NO_TOMORROW";

export type JobSlotState =
  | { mode: "PASSIVE" }
  | { mode: "USED"; when: JobWhen }
  | { mode: "LOCKED"; why: JobWhy }
  | { mode: "READY"; targetId: string | null };

const BY_DAY: readonly Job[] = ["FORGER", "SMUGGLER", "GREASER", "CLIMBER"];

/** Null for whoever has nothing of the kind: no job, or the bait, whose errand has its own line. */
export function jobWhen(job: Job): JobWhen | null {
  if (job === "NONE" || job === "BAIT") return null;
  if (BY_DAY.includes(job)) return "DAY";
  return job === "WEIGHER" || NIGHT_PICKS.includes(job) ? "NIGHT" : "ALWAYS";
}

/** What is within reach of the body on screen. */
export interface JobReach {
  forge: boolean;
  grease: boolean;
  climb: boolean;
  riding: boolean;
  plantTarget: string | null;
  weighTarget: string | null;
}

/** What the job key shows right now: go, or the one thing that is still missing. */
export function jobSlot(view: PitView, reach: JobReach, pickedId: string | null): JobSlotState | null {
  const { me, slab } = view;
  const when = me.alive ? jobWhen(me.job) : null;
  if (!when) return null;
  if (me.jobUsed) return { mode: "USED", when };
  if (when === "ALWAYS") return { mode: "PASSIVE" };
  const locked = (why: JobWhy): JobSlotState => ({ mode: "LOCKED", why });
  const ready = (targetId: string | null = null): JobSlotState => ({ mode: "READY", targetId });

  if (when === "NIGHT") {
    if (me.job !== "WEIGHER" && me.job !== "CLERK" && view.day >= RULES.MAX_DAYS) return locked("NO_TOMORROW");
    if (view.phase !== "LIFT") return locked("ON_THE_LIFT");
    if (!me.canUseJob) return locked(view.stage === "SWEAR" ? "WHEN_THEY_TALK" : "NOT_NOW");
    if (me.job === "WEIGHER") return reach.weighTarget ? ready(reach.weighTarget) : locked("CLOSER");
    return pickedId ? ready(pickedId) : locked("PICK");
  }

  if (view.phase !== "FEED") return locked("IN_THE_CELLS");
  if (me.job === "GREASER" && me.floor >= view.floors) return locked("LAST_LEVEL");
  if (me.job === "CLIMBER" && me.floor <= 1) return locked("TOP_LEVEL");
  if (reach.riding || me.riding) return locked("GET_OFF");
  const here = slab.where === "HERE";
  switch (me.job) {
    case "FORGER":
      if (reach.forge) return ready();
      if (!here) return locked(slab.where === "BELOW" ? "FOOD_GONE" : "WAIT_FOR_FOOD");
      return locked(slab.plates?.some((p) => p.state === "GONE") ? "TO_THE_TABLE" : "EMPTY_PLATE");
    case "SMUGGLER":
      if (reach.plantTarget) return ready(reach.plantTarget);
      return locked(stoneable(view).length ? "CLOSER" : "NOBODY_HERE");
    case "GREASER":
      return reach.grease ? ready() : locked(here ? "TABLE_IN_THE_WAY" : "TO_THE_EDGE");
    default:
      return reach.climb ? ready() : locked(here ? "TABLE_IN_THE_WAY" : "NOT_NOW");
  }
}

/** Whose pocket the stone could go into. */
export function stoneable(view: PitView): string[] {
  return view.players.filter((p) => p.id !== view.me.id && p.alive && p.floor === view.me.floor && p.role !== "GLUTTON").map((p) => p.id);
}

/** Everybody the job could be used on tonight or in this cell: they get a mark over the head. */
export function jobTargets(view: PitView): string[] {
  const { me } = view;
  if (me.canPlant) return stoneable(view);
  return me.canUseJob ? view.players.filter((p) => p.alive && p.id !== me.id).map((p) => p.id) : [];
}
