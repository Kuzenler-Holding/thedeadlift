"use client";

import React, { useEffect, useRef, useState } from "react";
import { VolumeOffIcon, VolumeOnIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import type { Action, PitView } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { getServerNow } from "@/lib/serverClock";

export type Act = (action: Action) => void;

/** Server time, refreshed often enough for a one-second countdown. */
export function useNow(ms = 200): number {
  const [now, setNow] = useState(() => getServerNow());
  useEffect(() => {
    const id = window.setInterval(() => setNow(getServerNow()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

export function secs(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function nameOf(view: PitView, id: string | null | undefined): string {
  if (!id) return "";
  return id === view.me.id ? "YOU" : (view.players.find((p) => p.id === id)?.name ?? "?");
}

export function Keycap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="pit-keycap border border-current px-1.5 font-mono text-xs font-bold leading-5">
      {children}
    </kbd>
  );
}

export function MuteButton() {
  const [muted, setMuted] = useState(false);
  useEffect(() => setMuted(pitAudio.isMuted()), []);
  return (
    <button
      type="button"
      aria-label={muted ? "Turn sound on" : "Turn sound off"}
      aria-pressed={muted}
      onClick={() => {
        const next = pitAudio.toggleMute();
        setMuted(next);
        if (!next) pitAudio.playClick();
      }}
      className="pointer-events-auto grid h-11 w-11 place-items-center sm:h-9 sm:w-9 border border-pit-border bg-pit-void/85 text-pit-bone hover:border-pit-bone"
    >
      {muted ? <VolumeOffIcon /> : <VolumeOnIcon />}
    </button>
  );
}

/** Progress of the whole match: how far the lift has climbed. */
export function ClimbGauge({ height, surface, gained = 0 }: { height: number; surface: number; gained?: number }) {
  return (
    <div className="flex items-center gap-2 font-mono text-xs uppercase text-pit-bone">
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: surface }, (_, i) => (
          <span
            key={i}
            className={`h-3 w-3 border sm:w-4 ${
              i < height - gained
                ? "border-pit-signal bg-pit-signal"
                : i < height
                  ? "pit-flicker border-pit-bone bg-pit-bone"
                  : "border-pit-stencil/60"
            }`}
          />
        ))}
      </span>
      <span className="whitespace-nowrap tabular-nums" aria-label={`${height} of ${surface} levels to the surface`}>
        {Math.min(height, surface)}/{surface}
        <span className="hidden sm:inline"> TO SURFACE</span>
      </span>
    </div>
  );
}

/** Chat. `log` decides how much history is on screen. */
export function Chat({
  view,
  act,
  onFocusChange,
  placeholder,
  className = "",
  compact = false,
}: {
  view: PitView;
  act: Act;
  onFocusChange: (focused: boolean) => void;
  placeholder: string;
  className?: string;
  compact?: boolean;
}) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLLIElement | null>(null);
  const now = useNow(1000);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Enter" || t?.closest("input, button, a, [role=dialog]")) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => () => onFocusChange(false), [onFocusChange]);

  // Quiet cells should stay quiet: old lines fade off unless you are typing
  const lines = (compact && !focused ? view.chat.filter((l) => now - l.at < 14000) : view.chat).slice(
    compact ? -4 : -60
  );
  const lastId = lines.at(-1)?.id;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  const changeFocus = (on: boolean) => {
    setFocused(on);
    onFocusChange(on);
  };

  return (
    <div className={`pointer-events-auto flex min-h-0 flex-col justify-end gap-1.5 ${className}`}>
      <ul
        aria-live="polite"
        className={`pit-scroll min-h-0 space-y-1 font-mono text-[13px] leading-snug ${
          compact ? "overflow-hidden" : "flex-1 overflow-y-auto pr-1"
        }`}
      >
        {lines.map((l) => (
          <li
            key={l.id}
            ref={l.id === lastId ? endRef : undefined}
            className={`break-words text-pit-bone/90 ${
              compact ? "bg-pit-void/80 px-2 py-1 max-sm:[&:not(:nth-last-child(-n+2))]:hidden" : ""
            }`}
          >
            {l.floor !== 0 && (
              <span className="mr-1.5 text-xs text-pit-stencil">{l.floor < 0 ? "DEAD" : `L${l.floor}`}</span>
            )}
            <span className={`font-bold ${l.fromId === view.me.id ? "text-pit-signal" : "text-pit-amber"}`}>
              {l.fromName}
            </span>{" "}
            {l.text}
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const line = text.trim();
          if (line) act({ type: "SAY", text: line });
          setText("");
          // On the lift people keep talking; in a cell you want your hands back
          if (!line || compact) inputRef.current?.blur();
        }}
        className="flex shrink-0 items-center border border-pit-border bg-pit-void/90 focus-within:border-pit-signal"
      >
        <input
          ref={inputRef}
          value={text}
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => changeFocus(true)}
          onBlur={() => changeFocus(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          aria-label={placeholder}
          placeholder={focused ? "" : placeholder}
          className="h-9 w-full min-w-0 bg-transparent px-2.5 font-mono text-base text-pit-bone placeholder:text-pit-stencil sm:text-[13px]"
        />
        <span className="pr-2 text-pit-stencil">
          <Keycap>ENTER</Keycap>
        </span>
      </form>
    </div>
  );
}

/** Touch-only thumb stick. */
export function Stick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const track = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2);
    let y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const d = Math.hypot(x, y);
    if (d > 1) {
      x /= d;
      y /= d;
    }
    setKnob({ x, y });
    onMove(d < 0.18 ? 0 : x, d < 0.18 ? 0 : y);
  };
  const release = () => {
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };
  return (
    <div
      aria-hidden="true"
      className="pit-stick pit-hold pointer-events-auto relative h-28 w-28 rounded-full border border-pit-bone/40 bg-pit-void/50"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) track(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span
        className="absolute left-1/2 top-1/2 -ml-5 -mt-5 h-10 w-10 rounded-full border border-pit-bone bg-pit-steel"
        style={{ transform: `translate(${knob.x * 36}px, ${knob.y * 36}px)` }}
      />
    </div>
  );
}

