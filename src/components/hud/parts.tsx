"use client";

import React, { useEffect, useRef, useState } from "react";
import { DownIcon, SkullIcon, UpIcon } from "@/components/icons/PrisonIcons";
import { RULES } from "@/game/rules";
import type { Action, NightReport, PitView } from "@/game/types";
import { formatChatLine, formatChatSender } from "@/i18n";
import { useI18n } from "@/i18n/react";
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

/** How many of these moments (ms after `from`, ascending) have passed. Exact to the timer, not to a poll. */
export function useBeats(from: number, beats: readonly number[]): number {
  const passed = () => beats.filter((b) => getServerNow() >= from + b).length;
  const [n, setN] = useState(passed);
  const key = beats.join();
  useEffect(() => {
    setN(passed());
    const ids = beats.map((b) => window.setTimeout(() => setN(passed()), Math.max(0, from + b - getServerNow()) + 1));
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, key]);
  return n;
}

export function secs(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function Keycap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="pit-keycap border border-current px-1.5 font-mono text-xs font-bold leading-5 tracking-normal">
      {children}
    </kbd>
  );
}

type Tone = "dark" | "go" | "bone" | "blood";

/** The one kind of button there is: a steel key. */
export function Key({
  ref,
  tone = "dark",
  className = "min-h-12 px-5 text-xl",
  cap,
  down,
  children,
  ...rest
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> & { ref?: React.Ref<HTMLButtonElement>; tone?: Tone; cap?: string; down?: boolean }) {
  return (
    <button ref={ref} type="button" data-tone={tone} data-down={down || undefined} className={`pit-key pointer-events-auto ${className}`} {...rest}>
      {cap && <Keycap>{cap}</Keycap>}
      {children}
    </button>
  );
}

/** A key that works while you lean on it, and fills up as it does. */
export function HoldKey({
  tone = "dark",
  className = "min-h-14 px-5 text-2xl touch:min-h-16 touch:min-w-36",
  cap,
  fill = 0,
  hold = false,
  disabled,
  onDown,
  onUp,
  children,
}: {
  tone?: Tone;
  className?: string;
  cap: string;
  /** 0..1 */
  fill?: number;
  /** Has to be held: says so, also where there is no keyboard. */
  hold?: boolean;
  disabled?: boolean;
  onDown: () => void;
  onUp?: () => void;
  children: React.ReactNode;
}) {
  const { m, fmt } = useI18n();
  const [down, setDown] = useState(false);
  const release = () => {
    setDown(false);
    onUp?.();
  };
  return (
    <button
      type="button"
      disabled={disabled}
      data-tone={tone}
      data-down={down || undefined}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDown(true);
        onDown();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
      className={`pit-key pit-hold pointer-events-auto ${className}`}
    >
      {fill > 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-pit-bone/45 mix-blend-hard-light"
          style={{ width: `${Math.min(100, fill * 100)}%` }}
        />
      )}
      <span className="relative flex items-center gap-2.5">
        <Keycap>{hold ? fmt(m.common.holdCap, { cap }) : cap}</Keycap>
        {hold && <span className="pit-touchonly font-mono text-xs font-bold tracking-normal">{m.common.holdTo}</span>}
        {children}
      </span>
    </button>
  );
}

/** Seconds left. Goes red and jumps at the end. */
export function Clock({ until, className = "text-5xl", alarmAt = 5 }: { until: number; className?: string; alarmAt?: number }) {
  const { m, fmt } = useI18n();
  const left = secs(until, useNow(150));
  const hot = left <= alarmAt;
  return (
    <span
      className={`inline-block min-w-[1.1em] text-center font-display leading-none tabular-nums ${className} ${hot ? "text-pit-alarm" : "text-pit-bone"}`}
      aria-label={fmt(m.common.secondsLeftAria, { n: left })}
    >
      <span key={hot ? left : "calm"} className={hot ? "pit-tick" : ""}>
        {left}
      </span>
    </span>
  );
}

/* ---------- the sign that hangs from the cables ---------- */

const CABLE =
  "repeating-linear-gradient(160deg, #c9c4b4 0 2px, #6d6b60 2px 5px, #2c2d27 5px 7px)";

