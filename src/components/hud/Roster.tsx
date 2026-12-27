"use client";

import React, { useEffect } from "react";
import { HeadIcon, JobIcon } from "@/components/icons/PrisonIcons";
import { rosterFor, type Job } from "@/game/rules";
import { useI18n } from "@/i18n/react";
import { Key } from "./parts";

const TONES = {
  bone: "text-pit-bone border-pit-bone",
  blood: "text-pit-alarm border-pit-blood",
  amber: "text-pit-amber border-pit-amber",
} as const;

function Side({
  tone,
  count,
  word,
  heads,
  note = "",
  jobs,
  delay,
  wide = false,
  className = "",
}: {
  tone: keyof typeof TONES;
  count: React.ReactNode;
  word: string;
  heads: React.ReactNode;
  note?: string;
  jobs: readonly Job[];
  delay: number;
  /** Room for the jobs side by side. */
  wide?: boolean;
  className?: string;
}) {
  const { m } = useI18n();
  return (
    <section aria-label={word} className={`min-w-0 ${className}`}>
      <div className={`pit-rise flex flex-col-reverse border-b-4 pb-2 sm:flex-col touch:border-b-[3px] land:flex-col land:pb-1 ${TONES[tone]}`} style={{ animationDelay: `${delay}s` }}>
        <div className="hidden items-end sm:flex land:flex">{heads}</div>
        <h2 className="flex items-end gap-3 whitespace-nowrap font-display uppercase leading-none sm:mt-4 land:mt-1.5 land:gap-2">
          <span className="text-8xl tabular-nums touch:text-5xl land:text-4xl">{count}</span>
          <span className="pb-1 text-5xl touch:text-3xl land:pb-0 land:text-2xl">{word}</span>
          <span className="ml-auto flex items-end self-end sm:hidden land:hidden">{heads}</span>
        </h2>
      </div>
      <div className="pit-rise" style={{ animationDelay: `${delay + 1.2}s` }}>
        {note && <p className={`mt-3 font-display text-2xl uppercase leading-none touch:mt-2 touch:text-lg land:mt-1.5 land:text-base ${TONES[tone]}`}>{note}</p>}
        <ul className={`mt-4 grid gap-x-8 gap-y-4 touch:mt-2.5 touch:gap-y-2 land:mt-2 land:gap-x-4 ${wide ? "grid-cols-2 touch:gap-x-3" : ""}`}>
          {jobs.map((job) => (
            <li key={job} className="flex items-start gap-3 touch:gap-2.5">
              <JobIcon job={job} className={`h-10 w-10 shrink-0 touch:h-6 touch:w-6 land:h-5 land:w-5 ${TONES[tone]}`} />
              <div className="min-w-0">
                {/* The bait is its own headline */}
                {job !== "BAIT" && <div className="font-display text-2xl uppercase leading-none text-pit-bone xl:text-3xl touch:text-xl land:text-lg">{m.jobs[job].short}</div>}
                <p className="mt-1 font-mono text-sm leading-snug xl:text-base xl:leading-snug text-pit-bone/85 touch:mt-0.5 touch:text-[13px] touch:leading-tight">{m.jobs[job].line}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Who could be in the pit, and never who is. Everybody sees the same card. */
export function RosterCard({ players, className = "" }: { players: number; className?: string }) {
  const { m, fmt } = useI18n();
  const r = rosterFor(players);
  const head = "h-16 min-w-0 flex-[0_1_3.4rem] touch:h-9 touch:flex-[0_1_1.7rem] land:h-8 land:flex-[0_1_1.6rem]";
  const row = (n: number, el: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => el(i));
  return (
    <div
      className={`grid w-full items-start gap-x-12 gap-y-5 land:gap-x-6 ${
        r.maybeBait ? "sm:grid-cols-[1.9fr_1.1fr_0.95fr]" : "sm:grid-cols-[1.8fr_1fr]"
      } ${className}`}
    >
      <Side
        tone="bone"
        count={r.inmates}
        word={r.inmates === 1 ? m.common.inmate : m.common.inmates}
        heads={row(r.inmates, (i) => (
          <HeadIcon key={i} className={head} />
        ))}
        note={r.jobs === 1 ? m.roster.oneOfThese : fmt(m.roster.manyOfThese, { n: r.jobs })}
        jobs={r.inmateJobs}
        delay={0.1}
        wide
      />
      <Side
        tone="blood"
        count={r.gluttons}
        word={r.gluttons === 1 ? m.common.glutton : m.common.gluttons}
        heads={row(r.gluttons, (i) => (
          <HeadIcon key={i} mouth className={head} />
        ))}
        jobs={r.gluttonJobs}
        delay={0.6}
      />
      {r.maybeBait && (
        <Side
          tone="amber"
          count="1"
          word={m.roster.baitQ}
          heads={<HeadIcon asks className={head} />}
          note={fmt(m.roster.maybeBait, { n: r.inmates })}
          jobs={["BAIT"]}
          delay={1.1}
        />
      )}
    </div>
  );
}

/** The same card, opened by hand. */
export function RosterSheet({ players, onClose }: { players: number; onClose: () => void }) {
  const { m } = useI18n();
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
    <div role="dialog" aria-modal="true" aria-label={m.roster.dialogAria} className="pit-scroll pointer-events-auto absolute inset-0 z-30 overflow-y-auto bg-pit-void/95" onClick={onClose}>
      <div className="mx-auto flex min-h-full max-w-7xl flex-col items-center justify-center gap-10 px-10 py-8 touch:gap-5 touch:px-5 touch:py-4 land:gap-3 land:py-3">
        <RosterCard players={players} />
        <Key autoFocus className="min-h-14 min-w-44 px-8 text-2xl land:min-h-11" onClick={onClose}>
          {m.common.back}
        </Key>
      </div>
    </div>
  );
}
