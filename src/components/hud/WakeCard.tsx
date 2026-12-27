"use client";

import React, { useState } from "react";
import { DownIcon, JobIcon, PlateIcon, SkullIcon, UpIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { pitAudio } from "@/lib/audio";
import { NoteScrap } from "./FeedHud";
import { JobWhenLine } from "./JobSlot";
import { Portrait } from "./Portrait";
import { ReadyKey } from "./LiftTools";
import { RosterCard } from "./Roster";
import { Key, useBeats, type Act } from "./parts";
import { nameOf } from "./words";

/** One thing at a time. First morning: who could be here, who you are, where you woke up. After that: which day, where. */
export function WakeCard({ view, act }: { view: PitView; act: Act }) {
  const { m } = useI18n();
  const { me, day } = view;
  const news = view.starvedLastNight.length > 0 || view.twist !== "NONE";
  const auto = useBeats(view.phaseStartedAt, day === 1 ? [RULES.ROSTER_MS, RULES.ROSTER_MS + 7000] : [news ? 2800 : 1500]);
  const [pushed, setPushed] = useState(0);
  const last = !me.alive ? 0 : day === 1 ? 2 : 1;
  const step = Math.min(last, Math.max(auto, pushed));

  return (
    <div className={`absolute inset-0 transition-colors duration-300 ${step === last && me.alive ? "bg-pit-void/70" : "bg-pit-void/90"}`} role="status">
      {step === 0 &&
        (day === 1 ? (
          <div className="absolute inset-0 flex items-center justify-center px-10 pb-24 touch:px-5 touch:pb-20 land:pb-12">
            <RosterCard players={view.players.length} deck={view.deck} className="max-w-7xl" />
          </div>
        ) : (
          <Day view={view} />
        ))}
      {step === 1 && last === 2 && <Who view={view} />}
      {step === last && me.alive && step > 0 && <Where view={view} />}
      {me.alive && (
        <div className="absolute inset-x-0 bottom-[max(2.5rem,env(safe-area-inset-bottom))] flex justify-center land:bottom-3 land:justify-end land:pr-5">
          {step === last ? (
            <ReadyKey view={view} act={act} className="min-h-14 min-w-44 px-8 text-3xl land:min-h-12 land:text-2xl" />
          ) : (
            // A day card goes by itself
            day === 1 && <Key className="min-h-14 min-w-44 px-8 text-2xl land:min-h-12" onClick={() => {
                // The roster gives way to your own card early
                if (day === 1 && step === 0) pitAudio.playCard();
                else pitAudio.playClick();
                setPushed(step + 1);
              }}>
              {m.common.next}
            </Key>
          )}
        </div>
      )}
    </div>
  );
}

function Day({ view }: { view: PitView }) {
  const { locale, m, fmt } = useI18n();
  const twist = m.twists[view.twist];
  const starved = view.starvedLastNight.map((id) => nameOf(view, id, locale));
  const lastOne = view.day === view.maxDays;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-5 pb-16 text-center land:gap-3">
      <div className="pit-slam pit-stencil font-display text-[min(34vw,46vh)] uppercase leading-[0.9] text-pit-bone">
        {lastOne ? m.common.lastDay : fmt(m.common.day, { n: view.day })}
      </div>
      {view.twist !== "NONE" && (
        <div className="pit-rise bg-pit-amber px-6 py-3 text-pit-void" style={{ animationDelay: "0.35s" }}>
          <div className="font-display text-5xl uppercase leading-none touch:text-3xl">{twist.title}</div>
          <p className="mt-1.5 font-mono text-base font-semibold">{twist.line}</p>
        </div>
      )}
      {starved.length > 0 && (
        <p className="pit-rise flex items-center gap-3 font-display text-3xl uppercase leading-none text-pit-alarm touch:text-2xl" style={{ animationDelay: "0.7s" }}>
          <SkullIcon className="h-8 w-8 shrink-0" />
          {fmt(m.wake.starved, { names: starved.join(", ") })}
        </p>
      )}
    </div>
  );
}

