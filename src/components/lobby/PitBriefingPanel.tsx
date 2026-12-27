"use client";

import React, { useEffect, useState } from "react";
import {
  DRINK_CATALOG,
  GAME_CONFIG,
  GAME_TITLE,
  LOADOUT_ITEMS,
  type ItemId,
} from "@/config/game";
import {
  GluttonIcon,
  ItemIcon,
  KeeperIcon,
  ScorchedIcon,
} from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";

type ChapterId = "PIT" | "SURVIVE" | "FACTIONS" | "KEYS";

interface ChapterDef {
  id: ChapterId;
  num: string;
  title: string;
  subtitle: string;
}

const CHAPTERS: readonly ChapterDef[] = [
  { id: "PIT", num: "01", title: "THE PIT", subtitle: "Slab & Daily Cycle" },
  { id: "SURVIVE", num: "02", title: "SURVIVE", subtitle: "Vitals, Food & Drinks" },
  { id: "FACTIONS", num: "03", title: "FACTIONS", subtitle: "Order vs. Ravagers" },
  { id: "KEYS", num: "04", title: "FORCE & KEYS", subtitle: "Combat, Gear & Controls" },
] as const;

const GEAR_BLURB: Record<ItemId, string> = {
  CROWBAR: "Strike or block cellmate",
  PILLS: "Heal +15 HP & cure poison",
  TAINTED_CAN: "Secretly lace a plate",
  ZIP_TIES: "Restrain cellmate at slab",
  WINCH_CABLE: "Raid, snag, or lock shaft",
};

const CONTROL_BINDINGS: readonly { key: string; label: string }[] = [
  { key: "WASD", label: "Move" },
  { key: "E", label: "Eat / Drink" },
  { key: "R", label: "Pocket-Hoard" },
  { key: "B", label: "Bunk Rest" },
  { key: "C", label: "CCTV Spy" },
  { key: "P", label: "Shaft Pacts" },
  { key: "X", label: "Shove / Brawl" },
  { key: "Q", label: "Use Gear" },
  { key: "F", label: "Eat Pocket" },
  { key: "G", label: "Pass Down" },
  { key: "T", label: "Accuse" },
  { key: "SPACE", label: "Ready Skip" },
  { key: "ENTER", label: "Shaft Shout" },
] as const;

export interface PitBriefingPanelProps {
  onClose?: () => void;
}

function KeyCap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[24px] h-[22px] px-1.5 bg-[#1B1E18] border border-pit-bone/40 border-b-2 border-b-pit-bone/60 font-mono text-[10px] font-bold uppercase text-pit-bone leading-none align-middle">
      {children}
    </kbd>
  );
}

