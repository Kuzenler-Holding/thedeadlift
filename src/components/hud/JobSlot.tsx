"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import { JobIcon, LockIcon, TickIcon } from "@/components/icons/PrisonIcons";
import { jobSlot, jobWhen } from "@/game/jobs";
import type { Job } from "@/game/rules";
import type { PitView } from "@/game/types";
import { typingIn } from "@/lib/typingIn";
import { useI18n } from "@/i18n/react";
import { Keycap } from "./parts";
import { nameOf } from "./words";

/** The key of every job there is. */
export const JOB_KEY = "G";

/**
 * Your job, always in the same corner. A lit key: press it. A dark one says what is missing.
 * Jobs that work by themselves are a badge, not a key.
 */
export function JobSlot({
  view,
  ctx,
  controls,
  pickedId = null,
  className = "",
}: {
  view: PitView;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  pickedId?: string | null;
  className?: string;
}) {
  const { locale, m, fmt } = useI18n();
  const [no, setNo] = useState(0);
  const s = jobSlot(view, ctx, pickedId);
  const { job, role } = view.me;
  const locked = useRef(false);
  locked.current = !!s && s.mode !== "READY";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (locked.current && e.key.toUpperCase() === JOB_KEY && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typingIn(e.target)) setNo((n) => n + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!s) return null;

  const icon = (extra: string) => <JobIcon job={job} className={`h-10 w-10 shrink-0 land:h-8 land:w-8 ${extra}`} />;
  const small = "font-display text-base leading-none tracking-wide touch:text-sm";
  const big = "font-display text-2xl leading-none touch:text-xl";
  const rows = "flex min-h-16 items-center gap-3 px-4 text-left uppercase land:min-h-14";

  if (s.mode === "PASSIVE") {
    return (
      <div className={`pit-onscene ${rows} border-l-4 border-pit-signal bg-pit-void/70 ${className}`}>
        {icon("text-pit-signal")}
        <span className="flex flex-col gap-1.5">
          <span className={`${big} text-pit-bone`}>{m.jobs[job].short}</span>
          <span className={`${small} text-pit-signal`}>{m.job.always}</span>
        </span>
      </div>
    );
  }
  // A job that works by itself has a name but nothing to press
  const verb = m.job.does[job as keyof typeof m.job.does] ?? m.jobs[job].short;
  if (s.mode === "READY") {
    const at = s.targetId && m.job.doesTo[job as keyof typeof m.job.doesTo];
    return (
      <button
        type="button"
        data-tone={role === "GLUTTON" ? "blood" : "bone"}
        className={`pit-key pit-hold pit-lit pointer-events-auto justify-start! ${rows} ${className}`}
        onPointerDown={(e) => {
          e.preventDefault();
          controls.current?.job();
        }}
        onClick={(e) => e.detail === 0 && controls.current?.job()}
        onContextMenu={(e) => e.preventDefault()}
      >
        {icon("")}
        <span className={big}>{at ? fmt(at, { name: nameOf(view, s.targetId, locale) }) : verb}</span>
        <Keycap>{JOB_KEY}</Keycap>
      </button>
    );
  }
  const used = s.mode === "USED";
  return (
    <button
      type="button"
      aria-disabled="true"
      data-tone="off"
      className={`pit-key pointer-events-auto justify-start! ${rows} ${className}`}
      onClick={() => setNo((n) => n + 1)}
    >
      <span key={no} className={`flex items-center gap-3 ${no ? "pit-no" : ""}`}>
        <span className="relative">
          {icon("opacity-45")}
          {used ? <TickIcon className="absolute -bottom-1 -right-1 h-5 w-5 text-pit-bone" /> : <LockIcon className="absolute -bottom-1 -right-1 h-5 w-5 text-pit-amber" />}
        </span>
        <span className="flex flex-col gap-1.5">
          <span className={`${big} text-pit-bone/60 ${used ? "line-through decoration-2" : ""}`}>{verb}</span>
          <span className={`${small} ${used ? "text-pit-bone/85" : "text-pit-amber"}`}>
            {used ? (s.when === "DAY" || s.when === "ALWAYS" ? m.job.usedToday : m.job.usedTonight) : m.job.why[s.why]}
          </span>
        </span>
      </span>
    </button>
  );
}

/** When and how often, for the card in the morning and the notebook. */
export function JobWhenLine({ job, className = "" }: { job: Job; className?: string }) {
  const { m } = useI18n();
  const when = jobWhen(job);
  if (!when) return null;
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      {when !== "ALWAYS" && <Keycap>{JOB_KEY}</Keycap>}
      {m.job.when[when]}
    </span>
  );
}