function Who({ view }: { view: PitView }) {
  const { m, fmt } = useI18n();
  const { me } = view;
  const glutton = me.role === "GLUTTON";
  const bait = me.job === "BAIT";
  const look = view.players.find((p) => p.id === me.id)?.look ?? 0;
  const partners = view.players.filter((p) => p.role === "GLUTTON" && p.id !== me.id);
  const job = m.jobs[me.job];
  return (
    <div className="absolute inset-0 flex flex-col justify-center pb-16 land:pb-0">
      <div className={`pit-slam relative ${glutton ? "bg-pit-blood text-[#fff6ea]" : bait ? "bg-pit-amber text-pit-void" : "bg-pit-bone text-pit-void"}`}>
        <div className="mx-auto flex max-w-5xl items-end justify-between px-6">
          <div className="py-5 land:py-2">
            <div className="font-display text-3xl uppercase leading-none land:text-xl">{glutton ? m.wake.youAreA : bait ? m.wake.youAreThe : m.wake.youAreAn}</div>
            <div className="pit-stencil font-display text-[min(24vw,30vh)] uppercase leading-[0.95]">{glutton ? m.common.glutton : bait ? m.common.bait : m.common.inmate}</div>
          </div>
          <Portrait look={look} width={190} height={250} still={false} className="-mb-1 hidden shrink-0 sm:block land:hidden" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl px-6">
        {bait && (
          <div className="pit-rise mt-6 font-display text-5xl uppercase leading-none text-pit-amber touch:text-4xl land:mt-3 land:text-3xl" style={{ animationDelay: "0.2s" }}>
            {m.wake.aloneAgainstAll}
          </div>
        )}
        <p className="pit-rise mt-5 font-mono text-lg font-semibold text-pit-bone touch:text-base land:mt-3" style={{ animationDelay: "0.35s" }}>
          {bait ? (
            job.line
          ) : glutton ? (
            <>
              {fmt(m.wake.gluttonGoalLine1, { days: view.maxDays })}
              <br />
              {m.wake.gluttonGoalLine2}
            </>
          ) : (
            <>
              {fmt(m.wake.inmateGoalLine1, { days: view.maxDays })}
              <br />
              {m.wake.inmateGoalLine2}
            </>
          )}
        </p>
        <div className="mt-6 flex flex-wrap items-start gap-x-14 gap-y-5 land:mt-3">
          {me.job !== "NONE" && !bait && (
            <div className="pit-rise" style={{ animationDelay: "0.35s" }}>
              <div className="flex items-center gap-3 font-display text-4xl uppercase leading-none text-pit-signal touch:text-3xl">
                <JobIcon job={me.job} className="h-9 w-9 touch:h-7 touch:w-7" />
                {job.title}
              </div>
              <p className="mt-2 font-mono text-base text-pit-bone">{job.line}</p>
              <JobWhenLine job={me.job} className="mt-2 font-display text-lg uppercase leading-none text-pit-bone/80" />
              {![...view.deck.sure, ...view.deck.maybe].includes(me.job) && (
                <p className="mt-1 font-mono text-base text-pit-signal">{m.wake.notListed}</p>
              )}
            </div>
          )}
          {partners.length > 0 && (
            <div className="pit-rise flex items-end gap-3" style={{ animationDelay: "0.45s" }}>
              {partners.map((p) => (
                <div key={p.id} className="flex flex-col items-center">
                  <Portrait look={p.look} width={72} height={76} head className="bg-pit-blood" />
                  <span className="mt-1.5 font-display text-xl uppercase leading-none text-pit-alarm">{fmt(m.wake.partnerToo, { name: p.name })}</span>
                </div>
              ))}
            </div>
          )}
          {glutton && me.cover && (
            <div className="pit-rise" style={{ animationDelay: "0.55s" }}>
              <div className="pit-paper px-5 py-3 font-mono text-base font-bold" style={{ rotate: "-1.5deg" }}>
                {fmt(m.wake.coverLine, { job: m.jobs[me.cover].claim })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Where({ view }: { view: PitView }) {
  const { m, fmt } = useI18n();
  const { me } = view;
  const flipped = view.twist === "INVERTED";
  const plates = (
    <div className="flex items-center gap-2 py-2 text-pit-bone" aria-label={fmt(m.common.platesTodayAria, { n: view.platesToday })}>
      <PlateIcon className="h-11 w-11 land:h-8 land:w-8" />
      <span className="font-display text-5xl leading-none tabular-nums land:text-3xl">{view.platesToday}</span>
      {flipped ? <UpIcon className="h-7 w-7 text-pit-signal" /> : <DownIcon className="h-7 w-7 text-pit-signal" />}
    </div>
  );
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-16 px-6 pb-20 touch:gap-7 land:pb-4">
      <div className="pit-rise flex flex-col items-center">
        {!flipped && plates}
        <div className="flex flex-col gap-1">
          {Array.from({ length: view.floors }, (_, i) => i + 1).map((f) => {
            const mine = f === me.floor;
            return (
              <div
                key={f}
                className={`relative flex h-24 w-60 items-end justify-end gap-0.5 overflow-hidden px-2 touch:h-16 touch:w-36 land:h-12 ${mine ? "bg-pit-bone" : "bg-[#2c3028]"}`}
              >
                <span className={`absolute left-3 top-1/2 -translate-y-1/2 font-display text-4xl leading-none land:text-2xl ${mine ? "text-pit-void" : "text-pit-bone/45"}`}>{f}</span>
                {mine &&
                  view.players
                    .filter((p) => p.alive && (p.id === me.id || p.floor === f))
                    .map((p) => <Portrait key={p.id} look={p.look} width={48} height={56} head className="touch:w-8!" />)}
              </div>
            );
          })}
        </div>
        {flipped && plates}
      </div>
      <div className="flex flex-col items-start gap-8 land:gap-4">
        <div className="pit-slam pit-stencil font-display text-[min(8vw,13vh)] uppercase leading-[0.95] text-pit-bone touch:text-[13vw] land:text-[16vh]">
          {m.common.level}
          <span className="block text-[3em] leading-[0.95] text-pit-signal">{me.floor}</span>
        </div>
        <div className="pit-rise" style={{ animationDelay: "0.6s" }}>
          <NoteScrap view={view} className="text-lg touch:text-base" />
        </div>
      </div>
    </div>
  );
}
