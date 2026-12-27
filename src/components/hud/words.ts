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
    case "OATH_FALSE":
      return `${who} LIED`;
    case "OATH_TRUE":
      return `${who} TOLD THE TRUTH`;
    case "WINCH_JAMMED":
      return "SOMEBODY JAMMED IT";
    case "WINCH_FIXED":
      return "WINCH FIXED";
    case "JAMS_HEARD":
      return i.n ? `YOU HEARD ${i.n} ${i.n === 1 ? "JAM" : "JAMS"}` : "YOU HEARD NO JAMS";
    case "FAKE_PLATE":
      return "THAT PLATE WAS EMPTY";
    case "ROTTEN_PLATE":
      return "THAT FOOD WAS ROTTEN";
    case "NOTE_PAID":
      return `NOTE DONE. +${RULES.LIFE_NOTE} LIFE`;
    case "JAM_DONE":
      return "JAMMED";
    case "FORGED":
      return "FAKE PLATE SET";
  }
}

/** Good for the reader, bad for the reader, or just a fact. */
export function intelTone(i: Intel): "GOOD" | "BAD" | "FACT" {
  if (i.kind === "NOTE_PAID" || i.kind === "WINCH_FIXED" || i.kind === "JAM_DONE" || i.kind === "FORGED") return "GOOD";
  if (i.kind === "FAKE_PLATE" || i.kind === "ROTTEN_PLATE" || i.kind === "WINCH_JAMMED") return "BAD";
  return "FACT";
}

export const noteText = (view: PitView) => (view.me.note ? NOTES[view.me.note].order : "");

/** What this player would claim to be: their own job, or a glutton's cover. */
export const publicJob = (view: PitView) => (view.me.role === "GLUTTON" ? (view.me.cover ?? "NONE") : view.me.job);
export const jobTitle = (view: PitView) => JOBS[view.me.job].title;

/** The food reaches you from below on an upside-down day. */
export const foodSide = (view: PitView) => (view.twist === "INVERTED" ? "BELOW" : "ABOVE");
