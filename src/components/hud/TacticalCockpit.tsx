"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  GAME_CONFIG,
  GAME_TITLE,
  formatDayCode,
  formatFloorCode,
} from "@/config/game";
import type { ClientRoomState, GameActions } from "@/types/game";
import { PitCrossSection } from "@/components/hud/PitCrossSection";
import { CellCenterStage } from "@/components/hud/CellCenterStage";
import { VerticalIntercom } from "@/components/hud/VerticalIntercom";
import { ChapterCardOverlay } from "@/components/hud/ChapterCardOverlay";
import { VolumeOffIcon, VolumeOnIcon } from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";

export interface TacticalCockpitProps {
  room: ClientRoomState;
  actions: GameActions;
  busy: boolean;
  error: string | null;
}

type MobileTab = "PIT" | "CELL" | "COMMS";

function formatCountdown(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10000) {
    return `${(clamped / 1000).toFixed(1)}s`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TacticalCockpit({
  room,
  actions,
  busy,
  error,
}: TacticalCockpitProps) {
  const [mobileTab, setMobileTab] = useState<MobileTab>("CELL");
  const [muted, setMuted] = useState(false);

  // Server-anchored UI clock so countdowns stay smooth & aligned with engine
  const clockOffsetRef = useRef<number>(room.serverNow - Date.now());
  const [now, setNow] = useState<number>(room.serverNow);

  useEffect(() => {
    clockOffsetRef.current = room.serverNow - Date.now();
    setNow(room.serverNow);
  }, [room.serverNow]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now() + clockOffsetRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setMuted(pitAudio.isMuted());
  }, []);

  // Procedural audio cues on state transitions
  const prevSlabKeyRef = useRef<string>("");
  useEffect(() => {
    const key = `${room.day}:${room.phase}:${room.slab.currentFloor}`;
    if (
      room.phase === "DROP" &&
      prevSlabKeyRef.current &&
      prevSlabKeyRef.current !== key
    ) {
      pitAudio.playSlabClank();
    }
    prevSlabKeyRef.current = key;
  }, [room.day, room.phase, room.slab.currentFloor]);

  const prevAlarmAtRef = useRef<number | null>(room.slab.weightAlarmAt);
  useEffect(() => {
    if (
      room.slab.weightAlarmAt !== null &&
      room.slab.weightAlarmAt !== prevAlarmAtRef.current
    ) {
      pitAudio.playWeightAlarm();
    }
    prevAlarmAtRef.current = room.slab.weightAlarmAt;
  }, [room.slab.weightAlarmAt]);

  const prevContrabandIntactRef = useRef<boolean>(room.slab.contrabandIntact);
  useEffect(() => {
    if (prevContrabandIntactRef.current && !room.slab.contrabandIntact) {
      pitAudio.playContrabandBreach();
    }
    prevContrabandIntactRef.current = room.slab.contrabandIntact;
  }, [room.slab.contrabandIntact]);

  const prevPhaseRef = useRef<string>(room.phase);
  useEffect(() => {
    if (room.phase === "PURGE" && prevPhaseRef.current !== "PURGE") {
      pitAudio.playGasSiren();
    }
    prevPhaseRef.current = room.phase;
  }, [room.phase]);

  const isLowHp =
    room.self.alive &&
    room.self.hp < GAME_CONFIG.LOW_HP_THRESHOLD &&
    room.phase !== "ENDED";
  const isLowHunger =
    room.self.alive &&
    room.self.hunger < 35 &&
    room.phase !== "ENDED";
  const isHighPanic =
    room.self.alive &&
    room.self.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD &&
    room.phase !== "ENDED";
  const isElevatedPanic =
    room.self.alive &&
    room.self.panic >= 35 &&
    room.self.panic < GAME_CONFIG.HIGH_PANIC_THRESHOLD &&
    room.phase !== "ENDED";

  useEffect(() => {
    if (!isLowHp) return;
    pitAudio.playHeartbeat();
    const id = window.setInterval(() => {
      pitAudio.playHeartbeat();
    }, 1500);
    return () => window.clearInterval(id);
  }, [isLowHp]);

  const handleToggleMute = () => {
    const next = pitAudio.toggleMute();
    setMuted(next);
    if (!next) {
      pitAudio.playClick();
    }
  };

  const handleLeave = () => {
    pitAudio.playClick();
    actions.leaveRoom();
  };

  const remainingMs = Math.max(0, room.phaseEndsAt - now);

  const phaseBadgeClass =
    room.phase === "PURGE"
      ? "border-pit-blood bg-pit-blood/20 text-pit-blood"
      : room.phase === "DROP"
        ? "border-pit-signal bg-pit-signal/20 text-pit-signal"
        : room.phase === "LOCKDOWN"
          ? "border-pit-amber bg-pit-amber/15 text-pit-amber"
          : "border-pit-border bg-pit-void text-pit-bone";

  return (
    <div
      className={`h-[100dvh] w-screen overflow-hidden flex flex-col bg-pit-void text-pit-bone ${
        isLowHp ? "pit-desaturate" : ""
      }`}
    >
      {/* Top Status Strip (44px desktop; compact 2-tier strip on mobile so PIT CODE & ALIVE stay visible) */}
      <header className="shrink-0 border-b border-pit-border bg-pit-steel">
        <div className="h-10 sm:h-11 px-2.5 sm:px-3.5 flex items-center justify-between gap-2">
          {/* Left: Brand & Room Code */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <span className="font-display text-base sm:text-xl uppercase tracking-wider text-pit-bone leading-none shrink-0">
              {GAME_TITLE}
            </span>
            <span className="border border-pit-border bg-pit-void px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono uppercase tabular-nums text-pit-stencil shrink-0">
              PIT <strong className="text-pit-bone">{room.code}</strong>
            </span>
            <span className="border border-pit-border bg-pit-void px-1.5 py-0.5 text-[10px] font-mono uppercase hidden md:flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 ${
                  room.mode === "CONVEX" ? "bg-pit-signal" : "bg-pit-amber"
                }`}
              />
              <span className="text-pit-stencil">
                {room.mode === "CONVEX" ? "CONVEX LIVE" : "LOCAL BOT SIM"}
              </span>
            </span>
          </div>

          {/* Center (sm+): Day / Phase / Timer / Alive */}
          <div className="hidden sm:flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
            <span className="font-display text-sm uppercase tracking-wider text-pit-bone">
              {formatDayCode(room.day)}
              <span className="text-pit-stencil">/0{room.maxDays}</span>
            </span>

            <span
              className={`border px-1.5 py-0.5 text-[10px] font-bold uppercase ${phaseBadgeClass}`}
            >
              {room.phase === "CHAPTER_CARD" ? "BRIEFING" : room.phase}
            </span>

            <span
              className={`font-bold text-xs min-w-[42px] text-right ${
                room.phase === "DROP" && remainingMs < 2500
                  ? "text-pit-blood animate-pulse"
                  : "text-pit-signal"
              }`}
            >
              {room.phase === "ENDED" ? "00:00" : formatCountdown(remainingMs)}
            </span>

            <span className="border-l border-pit-border pl-2.5 text-pit-stencil">
              ALIVE{" "}
              <strong className="text-pit-bone">
                {room.aliveCount}/{room.totalCount}
              </strong>
            </span>
          </div>

          {/* Right: Audio Mute & Exit */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              className="border border-pit-border bg-pit-void hover:border-pit-signal px-2 py-1 flex items-center gap-1 text-[10px] font-mono uppercase text-pit-stencil hover:text-pit-bone transition-colors"
              aria-label={muted ? "Unmute audio" : "Mute audio"}
            >
              {muted ? (
                <VolumeOffIcon className="w-3.5 h-3.5 text-pit-blood" />
              ) : (
                <VolumeOnIcon className="w-3.5 h-3.5 text-pit-signal" />
              )}
              <span className="hidden xl:inline">{muted ? "MUTE" : "SFX"}</span>
            </button>

            <button
              type="button"
              onClick={handleLeave}
              className="border border-pit-border bg-pit-void hover:border-pit-blood hover:text-pit-blood px-2 py-1 text-[10px] font-mono uppercase text-pit-stencil transition-colors"
            >
              EXIT
            </button>
          </div>
        </div>

        {/* Mobile Sub-Strip (< sm): Day / Phase / Countdown / ALIVE X/N */}
        <div className="sm:hidden h-7 border-t border-pit-border/80 bg-pit-void px-2.5 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-xs uppercase tracking-wider text-pit-bone">
              {formatDayCode(room.day)}
              <span className="text-pit-stencil">/0{room.maxDays}</span>
            </span>
            <span
              className={`border px-1 py-0.25 text-[9px] font-bold uppercase ${phaseBadgeClass}`}
            >
              {room.phase === "CHAPTER_CARD" ? "BRIEFING" : room.phase}
            </span>
            <span
              className={`font-bold text-[11px] ${
                room.phase === "DROP" && remainingMs < 2500
                  ? "text-pit-blood animate-pulse"
                  : "text-pit-signal"
              }`}
            >
              {room.phase === "ENDED" ? "00:00" : formatCountdown(remainingMs)}
            </span>
          </div>

          <span className="text-pit-stencil shrink-0">
            ALIVE{" "}
            <strong className="text-pit-bone">
              {room.aliveCount}/{room.totalCount}
            </strong>
          </span>
        </div>
      </header>

      {/* Single <main> landmark hosting responsive Desktop 3-Column & Mobile Tabbed Cockpit */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Desktop 3-Column Locked 100dvh Tactical Cockpit */}
        <div className="flex-1 min-h-0 hidden lg:grid lg:grid-cols-[270px_1fr_310px] xl:grid-cols-[290px_1fr_330px] overflow-hidden">
          <div className="border-r border-pit-border min-h-0 overflow-hidden">
            <PitCrossSection room={room} now={now} />
          </div>
          <div className="min-h-0 overflow-hidden">
            <CellCenterStage
              room={room}
              actions={actions}
              now={now}
              busy={busy}
              error={error}
            />
          </div>
          <div className="border-l border-pit-border min-h-0 overflow-hidden">
            <VerticalIntercom room={room} actions={actions} busy={busy} />
          </div>
        </div>

        {/* Mobile / Tablet Tabbed Switcher */}
        <div className="flex-1 min-h-0 flex flex-col lg:hidden overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            {mobileTab === "PIT" && <PitCrossSection room={room} now={now} />}
            {mobileTab === "CELL" && (
              <CellCenterStage
                room={room}
                actions={actions}
                now={now}
                busy={busy}
                error={error}
              />
            )}
            {mobileTab === "COMMS" && (
              <VerticalIntercom room={room} actions={actions} busy={busy} />
            )}
          </div>

          <nav
            aria-label="Cockpit panels"
            className="h-12 shrink-0 border-t border-pit-border bg-pit-steel grid grid-cols-3"
          >
            <MobileTabButton
              label="PIT"
              sublabel={`${room.totalFloors} LVLS`}
              active={mobileTab === "PIT"}
              onClick={() => {
                pitAudio.playClick();
                setMobileTab("PIT");
              }}
            />
            <MobileTabButton
              label="CELL"
              sublabel={
                room.self.alive && room.self.floor > 0
                  ? formatFloorCode(room.self.floor)
                  : "SPEC"
              }
              active={mobileTab === "CELL"}
              onClick={() => {
                pitAudio.playClick();
                setMobileTab("CELL");
              }}
            />
            <MobileTabButton
              label="COMMS"
              sublabel="SHAFT"
              active={mobileTab === "COMMS"}
              onClick={() => {
                pitAudio.playClick();
                setMobileTab("COMMS");
              }}
            />
          </nav>
        </div>
      </main>

      {/* L4D2 Grindhouse Progressive Vital & Panic Overlays */}
      {isLowHunger && !isLowHp && (
        <div className="pit-hunger-warn" aria-hidden="true" />
      )}
      {isLowHp && <div className="pit-bleedout" aria-hidden="true" />}
      {isElevatedPanic && (
        <div className="pit-panic-crt-mild" aria-hidden="true" />
      )}
      {isHighPanic && <div className="pit-panic-crt" aria-hidden="true" />}

      {/* Chapter Card / Gas Blackout / Post-Match Dossier */}
      <ChapterCardOverlay
        room={room}
        actions={actions}
        now={now}
        busy={busy}
      />
    </div>
  );
}

function MobileTabButton({
  label,
  sublabel,
  active,
  onClick,
}: {
  label: string;
  sublabel: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`border-r last:border-r-0 border-pit-border flex flex-col items-center justify-center transition-colors ${
        active
          ? "bg-pit-slab text-pit-signal border-t-2 border-t-pit-signal"
          : "bg-pit-steel text-pit-stencil hover:text-pit-bone"
      }`}
    >
      <span className="font-display text-sm uppercase tracking-wider leading-none">
        {label}
      </span>
      <span className="text-[9px] font-mono tabular-nums mt-0.5">
        {sublabel}
      </span>
    </button>
  );
}
