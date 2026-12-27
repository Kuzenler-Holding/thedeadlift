"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PitCanvas } from "@/components/game/PitCanvas";
import { Board } from "@/components/hud/Board";
import { ChalkDefs } from "@/components/hud/chalk";
import { NO_INSETS, useCover, useLayout, type Insets } from "@/components/hud/layout";
import { Key, Keycap, Ladder } from "@/components/hud/parts";
import { HeadIcon, JobIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import { useI18n } from "@/i18n/react";
import type { LiveRemotePosition } from "@/types/game";
import { pitAudio } from "@/lib/audio";
import { DEMO_REPORT, demoScript, type Demo, type DemoBeat } from "./demoView";

const PAGE_DEMOS: readonly Demo[] = ["PIT", "FEED", "SWEAR", "POINT", "CLIMB", "WIN"];

const nothing = () => {};

/** Plays a page's script round and round and says where it is. */
function useDemo(demo: Demo) {
  const script = useMemo(() => demoScript(demo), [demo]);
  const show = (beat: DemoBeat, round: number) => ({ demo, beat, round, view: beat.view(round) });
  const [now, setNow] = useState(() => show(script.beats[0], 0));
  // A new page starts at once, not one frame after the old one
  const [playing, setPlaying] = useState(script);
  if (playing !== script) {
    setPlaying(script);
    setNow(show(script.beats[0], 0));
  }
  useEffect(() => {
    let ids: number[] = [];
    const round = (n: number) => {
      ids = script.beats.filter((b) => b.at > 0 || n > 0).map((b) => window.setTimeout(() => setNow(show(b, n)), b.at));
      if (script.loop) ids.push(window.setTimeout(() => round(n + 1), script.loop));
    };
    round(0);
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script]);
  return now;
}

/** Six pages, played out by the real pit behind the words. */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const { m, fmt } = useI18n();
  const [page, setPage] = useState(0);
  const [insets, setInsets] = useState<Insets>(NO_INSETS);
  const cover = useCover(setInsets);
  const layout = useLayout();
  const nobody = useRef(new Map<string, LiveRemotePosition>());
  const next = useRef<HTMLButtonElement | null>(null);
  const demo = PAGE_DEMOS[page];
  const { view, beat, round } = useDemo(demo);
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
  }, []);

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
  /** The words the picture is about right now stand out; the others wait. */
  const glow = (i: number) => (beat.lit === undefined || beat.lit === i ? "" : "opacity-50");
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
          <h2 className="pit-stencil font-display text-[clamp(2.6rem,5.8vw,5.8rem)] uppercase leading-[1.04] touch:text-4xl land:text-3xl">{title}</h2>
          {lines.map((l, i) => (
            <p key={l} className={`mt-4 font-mono text-lg font-medium leading-snug touch:mt-2.5 touch:text-[15px] land:mt-2 land:text-sm ${glow(i)}`}>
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
          {demo === "WIN" && (
            <ul className="mt-5 space-y-5 touch:mt-3 touch:space-y-3 land:mt-2.5 land:space-y-2">
              <Side lit={glow(0)} icon={<HeadIcon className={SIDE_ICON} />} title={m.common.inmates} color="text-pit-bone">
                {fmt(m.howToPlay.win.inmates, { days: RULES.MAX_DAYS })}
              </Side>
              <Side lit={glow(1)} icon={<HeadIcon mouth className={SIDE_ICON} />} title={m.common.gluttons} color="text-pit-alarm">
                {fmt(m.howToPlay.win.gluttons, { days: RULES.MAX_DAYS })}
              </Side>
              <Side lit={glow(2)} icon={<JobIcon job="BAIT" className={SIDE_ICON} />} title={m.common.theBait} color="text-pit-amber">
                {m.howToPlay.win.bait}
              </Side>
            </ul>
          )}
        </div>
        <div className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3 touch:mt-auto touch:pt-5 land:mt-4 land:pt-0">
          <Key ref={next} tone="go" className="min-h-14 min-w-36 px-7 text-3xl land:min-h-11 land:min-w-0 land:text-xl" onClick={() => (last ? onClose() : go(page + 1))}>
            {last ? m.common.done : m.common.next}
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
      {demo === "SWEAR" && (
        <div className={`absolute flex items-center justify-center bg-pit-void/60 ${side ? "inset-y-0 left-[38%] right-0" : "inset-x-0 bottom-[44dvh] top-0 px-4 pt-12"}`}>
          <Board view={{ ...view, stage: "TALK" }} report={DEMO_REPORT} className="pit-rise w-full max-w-[25rem] land:max-w-[21rem]" />
        </div>
      )}
      {beat.climb && <DemoLadder key={`${demo}:${round}:${beat.at}`} climb={beat.climb} side={side} />}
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

const SIDE_ICON = "h-9 w-9 touch:h-7 touch:w-7 land:h-6 land:w-6";

function Side({ lit, icon, title, color, children }: { lit: string; icon: React.ReactNode; title: string; color: string; children: React.ReactNode }) {
  return (
    <li className={`flex items-start gap-3.5 ${lit}`}>
      <span className={`shrink-0 ${color}`}>{icon}</span>
      <div className="min-w-0">
        <div className={`font-display text-3xl uppercase leading-none touch:text-xl land:text-lg ${color}`}>{title}</div>
        <p className="mt-1.5 font-mono text-base font-medium leading-snug touch:mt-1 touch:text-sm land:mt-0.5 land:text-xs">{children}</p>
      </div>
    </li>
  );
}

function DemoLadder({ climb, side }: { climb: NonNullable<DemoBeat["climb"]>; side: boolean }) {
  const [there, setThere] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setThere(true), climb.in);
    return () => window.clearTimeout(id);
  }, [climb]);
  return <Ladder height={there ? climb.to : climb.from} surface={RULES.SURFACE} ms={climb.ms} tone={climb.tone} className={`absolute right-5 top-16 ${side ? "h-[60vh]" : "h-[34dvh]"}`} />;
}