/** Slab's position relative to one floor, in words. */
export function slabPhrase(view: PitView, floor: number, now: number): { text: string; tone: "WAIT" | "HERE" | "GONE" } {
  const { slab, floors, twist } = view;
  const order = Array.from({ length: floors }, (_, i) => (twist === "INVERTED" ? floors - i : i + 1));
  const at = order.indexOf(slab.floor);
  const mine = order.indexOf(floor);
  if (slab.here && slab.floor === floor) {
    return { text: `SLAB LEAVES IN ${secs(slab.nextAt, now)}`, tone: "HERE" };
  }
  // Not in the order and nothing eaten yet: still on its way to the first stop
  const before = at < 0 && now < view.phaseStartedAt + RULES.SLAB_LEAD_MS + 1000;
  const step = RULES.SLAB_STOP_MS + RULES.SLAB_TRAVEL_MS;
  if (before || (at >= 0 && at <= mine)) {
    const eta = before
      ? slab.nextAt + mine * step
      : slab.here
        ? slab.nextAt + RULES.SLAB_TRAVEL_MS + (mine - at - 1) * step
        : slab.nextAt + (mine - at) * step;
    return { text: `SLAB REACHES YOU IN ${secs(eta, now)}`, tone: "WAIT" };
  }
  if (at < 0) return { text: `LIFT RISES IN ${secs(view.phaseEndsAt, now)}`, tone: "GONE" };
  return { text: slab.here ? `SLAB IS ON LEVEL ${slab.floor}` : `SLAB LEFT FOR LEVEL ${slab.floor}`, tone: "GONE" };
}

