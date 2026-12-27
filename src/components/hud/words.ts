import { RULES } from "@/game/rules";
import type { Intel, PitView } from "@/game/types";
import { DEFAULT_LOCALE, MESSAGES, fmt, type Locale } from "@/i18n";

export function nameOf(view: PitView, id: string | null | undefined, locale: Locale = DEFAULT_LOCALE): string {
  if (!id) return "";
  return id === view.me.id ? MESSAGES[locale].common.you : (view.players.find((p) => p.id === id)?.name ?? "?");
}

/** Everything a slip of news can say, as short as it goes. */
export function intelText(view: PitView, i: Intel, locale: Locale = DEFAULT_LOCALE): string {
  const m = MESSAGES[locale];
  const who = i.targetId ? nameOf(view, i.targetId, locale) : "";
  switch (i.kind) {
    case "WEIGHED_HEAVY":
      return fmt(m.intel.WEIGHED_HEAVY, { who });
    case "WEIGHED_LIGHT":
      return fmt(m.intel.WEIGHED_LIGHT, { who });
    case "COUNTED":
      return fmt(m.intel.COUNTED, { who, n: i.n || m.common.nothing });
    case "FAKE_PLATE":
      return m.intel.FAKE_PLATE;
    case "ROTTEN_PLATE":
      return m.intel.ROTTEN_PLATE;
    case "NOTE_PAID":
      return fmt(m.intel.NOTE_PAID, { n: RULES.LIFE_NOTE });
    case "FORGED":
      return m.intel.FORGED;
    case "PLANTED":
      return fmt(m.intel.PLANTED, { who });
    case "STONE":
      return m.intel.STONE;
    case "PICKED":
      return fmt(view.me.job === "FIXER" ? m.intel.PICKED_BOTTOM : m.intel.PICKED_CELL, { who });
    case "CAUGHT":
      return fmt(m.intel.CAUGHT, { who });
    case "GREASED":
      return m.intel.GREASED;
    case "SLIPPED":
      return m.intel.SLIPPED;
  }
}

/** Good for the reader, bad for the reader, or just a fact. */
export function intelTone(i: Intel): "GOOD" | "BAD" | "FACT" {
  if (["NOTE_PAID", "FORGED", "PLANTED", "GREASED", "PICKED", "CAUGHT"].includes(i.kind)) return "GOOD";
  if (["FAKE_PLATE", "ROTTEN_PLATE", "STONE", "SLIPPED"].includes(i.kind)) return "BAD";
  return "FACT";
}

export const noteText = (view: PitView, locale: Locale = DEFAULT_LOCALE) =>
  view.me.note ? MESSAGES[locale].notes[view.me.note] : "";

/** What this player would claim to be: their own job, a glutton's cover, and nothing at all for the bait. */
export const publicJob = (view: PitView) =>
  view.me.role === "GLUTTON" ? (view.me.cover ?? "NONE") : view.me.job === "BAIT" ? "NONE" : view.me.job;
export const jobTitle = (view: PitView, locale: Locale = DEFAULT_LOCALE) =>
  MESSAGES[locale].jobs[view.me.job].title;

/** The food reaches you from below on an upside-down day. */
export const foodSide = (view: PitView) => (view.twist === "INVERTED" ? "BELOW" : "ABOVE");
