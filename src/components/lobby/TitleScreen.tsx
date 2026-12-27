"use client";

import React, { useEffect, useState } from "react";
import { VolumeOffIcon, VolumeOnIcon } from "@/components/icons/PrisonIcons";
import { useMuted } from "@/components/hud/Menu";
import { GAME_TITLE, ROOM_CODE_LENGTH } from "@/config/game";
import type { PitSession } from "@/game/types";
import { LanguageStrip, useI18n } from "@/i18n/react";
import { pitAudio } from "@/lib/audio";
import { savedLook, savedName } from "./you";

const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, ROOM_CODE_LENGTH);

type Door = "REJOIN" | "SOLO" | "HOST" | "JOIN";
type MenuSlot = Door | "FRIENDS" | "HOW";

/** The poster. One name, a few words to press, nothing to fill in. */
export function TitleScreen({ session, onHelp }: { session: PitSession; onHelp: () => void }) {
  const { m, fmt, err } = useI18n();
  const { busy, error, create, join, rejoin } = session;
  const [code, setCode] = useState("");
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  const [invited, setInvited] = useState(false);
  const [door, setDoor] = useState<Door | null>(null);
  const [muted, toggle] = useMuted();

  useEffect(() => {
    const room = cleanCode(new URLSearchParams(window.location.search).get("room") ?? "");
    if (room.length !== ROOM_CODE_LENGTH) return;
    setCode(room);
    setInvited(true);
  }, []);

  useEffect(() => {
    if (!friendsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (joining) {
        setJoining(false);
      } else {
        pitAudio.playClick();
        setFriendsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [friendsOpen, joining]);

  const go = (d: Door, run: () => unknown) => {
    pitAudio.playClick();
    setDoor(d);
    void run();
  };
  const enter = (d: Door) =>
    go(d, () => (d === "JOIN" ? join(code, savedName(), savedLook()) : create(savedName(), savedLook(), { solo: d === "SOLO" })));

  // Right under the button that asked for it
  const trouble = (d: Door) =>
    error &&
    door === d && (
      <p role="alert" className="pit-stamp my-1 w-fit bg-pit-blood px-3 py-1.5 font-display text-2xl uppercase leading-none text-[#fff6ea]">
        {err(error)}
      </p>
    );
  const lead: MenuSlot = friendsOpen ? "HOST" : rejoin ? "REJOIN" : invited ? "JOIN" : "FRIENDS";
  const item = (d: MenuSlot, label: string, press: () => void) => (
    <button
      type="button"
      disabled={busy}
      onClick={press}
      className={`group flex min-h-11 items-center font-display uppercase leading-none tracking-wide transition-colors disabled:opacity-60 ${
        d === lead ? "text-5xl text-pit-signal hover:text-pit-bone touch:text-4xl" : "text-4xl text-pit-bone hover:text-pit-signal touch:text-3xl"
      }`}
    >
      <span className="w-0 overflow-hidden transition-[width] duration-100 group-hover:w-7 group-focus-visible:w-7" aria-hidden="true">
        ▸
      </span>
      {busy && door === d ? m.title.opening : label}
    </button>
  );

  return (
    <>
      <main className="pointer-events-none fixed inset-0 z-[56] flex items-center bg-gradient-to-r from-pit-void/95 via-pit-void/55 via-45% to-transparent to-75% p-20 max-sm:items-end max-sm:bg-gradient-to-t max-sm:from-pit-void max-sm:via-pit-void/85 max-sm:via-50% max-sm:to-transparent max-sm:p-7 max-sm:pb-12 land:px-10 land:py-3">
        <div className="pointer-events-auto">
          {/* A name, not a word: Turkish would put a dot on its I */}
          <h1 lang="en" className="pit-stencil select-none font-display text-[clamp(5rem,12.5vw,13rem)] uppercase leading-[0.98] text-pit-bone max-sm:text-[25vw] short:text-[17vh] land:text-[22vh]">
            {GAME_TITLE.split(" ").slice(0, 2).join(" ")}
            <br />
            {GAME_TITLE.split(" ").slice(2).join(" ")}
          </h1>

          {friendsOpen ? (
            <nav aria-label={m.title.friendsMenuAria} className="mt-10 flex flex-col items-start gap-2 max-sm:mt-6 short:mt-6 land:mt-3 land:gap-0">
              <p className="font-mono text-xs uppercase tracking-[0.22em] text-pit-bone/60">{m.title.playWithFriends}</p>
              {item("HOST", m.title.hostRoom, () => {
                setJoining(false);
                enter("HOST");
              })}
              {trouble("HOST")}
              {joining ? (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (code.length === ROOM_CODE_LENGTH) enter("JOIN");
                    }}
                    className="flex min-h-11 max-w-full flex-wrap items-center gap-x-4 gap-y-2"
                  >
                    <input
                      value={code}
                      autoFocus
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={ROOM_CODE_LENGTH}
                      placeholder={m.title.codePlaceholder}
                      aria-label={m.title.roomCodeAria}
                      onChange={(e) => setCode(cleanCode(e.target.value))}
                      className="h-12 w-44 border-b-4 border-pit-signal bg-pit-void/80 px-3 font-mono text-3xl font-bold uppercase tracking-[0.16em] text-pit-bone placeholder:text-pit-bone/40 max-sm:w-36 max-sm:text-2xl"
                    />
                    <button
                      type="submit"
                      disabled={busy || code.length < ROOM_CODE_LENGTH}
                      className="min-h-11 font-display text-4xl uppercase leading-none tracking-wide text-pit-signal hover:text-pit-bone disabled:text-pit-bone/40 max-sm:text-3xl"
                    >
                      {busy && door === "JOIN" ? m.title.opening : m.title.join}
                    </button>
                  </form>
                  {trouble("JOIN")}
                </>
              ) : (
                item("JOIN", m.title.joinRoom, () => {
                  pitAudio.playClick();
                  setJoining(true);
                })
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  pitAudio.playClick();
                  setJoining(false);
                  setFriendsOpen(false);
                }}
                className="mt-2 flex min-h-11 items-center gap-2 font-display text-2xl uppercase leading-none tracking-wide text-pit-bone/80 transition-colors hover:text-pit-signal disabled:opacity-60 land:mt-0.5"
              >
                <span aria-hidden="true">◂</span>
                {m.common.back}
              </button>
            </nav>
          ) : (
            <nav aria-label={m.title.mainMenuAria} className="mt-10 flex flex-col items-start gap-2 max-sm:mt-6 short:mt-6 land:mt-3 land:gap-0">
              {rejoin && (
                <>
                  {item("REJOIN", m.title.rejoin, () => go("REJOIN", rejoin.go))}
                  {trouble("REJOIN")}
                </>
              )}
              {invited && (
                <>
                  {item("JOIN", fmt(m.title.joinCode, { code }), () => enter("JOIN"))}
                  {trouble("JOIN")}
                </>
              )}
              {item("FRIENDS", m.title.playWithFriends, () => {
                pitAudio.playClick();
                setFriendsOpen(true);
              })}
              {item("SOLO", m.title.playSolo, () => enter("SOLO"))}
              {trouble("SOLO")}
              {item("HOW", m.common.howToPlay, () => {
                pitAudio.playClick();
                onHelp();
              })}
            </nav>
          )}
        </div>
        <div className="pointer-events-auto absolute right-4 top-3 flex items-center gap-2 max-sm:right-3 max-sm:top-3">
          <LanguageStrip variant="corner" />
          <button
            type="button"
            aria-label={muted ? m.common.soundUnmuteAria : m.common.soundMuteAria}
            aria-pressed={muted}
            onClick={toggle}
            className="pit-onscene grid h-11 w-11 place-items-center text-pit-bone/80 hover:text-pit-bone"
          >
            {muted ? <VolumeOffIcon className="h-7 w-7" /> : <VolumeOnIcon className="h-7 w-7" />}
          </button>
        </div>
      </main>
    </>
  );
}