function CircularSlabDiagram() {
  const cx = 110;
  const cy = 110;
  const plateRingR = 68;
  const drinkRingR = 26;

  const plates = Array.from({ length: 8 }, (_, i) => {
    const angle = (-90 + i * 45) * (Math.PI / 180);
    return {
      x: cx + Math.cos(angle) * plateRingR,
      y: cy + Math.sin(angle) * plateRingR,
      isSelf: i === 4,
    };
  });

  const drinks = [
    { x: cx + Math.cos(-Math.PI / 2) * drinkRingR, y: cy + Math.sin(-Math.PI / 2) * drinkRingR },
    { x: cx + Math.cos(Math.PI / 6) * drinkRingR, y: cy + Math.sin(Math.PI / 6) * drinkRingR },
    { x: cx + Math.cos((5 * Math.PI) / 6) * drinkRingR, y: cy + Math.sin((5 * Math.PI) / 6) * drinkRingR },
  ];

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        viewBox="0 0 220 220"
        className="w-48 h-48 sm:w-[216px] sm:h-[216px] select-none"
        role="img"
        aria-label="Top-down schematic of the circular ration slab with personal plates on the outer ring and scarce drinks at the center"
      >
        {/* Outer concrete shaft housing */}
        <circle cx={cx} cy={cy} r="102" fill="#0B0D0A" stroke="#2C3028" strokeWidth="1.5" />
        {/* Guide cable ticks */}
        <line x1={cx} y1="6" x2={cx} y2="18" stroke="#5A5E52" strokeWidth="1.5" />
        <line x1={cx} y1="202" x2={cx} y2="214" stroke="#5A5E52" strokeWidth="1.5" />
        <line x1="6" y1={cy} x2="18" y2={cy} stroke="#5A5E52" strokeWidth="1.5" />
        <line x1="202" y1={cy} x2="214" y2={cy} stroke="#5A5E52" strokeWidth="1.5" />

        {/* Circular steel ration platform */}
        <circle cx={cx} cy={cy} r="90" fill="#171A15" stroke="#3D4338" strokeWidth="2" />
        {/* Outer plate track ring */}
        <circle
          cx={cx}
          cy={cy}
          r={plateRingR}
          fill="none"
          stroke="#2C3028"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
        {/* Inner drinks hub */}
        <circle cx={cx} cy={cy} r="41" fill="#121410" stroke="#3D3828" strokeWidth="1" />

        {/* Outer plates */}
        {plates.map((p, idx) => (
          <g key={idx}>
            {p.isSelf && (
              <circle
                cx={p.x}
                cy={p.y}
                r="17"
                fill="none"
                stroke="#B8C94A"
                strokeWidth="1"
                strokeOpacity="0.65"
                strokeDasharray="3 2"
              />
            )}
            <circle
              cx={p.x}
              cy={p.y}
              r="12"
              fill={p.isSelf ? "#262D16" : "#252922"}
              stroke={p.isSelf ? "#B8C94A" : "#858479"}
              strokeWidth={p.isSelf ? "2" : "1.25"}
            />
            <circle
              cx={p.x}
              cy={p.y}
              r={p.isSelf ? "4" : "3"}
              fill={p.isSelf ? "#B8C94A" : "#5D6158"}
            />
          </g>
        ))}

        {/* Center scarce drinks */}
        {drinks.map((d, idx) => (
          <g key={idx}>
            <circle
              cx={d.x}
              cy={d.y}
              r="7.5"
              fill="#2B2412"
              stroke="#D4A72C"
              strokeWidth="1.5"
            />
            <circle cx={d.x} cy={d.y} r="2.2" fill="#D4A72C" />
          </g>
        ))}

        {/* Center shaft bolt */}
        <circle cx={cx} cy={cy} r="3" fill="#0B0D0A" stroke="#5A5E52" strokeWidth="1" />
      </svg>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10px] font-mono uppercase tracking-wider text-pit-bone/80">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 bg-pit-signal" />
          <span>Your Plate</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 bg-pit-stencil" />
          <span>Rival Plates</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 bg-pit-amber" />
          <span>3–4 Drinks</span>
        </span>
      </div>
    </div>
  );
}

