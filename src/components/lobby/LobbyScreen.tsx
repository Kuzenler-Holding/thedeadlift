"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PitCanvasHandle } from "@/components/game/PitCanvas";
import { INMATE_ARCHETYPES, setSavedSelfAppearanceIndex } from "@/components/game/inmateAppearance";
import { Key, Stick } from "@/components/hud/parts";
import { Menu } from "@/components/hud/Menu";
import { Portrait } from "@/components/hud/Portrait";
import { RosterSheet } from "@/components/hud/Roster";
import { Chat, MicButton, VoiceMark, VoiceProvider } from "@/components/hud/Voice";
import { useCover, useLayout, type Insets } from "@/components/hud/layout";
import { HeadIcon, KeysIcon, MenuIcon, MicIcon, PencilIcon, ShareIcon, TickIcon } from "@/components/icons/PrisonIcons";
import { GAME_TITLE } from "@/config/game";
import { RULES, gluttonCount } from "@/game/rules";
import type { Comms, PitSession, PitView, PitVoice } from "@/game/types";
import { useI18n } from "@/i18n/react";
import { pitAudio } from "@/lib/audio";
import { cleanName, saveName } from "./you";

export function LobbyScreen({
  view,
  act,
  leave,
  voice,
  busy,
  error,
  controls,
  onTyping,
  onInsets,
  onHelp,
}: {
  view: PitView;
  act: PitSession["act"];
  leave: () => void;
  voice: PitVoice;
  busy: boolean;
  error: string | null;
  controls: React.RefObject<PitCanvasHandle | null>;
  onTyping: (typing: boolean) => void;
  onInsets: (insets: Insets) => void;
  onHelp: () => void;
}) {
  const { m, fmt, err } = useI18n();
  const layout = useLayout();
  const cover = useCover(onInsets);
  const [menu, setMenu] = useState(false);
  const [roster, setRoster] = useState(false);
  const closeRoster = useCallback(() => setRoster(false), []);
  useEffect(() => onTyping(menu || roster), [menu, roster, onTyping]);

  const solo = view.roomId === "LOCAL";
  const host = view.hostId === view.me.id;
  const people = view.players.filter((p) => !p.bot);
  const count = view.fillBots ? Math.max(people.length, RULES.DEFAULT_PLAYERS) : people.length;
  const enough = count >= RULES.MIN_PLAYERS;

  const start = host && !enough ? (
    // Friends first; the pit can lend a few bodies if they do not come
    <div className="flex items-center justify-between gap-4">
      <p className="pit-onscene whitespace-nowrap font-display text-2xl uppercase leading-none text-pit-bone land:text-xl">{fmt(m.lobby.moreToStart, { n: RULES.MIN_PLAYERS - count })}</p>
      <Key tone="bone" disabled={busy} className="min-h-14 shrink-0 px-6 text-2xl land:min-h-12 land:px-4 land:text-xl" onClick={() => act({ type: "FILL_BOTS", on: true })}>
        {m.lobby.addBots}
      </Key>
    </div>
  ) : host ? (
    <Key
      tone="go"
      disabled={busy}
      className="min-h-20 w-full px-10 text-6xl touch:min-h-16 touch:text-4xl land:min-h-14"
      onClick={() => {
        pitAudio.playSlabClank();
        act({ type: "START" });
      }}
    >
      {m.lobby.start}
    </Key>
  ) : (
    <p className="pit-onscene py-4 text-center font-display text-3xl uppercase leading-none text-pit-bone touch:text-2xl">
      {fmt(m.lobby.waitingFor, { name: view.players.find((p) => p.id === view.hostId)?.name ?? "" })}
    </p>
  );
  const you = <You view={view} act={act} onTyping={onTyping} layout={layout} />;
  const bots = !solo && host && enough && (
    <Toggle on={view.fillBots} onClick={() => act({ type: "FILL_BOTS", on: !view.fillBots })}>
      {m.lobby.bots}
    </Toggle>
  );
  const comms = !solo && <CommsPick value={view.comms} host={host} onPick={(mode) => act({ type: "COMMS", mode })} />;
  const crew = (
    <div className="flex items-end gap-5 land:gap-3">
      <div className="min-w-0 flex-1">
        <Heads count={count} need={RULES.MIN_PLAYERS} onOpen={() => setRoster(true)} />
      </div>
      {bots}
    </div>
  );
  const trouble = error && (
    <p role="alert" className="pit-stamp w-fit bg-pit-blood px-3 py-1.5 font-display text-xl uppercase leading-none text-[#fff6ea]">
      {err(error)}
    </p>
  );

  return (
    <VoiceProvider value={voice}>
    <main className="pointer-events-none fixed inset-0 z-[56] text-pit-bone">
      <div className="absolute right-[max(0.5rem,env(safe-area-inset-right))] top-2 z-20 flex flex-row-reverse items-start sm:right-4 sm:top-3 touch:flex-col touch:items-end">
        <MicButton view={view} />
        <button
          type="button"
          aria-label={m.common.menu}
          onClick={() => setMenu(true)}
          className="pit-onscene pointer-events-auto grid h-11 w-11 place-items-center text-pit-bone/85 hover:text-pit-bone"
        >
          <MenuIcon className="h-7 w-7" />
        </button>
      </div>

      {layout === "DESK" ? (
        <>
          <div ref={cover("left")} className="pointer-events-auto absolute inset-y-0 left-0 flex w-[23rem] flex-col justify-center bg-pit-void/80 px-8">
            {you}
          </div>
          {!solo && (
            <div className="absolute left-[25rem] top-6">
              <Invite code={view.code} alone={people.length < 2} />
              <People view={view} />
            </div>
          )}
          <div className="absolute bottom-8 right-8 flex w-[21rem] flex-col items-stretch gap-4">
            {trouble}
            {comms}
            {crew}
            {start}
          </div>
          {!solo && (
            <div className="absolute bottom-8 left-[25rem] w-72">
              <Chat view={view} act={act} onTyping={onTyping} placeholder={m.lobby.saySomething} />
            </div>
          )}
        </>
      ) : layout === "PHONE" ? (
        <>
          {!solo && (
            <div className="absolute left-4 top-3">
              <Invite code={view.code} alone={people.length < 2} />
              <People view={view} />
            </div>
          )}
          <div className="absolute left-4 top-[38dvh] -translate-y-full">
            <Stick size={100} onMove={(x, y) => controls.current?.setStick(x, y)} />
          </div>
          <div
            ref={cover("bottom")}
            className="pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col gap-4 bg-pit-void/92 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4"
          >
            {!solo && (
              <div className="absolute bottom-full right-4 mb-3">
                <Chat view={view} act={act} onTyping={onTyping} placeholder={m.lobby.saySomething} folded className="w-[calc(100vw-2rem)]" />
              </div>
            )}
            {you}
            {trouble}
            {comms}
            {crew}
            {start}
          </div>
        </>
      ) : (
        <>
          <div ref={cover("left")} className="pointer-events-auto absolute inset-y-0 left-0 flex w-[17.5rem] flex-col justify-center bg-pit-void/85 pl-[max(1rem,env(safe-area-inset-left))] pr-4">
            {you}
          </div>
          {!solo && (
            <div className="absolute left-[18.5rem] top-2">
              <Invite code={view.code} alone={people.length < 2} />
              <People view={view} />
            </div>
          )}
          <div className="absolute bottom-3 left-[18.5rem]">
            <Stick size={96} onMove={(x, y) => controls.current?.setStick(x, y)} />
          </div>
          <div className="absolute bottom-3 right-[max(0.75rem,env(safe-area-inset-right))] flex w-60 flex-col gap-2.5">
            {trouble}
            {comms}
            {crew}
            {start}
          </div>
        </>
      )}
      {roster && <RosterSheet players={Math.max(count, RULES.MIN_PLAYERS)} onClose={closeRoster} />}
      {menu && <Menu onClose={() => setMenu(false)} onHelp={onHelp} leave={leave} />}
    </main>
    </VoiceProvider>
  );
}

