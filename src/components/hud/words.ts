import { JOBS, NOTES, RULES } from "@/game/rules";
import type { Intel, PitView } from "@/game/types";

export function nameOf(view: PitView, id: string | null | undefined): string {
  if (!id) return "";
  return id === view.me.id ? "YOU" : (view.players.find((p) => p.id === id)?.name ?? "?");
}

/** Everything a slip of news can say, as short as it goes. */
export function intelText(view: PitView, i: Intel): string {
  const who = i.targetId ? nameOf(view, i.targetId) : "";
  switch (i.kind) {
    case "WEIGHED_HEAVY":
      return `${who}: HEAVY`;
    case "WEIGHED_LIGHT":
      return `${who}: LIGHT`;
    case "COUNTED":
      return `${who} ATE ${i.n || "NOTHING"}`;
    case "FAKE_PLATE":
      return "THAT PLATE WAS EMPTY";
    case "ROTTEN_PLATE":
      return "THAT FOOD WAS ROTTEN";
    case "NOTE_PAID":
      return `NOTE DONE. +${RULES.LIFE_NOTE} LIFE`;
    case "FORGED":
      return "FAKE PLATE SET";
    case "PLANTED":
      return `${who} HAS YOUR STONE`;
    case "STONE":
      return "THERE IS A STONE IN YOUR POCKET";
  }
}

/** Good for the reader, bad for the reader, or just a fact. */
export function intelTone(i: Intel): "GOOD" | "BAD" | "FACT" {
  if (i.kind === "NOTE_PAID" || i.kind === "FORGED" || i.kind === "PLANTED") return "GOOD";
  if (i.kind === "FAKE_PLATE" || i.kind === "ROTTEN_PLATE" || i.kind === "STONE") return "BAD";
  return "FACT";
}

export const noteText = (view: PitView) => (view.me.note ? NOTES[view.me.note].order : "");

/** What this player would claim to be: their own job, a glutton's cover, and nothing at all for the bait. */
export const publicJob = (view: PitView) =>
  view.me.role === "GLUTTON" ? (view.me.cover ?? "NONE") : view.me.job === "BAIT" ? "NONE" : view.me.job;
export const jobTitle = (view: PitView) => JOBS[view.me.job].title;

/** The food reaches you from below on an upside-down day. */
export const foodSide = (view: PitView) => (view.twist === "INVERTED" ? "BELOW" : "ABOVE");
