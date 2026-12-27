"use client";

import React from "react";
import type { PitSession, PitView, PlayerView } from "@/game/types";
import { ClimbGauge, nameOf } from "./parts";

function fate(p: PlayerView, view: PitView): string {
  if (p.death) {
    const how = { THROWN: "THROWN OFF", FELL: "FELL", STARVED: "STARVED" }[p.death.cause];
    const by = p.death.by && p.death.cause === "FELL" ? `, PUSHED BY ${nameOf(view, p.death.by)}` : "";
    return `${how} DAY ${p.death.day}${by}`;
  }
  if (view.winner === "INMATES") return p.role === "GLUTTON" ? "CAUGHT" : "ESCAPED";
  return p.role === "GLUTTON" ? "FED" : "LEFT BELOW";
}

export function EndScreen({ view, act, leave }: { view: PitView; act: PitSession["act"]; leave: () => void }) {
  const iWon = (view.winner === "GLUTTONS") === (view.me.role === "GLUTTON");
  const isHost = view.hostId === view.me.id;
  const gluttons = view.players.filter((p) => p.role === "GLUTTON");
  const rows = [...view.players].sort(
    (a, b) => Number(b.role === "GLUTTON") - Number(a.role === "GLUTTON") || Number(b.alive) - Number(a.alive)
  );

  return (
    <div className="pit-scroll pointer-events-auto absolute inset-0 overflow-y-auto bg-pit-void/95">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-6 px-4 pt-14 sm:px-8 short:gap-4 short:pt-6">
        <header className="pit-slam">
          <div className={`font-mono text-sm font-bold ${iWon ? "text-pit-signal" : "text-pit-alarm"}`}>
            {iWon ? "YOU WON" : "YOU LOST"}
          </div>
          <h1 className="font-display text-5xl uppercase leading-none text-pit-bone sm:text-8xl short:text-6xl">
            {view.winner === "INMATES" ? "THE INMATES GOT OUT" : gluttons.length === 1 ? "THE GLUTTON WON" : "THE GLUTTONS WON"}
          </h1>
          <p className="mt-2 font-mono text-sm text-pit-bone/90 sm:text-base">{view.winReason}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="bg-pit-blood px-2 py-1 font-display text-lg uppercase text-pit-bone">
              {gluttons.length === 1 ? "THE GLUTTON: " : "THE GLUTTONS: "}
              {gluttons.map((p) => p.name).join(", ")}
            </span>
            <ClimbGauge height={view.height} surface={view.surface} />
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <table className="h-fit w-full font-mono text-[13px] tabular-nums text-pit-bone">
            <thead>
              <tr className="border-b border-pit-stencil/60 text-left text-xs text-pit-bone/75">
                <th className="py-1.5 font-medium">INMATE</th>
                <th className="py-1.5 font-medium">FATE</th>
                <th className="px-1 text-right font-medium">ATE</th>
                <th className="hidden px-1 text-right font-medium sm:table-cell">JAMS</th>
                <th className="px-1 text-right font-medium">SHOVES</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-b border-pit-border">
                  <td className={`py-1.5 pr-2 font-bold ${p.role === "GLUTTON" ? "text-pit-alarm" : ""}`}>
                    {p.name}
                    {p.id === view.me.id && <span className="ml-1.5 font-normal text-pit-signal">YOU</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-xs text-pit-bone/90">{fate(p, view)}</td>
                  <td className="px-1 text-right">{p.stats?.plates ?? "-"}</td>
                  <td className="hidden px-1 text-right sm:table-cell">{p.stats?.jams ?? "-"}</td>
                  <td className="px-1 text-right">{p.stats?.shoves ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ol className="space-y-1.5 font-mono text-[13px] text-pit-bone" aria-label="Night by night">
            {view.reports.map((r) => {
              const over = r.loadKg - r.limitKg;
              return (
                <li key={r.day} className="grid grid-cols-[2.5rem_1fr] items-center gap-2 border-b border-pit-border pb-1.5">
                  <span className="font-display text-3xl leading-none text-pit-stencil">{r.day}</span>
                  <span>
                    <b className={over > 0 ? "text-pit-alarm" : "text-pit-signal"}>
                      {over > 0 ? `${over} KG OVER` : "LIGHT"}
                    </b>
                    {" · "}
                    {r.thrownId ? `${nameOf(view, r.thrownId)} THROWN` : "NOBODY THROWN"}
                    {" · "}
                    {r.climbed > 0 ? `UP ${r.climbed}` : "STALLED"}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 bg-pit-void py-4">
          {isHost ? (
            <button
              type="button"
              onClick={() => act({ type: "REMATCH" })}
              className="min-h-12 bg-pit-signal px-6 font-display text-2xl uppercase tracking-wide text-pit-void hover:bg-pit-bone"
            >
              PLAY AGAIN ▸
            </button>
          ) : (
            <span className="font-mono text-sm text-pit-bone/85">Waiting for {nameOf(view, view.hostId)} to go again.</span>
          )}
          <button
            type="button"
            onClick={leave}
            className="min-h-12 px-4 font-display text-xl uppercase text-pit-bone hover:text-pit-signal"
          >
            LEAVE
          </button>
        </div>
      </div>
    </div>
  );
}
