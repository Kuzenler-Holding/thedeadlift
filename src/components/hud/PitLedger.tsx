import React from "react";
import type { ClientRoomState } from "@/types/game";

/** Team score, refreshed at each blackout. */
export function LedgerScore({ ledger }: { ledger: ClientRoomState["ledger"] }) {
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tabular-nums">
      <span className="text-pit-signal">Order {ledger?.order ?? 0}</span>
      <span aria-hidden="true" className="text-pit-stencil">–</span>
      <span className="inline-flex items-center gap-1 text-pit-bone">
        {ledger?.ravagers ?? 0} Ravagers
        <span aria-hidden="true" className="w-1.5 h-1.5 bg-pit-blood" />
      </span>
    </span>
  );
}

/** The viewer's own goal for today, with its done state. */
export function DailyGoal({ self }: { self: ClientRoomState["self"] }) {
  if (!self.alive || !self.alignment) return null;
  const ravager = self.alignment === "RAVAGERS";
  const done = Boolean(self.scoringToday);
  const text = done
    ? ravager
      ? "Done. Stay unseen until blackout."
      : "Done. Your point lands at blackout."
    : ravager
      ? "Today: steal, and don't get caught."
      : "Today: share food or expose a thief.";
  return (
    <span
      className={`font-mono text-[11px] leading-tight ${
        done ? "text-pit-signal font-bold" : "text-pit-bone"
      }`}
    >
      {done ? "✓ " : "▸ "}
      {text}
    </span>
  );
}
