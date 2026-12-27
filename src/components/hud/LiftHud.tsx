"use client";

import React, { useState } from "react";
import type { PitCanvasHandle } from "@/components/game/PitCanvas";
import { BoneIcon, FingerIcon, WinchIcon } from "@/components/icons/PrisonIcons";
import type { ClaimKind, NightReport, PitView } from "@/game/types";
import { Chat, ClimbGauge, Stick, nameOf, secs, useNow, type Act } from "./parts";

function Scale({ report }: { report: NightReport }) {
  const over = report.loadKg - report.limitKg;
  // The danger zone starts at 60% of the dial
  const span = Math.max(80, Math.abs(over) * 1.6);
  const pos = Math.min(100, Math.max(0, 60 + (over / span) * 40));
  return (
    <div className="w-full bg-pit-void/90 px-3 py-2 text-center sm:px-5 sm:py-3 short:py-2">
      <div
        className={`font-display text-2xl uppercase leading-none tracking-wide sm:text-5xl short:text-3xl ${
          over > 0 ? "pit-strain text-pit-alarm" : "text-pit-signal"
        }`}
      >
        {over > 0 ? `${over} KG TOO HEAVY` : "LIGHT ENOUGH"}
      </div>
      <div className="relative mt-2 h-3 border border-pit-stencil/60 sm:h-4" aria-hidden="true">
        <span className="absolute inset-y-0 right-0 w-[40%] bg-pit-blood/70" />
        <span
          className="absolute -inset-y-1 w-1 bg-pit-bone transition-[left] duration-700"
          style={{ left: `calc(${pos}% - 2px)` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-xs tabular-nums text-pit-bone sm:text-sm">
        <span>
          LOAD <b>{report.loadKg}</b> KG
        </span>
        <span>
          HOLDS <b>{report.limitKg}</b> KG
        </span>
      </div>
      <p className="mt-1 font-mono text-xs text-pit-bone/90 sm:text-[13px] short:hidden">
        {over > 0 ? "Someone comes off, or the lift does not move." : "It will climb. You can still throw someone."}
      </p>
    </div>
  );
}

function Ledger({ view, report }: { view: PitView; report: NightReport }) {
  const winch = {
    RAISED: { text: "RAISED", cls: "text-pit-signal" },
    IDLE: { text: "NOT CRANKED", cls: "text-pit-amber" },
    JAMMED: { text: "JAMMED", cls: "bg-pit-blood px-1 text-pit-bone" },
  } as const;
  const looksClean = report.ledger.every((r) => r.platesTaken <= r.residents.length && r.winch === "RAISED");
  return (
    <section aria-label="What each level did today">
      <h2 className="font-display text-xl uppercase leading-none text-pit-bone">TODAY, LEVEL BY LEVEL</h2>
      <ul className="mt-2 divide-y divide-pit-border">
        {report.ledger.map((r) => {
          const greedy = r.platesTaken > r.residents.length;
          return (
            <li key={r.floor} className="grid grid-cols-[1.75rem_1fr] gap-x-2 py-2">
              <span className="font-display text-3xl leading-none text-pit-stencil">{r.floor}</span>
              <div>
                <p className="font-mono text-[13px] font-bold leading-snug text-pit-bone">
                  {r.residents.map((id) => nameOf(view, id)).join(", ") || "EMPTY"}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs">
                  <span className={`flex items-center ${greedy ? "text-pit-alarm" : "text-pit-bone"}`}>
                    {Array.from({ length: Math.min(8, r.platesTaken) }, (_, i) => (
                      <BoneIcon key={i} className="-mr-0.5 h-4 w-4" />
                    ))}
                    <b className={`tabular-nums ${r.platesTaken ? "ml-1.5" : ""}`}>{r.platesTaken} EATEN</b>
                  </span>
                  <span className={`flex items-center gap-1 ${winch[r.winch].cls}`}>
                    <WinchIcon className="h-3.5 w-3.5" />
                    {winch[r.winch].text}
                  </span>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {looksClean && report.loadKg > report.limitKg && (
        <p className="mt-2 font-mono text-[13px] text-pit-amber">
          Every level looks clean. The scale says somebody weighs double.
        </p>
      )}
      {report.heaviestId && (
        <p className="mt-2 bg-pit-amber px-2 py-1 font-display text-base uppercase text-pit-void">
          ATE THE MOST: {nameOf(view, report.heaviestId)}
        </p>
      )}
    </section>
  );
}

const ACCUSE: { kind: ClaimKind; label: string }[] = [
  { kind: "ATE_EXTRA", label: "GREEDY" },
  { kind: "JAMMED", label: "JAMMED" },
  { kind: "SHOVED_ME", label: "SHOVED" },
  { kind: "TRUST", label: "TRUST" },
];

const CONFESS: { kind: ClaimKind; label: string }[] = [
  { kind: "I_ATE_ONE", label: "I ATE ONE" },
  { kind: "I_ATE_NOTHING", label: "ATE NOTHING" },
  { kind: "I_CRANKED", label: "I CRANKED" },
];

const sayBtn =
  "min-h-11 border border-pit-stencil/60 px-1 sm:min-h-9 font-mono text-xs font-bold text-pit-bone hover:border-pit-bone hover:bg-pit-slab";

function Roster({
  view,
  act,
  selectedId,
  onSelect,
}: {
  view: PitView;
  act: Act;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { me } = view;
  const alive = view.players.filter((p) => p.alive);
  const count = (id: string) => alive.filter((p) => p.point === id).length;
  const target = alive.find((p) => p.id === selectedId && p.id !== me.id);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-xl uppercase leading-none text-pit-bone">WHO COMES OFF?</h2>
        <span className="font-mono text-xs text-pit-bone/85">TAKES {view.fingersNeeded} FINGERS</span>
      </div>
      <ul className={`grid gap-1.5 short:grid-cols-3 ${alive.length > 6 ? "grid-cols-3 sm:grid-cols-2" : "grid-cols-2"}`}>
        {alive.map((p) => {
          const n = count(p.id);
          const mine = me.point === p.id;
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={selectedId === p.id}
                disabled={p.id === me.id}
                onClick={() => onSelect(selectedId === p.id ? null : p.id)}
                className={`flex h-11 w-full sm:h-10 short:h-9 items-center justify-between gap-1 border px-2 text-left ${
                  n >= view.fingersNeeded
                    ? "border-pit-blood bg-pit-blood text-pit-bone"
                    : selectedId === p.id
                      ? "border-pit-bone bg-pit-slab text-pit-bone"
                      : "border-pit-border bg-pit-steel text-pit-bone/90 hover:border-pit-stencil"
                }`}
              >
                <span className="truncate font-mono text-[13px] font-bold">
                  {p.id === me.id ? "YOU" : p.name}
                  {p.role === "GLUTTON" && p.id !== me.id && (
                    <span className="ml-1 text-pit-amber" title="Fellow glutton">
                      ◆
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center" aria-label={`${n} fingers`}>
                  {n > 0 && (
                    <>
                      <FingerIcon className={`h-4 w-4 ${mine ? "text-pit-signal" : ""}`} />
                      <b className="ml-0.5 text-xs tabular-nums">{n}</b>
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {alive.some((p) => p.role === "GLUTTON" && p.id !== me.id) && (
        <p className="font-mono text-xs text-pit-amber">◆ GLUTTON</p>
      )}

      {me.alive && target && (
        <div className="space-y-1.5 border-l-2 border-pit-bone pl-2.5">
          <button
            type="button"
            onClick={() => act({ type: "POINT", target: me.point === target.id ? null : target.id })}
            className="min-h-11 w-full bg-pit-blood px-3 font-display text-xl uppercase tracking-wide text-pit-bone hover:bg-[#a81f1f]"
          >
            {me.point === target.id ? "TAKE FINGER BACK" : `POINT AT ${target.name}`}
          </button>
          <div className="grid grid-cols-4 gap-1.5">
            {ACCUSE.map((c) => (
              <button
                key={c.kind}
                type="button"
                className={sayBtn}
                onClick={() => act({ type: "CLAIM", kind: c.kind, targetId: target.id })}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {me.alive && !target && (
        <div className="grid grid-cols-3 gap-1.5">
          {CONFESS.map((c) => (
            <button key={c.kind} type="button" className={sayBtn} onClick={() => act({ type: "CLAIM", kind: c.kind })}>
              {c.label}
            </button>
          ))}
        </div>
      )}

      {me.alive && (
        <button
          type="button"
          aria-pressed={me.point === "NOBODY"}
          onClick={() => act({ type: "POINT", target: me.point === "NOBODY" ? null : "NOBODY" })}
          className={`flex min-h-11 w-full items-center justify-between border px-3 font-display text-lg uppercase tracking-wide ${
            me.point === "NOBODY"
              ? "border-pit-bone bg-pit-bone text-pit-void"
              : "border-pit-stencil/60 text-pit-bone hover:border-pit-bone"
          }`}
        >
          <span>THROW NOBODY</span>
          <span className="font-mono text-sm tabular-nums">{count("NOBODY")}</span>
        </button>
      )}
    </div>
  );
}

type Tab = "LEDGER" | "TALK" | "POINT";

export function LiftHud({
  view,
  act,
  controls,
  selectedId,
  onSelect,
  onChatFocus,
}: {
  view: PitView;
  act: Act;
  controls: React.RefObject<PitCanvasHandle | null>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChatFocus: (focused: boolean) => void;
}) {
  const now = useNow(200);
  const [tab, setTab] = useState<Tab | null>("LEDGER");
  const report = view.report;
  const left = secs(view.phaseEndsAt, now);
  // Tapping a body on a phone should bring up what you can do about them
  const [prevSelected, setPrevSelected] = useState(selectedId);
  if (prevSelected !== selectedId) {
    setPrevSelected(selectedId);
    if (selectedId) setTab("POINT");
  }

  const show = (t: Tab) => (tab === t ? "block" : "hidden sm:block");

  return (
    <>
      <div className="absolute inset-x-0 top-0 flex flex-col items-center px-14 pt-3 sm:px-[21rem] sm:pt-4">
        <div className="flex items-center gap-3 whitespace-nowrap bg-pit-void/90 px-3 py-1">
          <span className="font-mono text-xs font-bold text-pit-bone">
            DAY {view.day}/{view.maxDays}
          </span>
          <span
            className={`font-display text-2xl leading-none tabular-nums ${left <= 10 ? "text-pit-alarm" : "text-pit-bone"}`}
            aria-label={`${left} seconds left`}
          >
            {left}
          </span>
          <ClimbGauge height={view.height} surface={view.surface} />
        </div>
        <div className="mt-1.5 w-full max-w-md">{report && <Scale report={report} />}</div>
      </div>

      {/* Phone tabs */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-pit-border bg-pit-void sm:hidden">
        {(["LEDGER", "TALK", "POINT"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(tab === t ? null : t)}
            className={`h-12 font-display text-lg ${tab === t ? "bg-pit-bone text-pit-void" : "text-pit-bone"}`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === null && view.me.alive && (
        <div className="absolute bottom-16 left-3 sm:hidden">
          <Stick onMove={(x, y) => controls.current?.setStick(x, y)} />
        </div>
      )}

      <aside
        className={`pit-scroll pointer-events-auto absolute inset-x-0 bottom-12 max-h-[42dvh] overflow-y-auto bg-pit-void/95 p-3 sm:inset-x-auto sm:bottom-auto sm:left-5 sm:top-20 sm:max-h-[calc(100dvh-6.25rem)] sm:w-72 sm:bg-pit-void/90 sm:p-4 ${show("LEDGER")}`}
      >
        {report && <Ledger view={view} report={report} />}
      </aside>

      <div
        className={`absolute inset-x-0 bottom-12 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:top-20 sm:flex sm:w-80 sm:flex-col sm:gap-2 ${
          tab === "TALK" || tab === "POINT" ? "" : "hidden"
        }`}
      >
        <div className={`h-[38dvh] min-h-0 bg-pit-void/95 p-3 sm:h-auto sm:flex-1 sm:bg-pit-void/90 ${show("TALK")}`}>
          <Chat
            view={view}
            act={act}
            onFocusChange={onChatFocus}
            placeholder={view.me.alive ? "Everyone can hear you" : "Talk to the dead"}
            className="h-full"
          />
        </div>
        <div
          className={`pit-scroll pointer-events-auto max-h-[48dvh] overflow-y-auto bg-pit-void/95 p-3 sm:max-h-none sm:shrink-0 sm:bg-pit-void/90 ${show("POINT")}`}
        >
          <Roster view={view} act={act} selectedId={selectedId} onSelect={onSelect} />
        </div>
      </div>
    </>
  );
}