export function Sign({ view, report, className = "" }: { view: PitView; report: NightReport; className?: string }) {
  const { m, fmt } = useI18n();
  const over = report.load !== "HOLDS";
  const cut = view.snapped > 0;
  const last = view.day === view.maxDays;
  return (
    <div className={`relative ${className}`}>
      <div className={`relative pt-6 land:pt-3 ${cut ? "pit-hanging" : "pit-drop"}`}>
        <span aria-hidden="true" className="absolute left-[7%] top-0 h-6 w-1.5 land:h-3" style={{ background: CABLE }} />
        {!cut && <span aria-hidden="true" className="absolute right-[7%] top-0 h-6 w-1.5 land:h-3" style={{ background: CABLE }} />}
        <div className="pit-slate px-4 pb-3 pt-2 land:px-3 land:pb-2 land:pt-1.5" style={{ boxShadow: "inset 0 2px 0 #4a4e43, inset 0 -3px 0 #000, 0 3px 0 #000" }}>
          <div className="font-mono text-[13px] font-bold tabular-nums text-pit-bone/80 land:text-xs">
            {last ? m.common.lastNight : fmt(m.common.nightOf, { n: view.day, max: view.maxDays })}
          </div>
          <div
            className={`mt-0.5 text-center font-display text-4xl uppercase leading-[1.05] tracking-wide touch:text-3xl short:text-3xl land:text-2xl ${
              over ? "pit-strain text-pit-alarm" : "text-pit-bone"
            }`}
          >
            {m.sign[report.load]}
          </div>
          {over && view.day === 1 && (
            <p className="mt-1 text-center font-mono text-sm font-bold leading-none text-pit-bone land:text-xs">{m.sign.dayOneHint}</p>
          )}
        </div>
        {cut && (
          <div className="ml-[7%] mt-1.5 flex w-fit items-center gap-1.5 bg-pit-blood px-2 py-1 font-display text-lg uppercase leading-none text-pit-bone land:text-base">
            <SkullIcon className="h-4 w-4" />
            {m.sign.lastCable}
          </div>
        )}
      </div>
      {cut && (
        <svg viewBox="0 0 30 26" className="absolute right-[5%] top-0 h-6 w-7 land:h-4" fill="none" stroke="#b7b2a2" strokeWidth="2" aria-hidden="true">
          <path d="M15 0V9M15 9 7 22M15 9l-2 15M15 9l4 13M15 9l10 10" />
        </svg>
      )}
    </div>
  );
}

/** How far up the lift is, drawn as the climb itself. `from` animates the marker. */
export function Ladder({
  height,
  surface,
  tone = "bone",
  className = "",
  ms = 0,
}: {
  height: number;
  surface: number;
  tone?: "bone" | "go" | "blood";
  className?: string;
  /** Travel time when `height` changes. */
  ms?: number;
}) {
  const { m, fmt } = useI18n();
  const at = (Math.min(height, surface) / surface) * 100;
  const color = tone === "go" ? "bg-pit-signal text-pit-void" : tone === "blood" ? "bg-pit-blood text-pit-bone" : "bg-pit-bone text-pit-void";
  const move = { transition: ms ? `all ${ms}ms cubic-bezier(.45,0,.4,1)` : undefined };
  return (
    <div className={`flex w-14 flex-col items-center ${className}`} role="img" aria-label={fmt(m.common.levelsUpAria, { height, surface })}>
      <span className="pit-onscene flex flex-col items-center font-display text-lg leading-none text-pit-bone">
        <UpIcon className="h-4 w-4" />
        {m.common.out}
      </span>
      <div className="relative mt-2 w-7 flex-1 border-x-2 border-pit-bone/50">
        <span className="absolute inset-x-0 bottom-0 bg-pit-bone/20" style={{ height: `${at}%`, ...move }} />
        {Array.from({ length: surface - 1 }, (_, i) => (
          <span key={i} className="absolute inset-x-0 h-0.5 bg-pit-bone/50" style={{ bottom: `${((i + 1) / surface) * 100}%` }} />
        ))}
        <span
          className={`absolute left-1/2 grid h-7 w-11 -translate-x-1/2 translate-y-1/2 place-items-center font-display text-xl leading-none tabular-nums ${color}`}
          style={{ bottom: `${at}%`, boxShadow: "0 0 0 2px #0c0d0b", ...move }}
        >
          {Math.min(height, surface)}
        </span>
      </div>
    </div>
  );
}

