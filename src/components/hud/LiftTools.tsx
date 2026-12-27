"use client";

import React, { useEffect, useState } from "react";
import type { PitContext, PitCanvasHandle } from "@/components/game/PitCanvas";
import { FingerIcon, TickIcon } from "@/components/icons/PrisonIcons";
import { JOBS, RULES, rosterFor, type Job } from "@/game/rules";
import type { Claim, ClaimKind, PitView, PlayerView } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { Tally } from "./chalk";
import { Portrait } from "./Portrait";
import { Clock, Key, Outcome, type Act } from "./parts";
import { VoiceMark } from "./Voice";
import { nameOf, publicJob } from "./words";

/* ---------- SWEAR ---------- */

function Stepper({
  label,
  value,
  truth,
  onChange,
  big,
}: {
  label: string;
  value: number | null;
  truth: number | null;
  onChange: (n: number | null) => void;
  big: boolean;
}) {
  const lie = value !== truth;
  const step = (by: number) => {
    pitAudio.playClick();
    // One below nothing is "I did not see"
    if (value === null) return by > 0 ? onChange(0) : undefined;
    const n = value + by;
    onChange(n < 0 ? null : Math.min(30, n));
  };
  const btn = `${big ? "h-14 w-12 text-4xl" : "h-14 w-11 text-3xl"} shrink-0`;
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="font-display text-xl uppercase leading-none text-pit-bone/75">{label}</span>
      <div className="flex items-center">
        <Key aria-label={`${label} minus`} className={btn} onClick={() => step(-1)}>
          −
        </Key>
        <span
          className={`grid ${big ? "w-24 text-7xl" : "w-16 text-6xl land:text-5xl"} place-items-center font-display leading-none tabular-nums ${lie ? "text-pit-alarm" : "text-pit-bone"}`}
          aria-live="polite"
          aria-label={`${label} ${value ?? "did not see"}`}
        >
          <span key={String(value)} className="pit-tick">
            {value ?? "?"}
          </span>
        </span>
        <Key aria-label={`${label} plus`} className={btn} onClick={() => step(1)}>
          +
        </Key>
      </div>
    </div>
  );
}