/** Unmistakably you: the body, the arrows that change it, the name plate under it. */
function You({ view, act, onTyping, layout }: { view: PitView; act: PitSession["act"]; onTyping: (typing: boolean) => void; layout: "DESK" | "PHONE" | "LAND" }) {
  const { m } = useI18n();
  const me = view.players.find((p) => p.id === view.me.id);
  const look = me?.look ?? 0;
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  const cycle = (by: number) => {
    pitAudio.playClick();
    // Straight past whoever is taken: the pit would only push us back to where we were
    const taken = new Set(view.players.filter((p) => !p.bot && p.id !== view.me.id).map((p) => p.look));
    const n = INMATE_ARCHETYPES.length;
    let next = look;
    do next = (next + by + n) % n;
    while (taken.has(next));
    setSavedSelfAppearanceIndex(next);
    act({ type: "LOOK", look: next });
  };
  const finish = () => {
    onTyping(false);
    if (draft === null) return;
    const name = draft.trim();
    // Only what a person typed is worth remembering, never a nickname the pit gave them
    if (name !== me?.name) {
      saveName(name);
      act({ type: "NAME", name });
    }
    setDraft(null);
  };

  const size = layout === "DESK" ? { w: 176, h: 280 } : layout === "PHONE" ? { w: 190, h: 168 } : { w: 118, h: 150 };
  const arrow = "h-20 w-14 shrink-0 text-3xl touch:h-16";
  return (
    <section aria-label={m.lobby.youAria} className="flex flex-col items-center">
      <div className="flex w-full items-center justify-between">
        <Key aria-label={m.lobby.prevLookAria} className={arrow} onClick={() => cycle(-1)}>
          ◂
        </Key>
        <Portrait look={look} width={size.w} height={size.h} still={false} className="pit-mugshot" />
        <Key aria-label={m.lobby.nextLookAria} className={arrow} onClick={() => cycle(1)}>
          ▸
        </Key>
      </div>
      <label
        className="relative flex w-full cursor-text items-center gap-3 bg-pit-bone px-4 text-pit-void"
        style={{ boxShadow: "inset 0 3px 0 #fff8, inset 0 -5px 0 #0004, 0 3px 0 #000" }}
      >
        <span className="absolute left-1.5 top-1.5 h-1.5 w-1.5 bg-pit-void/60" aria-hidden="true" />
        <span className="absolute bottom-2 right-1.5 h-1.5 w-1.5 bg-pit-void/60" aria-hidden="true" />
        <input
          ref={input}
          value={draft ?? me?.name ?? ""}
          maxLength={14}
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="done"
          aria-label={m.lobby.yourNameAria}
          onFocus={(e) => {
            onTyping(true);
            setDraft(me?.name ?? "");
            const el = e.currentTarget;
            // Typing replaces the old name; nobody wants to rub out letter by letter
            window.setTimeout(() => el.select(), 0);
          }}
          onChange={(e) => setDraft(cleanName(e.target.value))}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          className="h-16 w-full min-w-0 bg-transparent pb-1 text-center font-display text-4xl uppercase tracking-wide text-pit-void touch:h-14 touch:text-3xl"
        />
        <PencilIcon className="h-6 w-6 shrink-0 text-pit-void/75" />
      </label>
    </section>
  );
}