/** What tonight costs or brings, in pictures: levels up, life lost. */
export function Outcome({ up, bleed = false }: { up: number; bleed?: boolean }) {
  const { m, fmt } = useI18n();
  return (
    <span className="flex items-center gap-2 font-mono text-base font-bold tabular-nums tracking-normal">
      <span className="flex items-center gap-1" aria-label={fmt(m.common.upAria, { n: up })}>
        {up > 0 ? <UpIcon className="h-4 w-4" /> : <DownIcon className="h-4 w-4" />}
        {up}
      </span>
      {bleed && <span aria-label={fmt(m.common.everyoneLosesLifeAria, { n: RULES.LIFE_STRAINED })}>{fmt(m.common.minusLife, { n: RULES.LIFE_STRAINED })}</span>}
    </span>
  );
}

/* ---------- talking ---------- */

export function ChatLog({ view, max = 60, className = "", fade = 0 }: { view: PitView; max?: number; className?: string; /** Drop lines older than this many ms. */ fade?: number }) {
  const { locale } = useI18n();
  const now = useNow(1000);
  const end = useRef<HTMLLIElement | null>(null);
  const lines = (fade ? view.chat.filter((l) => now - l.at < fade) : view.chat).slice(-max);
  const lastId = lines.at(-1)?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lastId]);
  return (
    <ul aria-live="polite" className={`pit-scroll min-h-0 space-y-1.5 overflow-y-auto font-mono text-[13px] leading-snug text-pit-bone ${className}`}>
      {lines.map((l, i) => (
        <li
          key={l.id}
          ref={l.id === lastId ? end : undefined}
          className={`break-words ${i > 0 && lines[i - 1].day !== l.day ? "border-t-2 border-pit-bone/30 pt-1.5" : ""} ${l.day < view.day ? "opacity-60" : ""}`}
        >
          <b className={l.fromId === view.me.id ? "text-pit-signal" : l.floor < 0 ? "text-pit-stencil" : "text-pit-amber"}>
            {formatChatSender(view, l, locale)}
          </b>{" "}
          {formatChatLine(view, l, locale)}
        </li>
      ))}
    </ul>
  );
}

export function ChatInput({
  act,
  onFocus,
  placeholder,
  autoFocus,
  onDone,
  className = "",
}: {
  act: Act;
  onFocus: (focused: boolean) => void;
  placeholder: string;
  autoFocus?: boolean;
  /** Called once the line is sent or given up. */
  onDone?: () => void;
  className?: string;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  const sent = useRef<number[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Enter" || t?.closest("input, button, a, [role=dialog]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => () => onFocus(false), [onFocus]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const line = text.trim();
        if (line) {
          // Three lines in three seconds is the limit; what is typed stays typed
          const at = Date.now();
          if (sent.current.length >= 3 && at - sent.current[0] < 3200) return;
          sent.current = [...sent.current, at].slice(-3);
          act({ type: "SAY", text: line });
        }
        setText("");
        if (!line || onDone) input.current?.blur();
        onDone?.();
      }}
      className={`pointer-events-auto flex shrink-0 items-center border-b-2 border-pit-bone/40 bg-pit-void/80 focus-within:border-pit-signal ${className}`}
    >
      <input
        ref={input}
        value={text}
        maxLength={120}
        autoFocus={autoFocus}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
        onFocus={() => onFocus(true)}
        onBlur={() => {
          onFocus(false);
          if (!text) onDone?.();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.blur();
        }}
        aria-label={placeholder}
        placeholder={placeholder}
        className="h-11 w-full min-w-0 bg-transparent px-3 font-mono text-base text-pit-bone placeholder:text-pit-bone/55"
      />
    </form>
  );
}

/** Touch-only thumb stick. */
export function Stick({ onMove, size = 124 }: { onMove: (x: number, y: number) => void; size?: number }) {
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
  // Unmounting mid-push must not leave somebody walking into a wall
  const latest = useRef(onMove);
  latest.current = onMove;
  useEffect(() => () => latest.current(0, 0), []);
  return (
    <div
      aria-hidden="true"
      className="pit-stick pit-hold pointer-events-auto relative shrink-0 rounded-full border-2 border-pit-bone/45 bg-pit-void/40"
      style={{ width: size, height: size }}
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
        className="absolute left-1/2 top-1/2 h-[40%] w-[40%] rounded-full border-2 border-pit-void bg-pit-bone/85"
        style={{ transform: `translate(-50%, -50%) translate(${knob.x * size * 0.3}px, ${knob.y * size * 0.3}px)` }}
      />
    </div>
  );
}
