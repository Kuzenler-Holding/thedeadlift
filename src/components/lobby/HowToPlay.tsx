"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { PitCanvas } from "@/components/game/PitCanvas";
import { Board } from "@/components/hud/Board";
import { ChalkDefs } from "@/components/hud/chalk";
import { NO_INSETS, useCover, useLayout, type Insets } from "@/components/hud/layout";
import { Key, Keycap, Ladder } from "@/components/hud/parts";
import { RECKON, RULES } from "@/game/rules";
import type { LiveRemotePosition } from "@/types/game";
import { pitAudio } from "@/lib/audio";
import { DEMO_REPORT, demoView, type Demo } from "./demoView";

const PAGES: { demo: Demo; title: string; lines: string[]; keys?: [string, string][] }[] = [
  {
    demo: "FEED",
    title: "ONE PLATE EACH",
    lines: ["Eat one and you live.", "One each, and the lift holds.", "Gluttons eat more. They weigh double."],
    keys: [["WASD", "WALK"], ["E", "EAT"], ["SPACE", "SHOVE"]],
  },
  {
    demo: "SWEAR",
    title: "EVERYBODY SWEARS",
    lines: ["How much food came? How much was left over?", "Red crack: somebody lied."],
  },
  {
    demo: "POINT",
    title: "POINT AT A LIAR",
    lines: ["Whoever gets the most fingers falls.", "Throw an innocent and a cable snaps.", "There are two cables."],
  },
  {
    demo: "CLIMB",
    title: "A LIGHT LIFT CLIMBS",
    lines: [`Get out in ${RULES.MAX_DAYS} nights and you win.`, "Still down here? The gluttons win."],
  },
];

const nothing = () => {};

/** Four pages, played out by the real pit behind the words. */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(0);
  const [run, setRun] = useState(0);
  const [view, setView] = useState(() => demoView(PAGES[0].demo));
  const [insets, setInsets] = useState<Insets>(NO_INSETS);
  const cover = useCover(setInsets);
  const layout = useLayout();
  const nobody = useRef(new Map<string, LiveRemotePosition>());
  const next = useRef<HTMLButtonElement | null>(null);
  const { demo, title, lines, keys } = PAGES[page];
  const last = page === PAGES.length - 1;

  const go = useCallback((to: number) => {
    const at = Math.max(0, Math.min(PAGES.length - 1, to));
    pitAudio.playClick();
    setPage(at);
    setView(demoView(PAGES[at].demo));
  }, []);

  // The throw plays again and again
  useEffect(() => {
    if (demo !== "CLIMB") return;
    const id = window.setTimeout(() => {
      setRun((r) => r + 1);
      setView({ ...demoView("CLIMB"), roomId: `DEMO:CLIMB:${run + 1}` });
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
    <div role="dialog" aria-modal="true" aria-label="How to play" className="pointer-events-auto fixed inset-0 z-[58] bg-pit-void text-pit-bone">
      <ChalkDefs />
      <PitCanvas view={view} act={nothing} move={nothing} livePositionsRef={nobody} inputEnabled={false} insets={insets} />
      <div
        ref={cover(side ? "left" : "bottom")}
        key={side ? "side" : "sheet"}
        className={`absolute flex flex-col ${
          side ? "inset-y-0 left-0 w-[38%] justify-center bg-pit-void/90 px-12 land:px-6" : "inset-x-0 bottom-0 min-h-[44dvh] bg-pit-void/92 px-6 pb-6 pt-6"
        }`}
      >
        <div key={page} className="pit-rise">
          <h2 className="pit-stencil font-display text-[clamp(2.8rem,6vw,6rem)] uppercase leading-[0.92] land:text-4xl">{title}</h2>
          {lines.map((l) => (
            <p key={l} className="mt-4 font-mono text-lg font-medium leading-snug touch:mt-3 touch:text-base land:mt-2 land:text-sm">
              {l}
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
        </div>
        <div className="mt-10 flex items-center gap-5 touch:mt-auto touch:pt-6 land:mt-4 land:pt-0">
          <Key ref={next} tone="go" className="min-h-14 min-w-36 px-7 text-3xl land:min-h-11 land:min-w-0 land:text-xl" onClick={() => (last ? onClose() : go(page + 1))}>
            {last ? "PLAY" : "NEXT"}
          </Key>
          <span className="flex gap-2.5" aria-hidden="true">
            {PAGES.map((p, i) => (
              <button key={p.demo} type="button" tabIndex={-1} onClick={() => go(i)} className={`h-3 w-7 ${i === page ? "bg-pit-bone" : "bg-pit-bone/30 hover:bg-pit-bone/60"}`} />
            ))}
          </span>
        </div>
      </div>
      {demo === "SWEAR" && (
        <div className={`absolute flex items-center justify-center bg-pit-void/60 ${side ? "inset-y-0 left-[38%] right-0" : "inset-x-0 bottom-[44dvh] top-0 px-4 pt-12"}`}>
          <Board view={{ ...view, stage: "TALK", stageStartedAt: view.phaseStartedAt }} report={DEMO_REPORT} className="pit-rise w-full max-w-[25rem] land:max-w-[21rem]" />
        </div>
      )}
      {demo === "CLIMB" && <DemoLadder key={run} side={side} />}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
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
