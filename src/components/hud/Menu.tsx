"use client";

import React, { useEffect, useState } from "react";
import { LanguageStrip, useI18n } from "@/i18n/react";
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
export function Menu({ onClose, onHelp, leave }: { onClose: () => void; onHelp: () => void; leave: () => void }) {
  const { m } = useI18n();
  const [muted, toggle] = useMuted();
  const item = "block py-2 text-left font-display text-5xl uppercase leading-none text-pit-bone hover:text-pit-signal land:py-1 land:text-3xl";
  return (
    <div role="dialog" aria-modal="true" aria-label={m.common.menu} className="pointer-events-auto absolute inset-0 z-10 flex items-center bg-pit-void/90 px-10 sm:px-20" onClick={onClose}>
      <nav className="pit-rise" onClick={(e) => e.stopPropagation()}>
        <button type="button" autoFocus className={item} onClick={onClose}>
          {m.common.back}
        </button>
        <button type="button" className={item} aria-pressed={!muted} onClick={toggle}>
          {m.common.sound} <span className={muted ? "text-pit-stencil" : "text-pit-signal"}>{muted ? m.common.soundOff : m.common.soundOn}</span>
        </button>
        <LanguageStrip variant="menu" />
        <button type="button" className={item} onClick={onHelp}>
          {m.common.howToPlay}
        </button>
        <button type="button" className={`${item} mt-8 land:mt-3`} onClick={leave}>
          {m.common.leave}
        </button>
      </nav>
    </div>
  );
}