export function PitBriefingPanel({ onClose }: PitBriefingPanelProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const active = CHAPTERS[activeIdx];

  const selectChapter = (idx: number) => {
    const wrapped = (idx + CHAPTERS.length) % CHAPTERS.length;
    if (wrapped === activeIdx) return;
    pitAudio.playClick();
    setActiveIdx(wrapped);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        pitAudio.playClick();
        setActiveIdx((prev) => (prev + 1) % CHAPTERS.length);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        pitAudio.playClick();
        setActiveIdx((prev) => (prev - 1 + CHAPTERS.length) % CHAPTERS.length);
      } else if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
        e.preventDefault();
        const next = Number(e.key) - 1;
        pitAudio.playClick();
        setActiveIdx(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section
      aria-label={`How to play ${GAME_TITLE}`}
      className="w-full max-w-5xl max-h-[90dvh] md:h-[640px] flex flex-col border border-pit-border bg-[#0E100D] text-pit-bone overflow-hidden"
    >
      {/* Top Bar */}
      <header className="px-5 sm:px-6 py-3.5 border-b border-pit-border bg-[#0A0C09] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-baseline gap-3 min-w-0">
          <h2 className="font-display text-2xl sm:text-3xl uppercase tracking-wider text-pit-bone leading-none">
            HOW TO PLAY
          </h2>
          <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.22em] text-pit-stencil truncate">
            {"// "}
            {GAME_TITLE}
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <span className="hidden md:inline font-mono text-[10px] uppercase tracking-wider text-pit-stencil">
            ← → Flip
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-pit-signal">
            {active.num} / 0{CHAPTERS.length}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={() => {
                pitAudio.playClick();
                onClose();
              }}
              className="border border-pit-bone/30 bg-[#141713] hover:border-pit-signal hover:text-pit-signal px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-pit-bone transition-colors"
            >
              [ESC] Close
            </button>
          )}
        </div>
      </header>

      {/* Two-Column Codex Body */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left Chapter Rail */}
        <nav
          aria-label="Field guide chapters"
          className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-pit-border bg-[#0A0C09] flex flex-col justify-between"
        >
          <div className="grid grid-cols-4 md:grid-cols-1">
            {CHAPTERS.map((ch, idx) => {
              const isActive = idx === activeIdx;
              return (
                <button
                  key={ch.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => selectChapter(idx)}
                  className={`px-2 py-2.5 sm:px-5 sm:py-4 text-center md:text-left transition-colors border-r last:border-r-0 md:border-r-0 md:border-b border-pit-border/70 ${
                    isActive
                      ? "bg-[#151813] text-pit-bone border-b-2 md:border-b border-b-pit-signal md:border-b-pit-border/70 md:border-l-[3px] md:border-l-pit-signal"
                      : "text-pit-stencil hover:text-pit-bone hover:bg-[#121410] border-b-2 border-b-transparent md:border-b md:border-b-pit-border/70 md:border-l-[3px] md:border-l-transparent"
                  }`}
                >
                  <div
                    className={`font-mono text-[10px] font-bold tracking-[0.2em] tabular-nums ${
                      isActive ? "text-pit-signal" : "text-pit-stencil"
                    }`}
                  >
                    {ch.num}
                  </div>
                  <div className="font-display text-sm sm:text-xl uppercase tracking-wide leading-tight mt-0.5 truncate">
                    {ch.title}
                  </div>
                  <div className="hidden md:block font-mono text-[11px] text-pit-stencil mt-0.5">
                    {ch.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Prev / Next Controls */}
          <div className="hidden md:grid grid-cols-2 border-t border-pit-border font-mono text-[11px] uppercase tracking-wider">
            <button
              type="button"
              onClick={() => selectChapter(activeIdx - 1)}
              className="py-3 border-r border-pit-border text-pit-bone/75 hover:text-pit-signal hover:bg-[#151813] transition-colors"
            >
              ◂ Prev
            </button>
            <button
              type="button"
              onClick={() => selectChapter(activeIdx + 1)}
              className="py-3 text-pit-bone/75 hover:text-pit-signal hover:bg-[#151813] transition-colors"
            >
              Next ▸
            </button>
          </div>
        </nav>

        {/* Right Visual Stage */}
        <div className="flex-1 min-h-0 overflow-y-auto pit-scroll p-5 sm:p-8 flex flex-col justify-between gap-6">
          {/* -------------------- 01: THE PIT -------------------- */}
          {active.id === "PIT" && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-[230px_1fr] gap-6 lg:gap-8 items-center">
                <CircularSlabDiagram />

                <div className="space-y-4">
                  <h3 className="font-display text-2xl sm:text-4xl uppercase tracking-wide text-pit-bone leading-[0.98]">
                    Two inmates. One descending slab.
                  </h3>
                  <p className="font-mono text-[13px] leading-relaxed text-pit-bone/85 max-w-xl">
                    Every day, a circular feast descends floor by floor from Level 01 to
                    the bottom. Your plate rides the outer ring, scarce drinks sit in the
                    center. From Day 2, some plates never come.
                  </p>

                  <div className="space-y-2.5 pt-1 font-mono text-[12px] leading-snug">
                    <div className="border-l-2 border-pit-signal pl-3">
                      <span className="font-bold uppercase text-pit-bone mr-2">
                        Respect your plate
                      </span>
                      <span className="text-pit-bone/80">
                        Clean food, safe trust, no enemies made.
                      </span>
                    </div>
                    <div className="border-l-2 border-pit-amber pl-3">
                      <span className="font-bold uppercase text-pit-bone mr-2">
                        Race for the drinks
                      </span>
                      <span className="text-pit-bone/80">
                        Scarce energy and healing; drinks weaken on lower floors.
                      </span>
                    </div>
                    <div className="border-l-2 border-pit-blood pl-3">
                      <span className="font-bold uppercase text-pit-bone mr-2">
                        Survive the blackout
                      </span>
                      <span className="text-pit-bone/80">
                        Nightly sedation gas drains Hunger &amp; Energy and reshuffles every floor.
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-Beat Day Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-5 border-t border-pit-border">
                <div className="border-t-2 border-pit-signal pt-2.5 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] uppercase tabular-nums">
                    <span className="font-bold text-pit-signal">01 Pre-Drop</span>
                    <span className="text-pit-stencil">{GAME_CONFIG.PRE_DROP_MS / 1000}s</span>
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    Check your floor &amp; propose a vertical Pact <KeyCap>P</KeyCap> before descent.
                  </p>
                </div>

                <div className="border-t-2 border-pit-signal pt-2.5 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] uppercase tabular-nums">
                    <span className="font-bold text-pit-signal">02 The Drop</span>
                    <span className="text-pit-stencil">{GAME_CONFIG.DROP_FLOOR_MS / 1000}s</span>
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    Walk to the slab. <KeyCap>E</KeyCap> eats or drinks; <KeyCap>R</KeyCap> pocket-hoards.
                  </p>
                </div>

                <div className="border-t-2 border-pit-amber pt-2.5 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] uppercase">
                    <span className="font-bold text-pit-amber">03 Waiting</span>
                    <span className="text-pit-stencil">Live</span>
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    Rest on the bunk <KeyCap>B</KeyCap>, spy via CCTV <KeyCap>C</KeyCap>, or forge Pacts <KeyCap>P</KeyCap>.
                  </p>
                </div>

                <div className="border-t-2 border-pit-blood pt-2.5 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] uppercase tabular-nums">
                    <span className="font-bold text-[#E5534B]">04 Blackout</span>
                    <span className="text-pit-stencil">{GAME_CONFIG.LOCKDOWN_MS / 1000}s</span>
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    Pass food down <KeyCap>G</KeyCap>, accuse <KeyCap>T</KeyCap>, or ready up <KeyCap>SPACE</KeyCap>.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* -------------------- 02: SURVIVE -------------------- */}
          {active.id === "SURVIVE" && (
            <>
              <div className="space-y-2">
                <h3 className="font-display text-2xl sm:text-3xl uppercase tracking-wide text-pit-bone leading-none">
                  Four vitals decide every floor.
                </h3>
                <p className="font-mono text-[13px] text-pit-bone/80">
                  Your own plate feeds your stomach, never your whole night. Manage energy and trust carefully.
                </p>
              </div>

              {/* Real HUD Bar Legend */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 tabular-nums">
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between font-mono text-[11px] uppercase">
                    <span className="font-bold text-pit-bone">Health</span>
                    <span className="text-pit-bone/75">{GAME_CONFIG.START_HP}</span>
                  </div>
                  <div className="h-2 w-full bg-pit-steel overflow-hidden">
                    <div className="h-full w-full bg-pit-bone" />
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80 pt-0.5">
                    Starving at blackout deals -{GAME_CONFIG.STARVATION_HP_DAMAGE} HP. Below 30 triggers bleed-out.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between font-mono text-[11px] uppercase">
                    <span className="font-bold text-pit-amber">Hunger</span>
                    <span className="text-pit-bone/75">{GAME_CONFIG.START_HUNGER}</span>
                  </div>
                  <div className="h-2 w-full bg-pit-steel overflow-hidden">
                    <div className="h-full w-[70%] bg-pit-amber" />
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80 pt-0.5">
                    Drops -{GAME_CONFIG.PURGE_HUNGER_DRAIN} each night. Below {GAME_CONFIG.HUNGER_RAGE_THRESHOLD} unlocks desperate force.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between font-mono text-[11px] uppercase">
                    <span className="font-bold text-pit-amber">Energy</span>
                    <span className="text-pit-bone/75">{GAME_CONFIG.START_ENERGY}</span>
                  </div>
                  <div className="h-2 w-full bg-pit-steel overflow-hidden">
                    <div className="h-full w-[60%] bg-pit-amber" />
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80 pt-0.5">
                    Drops -{GAME_CONFIG.PURGE_ENERGY_DRAIN} each night. Fuels Pacts, CCTV, Shoves, and Brawls.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between font-mono text-[11px] uppercase">
                    <span className="font-bold text-pit-signal">
                      Trust{" "}
                      <span className="ml-1 text-[9px] font-normal text-pit-stencil">
                        Private
                      </span>
                    </span>
                    <span className="text-pit-bone/75">{GAME_CONFIG.START_TRUST}</span>
                  </div>
                  <div className="h-2 w-full bg-pit-steel overflow-hidden">
                    <div className="h-full w-[50%] bg-pit-signal" />
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80 pt-0.5">
                    {GAME_CONFIG.TRUST_HIGH_THRESHOLD}+ discounts CCTV. Only caught proof flags you publicly.
                  </p>
                </div>
              </div>

              {/* 3-Column Scarcity Choice */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5 border-t border-pit-border tabular-nums">
                <div className="border-t-2 border-pit-signal pt-3 space-y-2">
                  <h4 className="font-display text-xl uppercase tracking-wide text-pit-signal leading-none">
                    Your Plate
                  </h4>
                  <div className="font-mono text-[11px] font-bold text-pit-bone leading-relaxed">
                    +{GAME_CONFIG.OWN_PLATE_HUNGER_GAIN} HGR · +{GAME_CONFIG.OWN_PLATE_ENERGY_GAIN} ENR · +{GAME_CONFIG.OWN_PLATE_HP_GAIN} HP · +{GAME_CONFIG.OWN_PLATE_TRUST_GAIN} TRST
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    Safe and clean, but bunk rest (+{GAME_CONFIG.BUNK_REST_ENERGY} ENR) alone barely keeps your energy afloat.
                  </p>
                </div>

                <div className="border-t-2 border-pit-amber pt-3 space-y-2">
                  <h4 className="font-display text-xl uppercase tracking-wide text-pit-amber leading-none">
                    Center Drinks
                  </h4>
                  <div className="space-y-1 font-mono text-[11px]">
                    {DRINK_CATALOG.map((d) => {
                      const stats = [
                        d.energyGain ? `+${d.energyGain} ENR` : null,
                        d.hpGain ? `+${d.hpGain} HP` : null,
                        d.trustDelta ? `+${d.trustDelta} TRST` : null,
                      ]
                        .filter(Boolean)
                        .join(" / ");
                      return (
                        <div key={d.kind} className="flex items-center justify-between gap-2">
                          <span className="text-pit-bone uppercase">{d.label}</span>
                          <span className="text-pit-amber font-bold">{stats}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    No trust lost. Weaker past mid-pit, unless your plate never came.
                  </p>
                </div>

                <div className="border-t-2 border-pit-blood pt-3 space-y-2">
                  <h4 className="font-display text-xl uppercase tracking-wide text-[#E5534B] leading-none">
                    Steal a Plate
                  </h4>
                  <div className="font-mono text-[11px] font-bold text-pit-bone leading-relaxed">
                    +{GAME_CONFIG.OWN_PLATE_HUNGER_GAIN} HGR · +{GAME_CONFIG.OVEREAT_HP_GAIN} HP · +{GAME_CONFIG.OVEREAT_ORDER_ENERGY}/+{GAME_CONFIG.OVEREAT_RAVAGER_ENERGY} ENR
                  </div>
                  <p className="font-mono text-[12px] leading-snug text-pit-bone/80">
                    Big energy surge, costs -{GAME_CONFIG.TRUST_STEAL_PENALTY} TRST, and hands the owner a <strong className="text-pit-bone">Grudge</strong> to strike you.
                  </p>
                </div>
              </div>

              {/* Short rations */}
              <div className="pt-4 border-t border-pit-border grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-x-4 gap-y-2 items-center">
                <div aria-hidden="true" className="flex items-center gap-1.5">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span
                      key={i}
                      className={`w-6 h-6 rounded-full border-2 ${
                        i === 3 ? "border-dashed border-pit-amber" : "border-pit-bone/60 bg-pit-slab"
                      }`}
                    />
                  ))}
                </div>
                <p className="font-mono text-[12px] leading-relaxed text-pit-bone/85">
                  <strong className="uppercase text-pit-amber mr-2">Short rations</strong>
                  From Day 2 some plates are not sent, and the turn moves around. Scrape
                  for extra, drink at full strength, or get a share. One missed meal
                  hurts; two without help hurt badly.
                </p>
              </div>

              {/* Pocket Hoarding Strip */}
              <div className="pt-4 border-t border-pit-border flex items-start gap-3">
                <ScorchedIcon className="w-5 h-5 text-pit-amber shrink-0 mt-0.5" />
                <p className="font-mono text-[12px] leading-relaxed text-pit-bone/85">
                  <strong className="uppercase text-pit-bone mr-2">Pocket Hoarding</strong>
                  <KeyCap>R</KeyCap>
                  <span className="ml-2">
                    Tucking food away triggers a 10s Thermal Override in Lockdown:{" "}
                    <strong className="text-pit-bone">Dump</strong> (0 HP),{" "}
                    <strong className="text-pit-bone">Force-Eat</strong> (-{GAME_CONFIG.THERMAL_FORCE_EAT_HP} HP), or{" "}
                    <strong className="text-pit-bone">Seal &amp; Keep</strong> (-{GAME_CONFIG.THERMAL_SEAL_HP} HP + visible scar).
                  </span>
                </p>
              </div>
            </>
          )}

          {/* -------------------- 03: FACTIONS -------------------- */}
          {active.id === "FACTIONS" && (
            <>
              <div className="space-y-1.5">
                <h3 className="font-display text-2xl sm:text-3xl uppercase tracking-wide text-pit-bone leading-none">
                  Two secret sides. One point a day.
                </h3>
                <p className="font-mono text-[13px] text-pit-bone/80">
                  The pit splits into two hidden sides. Each inmate can win their side one
                  point a day. Scores update at blackout; who scored is never shown.
                </p>
              </div>

              {/* Ledger + accuse */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-pit-border p-3 space-y-2 font-mono">
                  <div className="flex items-center justify-between text-[12px] font-bold uppercase tabular-nums">
                    <span className="text-pit-signal">Order 7</span>
                    <span className="text-pit-bone">5 Ravagers</span>
                  </div>
                  <div aria-hidden="true" className="flex h-2 bg-pit-steel">
                    <div className="h-full w-[58%] bg-pit-signal" />
                    <div className="h-full flex-1 bg-pit-blood" />
                  </div>
                  <p className="text-[12px] leading-snug text-pit-bone/80">
                    At the end the sides are compared head for head, so odd numbers are
                    fair. A tie goes to the Order.
                  </p>
                </div>
                <div className="border border-pit-amber p-3 space-y-1.5 font-mono">
                  <div className="flex items-center gap-2 text-[12px] font-bold uppercase text-pit-amber">
                    <KeyCap>T</KeyCap>
                    <span>Accuse in Lockdown</span>
                  </div>
                  <p className="text-[12px] leading-snug text-pit-bone/85">
                    Name who stole today. Right: the thief is flagged and your trust
                    rises. Wrong: your trust drops and you look suspect.{" "}
                    <span className="tabular-nums">{GAME_CONFIG.ACCUSE_CHARGES}</span> per match,
                    one a day.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 flex-1">
                {/* THE ORDER */}
                <div className="border-t-2 border-pit-signal bg-[#121510] p-5 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <KeeperIcon className="w-6 h-6 text-pit-signal shrink-0" />
                        <h4 className="font-display text-2xl sm:text-3xl uppercase tracking-wide text-pit-signal leading-none">
                          The Order
                        </h4>
                      </div>
                      <p className="font-mono text-[12px] text-pit-bone/85">
                        Score by doing good: share food down, keep a Pact with another floor, or expose a thief.
                      </p>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-pit-border/60 font-mono text-[12px] leading-snug">
                      <div>
                        <div className="font-bold uppercase text-pit-bone">Witness</div>
                        <div className="text-pit-bone/80 mt-0.5">
                          CCTV also reports how many plates were stolen.
                        </div>
                      </div>
                      <div>
                        <div className="font-bold uppercase text-pit-bone">Enforcer</div>
                        <div className="text-pit-bone/80 mt-0.5">
                          Once per day, strike a <span className="bg-pit-blood text-pit-bone px-1 py-0.5 text-[10px] font-bold uppercase">FLAGGED</span> suspect legally with a Warrant.
                        </div>
                      </div>
                      <div>
                        <div className="font-bold uppercase text-pit-bone">Honest Hand</div>
                        <div className="text-pit-bone/80 mt-0.5">
                          Extra Trust &amp; Energy from eating your own plate and keeping Pacts.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-pit-signal/35 pt-3 font-mono text-[12px] leading-snug text-pit-bone/90">
                    <span className="bg-pit-signal text-pit-void font-bold px-1.5 py-0.5 mr-2 uppercase text-[10px]">
                      Win
                    </span>
                    Out-score the Ravagers head for head. You get paid for scoring at least once without attacking anyone unprovoked.
                  </div>
                </div>

                {/* THE RAVAGERS */}
                <div className="border-t-2 border-pit-blood bg-[#161110] p-5 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <GluttonIcon className="w-6 h-6 text-[#E5534B] shrink-0" />
                        <h4 className="font-display text-2xl sm:text-3xl uppercase tracking-wide text-[#E5534B] leading-none">
                          The Ravagers
                        </h4>
                      </div>
                      <p className="font-mono text-[12px] text-pit-bone/85">
                        You start blind. Score by stealing, breaking Pacts or framing, and not getting caught.
                      </p>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-pit-border/60 font-mono text-[12px] leading-snug">
                      <div>
                        <div className="font-bold uppercase text-pit-bone">Glutton</div>
                        <div className="text-pit-bone/80 mt-0.5">
                          Stealing rival plates gives extra Energy and half Trust loss.
                        </div>
                      </div>
                      <div>
                        <div className="font-bold uppercase text-pit-bone">Saboteur</div>
                        <div className="text-pit-bone/80 mt-0.5">
                          Once per match, swap two plate labels to frame another inmate.
                        </div>
                      </div>
                      <div>
                        <div className="font-bold uppercase text-pit-bone">Scavenger</div>
                        <div className="text-pit-bone/80 mt-0.5">
                          Lives off what others leave behind. Takes without being seen.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-pit-blood/45 pt-3 font-mono text-[12px] leading-snug text-pit-bone/90">
                    <span className="bg-pit-blood text-pit-bone font-bold px-1.5 py-0.5 mr-2 uppercase text-[10px]">
                      Win
                    </span>
                    Out-score the Order head for head, or wipe it out from Day 3. You get paid for scoring on at least two days.
                  </div>
                </div>
              </div>
            </>
          )}

          {/* -------------------- 04: FORCE & KEYS -------------------- */}
          {active.id === "KEYS" && (
            <>
              {/* Earned Violence Gates */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-display text-2xl uppercase tracking-wide text-pit-bone leading-none">
                    Earned Violence
                  </h3>
                  <span className="bg-pit-amber/20 border border-pit-amber/60 text-pit-amber font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5">
                    Day 1 Force Locked
                  </span>
                </div>
                <p className="font-mono text-[12px] text-pit-bone/80">
                  Attacking your cellmate (<KeyCap>X</KeyCap> or click) unlocks only under four conditions:
                </p>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1 font-mono text-[12px] leading-snug">
                  <div className="border-l-2 border-pit-amber pl-3">
                    <div className="text-[10px] font-bold uppercase text-pit-amber">
                      01 Starvation
                    </div>
                    <div className="text-pit-bone/80 mt-0.5">
                      Hunger falls below {GAME_CONFIG.HUNGER_RAGE_THRESHOLD}.
                    </div>
                  </div>
                  <div className="border-l-2 border-pit-amber pl-3">
                    <div className="text-[10px] font-bold uppercase text-pit-amber">
                      02 Grudge
                    </div>
                    <div className="text-pit-bone/80 mt-0.5">
                      They stole your plate or broke your Pact.
                    </div>
                  </div>
                  <div className="border-l-2 border-pit-signal pl-3">
                    <div className="text-[10px] font-bold uppercase text-pit-signal">
                      03 Proof
                    </div>
                    <div className="text-pit-bone/80 mt-0.5">
                      Order vs. a FLAGGED, bloody, or scarred suspect.
                    </div>
                  </div>
                  <div className="border-l-2 border-pit-blood pl-3">
                    <div className="text-[10px] font-bold uppercase text-[#E5534B]">
                      04 Ambush
                    </div>
                    <div className="text-pit-bone/80 mt-0.5">
                      Ravagers only, Day {GAME_CONFIG.AMBUSH_MIN_DAY}+ with {GAME_CONFIG.AMBUSH_MIN_ENERGY}+ Energy.
                    </div>
                  </div>
                </div>
              </div>

              {/* Keycap Grid */}
              <div className="pt-5 border-t border-pit-border space-y-3">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-pit-stencil">
                  Controls
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-3">
                  {CONTROL_BINDINGS.map((b) => (
                    <div key={b.key} className="flex items-center gap-2.5">
                      <KeyCap>{b.key}</KeyCap>
                      <span className="font-mono text-[12px] text-pit-bone/90 truncate">
                        {b.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Starting Gear Lineup */}
              <div className="pt-5 border-t border-pit-border space-y-3">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-pit-stencil">
                  Starting Gear
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {LOADOUT_ITEMS.map((item) => (
                    <div key={item.id} className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <ItemIcon item={item.id} className="w-5 h-5 text-pit-signal shrink-0" />
                        <span className="font-display text-base uppercase tracking-wide text-pit-bone leading-none">
                          {item.label}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] uppercase text-pit-amber tabular-nums">
                        {item.chargeText}
                      </div>
                      <p className="font-mono text-[11px] leading-snug text-pit-bone/80">
                        {GEAR_BLURB[item.id]}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
