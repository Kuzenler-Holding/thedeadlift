"use client";

import React, { useState } from "react";
import type { PitCanvasHandle } from "@/components/game/PitCanvas";
import { INMATE_ARCHETYPES, setSavedSelfAppearanceIndex } from "@/components/game/inmateAppearance";
import { Chat, MuteButton, Stick, nameOf } from "@/components/hud/parts";
import { RULES, gluttonCount } from "@/game/rules";
import type { PitSession, PitView } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { HowToPlay } from "./HowToPlay";

export function LobbyScreen({
  view,
  act,
  leave,
  busy,
  error,
  controls,
  onTyping,
}: {
  view: PitView;
  act: PitSession["act"];
  leave: () => void;
  busy: boolean;
  error: string | null;
  controls: React.RefObject<PitCanvasHandle | null>;
  onTyping: (typing: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [codex, setCodex] = useState(false);
  const isHost = view.hostId === view.me.id;
  const look = view.players.find((p) => p.id === view.me.id)?.look ?? 0;
  const count = view.fillBots ? Math.max(view.players.length, RULES.DEFAULT_PLAYERS) : view.players.length;
  const ready = count >= RULES.MIN_PLAYERS;
  const gluttons = gluttonCount(count);

  const cycleLook = (by: number) => {
    pitAudio.playClick();
    const next = (look + by + INMATE_ARCHETYPES.length) % INMATE_ARCHETYPES.length;
    setSavedSelfAppearanceIndex(next);
    act({ type: "LOOK", look: next });
  };

  const copyInvite = async () => {
    pitAudio.playClick();
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?room=${view.code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the code is on screen to read out
    }
  };

  const smallBtn = "pointer-events-auto h-9 bg-pit-void/85 px-2.5 font-mono text-xs font-bold hover:text-pit-signal";

  return (
    <>
      <main className="pointer-events-none fixed inset-0 z-[56] flex flex-col justify-between p-3 text-pit-bone sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyInvite}
              className="flex h-11 items-center gap-3 bg-pit-signal px-3 text-pit-void hover:bg-pit-bone"
            >
              <span className="font-mono text-xl font-bold tracking-[0.18em]">{view.code}</span>
              <span className="font-display text-base uppercase">{copied ? "LINK COPIED" : "INVITE"}</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={view.fillBots}
              disabled={!isHost}
              onClick={() => {
                pitAudio.playClick();
                act({ type: "FILL_BOTS", on: !view.fillBots });
              }}
              className="flex h-11 items-center gap-2 bg-pit-void/85 px-3 font-mono text-[13px] font-bold disabled:opacity-60"
            >
              <span className={`h-3.5 w-3.5 border border-pit-bone ${view.fillBots ? "bg-pit-signal" : ""}`} />
              FILL WITH BOTS
            </button>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            <button type="button" onClick={() => setCodex(true)} className={smallBtn}>
              HOW TO PLAY
            </button>
            <button type="button" onClick={leave} className={smallBtn}>
              LEAVE
            </button>
            <MuteButton />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:grid sm:grid-cols-[18rem_1fr_18rem] sm:items-end">
          <Chat compact view={view} act={act} onFocusChange={onTyping} placeholder="Say something" />

          <div className="flex items-end justify-between gap-3 sm:justify-center">
            <Stick onMove={(x, y) => controls.current?.setStick(x, y)} />
            <div className="pointer-events-auto flex h-11 items-center bg-pit-void/85">
              <button type="button" aria-label="Previous look" onClick={() => cycleLook(-1)} className="h-11 w-10 text-lg hover:text-pit-signal">
                ◂
              </button>
              <span className="w-24 text-center font-display text-lg uppercase">
                LOOK {look + 1}/{INMATE_ARCHETYPES.length}
              </span>
              <button type="button" aria-label="Next look" onClick={() => cycleLook(1)} className="h-11 w-10 text-lg hover:text-pit-signal">
                ▸
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            {error && (
              <p role="alert" className="bg-pit-blood px-2 py-1 font-mono text-[13px] font-bold">
                {error}
              </p>
            )}
            <p className="bg-pit-void/85 px-2 py-1 font-mono text-[13px]">
              {!ready
                ? `Need ${RULES.MIN_PLAYERS - count} more, or turn on bots.`
                : gluttons === 1
                  ? `${count} go down. One is a glutton.`
                  : `${count} go down. ${gluttons} are gluttons.`}
            </p>
            {isHost ? (
              <button
                type="button"
                disabled={!ready || busy}
                onClick={() => {
                  pitAudio.playSlabClank();
                  act({ type: "START" });
                }}
                className="pointer-events-auto min-h-14 bg-pit-signal px-5 font-display text-3xl uppercase tracking-wide text-pit-void hover:bg-pit-bone disabled:opacity-45"
              >
                DROP THE SLAB ▸
              </button>
            ) : (
              <p className="bg-pit-void/85 px-3 py-3 font-display text-xl uppercase">WAITING FOR {nameOf(view, view.hostId)}</p>
            )}
          </div>
        </div>
      </main>
      {codex && <HowToPlay onClose={() => setCodex(false)} />}
    </>
  );
}
