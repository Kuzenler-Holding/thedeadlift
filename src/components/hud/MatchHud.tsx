"use client";

import React, { useState } from "react";
import type { PitCanvasHandle, PitContext } from "@/components/game/PitCanvas";
import type { PitSession, PitView } from "@/game/types";
import { ReckoningCard, WakeCard } from "./Cards";
import { EndScreen } from "./EndScreen";
import { DeadBanner, FeedHud } from "./FeedHud";
import { LiftHud } from "./LiftHud";
import { MuteButton } from "./parts";
import { usePitAudio } from "./usePitAudio";

export interface MatchHudProps {
  view: PitView;
  act: PitSession["act"];
  leave: () => void;
  error: string | null;
  ctx: PitContext;
  controls: React.RefObject<PitCanvasHandle | null>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTyping: (typing: boolean) => void;
}

export function MatchHud({ view, act, leave, error, ctx, controls, selectedId, onSelect, onTyping }: MatchHudProps) {
  usePitAudio(view);
  const [leaving, setLeaving] = useState(false);
  // Two taps, so a stray click never costs you the match
  const askLeave = () => {
    if (leaving) {
      leave();
      return;
    }
    setLeaving(true);
    window.setTimeout(() => setLeaving(false), 2500);
  };

  const { phase, me } = view;
  return (
    <main className="pointer-events-none fixed inset-0 z-[56] overflow-hidden text-pit-bone">
      {phase === "WAKE" && <WakeCard view={view} />}
      {phase === "FEED" && <FeedHud view={view} act={act} ctx={ctx} controls={controls} onChatFocus={onTyping} />}
      {phase === "LIFT" && (
        <LiftHud
          view={view}
          act={act}
          controls={controls}
          selectedId={selectedId}
          onSelect={onSelect}
          onChatFocus={onTyping}
        />
      )}
      {phase === "RECKONING" && <ReckoningCard view={view} />}
      {phase === "ENDED" && <EndScreen view={view} act={act} leave={leave} />}

      {!me.alive && (phase === "FEED" || phase === "LIFT") && <DeadBanner view={view} />}

      {error && (
        <div
          role="alert"
          className="absolute left-1/2 top-32 -translate-x-1/2 bg-pit-blood px-3 py-1.5 font-mono text-[13px] font-bold text-pit-bone"
        >
          {error}
        </div>
      )}

      <div className="absolute right-3 top-3 flex flex-col-reverse items-end gap-1.5 sm:right-5 sm:top-4 sm:flex-row">
        {phase !== "ENDED" && (
          <button
            type="button"
            onClick={askLeave}
            className={`pointer-events-auto h-11 border px-2 sm:h-9 font-mono text-xs font-bold ${
              leaving
                ? "border-pit-blood bg-pit-blood text-pit-bone"
                : "border-pit-border bg-pit-void/85 text-pit-bone/85 hover:border-pit-bone"
            }`}
          >
            {leaving ? "SURE?" : "QUIT"}
          </button>
        )}
        <MuteButton />
      </div>
    </main>
  );
}
