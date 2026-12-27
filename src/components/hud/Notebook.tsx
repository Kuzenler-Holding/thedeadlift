"use client";

import React from "react";
import type { PitView } from "@/game/types";
import { JobIcon } from "@/components/icons/PrisonIcons";
import { useI18n } from "@/i18n/react";
import { JobWhenLine } from "./JobSlot";
import { useNow } from "./parts";
import { intelText, intelTone, nameOf } from "./words";

const NEWS_MS = 4500;
/** What clears your name deserves a second look. */
const STONE_MS = 5000;

/** Never over the people or what they say. */
const PLACE = {
  SWEAR: "top-[4%] touch:top-[9%] land:top-[3%]",
  TALK: "justify-end! bottom-48 touch:bottom-[39dvh] touch:justify-center! land:bottom-16 land:left-[42%]",
  ELSE: "top-[24%] land:top-[30%]",
};

/** A slip of paper only you can read, for a few seconds. */
export function News({ view }: { view: PitView }) {
  const { locale } = useI18n();
  const now = useNow(250);
  const last = view.me.intel.at(-1);
  if (!last || now - last.at > (last.kind === "STONE" ? STONE_MS : NEWS_MS)) return null;
  const tone = intelTone(last);
  return (
    <div className={`absolute inset-x-0 flex justify-center px-6 ${PLACE[view.stage === "SWEAR" || view.stage === "TALK" ? view.stage : "ELSE"]}`} role="status">
      <div
        key={last.at}
        className="pit-stamp pit-paper flex items-center gap-4 px-8 pb-5 pt-4 font-display text-4xl uppercase leading-none touch:text-3xl land:px-5 land:py-3 land:text-2xl"
        style={{ "--tilt": "-2deg" } as React.CSSProperties}
      >
        {last.kind === "STONE" && <JobIcon job="SMUGGLER" className="h-12 w-12 shrink-0 land:h-8 land:w-8" />}
        <span className={tone === "BAD" ? "text-[#8f1515]" : ""}>{intelText(view, last, locale)}</span>
      </div>
    </div>
  );
}

/** Who you are and everything only you know. */
export function Notebook({ view, onClose }: { view: PitView; onClose: () => void }) {
  const { locale, m, fmt } = useI18n();
  const { me } = view;
  const glutton = me.role === "GLUTTON";
  const bait = me.job === "BAIT";
  const partners = view.players.filter((p) => p.role === "GLUTTON" && p.id !== me.id && glutton);
  const days = [...new Set(me.intel.map((i) => i.day))].reverse();
  return (
    <div role="dialog" aria-modal="true" aria-label={m.notebook.dialogAria} className="pointer-events-auto absolute inset-0 z-10 grid place-items-center bg-pit-void/85 p-5" onClick={onClose}>
      <div className="pit-rise pit-paper pit-scroll max-h-[86dvh] w-full max-w-md overflow-y-auto px-9 py-9 land:px-7 land:py-5" style={{ rotate: "-0.8deg" }}>
        <div className={`font-display text-6xl uppercase leading-none land:text-4xl ${glutton ? "text-[#8f1515]" : ""}`}>{glutton ? m.common.glutton : bait ? m.common.theBait : m.common.inmate}</div>
        {bait && <p className="mt-2 font-display text-2xl uppercase leading-none text-[#8a6100]">{m.wake.aloneAgainstAll}</p>}
        {partners.length > 0 && <p className="mt-2 font-mono text-base font-bold">{fmt(m.notebook.withPartners, { names: partners.map((p) => p.name).join(", ") })}</p>}
        {me.job !== "NONE" && (
          <p className="mt-4 font-mono text-base leading-snug">
            {!bait && <b className="block font-display text-2xl font-normal uppercase leading-none">{m.jobs[me.job].title}</b>}
            {m.jobs[me.job].line}
          </p>
        )}
        <JobWhenLine job={me.job} className="mt-2 font-display text-lg uppercase leading-none" />
        {glutton && me.cover && <p className="mt-4 font-mono text-base font-bold">{fmt(m.wake.coverLine, { job: m.jobs[me.cover].claim })}</p>}
        {days.map((d) => (
          <div key={d} className="mt-5 border-t-2 border-[#1b1a15]/35 pt-2.5">
            <div className="font-display text-xl uppercase leading-none opacity-60">{fmt(m.common.day, { n: d })}</div>
            {me.intel
              .filter((i) => i.day === d)
              .map((i) => (
                <p key={i.at + i.kind} className={`mt-1.5 font-mono text-base font-bold leading-tight ${intelTone(i) === "BAD" ? "text-[#8f1515]" : ""}`}>
                  {intelText(view, i, locale)}
                </p>
              ))}
          </div>
        ))}
        {view.missing.length > 0 && (
          <p className="mt-5 border-t-2 border-[#1b1a15]/35 pt-2.5 font-mono text-base font-bold text-[#8f1515]">
            {fmt(m.notebook.missingFell, { names: view.missing.map((id) => nameOf(view, id, locale)).join(", ") })}
          </p>
        )}
      </div>
    </div>
  );
}
