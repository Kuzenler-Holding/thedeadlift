"use client";

import React, { useRef, useState } from "react";
import { PitCanvas, type PitCanvasHandle, type PitContext } from "@/components/game/PitCanvas";
import { MatchHud } from "@/components/hud/MatchHud";
import { LobbyScreen } from "@/components/lobby/LobbyScreen";
import { TitleScreen } from "@/components/lobby/TitleScreen";
import { usePitSession } from "@/lib/usePitSession";

const NOTHING: PitContext = {
  eat: false,
  crank: false,
  jam: false,
  ride: false,
  riding: false,
  peeking: false,
  shoveTarget: null,
};

export function GameShell() {
  const session = usePitSession();
  const { view, act, leave, error, busy } = session;
  const controls = useRef<PitCanvasHandle | null>(null);
  const [ctx, setCtx] = useState<PitContext>(NOTHING);
  const [typing, setTyping] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <>
      <div className="fixed inset-0">
      <PitCanvas
        ref={controls}
        view={view}
        act={act}
        move={session.move}
        livePositionsRef={session.livePositionsRef}
        inputEnabled={Boolean(view) && !typing}
        onContext={setCtx}
        onSelectPlayer={setSelectedId}
        selectedId={selectedId}
      />
      </div>
      {!view ? (
        <TitleScreen mode={session.mode} busy={busy} error={error} create={session.create} join={session.join} />
      ) : view.phase === "LOBBY" ? (
        <LobbyScreen
          view={view}
          act={act}
          leave={leave}
          busy={busy}
          error={error}
          controls={controls}
          onTyping={setTyping}
        />
      ) : (
        <MatchHud
          view={view}
          act={act}
          leave={leave}
          error={error}
          ctx={ctx}
          controls={controls}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onTyping={setTyping}
        />
      )}
    </>
  );
}
