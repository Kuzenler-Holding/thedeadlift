"use client";

import React from "react";
import { SkullIcon } from "@/components/icons/PrisonIcons";
import { TWISTS } from "@/game/rules";
import type { PitView } from "@/game/types";
import { ClimbGauge, nameOf } from "./parts";

function Card({ children, tone = "bg-pit-void/85" }: { children: React.ReactNode; tone?: string }) {
  return (
    <div className={`absolute inset-0 grid place-items-center p-5 text-center ${tone}`} role="status">
      <div className="pit-slam flex max-w-3xl flex-col items-center">{children}</div>
    </div>
  );
}

function levelLine(view: PitView): string {
  const { floors, me, twist } = view;
  const before = twist === "INVERTED" ? floors - me.floor : me.floor - 1;
  if (before === 0) return "You eat first. Leave some.";
  if (before === floors - 1) return "You eat last. Pray they left something.";
  return before === 1 ? "One level eats before you." : `${before} levels eat before you.`;
}

export function WakeCard({ view }: { view: PitView }) {
  const { me, day } = view;
  const starved = view.starvedLastNight.map((id) => nameOf(view, id));
  const twist = TWISTS[view.twist];
  const partners = view.players.filter((p) => p.role === "GLUTTON" && p.id !== me.id).map((p) => p.name);
  const glutton = me.role === "GLUTTON";

  return (
    <Card>
      <div className="font-display text-7xl uppercase leading-none text-pit-bone sm:text-9xl">
        DAY {String(day).padStart(2, "0")}
      </div>

      {day === 1 && me.alive && (
        <div className={`mt-6 w-full px-5 py-4 ${glutton ? "bg-pit-blood" : "bg-pit-bone text-pit-void"}`}>
          <div className="font-display text-3xl uppercase leading-none sm:text-5xl">
            {glutton ? "YOU ARE A GLUTTON" : "YOU ARE AN INMATE"}
          </div>
          <p className="mx-auto mt-2 max-w-md font-mono text-sm font-medium sm:text-base">
            {glutton
              ? "Every plate you eat weighs double. Keep the lift from the surface. Don't get caught."
              : "Get the lift to the surface. Somebody here is making it heavier."}
          </p>
          {glutton && partners.length > 0 && (
            <p className="mt-2 font-mono text-sm font-bold">WITH YOU: {partners.join(", ")}</p>
          )}
        </div>
      )}

      {me.alive && (
        <div className="mt-6">
          <div className="font-display text-3xl uppercase leading-none text-pit-signal sm:text-5xl">
            YOU WOKE ON LEVEL {me.floor}
          </div>
          <p className="mt-2 font-mono text-sm text-pit-bone sm:text-base">{levelLine(view)}</p>
        </div>
      )}

      {view.twist !== "NONE" && (
        <div className="mt-6 border-t border-pit-amber pt-4">
          <div className="font-display text-2xl uppercase leading-none text-pit-amber sm:text-3xl">{twist.title}</div>
          <p className="mt-1.5 font-mono text-sm text-pit-bone sm:text-base">{twist.line}</p>
        </div>
      )}

      {starved.length > 0 && (
        <p className="mt-6 flex items-center gap-2 bg-pit-blood px-3 py-1.5 font-display text-xl uppercase text-pit-bone">
          <SkullIcon className="h-5 w-5 shrink-0" />
          {starved.join(", ")} STARVED LAST NIGHT
        </p>
      )}
    </Card>
  );
}

export function ReckoningCard({ view }: { view: PitView }) {
  const report = view.report;
  if (!report) return null;
  const thrown = view.players.find((p) => p.id === report.thrownId);
  const glutton = report.thrownRole === "GLUTTON";
  const moved = report.climbed > 0;

  return (
    <Card tone="bg-pit-void/70">
      {thrown ? (
        <>
          <div className="font-display text-5xl uppercase leading-none text-pit-bone sm:text-8xl">
            {thrown.id === view.me.id ? "THEY THREW YOU" : thrown.name}
          </div>
          {thrown.id !== view.me.id && (
            <div className="mt-1 font-display text-2xl uppercase text-pit-bone sm:text-4xl">THROWN OFF</div>
          )}
          <div
            className={`mt-4 px-4 py-2 font-display text-2xl uppercase sm:text-4xl ${
              glutton ? "bg-pit-signal text-pit-void" : "bg-pit-blood text-pit-bone"
            }`}
          >
            {`${thrown.id === view.me.id ? "YOU WERE" : "WAS"} ${glutton ? "A GLUTTON" : "NOT A GLUTTON"}`}
          </div>
        </>
      ) : (
        <div className="font-display text-5xl uppercase leading-none text-pit-bone sm:text-8xl">NOBODY FELL</div>
      )}

      <div className={`mt-8 font-display text-3xl uppercase sm:text-5xl ${moved ? "text-pit-signal" : "text-pit-alarm"}`}>
        {moved ? `CLIMBED ${report.climbed} ${report.climbed === 1 ? "LEVEL" : "LEVELS"}` : "THE LIFT STALLED"}
      </div>
      {!moved && <p className="mt-1 font-mono text-sm text-pit-bone">The cable snapped back. Everyone is hurt.</p>}
      <div className="mt-4 bg-pit-void px-3 py-2">
        <ClimbGauge height={view.height} surface={view.surface} gained={report.climbed} />
      </div>
    </Card>
  );
}
