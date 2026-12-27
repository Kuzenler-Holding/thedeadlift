"use client";

import React, { useEffect, useState } from "react";
import { HowToPlay } from "@/components/lobby/HowToPlay";
import { pitAudio } from "@/lib/audio";

export function useMuted(): [boolean, () => void] {
  const [muted, setMuted] = useState(false);
  useEffect(() => setMuted(pitAudio.isMuted()), []);
  return [
    muted,
    () => {
      const next = pitAudio.toggleMute();
      setMuted(next);
      if (!next) pitAudio.playClick();
    },
  ];
}

/** Everything that is not the game, one tap away and out of sight the rest of the time. */
export function Menu({ onClose, leave }: { onClose: () => void; leave: () => void }) {
  const [codex, setCodex] = useState(false);
  const [muted, toggle] = useMuted();
  if (codex) return <HowToPlay onClose={() => setCodex(false)} />;
  const item = "block py-2 text-left font-display text-5xl uppercase leading-none text-pit-bone hover:text-pit-signal land:py-1 land:text-3xl";
  return (
    <div role="dialog" aria-modal="true" aria-label="Menu" className="pointer-events-auto absolute inset-0 z-10 flex items-center bg-pit-void/90 px-10 sm:px-20" onClick={onClose}>
      <nav className="pit-rise" onClick={(e) => e.stopPropagation()}>
        <button type="button" autoFocus className={item} onClick={onClose}>
          BACK
        </button>
        <button type="button" className={item} aria-pressed={!muted} onClick={toggle}>
          SOUND <span className={muted ? "text-pit-stencil" : "text-pit-signal"}>{muted ? "OFF" : "ON"}</span>
        </button>
        <button type="button" className={item} onClick={() => setCodex(true)}>
          HOW TO PLAY
        </button>
        <button type="button" className={`${item} mt-8 land:mt-3`} onClick={leave}>
          LEAVE
        </button>
      </nav>
    </div>
  );
}
