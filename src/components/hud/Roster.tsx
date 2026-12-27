"use client";

import React, { useEffect, useRef } from "react";
import { HeadIcon, JobIcon } from "@/components/icons/PrisonIcons";
import { GLUTTON_JOBS, INMATE_JOBS, rosterFor, type Job } from "@/game/rules";
import type { Deck } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { Key } from "./parts";

/** Which side a job is on, in the colour that side has everywhere. */
const toneOf = (job: Job) => (job === "BAIT" ? "text-pit-amber" : GLUTTON_JOBS.includes(job) ? "text-pit-alarm" : "text-pit-bone");

/** Inmates first, then gluttons, then the bait, so the order says nothing about who was dealt first. */
const ORDER: readonly Job[] = [...INMATE_JOBS, ...GLUTTON_JOBS, "BAIT"];
const sorted = (jobs: readonly Job[]) => [...jobs].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

function Side({ count, word, mouth = false }: { count: number; word: string; mouth?: boolean }) {
  return (
    <section
      aria-label={`${count} ${word}`}
      className={`flex min-w-0 items-end gap-4 border-b-4 pb-2 touch:gap-2 touch:border-b-[3px] land:pb-1 ${mouth ? "border-pit-blood text-pit-alarm" : "border-pit-bone text-pit-bone"}`}
    >
      <h2 className="flex items-end gap-3 whitespace-nowrap font-display uppercase leading-none touch:gap-1.5">
        <span className="text-8xl tabular-nums touch:text-5xl land:text-4xl">{count}</span>
        <span className="pb-1 text-5xl touch:pb-0.5 touch:text-2xl">{word}</span>
      </h2>
      <span className="ml-auto flex min-w-0 items-end touch:hidden">
        {Array.from({ length: count }, (_, i) => (
          <HeadIcon key={i} mouth={mouth} className="h-14 min-w-0 flex-[0_1_2.6rem]" />
        ))}
      </span>
    </section>
  );
}

function Jobs({ title, note = "", jobs, hidden = 0, cols, delay, className = "" }: {
  title: string; note?: string; jobs: readonly Job[]; hidden?: number; cols: string; delay: number; className?: string;
}) {
  const { m } = useI18n();
  const row = (key: string, icon: React.ReactNode, tone: string, name: string, line: string) => (
    <li key={key} className="flex items-start gap-3 touch:gap-2.5">
      <span className={`shrink-0 ${tone}`}>{icon}</span>
      <div className="min-w-0">
        <div className={`font-display text-2xl uppercase leading-none xl:text-3xl touch:text-xl land:text-lg ${tone}`}>{name}</div>
        <p className="mt-1 font-mono text-sm leading-snug text-pit-bone/90 xl:text-base xl:leading-snug touch:mt-0.5 touch:text-[13px] touch:leading-tight">{line}</p>
      </div>
    </li>
  );
  const art = "h-10 w-10 touch:h-7 touch:w-7 land:h-6 land:w-6";
  return (
    <section aria-label={title} className={`pit-rise min-w-0 ${className}`} style={{ animationDelay: `${delay}s` }}>
      <h3 className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-display text-3xl uppercase leading-none text-pit-signal touch:text-2xl land:text-xl">{title}</span>
        {note && <span className="font-mono text-base text-pit-bone/85 touch:text-[13px]">{note}</span>}
      </h3>
      <ul className={`mt-4 grid gap-x-8 gap-y-5 touch:mt-2.5 touch:gap-y-2.5 land:mt-2 land:gap-x-4 ${cols}`}>
        {sorted(jobs).map((job) => row(job, <JobIcon job={job} className={art} />, toneOf(job), m.jobs[job].short, m.jobs[job].line))}
        {hidden > 0 && row("?", <HeadIcon asks className={art} />, "text-pit-signal", m.roster.hidden, m.roster.hiddenLine)}
      </ul>
    </section>
  );
}

/**
 * Who is in the pit, as far as anybody is told. In a match: its deck. In the lobby: everything a pit of
 * this size could draw. Everybody sees the same card.
 */
export function RosterCard({ players, deck, className = "" }: { players: number; deck?: Deck; className?: string }) {
  const { m } = useI18n();
  const r = rosterFor(players);
  return (
    <div className={`w-full ${className}`}>
      <div className="pit-rise grid grid-cols-[1.5fr_1fr] gap-x-12 touch:gap-x-5">
        <Side count={r.inmates} word={r.inmates === 1 ? m.common.inmate : m.common.inmates} />
        <Side mouth count={r.gluttons} word={r.gluttons === 1 ? m.common.glutton : m.common.gluttons} />
      </div>
      {deck ? (
        <div className="mt-9 grid gap-x-14 gap-y-9 sm:grid-cols-[1fr_2.4fr] touch:mt-5 touch:gap-y-5 land:mt-3 land:gap-x-7">
          <Jobs title={m.roster.sure} jobs={deck.sure} cols="grid-cols-1" delay={0.5} />
          <Jobs title={m.roster.maybe} note={m.roster.lies} jobs={deck.maybe} hidden={deck.hidden} cols="sm:grid-cols-2 lg:grid-cols-3 land:grid-cols-3" delay={1.1} />
        </div>
      ) : (
        <Jobs
          title={m.roster.pool}
          jobs={[...r.inmateJobs, ...r.gluttonJobs, ...(r.maybeBait ? ["BAIT" as const] : [])]}
          cols="sm:grid-cols-2 lg:grid-cols-4 land:grid-cols-3"
          delay={0.2}
          className="mt-9 touch:mt-5 land:mt-3"
        />
      )}
    </div>
  );
}

/** The same card, opened by hand. */
export function RosterSheet({ players, deck, onClose }: { players: number; deck?: Deck; onClose: () => void }) {
  const { m } = useI18n();
  const sheet = useRef<HTMLDivElement>(null);
  // Focus on the button would open a long list at its end
  useEffect(() => sheet.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div ref={sheet} tabIndex={-1} role="dialog" aria-modal="true" aria-label={m.roster.dialogAria} className="pit-scroll outline-none pointer-events-auto absolute inset-0 z-30 overflow-y-auto bg-pit-void/95" onClick={onClose}>
      <div className="mx-auto flex min-h-full max-w-7xl flex-col items-center justify-center gap-10 px-10 py-8 touch:gap-5 touch:px-5 touch:py-4 land:gap-3 land:py-3">
        <RosterCard players={players} deck={deck} />
        {/* On its own ground, or it sits on the last line of a long list */}
        <div className="sticky bottom-0 -mb-8 flex w-full justify-center bg-pit-void py-4 touch:-mb-4 touch:py-3 land:-mb-3 land:py-2">
          <Key className="min-h-14 min-w-44 px-8 text-2xl land:min-h-11" onClick={onClose}>
            {m.common.back}
          </Key>
        </div>
      </div>
    </div>
  );
}
