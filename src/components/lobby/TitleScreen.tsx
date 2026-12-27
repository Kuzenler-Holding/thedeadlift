"use client";

import React, { useEffect, useRef, useState } from "react";
import { INMATE_ARCHETYPES, getSavedSelfAppearanceIndex } from "@/components/game/inmateAppearance";
import { MuteButton } from "@/components/hud/parts";
import { GAME_SUBTITLE, GAME_TITLE, ROOM_CODE_LENGTH } from "@/config/game";
import type { PitSession } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { HowToPlay } from "./HowToPlay";

const NAME_KEY = "tdl_name";

const cleanName = (raw: string) => raw.toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 14);
const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, ROOM_CODE_LENGTH);

function MenuButton({
  onClick,
  disabled,
  className = "text-3xl text-pit-bone hover:text-pit-signal",
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        pitAudio.playClick();
        onClick();
      }}
      className={`group flex items-center gap-2 font-display uppercase tracking-wider transition-colors disabled:opacity-50 ${className}`}
    >
      <span className="transition-transform group-hover:translate-x-1">▸</span>
      {children}
    </button>
  );
}

export function TitleScreen({ mode, busy, error, create, join }: Pick<PitSession, "mode" | "busy" | "error" | "create" | "join">) {
  const [name, setName] = useState("");
  const [nameMissing, setNameMissing] = useState(false);
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [codex, setCodex] = useState(false);
  const nameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      setName(window.localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      // Storage blocked: they type it again
    }
    const invited = new URLSearchParams(window.location.search).get("room");
    if (invited) {
      setCode(cleanCode(invited));
      setJoining(true);
    }
  }, []);

  const enter = (go: (name: string, look: number) => Promise<void>) => {
    const finalName = name.trim();
    if (!finalName) {
      setNameMissing(true);
      nameRef.current?.focus();
      return;
    }
    try {
      window.localStorage.setItem(NAME_KEY, finalName);
    } catch {
      // Not remembered next time, nothing else breaks
    }
    void go(finalName, getSavedSelfAppearanceIndex() ?? Math.floor(Math.random() * INMATE_ARCHETYPES.length));
  };

  return (
    <>
      <main className="pointer-events-none fixed inset-0 z-[56] flex items-end bg-gradient-to-t from-pit-void via-pit-void/85 via-60% to-transparent p-6 pb-10 sm:items-center sm:bg-gradient-to-r sm:from-pit-void/90 sm:via-pit-void/45 sm:via-50% sm:p-16">
        <div className="pointer-events-auto flex max-w-md flex-col gap-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-pit-signal">{GAME_SUBTITLE}</p>
            <h1 className="mt-2 select-none font-display text-6xl uppercase leading-[0.9] tracking-wide text-pit-bone sm:text-8xl">
              {GAME_TITLE}
            </h1>
          </div>

          <label
            className={`flex w-72 items-center gap-3 border-b pb-1.5 ${
              nameMissing ? "border-pit-alarm" : "border-pit-bone/40 focus-within:border-pit-signal"
            }`}
          >
            <span className="shrink-0 font-mono text-xs uppercase tracking-widest text-pit-bone/75">NAME</span>
            <input
              ref={nameRef}
              value={name}
              maxLength={14}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={nameMissing}
              placeholder="WHO ARE YOU?"
              onChange={(e) => {
                setName(cleanName(e.target.value));
                setNameMissing(false);
              }}
              className="w-full min-w-0 bg-transparent font-display text-2xl uppercase tracking-wider text-pit-signal placeholder:text-pit-stencil/70"
            />
          </label>

          {(error || nameMissing) && (
            <p role="alert" className="w-fit bg-pit-blood px-2 py-1 font-mono text-[13px] font-bold text-pit-bone">
              {nameMissing ? "They need a name to blame." : error}
            </p>
          )}

          <nav aria-label="Main menu" className="flex flex-col items-start gap-2">
            {joining ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (code.length === ROOM_CODE_LENGTH) enter((n, look) => join(code, n, look));
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={code}
                  autoFocus
                  maxLength={ROOM_CODE_LENGTH}
                  placeholder="CODE"
                  aria-label="Room code"
                  onKeyDown={(e) => e.key === "Escape" && setJoining(false)}
                  onChange={(e) => setCode(cleanCode(e.target.value))}
                  className="w-40 border-b-2 border-pit-signal bg-pit-void/85 px-2 py-1 text-center font-mono text-xl uppercase tracking-[0.2em] text-pit-bone placeholder:text-pit-stencil"
                />
                <button
                  type="submit"
                  disabled={busy || code.length < ROOM_CODE_LENGTH}
                  className="px-2 font-display text-2xl uppercase tracking-wider text-pit-signal hover:text-pit-bone disabled:opacity-50"
                >
                  JOIN ▸
                </button>
                <button
                  type="button"
                  onClick={() => setJoining(false)}
                  className="min-h-9 px-1 font-mono text-xs text-pit-bone/80 hover:text-pit-bone"
                >
                  BACK
                </button>
              </form>
            ) : (
              <>
                <MenuButton
                  disabled={busy}
                  onClick={() => enter((n, look) => create(n, look, { solo: true }))}
                  className="text-3xl text-pit-signal hover:text-pit-bone"
                >
                  {busy ? "ENTERING" : "PLAY SOLO"}
                </MenuButton>
                <MenuButton disabled={busy} onClick={() => enter((n, look) => create(n, look, { solo: false }))}>
                  PLAY WITH FRIENDS
                </MenuButton>
                <MenuButton disabled={busy} onClick={() => setJoining(true)}>
                  JOIN BY CODE
                </MenuButton>
              </>
            )}
            <MenuButton onClick={() => setCodex(true)} className="mt-2 text-2xl text-pit-bone/85 hover:text-pit-amber">
              HOW TO PLAY
            </MenuButton>
          </nav>

          {mode === "LOCAL" && <p className="font-mono text-xs text-pit-amber">OFFLINE. Bots only.</p>}
        </div>
        <div className="absolute right-3 top-3 sm:right-5 sm:top-4">
          <MuteButton />
        </div>
      </main>
      {codex && <HowToPlay onClose={() => setCodex(false)} />}
    </>
  );
}