/** The code to read out loud, and the link to send. */
function Invite({ code, alone }: { code: string; /** Nobody has come yet: this is the thing to do. */ alone: boolean }) {
  const { m } = useI18n();
  const [state, setState] = useState<"IDLE" | "SENT" | "COPIED" | "FAILED">("IDLE");
  const tell = (s: typeof state) => {
    setState(s);
    window.setTimeout(() => setState("IDLE"), 2200);
  };
  const invite = async () => {
    pitAudio.playClick();
    const url = `${window.location.origin}/?room=${code}`;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: GAME_TITLE, url });
        return tell("SENT");
      } catch (err) {
        // Closing the sheet is an answer, not a failure
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      tell("COPIED");
    } catch {
      tell("FAILED");
    }
  };
  return (
    <div className="flex items-center gap-4 touch:gap-3">
      <span className="pit-onscene select-all font-mono text-5xl font-bold leading-none tracking-[0.1em] text-pit-bone touch:text-3xl" style={{ pointerEvents: "auto" }}>
        {code}
      </span>
      <Key tone={state === "FAILED" ? "blood" : alone ? "go" : "bone"} className="min-h-12 px-5 text-2xl touch:min-h-11 touch:px-4 touch:text-xl" onClick={invite} aria-live="polite">
        {state === "COPIED" ? m.lobby.copied : state === "SENT" ? m.lobby.sent : state === "FAILED" ? m.lobby.notCopied : m.lobby.invite}
        {state === "IDLE" ? <ShareIcon className="h-5 w-5" /> : state !== "FAILED" && <TickIcon className="h-5 w-5" />}
      </Key>
    </div>
  );
}

