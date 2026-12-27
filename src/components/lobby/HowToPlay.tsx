"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { PitCanvas } from "@/components/game/PitCanvas";
import { Board } from "@/components/hud/Board";
import { ChalkDefs } from "@/components/hud/chalk";
import { NO_INSETS, useCover, useLayout, type Insets } from "@/components/hud/layout";
import { Key, Keycap, Ladder } from "@/components/hud/parts";
import { HeadIcon, JobIcon } from "@/components/icons/PrisonIcons";
import { RECKON, RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { useI18n } from "@/i18n/react";
import type { LiveRemotePosition } from "@/types/game";
import { pitAudio } from "@/lib/audio";
import { DEMO_REPORT, demoView, type Demo } from "./demoView";

const PAGE_DEMOS: readonly Demo[] = ["PIT", "FEED", "SWEAR", "POINT", "CLIMB", "WIN"];

const nothing = () => {};

/** Six pages, played out by the real pit behind the words. */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const { m, fmt } = useI18n();
  const [page, setPage] = useState(0);
  const [run, setRun] = useState(0);
  const [view, setView] = useState<PitView | null>(() => demoView(PAGE_DEMOS[0]));
  const [insets, setInsets] = useState<Insets>(NO_INSETS);
  const cover = useCover(setInsets);
  const layout = useLayout();
  const nobody = useRef(new Map<string, LiveRemotePosition>());
  const next = useRef<HTMLButtonElement | null>(null);
  const demo = PAGE_DEMOS[page];
  const { title, lines } = m.howToPlay.pages[page];
  const keys: [string, string][] | undefined =
    demo === "FEED"
      ? [
          ["WASD", m.howToPlay.keys.walk],
          ["E", m.howToPlay.keys.eat],
          ["SPACE", m.howToPlay.keys.shove],
        ]
      : undefined;
  const last = page === PAGE_DEMOS.length - 1;

  const go = useCallback((to: number) => {
    const at = Math.max(0, Math.min(PAGE_DEMOS.length - 1, to));
    pitAudio.playClick();
    setPage(at);
    setView(demoView(PAGE_DEMOS[at]));
  }, []);

  // The throw plays again and again
  useEffect(() => {
    if (demo !== "CLIMB") return;
    const id = window.setTimeout(() => {
      setRun((r) => r + 1);
      const nextView = demoView("CLIMB");
      if (nextView) setView({ ...nextView, roomId: `DEMO:CLIMB:${run + 1}` });
    }, RECKON.THROW.END + 400);
    return () => window.clearTimeout(id);
  }, [demo, run]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    next.current?.focus();
    return () => opener?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") go(page + 1);
      else if (e.key === "ArrowLeft") go(page - 1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, onClose, page]);

  const side = layout !== "PHONE";
  return (
    <div role="dialog" aria-modal="true" aria-label={m.howToPlay.dialogAria} className="pointer-events-auto fixed inset-0 z-[58] bg-pit-void text-pit-bone">
      <ChalkDefs />
      <PitCanvas view={view} act={nothing} move={nothing} livePositionsRef={nobody} inputEnabled={false} insets={insets} />
      <div
        ref={cover(side ? "left" : "bottom")}
        key={side ? "side" : "sheet"}
        className={`absolute flex flex-col ${
          side ? "inset-y-0 left-0 w-[38%] justify-center bg-pit-void/90 px-8 xl:px-12 land:px-6" : "inset-x-0 bottom-0 min-h-[44dvh] bg-pit-void/92 px-6 pb-6 pt-5"
        }`}
      >
        <div key={page} className="pit-rise">
          <h2 className="pit-stencil font-display text-[clamp(2.6rem,5.8vw,5.8rem)] uppercase leading-[0.92] touch:text-4xl land:text-3xl">{title}</h2>
          {lines.map((l) => (
            <p key={l} className="mt-4 font-mono text-lg font-medium leading-snug touch:mt-2.5 touch:text-[15px] land:mt-2 land:text-sm">
              {fmt(l, { days: RULES.MAX_DAYS })}
            </p>
          ))}
          {keys && (
            <div className="pit-keycap mt-7 flex flex-wrap gap-x-6 gap-y-3 font-display text-lg uppercase leading-none text-pit-bone">
              {keys.map(([k, what]) => (
                <span key={k} className="flex items-center gap-2">
                  <Keycap>{k}</Keycap>
                  {what}
                </span>
              ))}
            </div>
          )}
          {demo === "WIN" && (
            <ul className="mt-5 space-y-4 touch:mt-3.5 touch:space-y-3 land:mt-2.5 land:space-y-2">
              <li className="flex items-start gap-3">
                <HeadIcon className="mt-0.5 h-6 w-6 shrink-0 text-pit-bone touch:h-5 touch:w-5" />
                <div className="min-w-0">
                  <div className="font-display text-2xl uppercase leading-none text-pit-bone touch:text-xl land:text-lg">{m.common.inmates}</div>
                  <p className="mt-1 font-mono text-base font-medium leading-snug text-pit-bone/90 touch:text-sm land:mt-0.5 land:text-xs">
                    {fmt(m.howToPlay.win.inmates, { days: RULES.MAX_DAYS })}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <HeadIcon mouth className="mt-0.5 h-6 w-6 shrink-0 text-pit-alarm touch:h-5 touch:w-5" />
                <div className="min-w-0">
                  <div className="font-display text-2xl uppercase leading-none text-pit-alarm touch:text-xl land:text-lg">{m.common.gluttons}</div>
                  <p className="mt-1 font-mono text-base font-medium leading-snug text-pit-bone/90 touch:text-sm land:mt-0.5 land:text-xs">
                    {fmt(m.howToPlay.win.gluttons, { days: RULES.MAX_DAYS })}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <JobIcon job="BAIT" className="mt-0.5 h-6 w-6 shrink-0 text-pit-amber touch:h-5 touch:w-5" />
                <div className="min-w-0">
                  <div className="font-display text-2xl uppercase leading-none text-pit-amber touch:text-xl land:text-lg">{m.common.theBait}</div>
                  <p className="mt-1 font-mono text-base font-medium leading-snug text-pit-bone/90 touch:text-sm land:mt-0.5 land:text-xs">
                    {m.howToPlay.win.bait}
                  </p>
                </div>
              </li>
            </ul>
          )}
        </div>
        <div className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3 touch:mt-auto touch:pt-5 land:mt-4 land:pt-0">
          <Key ref={next} tone="go" className="min-h-14 min-w-36 px-7 text-3xl land:min-h-11 land:min-w-0 land:text-xl" onClick={() => (last ? onClose() : go(page + 1))}>
            {last ? m.common.play : m.common.next}
          </Key>
          <span className="flex gap-1.5 sm:gap-2" aria-hidden="true">
            {PAGE_DEMOS.map((d, i) => (
              <button
                key={d}
                type="button"
                tabIndex={-1}
                onClick={() => go(i)}
                className={`h-2.5 w-5 touch:w-4 land:h-2 land:w-3.5 ${i === page ? "bg-pit-bone" : "bg-pit-bone/30 hover:bg-pit-bone/60"}`}
              />
            ))}
          </span>
        </div>
      </div>
      {demo === "SWEAR" && view && (
        <div className={`absolute flex items-center justify-center bg-pit-void/60 ${side ? "inset-y-0 left-[38%] right-0" : "inset-x-0 bottom-[44dvh] top-0 px-4 pt-12"}`}>
          <Board view={{ ...view, stage: "TALK" }} report={DEMO_REPORT} className="pit-rise w-full max-w-[25rem] land:max-w-[21rem]" />
        </div>
      )}
      {demo === "CLIMB" && <DemoLadder key={run} side={side} />}
      <button
        type="button"
        onClick={onClose}
        aria-label={m.common.close}
        className="pit-onscene absolute right-3 top-2 grid h-12 w-12 place-items-center font-display text-4xl leading-none hover:text-pit-signal"
      >
        ×
      </button>
    </div>
  );
}

function DemoLadder({ side }: { side: boolean }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setUp(true), RECKON.THROW.CLIMB_AT);
    return () => window.clearTimeout(id);
  }, []);
  return <Ladder height={up ? 6 : 4} surface={RULES.SURFACE} ms={RECKON.THROW.CLIMB_MS} tone="go" className={`absolute right-5 top-16 ${side ? "h-[60vh]" : "h-[34dvh]"}`} />;
}