/** What the other gluttons have sworn, so the stories can be made to fit. */
export function PartnerOaths({ view, className = "" }: { view: PitView; className?: string }) {
  if (!view.partnerOaths.length) return null;
  return (
    <ul aria-label="What your partners swore" className={`pit-onscene font-mono text-base font-bold tabular-nums text-pit-bone touch:text-sm ${className}`}>
      {view.partnerOaths.map((o) => (
        <li key={o.id} className="pit-rise flex items-baseline gap-2.5 whitespace-nowrap">
          <span className="text-pit-alarm">{nameOf(view, o.id)}</span>
          <span>
            {o.came ?? "?"} → {o.left ?? "?"}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Two numbers, already true. Change them and they turn red. */
export function SwearForm({ view, act, big }: { view: PitView; act: Act; big: boolean }) {
  const { saw, oath } = view.me;
  const start = oath ?? saw;
  const [came, setCame] = useState(start?.came ?? null);
  const [left, setLeft] = useState(start?.left ?? null);
  const [sworn, setSworn] = useState(oath !== null);
  if (!saw) return <p className="font-display text-3xl uppercase leading-none text-pit-bone">YOU SAW NOTHING</p>;

  if (sworn) {
    return (
      <div className={`flex items-center ${big ? "gap-10" : "w-full justify-around"}`}>
        <div className="flex items-center gap-6 touch:gap-4">
          <span className="flex items-center gap-3 font-display text-6xl leading-none tabular-nums text-pit-bone touch:text-5xl">
            {came ?? "?"}
            <span className="text-2xl">▸</span>
            {left ?? "?"}
          </span>
          <span
            className="pit-stamp grid h-14 place-items-center border-4 border-pit-signal px-3 font-display text-4xl uppercase leading-none text-pit-signal touch:h-11 touch:text-2xl"
            style={{ "--tilt": "-7deg" } as React.CSSProperties}
          >
            SWORN
          </span>
        </div>
        <Key className="min-h-12 px-4 text-lg" onClick={() => setSworn(false)}>
          CHANGE
        </Key>
      </div>
    );
  }
  return (
    <div className={`flex items-end ${big ? "gap-10" : "w-full flex-wrap justify-around gap-y-3"}`}>
      <Stepper label="CAME" value={came} truth={saw.came} onChange={setCame} big={big} />
      <Stepper label="LEFT OVER" value={left} truth={saw.left} onChange={setLeft} big={big} />
      <Key
        tone="go"
        className={big ? "h-16 px-9 text-4xl" : "h-14 w-full text-3xl"}
        onClick={() => {
          pitAudio.playClick();
          setSworn(true);
          act({ type: "SWEAR", came, left });
        }}
      >
        SWEAR
      </Key>
    </div>
  );
}

/* ---------- TALK ---------- */

type Line = { kind: ClaimKind; label: string; strong?: boolean };

const gotStone = (view: PitView) => view.me.intel.some((i) => i.kind === "STONE" && i.day === view.day);

function linesAbout(view: PitView): Line[] {
  const job = publicJob(view);
  const lines: Line[] = [
    { kind: "LIED", label: "LIED" },
    { kind: "ATE_EXTRA", label: "ATE TWO" },
    { kind: "TRUST", label: "CLEAN" },
  ];
  // Offered to whoever was shoved, and to those who live off such stories
  const shoved = view.events.some((e) => e.kind === "SHOVE" && e.targetId === view.me.id);
  if (shoved || view.me.role === "GLUTTON" || view.me.job === "BAIT") lines.splice(2, 0, { kind: "SHOVED_ME", label: "SHOVED ME" });
  if (job === "WEIGHER") lines.push({ kind: "WEIGHED_HEAVY", label: "HEAVY" }, { kind: "WEIGHED_LIGHT", label: "LIGHT" });
  // Out of the clerk's mouth the same words are a count
  if (job === "CLERK") lines.splice(1, 1, { kind: "COUNTED_TWO", label: "ATE TWO" }, { kind: "COUNTED_ONE", label: "ATE ONE" });
  return lines;
}

function linesAboutMe(view: PitView): Line[] {
  const doomed = view.doomed === view.me.id;
  const lines: Line[] = [
    { kind: "NOT_ME", label: "NOT ME" },
    { kind: "I_AM", label: "I AM…" },
  ];
  const stone = { kind: "I_HAD_A_STONE", label: "STONE IN MY POCKET", strong: gotStone(view) } as const;
  // True or not, anybody may say it; whoever has one hears it first
  if (stone.strong) lines.unshift(stone);
  else lines.push(stone);
  if (view.day >= RULES.NOTES_FROM_DAY) lines.push({ kind: "I_HAD_A_NOTE", label: "HAD A NOTE" });
  if (doomed) return lines;
  lines.push(
    { kind: "I_ATE_ONE", label: "ATE ONE" },
    { kind: "I_ATE_NOTHING", label: "ATE NOTHING" }
  );
  const floor = view.report?.board.find((r) => r.slept.includes(view.me.id))?.floor ?? view.floors;
  if (floor < view.floors) lines.push({ kind: "SAW_TWO_BELOW", label: "SAW TWO BELOW" });
  return lines;
}

/** One-tap things to say, about whoever is picked or about yourself. */
export function SayBar({
  view,
  act,
  target,
  onClear,
  className = "",
}: {
  view: PitView;
  act: Act;
  target: PlayerView | undefined;
  onClear: () => void;
  className?: string;
}) {
  const { me } = view;
  const [jobs, setJobs] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const idOf = (c: Claim) => `${view.day}${c.kind}${c.targetId ?? ""}${c.job ?? ""}`;
  const said = (c: Claim) =>
    sent.includes(idOf(c)) ||
    view.chat.some(
      (l) =>
        l.day === view.day &&
        l.fromId === me.id &&
        l.claim?.kind === c.kind &&
        l.claim.targetId === c.targetId &&
        (!c.job || l.claim.job === c.job)
    );
  const chip = (c: Claim, label: string, strong = false) => {
    const done = said(c);
    return (
      <Key
        key={idOf(c)}
        tone={strong ? "bone" : "dark"}
        aria-pressed={done}
        className={`min-h-11 px-3.5 text-lg ${done ? "opacity-55" : ""}`}
        onClick={() => {
          setSent((s) => [...s, idOf(c)]);
          setJobs(false);
          act({ type: "CLAIM", ...c });
        }}
      >
        {label}
        {done && <TickIcon className="h-4 w-4" />}
      </Key>
    );
  };
  const mine = publicJob(view);
  const possible = rosterFor(view.players.length);
  const others = (["NONE", ...possible.inmateJobs, ...(possible.maybeBait ? ["BAIT" as const] : [])] as Job[]).filter((j) => j !== mine);
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <button
        type="button"
        disabled={!target}
        onClick={onClear}
        className="pointer-events-auto flex min-h-11 items-center gap-2 pr-1 font-display text-2xl uppercase leading-none text-pit-bone"
        aria-label={target ? `Stop talking about ${target.name}` : "About you"}
      >
        <Portrait look={(target ?? view.players.find((p) => p.id === me.id))?.look ?? 0} width={38} height={42} head className="pit-mugshot" />
        {target?.name}
        {target && <span className="font-mono text-xl text-pit-bone/70">×</span>}
      </button>
      {jobs && !target
        ? [mine, ...others].map((j) => chip({ kind: "I_AM", job: j }, JOBS[j].title.replace("THE ", ""), j === mine))
        : (target ? linesAbout(view) : linesAboutMe(view)).map((l) =>
            l.kind === "I_AM" ? (
              <Key key="I_AM" className="min-h-11 px-3.5 text-lg" onClick={() => setJobs(true)}>
                {l.label}
              </Key>
            ) : (
              chip({ kind: l.kind, ...(target ? { targetId: target.id } : {}) }, l.label, l.strong)
            )
          )}
    </div>
  );
}

/** What the WEIGHER and the CLERK can do right now, or how to get there. */
export function JobTool({
  view,
  act,
  ctx,
  controls,
  target,
  className = "min-h-12 px-5 text-xl",
}: {
  view: PitView;
  act: Act;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  target: PlayerView | undefined;
  className?: string;
}) {
  const { me } = view;
  if (!me.canUseJob) return null;
  const hint = (text: string) => (
    <span className="pit-onscene font-display text-xl uppercase leading-none text-pit-amber">{text}</span>
  );
  if (me.job === "WEIGHER") {
    if (!ctx.weighTarget) return hint("STAND CLOSE TO WEIGH");
    return (
      <Key tone="bone" cap="E" className={className} onClick={() => controls.current?.weigh()}>
        WEIGH {nameOf(view, ctx.weighTarget)}
      </Key>
    );
  }
  if (!target) return hint("PICK SOMEBODY TO COUNT");
  return (
    <Key tone="bone" className={className} onClick={() => act({ type: "CHECK", targetId: target.id })}>
      COUNT {target.name}
    </Key>
  );
}

export function ReadyKey({ view, act, className = "min-h-14 px-7 text-2xl" }: { view: PitView; act: Act; className?: string }) {
  const { ready } = view.me;
  return (
    <Key
      tone={ready ? "dark" : "go"}
      down={ready}
      aria-pressed={ready}
      className={className}
      onClick={() => act({ type: "READY", on: !ready })}
    >
      {ready && view.waitingFor > 0 ? `WAITING ${view.waitingFor}` : "READY"}
      {ready && <TickIcon className="h-5 w-5" />}
    </Key>
  );
}

/* ---------- POINT ---------- */

export function countFingers(view: PitView) {
  const living = view.players.filter((p) => p.alive);
  const on = (id: string) => living.filter((p) => p.point === id).length;
  return { on, nobody: on("NOBODY"), most: Math.max(0, ...living.map((p) => on(p.id))) };
}

/** What happens if the clock stops now, in words nobody can misread. */
export function Verdict({ view, className = "" }: { view: PitView; className?: string }) {
  const { most, nobody } = countFingers(view);
  const goes = view.goingOver;
  const text = goes
    ? goes === view.me.id
      ? "YOU GO OVER"
      : `${nameOf(view, goes)} GOES`
    : most === 0 && nobody === 0
      ? "POINT"
      : most >= view.fingersNeeded
        ? "TIE. NOBODY GOES"
        : "NOBODY GOES";
  return (
    <span key={text} role="status" className={`pit-tick inline-block whitespace-nowrap font-display uppercase leading-none ${goes ? "text-pit-alarm" : "text-pit-bone"} ${className}`}>
      {text}
    </span>
  );
}

export function togglePoint(view: PitView, act: Act, target: string) {
  act({ type: "POINT", target: view.me.point === target ? null : target });
}

/** Fingers it takes, filling up as somebody collects them. */
export function Needed({ view }: { view: PitView }) {
  const { most } = countFingers(view);
  return (
    <span className="flex items-center gap-1" role="img" aria-label={`${view.fingersNeeded} fingers throw somebody`}>
      {Array.from({ length: view.fingersNeeded }, (_, i) => (
        <FingerIcon key={i} className={`h-8 w-8 touch:h-7 touch:w-7 ${i < most ? "text-pit-alarm" : "text-pit-bone/40"}`} />
      ))}
    </span>
  );
}

export function PointList({ view, act, className = "" }: { view: PitView; act: Act; className?: string }) {
  const { me, report } = view;
  const { on, nobody } = countFingers(view);
  const heavy = Boolean(report && report.load !== "HOLDS");
  const times = view.day === view.maxDays ? RULES.LAST_NIGHT_FACTOR : 1;
  const up = Math.min(view.surface - view.height, (heavy ? RULES.CLIMB_STRAINED : RULES.CLIMB_LIGHT) * times);
  const others = view.players.filter((p) => p.alive && p.id !== me.id);
  return (
    <div className={className}>
      {others.map((p) => {
        const mine = me.point === p.id;
        const n = on(p.id);
        return (
          <Key
            key={p.id}
            tone={mine ? "bone" : view.goingOver === p.id ? "blood" : "dark"}
            down={mine}
            disabled={!me.alive}
            aria-pressed={mine}
            aria-label={`${mine ? "Take back from" : "Point at"} ${p.name}, ${n} fingers`}
            className="h-12 min-w-0 justify-start! gap-1.5! px-2 font-mono! text-sm font-bold tracking-normal!"
            onClick={() => togglePoint(view, act, p.id)}
          >
            <Portrait look={p.look} width={30} height={34} head className="shrink-0" />
            <span className="min-w-0 truncate">{p.name}</span>
            <VoiceMark id={p.id} className="h-3.5" />
            {p.role === "GLUTTON" && <span className="h-2 w-2 shrink-0 bg-pit-blood" aria-label="glutton" />}
            <span className="ml-auto flex shrink-0 items-center gap-1">
              {n > 0 && <Tally n={n} size={17} />}
            </span>
          </Key>
        );
      })}
      {me.alive && (
        <Key
          tone={me.point === "NOBODY" ? "bone" : "dark"}
          down={me.point === "NOBODY"}
          aria-pressed={me.point === "NOBODY"}
          className="col-span-2 h-12 min-w-0 justify-between! px-3 text-xl"
          onClick={() => togglePoint(view, act, "NOBODY")}
        >
          <span className="flex items-center gap-2">
            NOBODY
            {nobody > 0 && <Tally n={nobody} size={17} />}
          </span>
          <Outcome up={up} bleed={heavy} />
        </Key>
      )}
    </div>
  );
}

/** Loud on purpose. */
export function AtYou({ view }: { view: PitView }) {
  const { on } = countFingers(view);
  const n = view.me.alive ? on(view.me.id) : 0;
  useEffect(() => {
    if (n > 0) navigator.vibrate?.(120);
  }, [n]);
  if (!n) return null;
  const going = view.goingOver === view.me.id;
  return (
    <>
      {going && <div className="pit-bleedout" aria-hidden="true" />}
      <div
        key={n}
        role="alert"
        className={`pit-slam flex items-center justify-center gap-3 bg-pit-blood px-5 py-2.5 font-display text-3xl uppercase leading-none text-[#fff6ea] land:py-1.5 land:text-2xl ${going ? "pit-alarmband" : ""}`}
      >
        <span className="flex">
          {Array.from({ length: n }, (_, i) => (
            <FingerIcon key={i} className={`h-7 w-7 -scale-x-100 land:h-6 land:w-6 ${n > 4 ? "touch:-ml-2.5" : ""}`} />
          ))}
        </span>
        <span className="whitespace-nowrap">POINTING AT YOU</span>
      </div>
    </>
  );
}

/* ---------- LAST WORDS ---------- */

export function LastWords({ view, act, children }: { view: PitView; act: Act; children?: React.ReactNode }) {
  const { me, doomed } = view;
  const [mercy, setMercy] = useState(false);
  const [done, setDone] = useState(false);
  const mine = doomed === me.id;
  const pointing = me.alive && me.point === doomed && !mercy;
  const n = doomed ? countFingers(view).on(doomed) : 0;
  return (
    <div className={`flex w-full flex-col items-center gap-4 text-center land:gap-2 ${mine ? "" : "land:flex-row land:justify-center land:gap-7"}`}>
      <div className="pit-onscene flex items-center gap-5">
        <span className="font-display text-6xl uppercase leading-none text-pit-bone touch:text-4xl">
          {mine ? "SPEAK" : nameOf(view, doomed)}
        </span>
        <Clock until={view.phaseEndsAt} alarmAt={3} className="text-7xl touch:text-5xl" />
      </div>
      <span className="flex text-pit-alarm" role="img" aria-label={`${n} fingers, ${view.fingersNeeded} needed`}>
        {Array.from({ length: Math.max(n, view.fingersNeeded) }, (_, i) => (
          <FingerIcon key={i} className={`h-7 w-7 ${i < n ? "" : "text-pit-bone/30"}`} />
        ))}
      </span>
      {mine && children}
      {mine && (
        <Key
          tone="bone"
          down={done}
          onClick={() => {
            setDone(true);
            act({ type: "READY", on: true });
          }}
        >
          DONE
        </Key>
      )}
      {!mine && (pointing || mercy) && (
        <Key
          tone={mercy ? "dark" : "blood"}
          disabled={mercy}
          className="min-h-16 px-8 text-3xl"
          onClick={() => {
            setMercy(true);
            act({ type: "POINT", target: null });
          }}
        >
          {mercy ? "TAKEN BACK" : "TAKE BACK"}
          {mercy ? <TickIcon className="h-6 w-6" /> : <FingerIcon className="h-7 w-7" />}
        </Key>
      )}
    </div>
  );
}
