"use client";

import React, { useState } from "react";
import { PlateIcon, TickIcon } from "@/components/icons/PrisonIcons";
import type { BoardRow, NightReport, PitView, PlayerView } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { getServerNow } from "@/lib/serverClock";
import { ChalkNumber, Crack } from "./chalk";
import { VoiceMark } from "./Voice";

/** People who swore the same thing speak with one voice. */
interface Voice {
  ids: string[];
  came: number | null;
  left: number | null;
}

function voicesOf(row: BoardRow): Voice[] {
  const out: Voice[] = [];
  for (const o of row.oaths) {
    const same = out.find((v) => v.came === o.came && v.left === o.left);
    if (same) same.ids.push(o.id);
    else out.push({ ids: [o.id], came: o.came, left: o.left });
  }
  // The bigger camp first
  return out.sort((a, b) => b.ids.length - a.ids.length);
}

const known = (list: (number | null)[]) => new Set(list.filter((n): n is number => n !== null));

function Name({
  view,
  p,
  selected,
  onSelect,
  note,
}: {
  view: PitView;
  p: PlayerView | undefined;
  selected: boolean;
  onSelect?: (id: string | null) => void;
  note?: string;
}) {
  const { m } = useI18n();
  if (!p) return null;
  const me = p.id === view.me.id;
  const gone = view.missing.includes(p.id);
  const partner = !me && p.alive && p.role === "GLUTTON";
  const tone = gone ? "text-pit-alarm line-through decoration-2" : me ? "text-pit-signal" : p.alive ? "text-pit-bone" : "text-pit-stencil line-through";
  return (
    <button
      type="button"
      disabled={!onSelect || me || !p.alive}
      aria-pressed={selected}
      onClick={() => onSelect?.(selected ? null : p.id)}
      className={`-mx-1 flex max-w-full items-center gap-1.5 px-1 py-px text-left font-mono text-sm font-bold leading-tight enabled:hover:bg-pit-bone/15 touch:py-1 ${
        selected ? "bg-pit-bone text-pit-void" : tone
      }`}
    >
      <span className="truncate">{me ? m.common.you : p.name}</span>
      <VoiceMark id={p.id} className="h-3.5" />
      {partner && <span className="h-2 w-2 shrink-0 bg-pit-blood" aria-label={m.common.gluttonAria} />}
      {note && <span className="shrink-0 text-xs font-medium opacity-75">{note}</span>}
      {p.condition && p.condition !== "THIN" && (
        <span className={`shrink-0 text-xs font-bold ${p.condition === "FULL" ? "text-pit-amber" : "opacity-75"}`}>{m.conditions[p.condition]}</span>
      )}
      {view.stage === "SWEAR" && p.sworn && <TickIcon className="h-3.5 w-3.5 shrink-0" />}
    </button>
  );
}

/**
 * Chalk on concrete: who said what the food was, level by level. It shows where two stories do
 * not meet and leaves the sums to whoever is reading.
 */
export function Board({
  view,
  report,
  selectedId = null,
  onSelect,
  className = "",
}: {
  view: PitView;
  report: NightReport;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  className?: string;
}) {
  const { m, fmt } = useI18n();
  const open = report.board.some((r) => r.oaths.length > 0);
  // Written out loud once; whoever comes back to it finds it finished
  const [writing] = useState(() => view.stage === "SWEAR" || (view.stage === "TALK" && getServerNow() - view.stageStartedAt < 1500));
  const rowAt = (i: number) => (writing ? 0.1 + i * 0.12 : null);
  const cracksFrom = report.board.length * 0.12 + 0.25;
  const by = (id: string) => view.players.find((p) => p.id === id);
  let crack = 0;
  const crackAt = () => (writing ? cracksFrom + crack++ * 0.2 : null);

  return (
    <section className={`pit-slate px-4 pb-3 pt-2.5 land:px-3 ${className}`} aria-label={m.lift.boardAria}>
      <header className="grid grid-cols-[2.4rem_1fr_3.6rem_3.6rem] items-end pb-1 font-display text-base uppercase leading-none tracking-wide text-pit-bone/70 land:grid-cols-[2rem_1fr_3.2rem_3.2rem]">
        <span className="col-span-2 flex items-center gap-2 text-pit-bone" aria-label={fmt(m.common.platesDownAria, { n: report.plates })}>
          <PlateIcon className="h-7 w-7" />
          <ChalkNumber value={report.plates} size={26} />
        </span>
        <span className="text-center">{m.common.came}</span>
        <span className="whitespace-pre-line text-center leading-none">{m.common.leftOverShort}</span>
      </header>

      {report.board.map((row, i) => {
        const voices = voicesOf(row);
        const prev = report.board[i - 1];
        const above = i === 0 ? new Set([report.plates]) : known(prev.oaths.map((o) => o.left));
        const next = report.board[i + 1];
        const manyCame = known(row.oaths.map((o) => o.came)).size > 1;
        const manyLeft = known(row.oaths.map((o) => o.left)).size > 1;
        const silent = row.slept.filter((id) => !row.oaths.some((o) => o.id === id));
        return (
          <div key={row.floor}>
            {row.clashAbove ? (
              <Crack delay={crackAt()} className="-mx-3 h-5 w-[calc(100%+1.5rem)] land:h-4" />
            ) : (
              <div className="my-1.5 h-px bg-pit-bone/20" />
            )}
            <div className="grid grid-cols-[2.4rem_1fr] items-center land:grid-cols-[2rem_1fr]">
              <span className="pit-stencil self-center font-display text-4xl leading-none text-pit-bone/45 land:text-3xl" aria-label={fmt(m.common.levelN, { n: row.floor })}>
                {row.floor}
              </span>
              <div className="min-w-0">
                {voices.map((v, k) => (
                  <React.Fragment key={v.ids.join()}>
                    {k > 0 && <Crack delay={crackAt()} className="h-3 w-full opacity-90" />}
                    <div className="grid grid-cols-[1fr_3.6rem_3.6rem] items-center py-0.5 land:grid-cols-[1fr_3.2rem_3.2rem]">
                      <div className="min-w-0">
                        {v.ids.map((id) => (
                          <Name
                            key={id}
                            view={view}
                            p={by(id)}
                            selected={selectedId === id}
                            onSelect={onSelect}
                            note={row.slept.includes(id) ? undefined : fmt(m.common.fromLevel, { n: report.board.find((r) => r.slept.includes(id))?.floor ?? "?" })}
                          />
                        ))}
                      </div>
                      <span className="grid place-items-center">
                        <ChalkNumber
                          value={v.came}
                          size={32}
                          delay={rowAt(i)}
                          bad={v.came !== null && (manyCame || (row.clashAbove && !above.has(v.came)))}
                        />
                      </span>
                      <span className="grid place-items-center">
                        <ChalkNumber
                          value={v.left}
                          size={32}
                          delay={rowAt(i)}
                          bad={
                            v.left !== null &&
                            (manyLeft || Boolean(next?.clashAbove && !known(next.oaths.map((o) => o.came)).has(v.left)))
                          }
                        />
                      </span>
                    </div>
                  </React.Fragment>
                ))}
                {silent.length > 0 && (
                  <div className={`flex flex-wrap gap-x-3 ${open ? "opacity-80" : "py-1"}`}>
                    {silent.map((id) => (
                      <Name
                        key={id}
                        view={view}
                        p={by(id)}
                        selected={selectedId === id}
                        onSelect={onSelect}
                        note={view.missing.includes(id) ? m.common.fell : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
