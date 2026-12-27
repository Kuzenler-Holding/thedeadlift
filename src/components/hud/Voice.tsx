"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { EarOffIcon, KeysIcon, MicIcon, MicOffIcon } from "@/components/icons/PrisonIcons";
import type { PitView, PitVoice } from "@/game/types";
import { NO_VOICE } from "@/lib/voice";
import { ChatInput, Keycap, type Act } from "./parts";

const VoiceContext = createContext<PitVoice>(NO_VOICE);
export const VoiceProvider = VoiceContext.Provider;
export const useVoice = () => useContext(VoiceContext);

function Level({ loud, className = "" }: { loud: boolean; className?: string }) {
  return (
    <span className={`pit-level inline-flex items-end gap-[2px] ${className}`} data-loud={loud || undefined} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-full w-[3px] bg-current" />
      ))}
    </span>
  );
}

/** Beside a name: this one is talking, or this one you cannot hear. */
export function VoiceMark({ id, className = "h-4" }: { id: string; className?: string }) {
  const { speaking, silent } = useVoice();
  if (silent.includes(id)) {
    return (
      <span role="img" aria-label="You cannot hear them" className="shrink-0">
        <EarOffIcon className={`${className} w-auto`} />
      </span>
    );
  }
  if (!speaking.includes(id)) return null;
  return (
    <span role="img" aria-label="Talking" className="shrink-0 text-pit-signal">
      <Level loud className={className} />
    </span>
  );
}

const LOOK: Record<PitVoice["mic"], { word: string; look: string; say: string }> = {
  OFF: { word: "USE MIC", look: "bg-pit-bone text-pit-void", say: "Turn your microphone on" },
  ASKING: { word: "ALLOW", look: "bg-pit-bone text-pit-void opacity-80", say: "Waiting for the browser" },
  LIVE: { word: "LIVE", look: "bg-pit-signal text-pit-void", say: "You are live. Mute" },
  MUTED: { word: "MUTED", look: "bg-pit-blood text-[#fff6ea]", say: "You are muted. Unmute" },
  HUSHED: { word: "WAIT", look: "bg-pit-void text-pit-amber shadow-[inset_0_0_0_2px_#d4a72c]", say: "Not your turn to speak" },
  BLOCKED: { word: "NO MIC", look: "bg-pit-void text-pit-alarm shadow-[inset_0_0_0_2px_#c62828]", say: "Your microphone is blocked" },
};

/** Same corner, same size, every screen. Colour, picture and word all say the same thing. */
export function MicButton({ view }: { view: PitView }) {
  const voice = useVoice();
  const [why, setWhy] = useState(false);
  const mic = voice.on ? voice.mic : "BLOCKED";
  const shown = view.comms === "VOICE" && view.roomId !== "LOCAL";
  const press = () => {
    if (mic === "BLOCKED") {
      setWhy(true);
      window.setTimeout(() => setWhy(false), 3500);
    }
    if (voice.on) voice.toggle();
  };
  const latest = useRef(press);
  useEffect(() => {
    latest.current = press;
  });
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "m" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest("input")) return;
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]);
  // Once it has started nobody can do anything about it, so it need not shout
  if (!shown || (!voice.on && view.phase !== "LOBBY")) return null;

  const { word, look, say } = LOOK[mic];
  // Before the match there is room to ask nicely
  const invite = mic === "OFF" && view.phase === "LOBBY";
  const loud = mic === "LIVE" && voice.speaking.includes(view.me.id);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={press}
        disabled={mic === "ASKING"}
        aria-label={say}
        data-mic={mic}
        className={`pointer-events-auto relative flex items-center justify-center font-display uppercase leading-none tracking-wide ${look} ${
          invite ? "pit-invite h-16 gap-2 px-4 text-2xl touch:h-14 touch:px-3 touch:text-xl" : "h-14 w-[4.25rem] flex-col gap-0.5 text-sm"
        }`}
      >
        <span className="flex h-7 items-center justify-center gap-1.5">
          {mic === "MUTED" || mic === "BLOCKED" ? <MicOffIcon className="h-7 w-7" /> : <MicIcon className="h-7 w-7" />}
          {mic === "LIVE" && <Level loud={loud} className="h-6" />}
          {mic === "HUSHED" && <span className="flex gap-[3px]" aria-hidden="true"><i className="h-5 w-1 bg-current" /><i className="h-5 w-1 bg-current" /></span>}
        </span>
        {word}
        <span className="absolute -left-1.5 -top-1.5 bg-pit-void text-pit-bone touch:hidden">
          <Keycap>M</Keycap>
        </span>
      </button>
      {why && (
        <p role="alert" className="pit-rise absolute right-0 top-full z-10 mt-2 w-max max-w-[70vw] bg-pit-blood px-3 py-2 font-mono text-sm font-bold text-[#fff6ea]">
          {voice.on ? "Allow the microphone in your browser." : "No voice right now. Type."}
        </p>
      )}
    </div>
  );
}

/** With a voice you do not need the keyboard. Without one it is all you have. */
export function useTyping(view: PitView): boolean {
  const voice = useVoice();
  return view.comms !== "VOICE" || !voice.on || voice.mic === "OFF" || voice.mic === "BLOCKED";
}

/** The line to type in: open for whoever has no voice here, put away for everybody else. */
export function Chat({
  view,
  act,
  onTyping,
  placeholder,
  autoFocus = false,
  folded = false,
  className = "w-72",
}: {
  view: PitView;
  act: Act;
  onTyping: (on: boolean) => void;
  placeholder: string;
  autoFocus?: boolean;
  /** No room here: put away even for people without a voice. */
  folded?: boolean;
  className?: string;
}) {
  const always = useTyping(view) && !folded;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open || always) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as HTMLElement | null)?.closest("input, button, a, [role=dialog]")) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, always]);
  if (always) return <ChatInput act={act} onFocus={onTyping} placeholder={placeholder} autoFocus={autoFocus} className={className} />;
  if (open) return <ChatInput act={act} onFocus={onTyping} placeholder={placeholder} autoFocus onDone={() => setOpen(false)} className={className} />;
  return (
    <button
      type="button"
      aria-label={placeholder}
      onClick={() => setOpen(true)}
      className="pit-onscene pointer-events-auto flex h-12 items-center gap-2 px-1 text-pit-bone/85 hover:text-pit-bone"
    >
      <Keycap>ENTER</Keycap>
      <KeysIcon className="h-9 w-9" />
    </button>
  );
}
