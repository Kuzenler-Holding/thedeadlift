"use client";

import React from "react";
import { JOBS } from "@/game/rules";
import type { PitView } from "@/game/types";
import { JobIcon } from "@/components/icons/PrisonIcons";
import { useNow } from "./parts";
import { intelText, intelTone, nameOf } from "./words";

const NEWS_MS = 4500;
/** What clears your name deserves a second look. */
const STONE_MS = 5000;

/** A slip of paper only you can read, for a few seconds. */
export function News({ view }: { view: PitView }) {
  const now = useNow(250);
  const last = view.me.intel.at(-1);
  if (!last || now - last.at > (last.kind === "STONE" ? STONE_MS : NEWS_MS)) return null;
  const tone = intelTone(last);
  return (
    <div className={`absolute inset-x-0 flex justify-center px-6 ${view.stage === "SWEAR" ? "top-[4%] touch:top-[9%] land:top-[3%]" : "top-[24%] land:top-[30%]"}`} role="status">
      <div
        key={last.at}
        className="pit-stamp pit-paper flex items-center gap-4 px-8 pb-5 pt-4 font-display text-4xl uppercase leading-none touch:text-3xl land:px-5 land:py-3 land:text-2xl"
        style={{ "--tilt": "-2deg" } as React.CSSProperties}
      >
        {last.kind === "STONE" && <JobIcon job="SMUGGLER" className="h-12 w-12 shrink-0 land:h-8 land:w-8" />}
        <span className={tone === "BAD" ? "text-[#8f1515]" : ""}>{intelText(view, last)}</span>
      </div>
    </div>
  );
}

/** Who you are and everything only you know. */
export function Notebook({ view, onClose }: { view: PitView; onClose: () => void }) {
  const { me } = view;
  const glutton = me.role === "GLUTTON";
  const bait = me.job === "BAIT";
  const partners = view.players.filter((p) => p.role === "GLUTTON" && p.id !== me.id && glutton);
  const days = [...new Set(me.intel.map((i) => i.day))].reverse();
  return (
    <div role="dialog" aria-modal="true" aria-label="What you know" className="pointer-events-auto absolute inset-0 z-10 grid place-items-center bg-pit-void/85 p-5" onClick={onClose}>
      <div className="pit-rise pit-paper pit-scroll max-h-[86dvh] w-full max-w-md overflow-y-auto px-9 py-9 land:px-7 land:py-5" style={{ rotate: "-0.8deg" }}>
        <div className={`font-display text-6xl uppercase leading-none land:text-4xl ${glutton ? "text-[#8f1515]" : ""}`}>{glutton ? "GLUTTON" : bait ? "THE BAIT" : "INMATE"}</div>
        {bait && <p className="mt-2 font-display text-2xl uppercase leading-none text-[#8a6100]">ALONE AGAINST EVERYBODY</p>}
        {partners.length > 0 && <p className="mt-2 font-mono text-base font-bold">With {partners.map((p) => p.name).join(", ")}</p>}
        {me.job !== "NONE" && (
          <p className="mt-4 font-mono text-base leading-snug">
            {!bait && <b className="block font-display text-2xl font-normal uppercase leading-none">{JOBS[me.job].title}</b>}
            {JOBS[me.job].line}
          </p>
        )}
        {glutton && me.cover && <p className="mt-4 font-mono text-base font-bold">Say you are {JOBS[me.cover].title.toLowerCase()}.</p>}
        {days.map((d) => (
          <div key={d} className="mt-5 border-t-2 border-[#1b1a15]/35 pt-2.5">
            <div className="font-display text-xl uppercase leading-none opacity-60">DAY {d}</div>
            {me.intel
              .filter((i) => i.day === d)
              .map((i) => (
                <p key={i.at + i.kind} className={`mt-1.5 font-mono text-base font-bold leading-tight ${intelTone(i) === "BAD" ? "text-[#8f1515]" : ""}`}>
                  {intelText(view, i)}
                </p>
              ))}
          </div>
        ))}
        {view.missing.length > 0 && (
          <p className="mt-5 border-t-2 border-[#1b1a15]/35 pt-2.5 font-mono text-base font-bold text-[#8f1515]">
            {view.missing.map((id) => nameOf(view, id)).join(", ")} FELL
          </p>
        )}
      </div>
    </div>
  );
}