/** The real people. Everybody else standing around is a bot. */
function People({ view }: { view: PitView }) {
  const { m } = useI18n();
  const people = view.players.filter((p) => !p.bot);
  if (people.length < 2) return null;
  return (
    <ul aria-label={m.lobby.playersHereAria} className="pit-onscene mt-3 flex flex-wrap gap-x-4 gap-y-1.5 font-mono text-sm font-bold text-pit-bone touch:mt-2 touch:max-w-[17rem] touch:text-[13px]">
      {people.map((p) => (
        <li key={p.id} className={`flex items-center gap-1.5 ${p.id === view.me.id ? "text-pit-signal" : p.away ? "opacity-50" : ""}`}>
          {p.name}
          <VoiceMark id={p.id} className="h-3.5" />
        </li>
      ))}
    </ul>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => {
        pitAudio.playClick();
        onClick();
      }}
      className="pit-onscene pointer-events-auto flex min-h-11 items-center gap-2.5 font-display text-2xl uppercase leading-none touch:text-xl"
    >
      <span className={`relative h-6 w-11 border-2 border-pit-bone ${on ? "bg-pit-bone" : "bg-pit-void"}`} aria-hidden="true">
        <span className={`absolute inset-y-0.5 w-4 ${on ? "right-0.5 bg-pit-void" : "left-0.5 bg-pit-bone"}`} />
      </span>
      {children}
    </button>
  );
}

/** How this room talks. The host picks; everybody else is told. */
function CommsPick({ value, host, onPick }: { value: Comms; host: boolean; onPick: (mode: Comms) => void }) {
  const { m } = useI18n();
  const ways: readonly (readonly [Comms, string, typeof MicIcon])[] = [
    ["VOICE", m.lobby.voice, MicIcon],
    ["TEXT", m.lobby.chat, KeysIcon],
  ];
  if (!host) {
    const [, word, Icon] = ways.find(([mode]) => mode === value) ?? ways[0];
    return (
      <span className="pit-onscene flex items-center gap-2.5 font-display text-2xl uppercase leading-none text-pit-bone touch:text-xl">
        <Icon className="h-7 w-7" />
        {word}
      </span>
    );
  }
  return (
    <div role="radiogroup" aria-label={m.lobby.howDoYouTalkAria} className="grid grid-cols-2 gap-1.5">
      {ways.map(([mode, word, Icon]) => {
        const on = value === mode;
        return (
          <Key
            key={mode}
            role="radio"
            aria-checked={on}
            down={on}
            tone={on ? "bone" : "dark"}
            className="min-h-12 min-w-0 gap-2! px-1! text-xl land:min-h-10 land:gap-1! land:text-base"
            onClick={() => {
              if (on) return;
              pitAudio.playClick();
              onPick(mode);
            }}
          >
            <Icon className="h-5 w-5 shrink-0 land:h-4 land:w-4" />
            {word}
          </Key>
        );
      })}
    </div>
  );
}

/** Everybody going down, and how many of them are gluttons. Empty places if there are too few. Tap it for the jobs. */
function Heads({ count, need, onOpen }: { count: number; need: number; onOpen: () => void }) {
  const { m, fmt } = useI18n();
  const bad = count >= need ? gluttonCount(count) : 0;
  const total = Math.max(count, need);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={count >= need ? fmt(m.lobby.headsAriaReady, { count, bad }) : fmt(m.lobby.headsAriaNeed, { need: need - count })}
      className="group pointer-events-auto flex min-h-11 w-full items-end gap-3"
    >
      <span className="flex min-w-0 flex-1 items-end">
        {Array.from({ length: total }, (_, i) => {
          const missing = i >= count;
          const glutton = i >= count - bad && !missing;
          return (
            <HeadIcon
              key={i}
              missing={missing}
              mouth={glutton}
              className={`h-8 min-w-0 max-w-9 flex-1 land:h-6 ${missing ? "text-pit-bone/40" : glutton ? "text-pit-alarm" : "text-pit-bone"}`}
            />
          );
        })}
      </span>
      <span className="grid h-8 w-8 shrink-0 place-items-center border-2 border-pit-bone/70 font-display text-xl leading-none text-pit-bone group-hover:bg-pit-bone group-hover:text-pit-void land:h-7 land:w-7">?</span>
    </button>
  );
}
