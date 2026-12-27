"use client";

import React, { useState } from "react";
import { DRINK_CATALOG, GAME_CONFIG } from "@/config/game";
import { pitAudio } from "@/lib/audio";

type BriefingTab = "LOOP" | "ECONOMY" | "ROLES";

export interface PitBriefingPanelProps {
  onClose?: () => void;
  compact?: boolean;
}

export function PitBriefingPanel({
  onClose,
  compact = false,
}: PitBriefingPanelProps) {
  const [tab, setTab] = useState<BriefingTab>("LOOP");

  const handleTab = (next: BriefingTab) => {
    pitAudio.playClick();
    setTab(next);
  };

  return (
    <section
      aria-label="Inmate orientation rules and economy guide"
      className={`border border-pit-border bg-pit-void/90 text-pit-bone font-mono flex flex-col overflow-hidden ${
        compact ? "w-full max-w-[460px] max-h-[78dvh]" : "w-full max-w-2xl max-h-[86dvh]"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-pit-border bg-pit-steel px-3.5 py-2.5 shrink-0">
        <div>
          <div className="text-[9px] uppercase tracking-[0.24em] text-pit-signal">
            INMATE ORIENTATION // READ BEFORE DROP
          </div>
          <h2 className="font-display text-lg sm:text-xl uppercase tracking-wider text-pit-bone leading-none mt-0.5">
            RULES &amp; PIT ECONOMY
          </h2>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={() => {
              pitAudio.playClick();
              onClose();
            }}
            className="border border-pit-border px-2 py-1 text-[10px] uppercase text-pit-stencil hover:border-pit-signal hover:text-pit-bone transition-colors"
          >
            CLOSE [ESC]
          </button>
        )}
      </div>

      {/* 3-Tab Switcher */}
      <div className="grid grid-cols-3 border-b border-pit-border bg-pit-void text-[10px] uppercase tracking-wider shrink-0">
        {(
          [
            { id: "LOOP", label: "01 · DAY LOOP" },
            { id: "ECONOMY", label: "02 · ECONOMY" },
            { id: "ROLES", label: "03 · ROLES & WIN" },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTab(t.id)}
              className={`py-2 px-2 border-r last:border-r-0 border-pit-border font-bold transition-colors ${
                active
                  ? "bg-pit-slab text-pit-signal border-b-2 border-b-pit-signal"
                  : "text-pit-stencil hover:text-pit-bone hover:bg-pit-steel/60"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-3.5 sm:p-4 overflow-y-auto pit-scroll space-y-3 text-[11px] leading-relaxed">
        {tab === "LOOP" && (
          <>
            <p className="text-pit-bone/95">
              Two inmates wake up per concrete cell. Each day, the{" "}
              <strong className="text-pit-signal">circular ration slab</strong>{" "}
              descends from <span className="tabular-nums text-pit-bone">LVL 01</span>{" "}
              to the bottom—carrying{" "}
              <strong className="text-pit-bone">every inmate&apos;s personal big plate</strong>{" "}
              on the outer ring and{" "}
              <strong className="text-pit-amber">3–4 scarce Drinks</strong> at the center.
            </p>

            <div className="border border-pit-border bg-pit-steel/70 divide-y divide-pit-border/70">
              <div className="p-2.5 flex items-start justify-between gap-2">
                <div>
                  <div className="text-pit-signal font-bold uppercase text-[10px]">
                    1 · PRE-DROP ({GAME_CONFIG.PRE_DROP_MS / 1000}s)
                  </div>
                  <div className="text-pit-stencil text-[10px]">
                    Check your floor, cellmate, and propose vertical Pacts before the slab leaves LVL 01.
                  </div>
                </div>
              </div>
              <div className="p-2.5 flex items-start justify-between gap-2">
                <div>
                  <div className="text-pit-signal font-bold uppercase text-[10px]">
                    2 · THE DROP ({GAME_CONFIG.DROP_FLOOR_MS / 1000}s / FLOOR · {GAME_CONFIG.DROP_EMPTY_FLOOR_MS / 1000}s IF EMPTY)
                  </div>
                  <div className="text-pit-stencil text-[10px]">
                    Walk around the round slab (`WASD`/Click). Press <strong className="text-pit-bone">[E]/LMB</strong> to eat/drink or <strong className="text-pit-bone">[R]/RMB</strong> to pocket-hoard.
                  </div>
                </div>
              </div>
              <div className="p-2.5 flex items-start justify-between gap-2">
                <div>
                  <div className="text-pit-amber font-bold uppercase text-[10px]">
                    3 · WHILE WAITING (ZERO DOWNTIME)
                  </div>
                  <div className="text-pit-stencil text-[10px]">
                    Use <strong className="text-pit-bone">[P] PACTS</strong> to ally with ABOVE/BELOW floors,{" "}
                    <strong className="text-pit-bone">[B] REST</strong> at the bunk (+{GAME_CONFIG.BUNK_REST_ENERGY} ENR, 1×/day), or{" "}
                    <strong className="text-pit-bone">[C] CCTV</strong> to catch thieves live.
                  </div>
                </div>
              </div>
              <div className="p-2.5 flex items-start justify-between gap-2">
                <div>
                  <div className="text-pit-blood font-bold uppercase text-[10px]">
                    4 · LOCKDOWN ({GAME_CONFIG.LOCKDOWN_MS / 1000}s) &amp; GAS BLACKOUT
                  </div>
                  <div className="text-pit-stencil text-[10px]">
                    Trade down the shaft (<strong className="text-pit-bone">[G] PASS</strong>), resolve Thermal Override if hoarding, press <strong className="text-pit-bone">[SPACE]</strong> to skip ahead. Night drains{" "}
                    <span className="text-pit-blood font-bold tabular-nums">
                      -{GAME_CONFIG.PURGE_HUNGER_DRAIN} HGR / -{GAME_CONFIG.PURGE_ENERGY_DRAIN} ENR
                    </span>{" "}
                    and reshuffles all survivors to new floors.
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "ECONOMY" && (
          <>
            {/* 4-Stat Grid */}
            <div className="grid grid-cols-2 gap-1.5 tabular-nums">
              <div className="border border-pit-border bg-pit-steel/75 p-2">
                <div className="text-[10px] font-bold text-pit-bone">
                  HP · {GAME_CONFIG.START_HP} START
                </div>
                <div className="text-[10px] text-pit-stencil">
                  0 HGR at night deals <span className="text-pit-blood">-{GAME_CONFIG.STARVATION_HP_DAMAGE} HP</span>. Below 30 HP = bleeding.
                </div>
              </div>
              <div className="border border-pit-border bg-pit-steel/75 p-2">
                <div className="text-[10px] font-bold text-pit-amber">
                  HGR · {GAME_CONFIG.START_HUNGER} START
                </div>
                <div className="text-[10px] text-pit-stencil">
                  -{GAME_CONFIG.PURGE_HUNGER_DRAIN}/night. Below <span className="text-pit-blood">{GAME_CONFIG.HUNGER_RAGE_THRESHOLD}</span> unlocks Starvation Rage.
                </div>
              </div>
              <div className="border border-pit-border bg-pit-steel/75 p-2">
                <div className="text-[10px] font-bold text-pit-amber">
                  ENR · {GAME_CONFIG.START_ENERGY} START
                </div>
                <div className="text-[10px] text-pit-stencil">
                  -{GAME_CONFIG.PURGE_ENERGY_DRAIN}/night. Fuel for Pacts, CCTV, Shove, Brawl &amp; Ambush.
                </div>
              </div>
              <div className="border border-pit-border bg-pit-steel/75 p-2">
                <div className="text-[10px] font-bold text-pit-signal">
                  TRST · {GAME_CONFIG.START_TRUST} PRIVATE
                </div>
                <div className="text-[10px] text-pit-stencil">
                  ≥{GAME_CONFIG.TRUST_HIGH_THRESHOLD} = CCTV discount + upper bias. &lt;{GAME_CONFIG.TRUST_FLAGGED_THRESHOLD} = CRT static.
                </div>
              </div>
            </div>

            {/* Plates vs Drinks Scarcity */}
            <div className="border border-pit-border bg-pit-steel/60 p-2.5 space-y-1.5 tabular-nums">
              <div className="text-[10px] font-bold uppercase text-pit-signal">
                PLATES VS. SCARCE DRINKS (THE SCARCITY TRAP)
              </div>
              <div className="text-[10px] text-pit-bone/90">
                • <strong className="text-pit-signal">YOUR OWN PLATE (★):</strong> +{GAME_CONFIG.OWN_PLATE_HUNGER_GAIN} HGR · +{GAME_CONFIG.OWN_PLATE_ENERGY_GAIN} ENR · +{GAME_CONFIG.OWN_PLATE_HP_GAIN} HP · +{GAME_CONFIG.OWN_PLATE_TRUST_GAIN} TRST. Safe, but leaves a <span className="text-pit-amber">-2 ENR/day</span> deficit even after bunk rest!
              </div>
              <div className="text-[10px] text-pit-bone/90">
                • <strong className="text-pit-blood">STEAL RIVAL PLATE (OVEREAT):</strong> +{GAME_CONFIG.OWN_PLATE_HUNGER_GAIN} HGR · +{GAME_CONFIG.OVEREAT_HP_GAIN} HP · +{GAME_CONFIG.OVEREAT_RAVAGER_ENERGY} ENR (Ravager) / +{GAME_CONFIG.OVEREAT_ORDER_ENERGY} ENR (Order),{" "}
                <span className="text-pit-blood">-{GAME_CONFIG.TRUST_STEAL_PENALTY} TRST</span> (Glutton -{GAME_CONFIG.TRUST_GLUTTON_STEAL_PENALTY}), and grants the owner a <strong className="text-pit-amber">GRUDGE TOKEN</strong>!
              </div>
              <div className="text-[10px] text-pit-bone/90">
                • <strong className="text-pit-amber">INNER DRINKS (0 TRST LOSS):</strong>{" "}
                {DRINK_CATALOG.map((d) => `${d.label} (+${d.energyGain} ENR${d.hpGain ? `/+${d.hpGain} HP` : ""}${d.trustDelta ? `/+${d.trustDelta} TRST` : ""})`).join(" · ")}. Potency decays -20%/floor past mid-pit.
              </div>
              <div className="text-[10px] text-pit-stencil">
                • <strong className="text-pit-bone">POCKET HOARDING [R]:</strong> Triggers a 10s Thermal Override in Lockdown (<strong className="text-pit-bone">[1] DUMP</strong>, <strong className="text-pit-bone">[2] FORCE-EAT</strong>, or <strong className="text-pit-blood">[3] SEAL</strong> -{GAME_CONFIG.THERMAL_SEAL_HP} HP + visible scar).
              </div>
            </div>

            {/* Action Energy Cost Strip */}
            <div className="flex flex-wrap gap-1.5 text-[9px] uppercase tabular-nums text-pit-stencil">
              <span className="border border-pit-border px-1.5 py-0.5">PACT -{GAME_CONFIG.ENERGY_COST_PACT} ENR</span>
              <span className="border border-pit-border px-1.5 py-0.5">CCTV -{GAME_CONFIG.ENERGY_COST_CCTV} ENR</span>
              <span className="border border-pit-border px-1.5 py-0.5">SHOVE -{GAME_CONFIG.ENERGY_COST_SHOVE} ENR</span>
              <span className="border border-pit-border px-1.5 py-0.5">LACE/FRAME -{GAME_CONFIG.ENERGY_COST_LACE} ENR</span>
              <span className="border border-pit-border px-1.5 py-0.5">BRAWL/WINCH/AMBUSH -{GAME_CONFIG.ENERGY_COST_BRAWL} ENR</span>
            </div>
          </>
        )}

        {tab === "ROLES" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="border border-pit-signal/60 bg-pit-steel/70 p-2.5 space-y-1">
                <div className="text-[10px] font-bold uppercase text-pit-signal">
                  THE ORDER (FAIR · 4 @ 8P)
                </div>
                <p className="text-[10px] text-pit-stencil">
                  Respect personal plates, honor Pacts, catch thieves via CCTV, and punish only proven culprits.
                </p>
                <div className="text-[9px] text-pit-bone/90 space-y-0.5 pt-0.5">
                  <div>• <strong>WITNESS:</strong> CCTV reveals stolen plate count.</div>
                  <div>• <strong>ENFORCER:</strong> 1×/day legal Warrant strike on FLAGGED.</div>
                  <div>• <strong>HONEST HAND:</strong> Bonus TRST &amp; ENR on own plate/Pacts.</div>
                </div>
              </div>

              <div className="border border-pit-blood/60 bg-pit-steel/70 p-2.5 space-y-1">
                <div className="text-[10px] font-bold uppercase text-pit-blood">
                  RAVAGERS (BLIND · 4 @ 8P)
                </div>
                <p className="text-[10px] text-pit-stencil">
                  You start <strong className="text-pit-bone">blind</strong>—spot allies via theft trails &amp; Pacts. Steal, sabotage, and break the pit.
                </p>
                <div className="text-[9px] text-pit-bone/90 space-y-0.5 pt-0.5">
                  <div>• <strong>GLUTTON:</strong> +15 ENR &amp; halved TRST loss on steals.</div>
                  <div>• <strong>SABOTEUR:</strong> 1×/match Frame (swap 2 plate owners).</div>
                  <div>• <strong>SCAVENGER:</strong> Hit ≥2 hostile acts for full payout.</div>
                </div>
              </div>
            </div>

            <div className="border border-pit-border bg-pit-steel/60 p-2.5 space-y-1">
              <div className="text-[10px] font-bold uppercase text-pit-amber">
                RESTRAINED VIOLENCE (DAY 1 = FORCE LOCKED)
              </div>
              <div className="text-[10px] text-pit-stencil">
                No mindless Day-1 brawls. Attacking (<strong className="text-pit-bone">[X]</strong> / Click cellmate) unlocks ONLY via: (1) <strong className="text-pit-bone">HGR &lt; {GAME_CONFIG.HUNGER_RAGE_THRESHOLD}</strong> Starvation Rage, (2) <strong className="text-pit-bone">GRUDGE TOKEN</strong> (stolen plate or broken Pact), (3) <strong className="text-pit-signal">PROVEN JUSTICE</strong> (Order vs. FLAGGED/bloody), or (4) <strong className="text-pit-blood">RAVAGER AMBUSH</strong> (Day {GAME_CONFIG.AMBUSH_MIN_DAY}+, ≥{GAME_CONFIG.AMBUSH_MIN_ENERGY} ENR).
              </div>
            </div>

            <div className="border border-pit-border bg-pit-void/80 p-2.5 space-y-1 text-[10px]">
              <div className="font-bold uppercase text-pit-bone">
                HOW TO WIN (FINAL DAY PURGE)
              </div>
              <div className="text-pit-blood">
                • <strong>RAVAGERS WIN:</strong> Wipe all Order (Day 3+), OR survive Final Day with ≥N team hostile acts AND (Ravagers ≥ Order alive OR ≥1.25×N hostile acts).
              </div>
              <div className="text-pit-signal">
                • <strong>THE ORDER WINS:</strong> Survive to Final Day and deny Ravagers their quota/majority!
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
