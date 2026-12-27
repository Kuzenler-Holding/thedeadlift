"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import { CrowdIcon, MenuIcon, PageIcon } from "@/components/icons/PrisonIcons";
import type { PitSession, PitView, PitVoice } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { pitAudio } from "@/lib/audio";
import { ChalkDefs } from "./chalk";
import { EndScreen } from "./EndScreen";
import { FeedHud } from "./FeedHud";
import { LiftHud } from "./LiftHud";
import { Menu } from "./Menu";
import { Notebook, News } from "./Notebook";
import { MicButton, VoiceProvider } from "./Voice";
import { Reckoning } from "./Reckoning";
import { RosterSheet } from "./Roster";
import { WakeCard } from "./WakeCard";
import { useLayout, type Insets } from "./layout";
import { usePitAudio } from "./usePitAudio";

export interface MatchHudProps {
  view: PitView;
  act: PitSession["act"];
  leave: () => void;
  voice: PitVoice;
  error: string | null;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTyping: (typing: boolean) => void;
  onInsets: (insets: Insets) => void;
  onHelp: () => void;
}

export function MatchHud(props: MatchHudProps) {
  const { m, err } = useI18n();
  const { view, act, leave, voice, error, ctx, controls, selectedId, onSelect, onTyping, onInsets, onHelp } = props;
  usePitAudio(view, voice.speaking.length > 0);
  useEffect(() => {
    if (error) pitAudio.playRefuse();
  }, [error]);
  const layout = useLayout();
  const [page, setPage] = useState<"NONE" | "MENU" | "NOTES" | "ROSTER">("NONE");
  const [read, setRead] = useState(0);
  const { phase, me } = view;
  const news = me.intel.length;

  const open = (p: typeof page) => {
    pitAudio.playClick();
    setPage(p);
    if (p === "NOTES") setRead(news);
  };
  const close = useCallback(() => setPage("NONE"), []);
  useEffect(() => onTyping(page !== "NONE"), [page, onTyping]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest("input")) return;
      setPage((p) => (p === "NONE" ? "MENU" : "NONE"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The fall and the last words belong to the picture
  const bare = phase === "RECKONING" || view.stage === "LAST_WORDS";
  const corner = "pit-onscene pointer-events-auto relative grid h-11 w-11 place-items-center text-pit-bone/85 hover:text-pit-bone";

  return (
    <VoiceProvider value={voice}>
    <main className="pointer-events-none fixed inset-0 z-[56] overflow-hidden text-pit-bone">
      <ChalkDefs />
      {phase === "WAKE" && <WakeCard key={view.day} view={view} act={act} />}
      {phase === "FEED" && <FeedHud key={view.day} view={view} act={act} ctx={ctx} controls={controls} onTyping={onTyping} layout={layout} />}
      {phase === "LIFT" && (
        <LiftHud
          key={view.day}
          view={view}
          act={act}
          ctx={ctx}
          controls={controls}
          selectedId={selectedId}
          onSelect={onSelect}
          onTyping={onTyping}
          onInsets={onInsets}
          layout={layout}
        />
      )}
      {phase === "RECKONING" && <Reckoning key={view.day} view={view} />}
      {phase === "ENDED" && <EndScreen view={view} act={act} leave={leave} layout={layout} onInsets={onInsets} />}

      {(phase === "FEED" || phase === "LIFT") && <News view={view} />}

      {error && (
        <div role="alert" className="pit-stamp absolute inset-x-0 top-[30%] mx-auto w-fit bg-pit-blood px-4 py-2 font-display text-2xl uppercase leading-none text-[#fff6ea]">
          {err(error)}
        </div>
      )}

      <div className="absolute right-[max(0.5rem,env(safe-area-inset-right))] top-2 z-20 flex flex-row-reverse items-start sm:right-4 sm:top-3 touch:flex-col touch:items-end">
        <MicButton view={view} />
        {!bare && phase !== "WAKE" && (
          <>
            <button type="button" aria-label={m.common.menu} onClick={() => open("MENU")} className={corner}>
              <MenuIcon className="h-7 w-7" />
            </button>
            {phase !== "ENDED" && (
              <>
                <button type="button" aria-label={m.notebook.rosterButtonAria} onClick={() => open("ROSTER")} className={corner}>
                  <CrowdIcon className="h-7 w-7" />
                </button>
                <button type="button" aria-label={m.notebook.buttonAria} onClick={() => open("NOTES")} className={corner}>
                  <PageIcon className="h-7 w-7" />
                  {news > read && <span className="absolute right-1 top-1 h-3 w-3 bg-pit-alarm" />}
                </button>
              </>
            )}
          </>
        )}
      </div>
      {page === "NOTES" && <Notebook view={view} onClose={close} />}
      {page === "ROSTER" && <RosterSheet players={view.players.length} deck={view.deck} onClose={close} />}
      {page === "MENU" && <Menu onClose={close} onHelp={onHelp} leave={leave} />}
    </main>
    </VoiceProvider>
  );
}
