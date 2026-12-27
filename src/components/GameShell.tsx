"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { TinNoise } from "@/components/game/tin";
import { pitAudio } from "@/lib/audio";
import { IDLE_CONTEXT, PitCanvas, type PitCanvasHandle, type PitContext } from "@/components/game/PitCanvas";
import { NO_INSETS, type Insets } from "@/components/hud/layout";
import { MatchHud } from "@/components/hud/MatchHud";
import { HowToPlay } from "@/components/lobby/HowToPlay";
import { LobbyScreen } from "@/components/lobby/LobbyScreen";
import { TitleScreen } from "@/components/lobby/TitleScreen";
import { useI18n } from "@/i18n/react";
import { usePitSession } from "@/lib/usePitSession";

const hearTin = (n: TinNoise) => pitAudio.playTin(n.kind, n.force, Math.max(-0.7, Math.min(0.7, n.x / 420)));

export function GameShell() {
  const { m } = useI18n();
  const session = usePitSession();
  const { view, act, leave, error, busy } = session;
  const controls = useRef<PitCanvasHandle | null>(null);
  const [ctx, setCtx] = useState<PitContext>(IDLE_CONTEXT);
  const [typing, setTyping] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [insets, setInsets] = useState<Insets>(NO_INSETS);
  const [help, setHelp] = useState(false);
  const openHelp = useCallback(() => setHelp(true), []);
  const covered = useCallback(
    (next: Insets) =>
      setInsets((old) =>
        old.top === next.top && old.right === next.right && old.bottom === next.bottom && old.left === next.left ? old : next
      ),
    []
  );

  // A pick belongs to one evening on one lift
  const picking = view?.phase === "LIFT";
  useEffect(() => {
    if (!picking) setSelectedId(null);
  }, [picking]);

  return (
    <>
      <div className="fixed inset-0">
        {/* The poster does not need to keep moving behind the pages that cover it */}
        {!(help && !view) && (
        <PitCanvas
          ref={controls}
          view={view}
          act={act}
          move={session.move}
          livePositionsRef={session.livePositionsRef}
          inputEnabled={Boolean(view) && !typing && !help}
          onContext={setCtx}
          onSelectPlayer={picking ? setSelectedId : undefined}
          selectedId={selectedId}
          insets={view ? insets : undefined}
          speaking={session.voice.speaking}
          onTin={hearTin}
        />
        )}
      </div>
      {!view ? (
        <TitleScreen session={session} onHelp={openHelp} />
      ) : view.phase === "LOBBY" ? (
        <LobbyScreen
          view={view}
          act={act}
          leave={leave}
          voice={session.voice}
          busy={busy}
          error={error}
          controls={controls}
          onTyping={setTyping}
          onInsets={covered}
          onHelp={openHelp}
        />
      ) : (
        <MatchHud
          view={view}
          act={act}
          leave={leave}
          voice={session.voice}
          error={error}
          ctx={ctx}
          controls={controls}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onTyping={setTyping}
          onInsets={covered}
          onHelp={openHelp}
        />
      )}
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {session.offline && (
        <div role="alert" className="fixed inset-x-0 top-0 z-[59] bg-pit-amber py-1 text-center font-display text-lg uppercase leading-none tracking-wide text-pit-void">
          {m.common.reconnecting}
        </div>
      )}
    </>
  );
}
