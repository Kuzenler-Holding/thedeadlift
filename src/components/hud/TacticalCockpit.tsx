"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  GAME_CONFIG,
  formatDayCode,
  formatFloorCode,
} from "@/config/game";
import type {
  ClientRoomState,
  GameActions,
  IntercomChannel,
  ItemUseMode,
} from "@/types/game";
import {
  CctvLensIcon,
  ContrabandTrayIcon,
  IntercomIcon,
  ItemIcon,
  RationPlateIcon,
  SkullIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/icons/PrisonIcons";
import { ConcreteCellCanvas } from "@/components/game/ConcreteCellCanvas";
import { ChapterCardOverlay } from "@/components/hud/ChapterCardOverlay";
import { pitAudio } from "@/lib/audio";

export interface TacticalCockpitProps {
  room: ClientRoomState;
  actions: GameActions;
  busy: boolean;
  error: string | null;
}

function formatTimer(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10000) return `${(clamped / 1000).toFixed(1)}s`;
  const s = Math.ceil(clamped / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function TacticalCockpit({
  room,
  actions,
  busy,
  error,
}: TacticalCockpitProps) {
  const [muted, setMuted] = useState(false);
  const [shoutOpen, setShoutOpen] = useState(false);
  const [shoutChannel, setShoutChannel] = useState<IntercomChannel>("CELL");
  const [shoutText, setShoutText] = useState("");
  const shoutInputRef = useRef<HTMLInputElement | null>(null);

  // Server-anchored smooth countdown clock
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

  // Audio feedback transitions
  const prevSlabKeyRef = useRef<string>("");
  useEffect(() => {
    const key = `${room.day}:${room.phase}:${room.slab.currentFloor}`;
    if (room.phase === "DROP" && prevSlabKeyRef.current && prevSlabKeyRef.current !== key) {
      pitAudio.playSlabClank();
    }
    prevSlabKeyRef.current = key;
  }, [room.day, room.phase, room.slab.currentFloor]);

  const prevAlarmAtRef = useRef<number | null>(room.slab.weightAlarmAt);
  useEffect(() => {
    if (room.slab.weightAlarmAt !== null && room.slab.weightAlarmAt !== prevAlarmAtRef.current) {
      pitAudio.playWeightAlarm();
    }
    prevAlarmAtRef.current = room.slab.weightAlarmAt;
  }, [room.slab.weightAlarmAt]);

  const prevIntactRef = useRef<boolean>(room.slab.contrabandIntact);
  useEffect(() => {
    if (prevIntactRef.current && !room.slab.contrabandIntact) {
      pitAudio.playContrabandBreach();
    }
    prevIntactRef.current = room.slab.contrabandIntact;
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
    room.self.alive && room.self.hunger < 35 && room.phase !== "ENDED";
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
    const id = window.setInterval(() => pitAudio.playHeartbeat(), 1500);
    return () => window.clearInterval(id);
  }, [isLowHp]);

  // Bound shout channel validity on floor change / death
  const canAbove = room.self.alive && room.self.floor > 1;
  const canBelow = room.self.alive && room.self.floor < room.totalFloors;
  useEffect(() => {
    if (!room.self.alive) {
      setShoutChannel("DEAD");
      return;
    }
    if (shoutChannel === "DEAD") setShoutChannel("CELL");
    else if (shoutChannel === "ABOVE" && !canAbove) setShoutChannel("CELL");
    else if (shoutChannel === "BELOW" && !canBelow) setShoutChannel("CELL");
  }, [room.self.alive, canAbove, canBelow, shoutChannel]);

  const isSlabHere =
    room.self.alive &&
    room.phase === "DROP" &&
    room.slab.currentFloor === room.self.floor;
  const remainingMs = Math.max(0, room.phaseEndsAt - now);
  const phaseDuration =
    room.phase === "DROP"
      ? GAME_CONFIG.DROP_FLOOR_MS
      : room.phase === "LOCKDOWN"
        ? GAME_CONFIG.LOCKDOWN_MS
        : room.phase === "PURGE"
          ? GAME_CONFIG.PURGE_MS
          : GAME_CONFIG.CHAPTER_CARD_MS;
  const phasePct = Math.max(0, Math.min(100, (remainingMs / phaseDuration) * 100));

  const primaryItemAction = useMemo((): {
    mode: ItemUseMode | null;
    label: string;
    enabled: boolean;
  } => {
    const s = room.self;
    if (!s.alive || s.itemChargesLeft <= 0) {
      return { mode: null, label: s.item.replace("_", " "), enabled: false };
    }
    const cellmateAlive = Boolean(room.cellmate && room.cellmate.alive);
    switch (s.item) {
      case "CROWBAR":
        return {
          mode: "STRIKE",
          label: "STRIKE",
          enabled: cellmateAlive && (room.phase === "DROP" || room.phase === "LOCKDOWN"),
        };
      case "PILLS":
        return {
          mode: "CONSUME",
          label: "PILLS",
          enabled: room.phase === "DROP" || room.phase === "LOCKDOWN",
        };
      case "TAINTED_CAN":
        return {
          mode: "LACE_SLAB",
          label: "LACE",
          enabled: isSlabHere && room.slab.rationsRemaining > 0,
        };
      case "ZIP_TIES":
        return {
          mode: "RESTRAIN",
          label: "TIE",
          enabled: isSlabHere && cellmateAlive,
        };
      case "WINCH_CABLE":
        return {
          mode: "WINCH_RAID",
          label: "RAID UP",
          enabled: room.phase === "LOCKDOWN" && s.floor > 1,
        };
    }
  }, [room.self, room.cellmate, room.phase, room.slab.rationsRemaining, isSlabHere]);

  const secondaryItemAction = useMemo((): {
    mode: ItemUseMode;
    label: string;
    enabled: boolean;
  } | null => {
    const s = room.self;
    if (!s.alive || s.itemChargesLeft <= 0) return null;
    if (s.item === "CROWBAR") {
      return {
        mode: "INTIMIDATE",
        label: "BLOCK",
        enabled: isSlabHere && Boolean(room.cellmate && room.cellmate.alive),
      };
    }
    if (s.item === "WINCH_CABLE") {
      return {
        mode: "WINCH_DROP",
        label: "DROP",
        enabled:
          room.phase === "LOCKDOWN" &&
          s.pocketRations > 0 &&
          s.floor < room.totalFloors,
      };
    }
    return null;
  }, [room.self, room.cellmate, room.phase, room.totalFloors, isSlabHere]);

  const canPeekCctv =
    room.self.alive &&
    room.phase === "DROP" &&
    !isSlabHere &&
    room.self.cctvChargesLeft > 0 &&
    !room.self.cctvUsedThisDrop &&
    !busy;

  const canEatPocket =
    room.self.alive &&
    room.self.pocketRations > 0 &&
    (room.phase === "DROP" || room.phase === "LOCKDOWN") &&
    !busy;

  const triggerItem = (mode: ItemUseMode | null) => {
    if (!mode || busy) return;
    if (mode === "STRIKE") pitAudio.playStrike();
    else pitAudio.playClick();
    void actions.useItem(mode);
  };

  // Hotkeys: Q (item), 2 (secondary item), F (pocket ration), C (CCTV), Enter (shout)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
        if (e.key === "Escape") {
          setShoutOpen(false);
          t.blur();
        }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "q" && primaryItemAction.enabled && primaryItemAction.mode) {
        triggerItem(primaryItemAction.mode);
      } else if (k === "2" && secondaryItemAction?.enabled) {
        triggerItem(secondaryItemAction.mode);
      } else if (k === "f" && canEatPocket) {
        pitAudio.playEat();
        void actions.eatPocketRation();
      } else if (k === "c" && canPeekCctv) {
        pitAudio.playClick();
        void actions.peekCctv();
      } else if (k === "enter") {
        e.preventDefault();
        setShoutOpen(true);
        window.setTimeout(() => shoutInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleShoutSend = async (text: string) => {
    const clean = text.trim().slice(0, 100);
    if (!clean || busy) return;
    pitAudio.playRadioStatic();
    setShoutText("");
    setShoutOpen(false);
    await actions.sendIntercom(shoutChannel, clean);
  };

  const cctvActive = Boolean(room.activeCctv && room.activeCctv.expiresAt > now);
  const cctvLeftSec = room.activeCctv
    ? Math.max(0, (room.activeCctv.expiresAt - now) / 1000).toFixed(1)
    : "0.0";

  return (
    <div
      className={`relative h-[100dvh] w-screen overflow-hidden bg-pit-void text-pit-bone ${
        isLowHp ? "pit-desaturate" : ""
      }`}
    >
      {/* FULL-VIEWPORT 2D CONCRETE CELL GAME WORLD */}
      <main className="w-full h-full">
        <ConcreteCellCanvas
          mode="MATCH"
          room={room}
          actions={actions}
          now={now}
          className="w-full h-full"
        />
      </main>

      {/* --------------------- TOP-CENTER MINIMAL STENCIL --------------------- */}
      <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1">
        <div className="flex items-center gap-2.5 bg-pit-void/72 px-3 py-1 border border-pit-border/80 font-mono text-xs tabular-nums">
          <span className="font-display text-sm sm:text-base uppercase tracking-wider text-pit-bone leading-none">
            {formatDayCode(room.day)}
            <span className="text-pit-stencil">/{String(room.maxDays).padStart(2, "0")}</span>
          </span>
          <span className="text-pit-border">•</span>
          <span className="font-display text-sm sm:text-base uppercase tracking-wider text-pit-signal leading-none">
            {room.self.alive && room.self.floor > 0
              ? formatFloorCode(room.self.floor)
              : "SPEC"}
          </span>
          <span className="text-pit-border">•</span>
          <span
            className={`font-bold ${
              room.phase === "PURGE" || (isSlabHere && remainingMs < 2500)
                ? "text-pit-blood animate-pulse"
                : isSlabHere
                  ? "text-pit-signal"
                  : "text-pit-bone"
            }`}
          >
            {room.phase === "DROP" && !isSlabHere
              ? `SLAB ${formatFloorCode(room.slab.currentFloor)} · ${formatTimer(remainingMs)}`
              : `${room.phase === "CHAPTER_CARD" ? "DROP" : room.phase} · ${formatTimer(remainingMs)}`}
          </span>
        </div>

        {/* Hairline Phase Timer Bar */}
        <div className="w-48 sm:w-64 h-1 bg-pit-void/80 border border-pit-border/60 overflow-hidden">
          <div
            className={`h-full transition-all duration-100 ${
              room.phase === "PURGE" || (isSlabHere && remainingMs < 2500)
                ? "bg-pit-blood"
                : isSlabHere
                  ? "bg-pit-signal"
                  : "bg-pit-amber"
            }`}
            style={{ width: `${phasePct}%` }}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="bg-pit-void/90 border-l-2 border-pit-blood px-2.5 py-0.5 text-[10px] font-mono uppercase text-pit-bone"
          >
            {error}
          </div>
        )}
      </div>

      {/* Top-Right Minimal Audio, Role Indicator & Exit Icons */}
      <div className="fixed top-3 right-3 z-20 flex items-center gap-1.5">
        {room.self.role === "SMUGGLER" && (
          <div
            title={`Smuggler — Keep Cloche Sealed (${room.smugglerDeliveries}/${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED})`}
            className="h-8 px-2 border border-pit-amber bg-pit-void/85 flex items-center gap-1.5 text-[10px] font-mono font-bold text-pit-amber tabular-nums"
          >
            <ContrabandTrayIcon className="w-3.5 h-3.5" />
            <span>
              {room.smugglerDeliveries}/{GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            const next = pitAudio.toggleMute();
            setMuted(next);
            if (!next) pitAudio.playClick();
          }}
          aria-label={muted ? "Unmute audio" : "Mute audio"}
          className="w-8 h-8 border border-pit-border bg-pit-void/80 hover:border-pit-signal flex items-center justify-center transition-colors"
        >
          {muted ? (
            <VolumeOffIcon className="w-3.5 h-3.5 text-pit-blood" />
          ) : (
            <VolumeOnIcon className="w-3.5 h-3.5 text-pit-signal" />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            pitAudio.playClick();
            actions.leaveRoom();
          }}
          className="h-8 px-2 border border-pit-border bg-pit-void/80 hover:border-pit-blood hover:text-pit-blood text-[10px] font-mono uppercase text-pit-stencil transition-colors"
        >
          EXIT
        </button>
      </div>

      {/* ---------------- LEFT EDGE: SLIM 44px VERTICAL SHAFT GAUGE ----------- */}
      <aside
        aria-label="Vertical shaft depth gauge"
        className="fixed left-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2"
      >
        <div className="w-11 border border-pit-border bg-pit-void/80 py-1.5 px-1 flex flex-col gap-1">
          {room.floors.map((fl) => {
            const isSelfFloor = room.self.alive && room.self.floor === fl.floor;
            const isSlabFloor =
              (room.phase === "DROP" || room.phase === "LOCKDOWN") &&
              room.slab.currentFloor === fl.floor;
            const alarmNow =
              fl.hasWeightAlarm ||
              (room.slab.weightAlarmFloor === fl.floor &&
                room.slab.weightAlarmAt !== null &&
                now - room.slab.weightAlarmAt < 5000);
            const aliveHere = fl.inmates.filter((i) => i.alive).length;

            return (
              <div
                key={fl.floor}
                title={`${formatFloorCode(fl.floor)} — ${aliveHere} alive`}
                className={`relative h-8 border flex flex-col items-center justify-center font-mono text-[9px] tabular-nums transition-colors ${
                  alarmNow
                    ? "border-pit-blood bg-pit-blood/35 text-pit-bone animate-pulse"
                    : isSlabFloor
                      ? "border-pit-signal bg-pit-signal/25 text-pit-signal font-bold"
                      : isSelfFloor
                        ? "border-pit-bone/70 bg-pit-slab text-pit-bone"
                        : "border-pit-border/70 bg-pit-void text-pit-stencil"
                }`}
              >
                <span>{String(fl.floor).padStart(2, "0")}</span>
                <div className="flex items-center gap-0.5 mt-0.5">
                  {fl.inmates.map((m) =>
                    m.alive ? (
                      <span
                        key={m.id}
                        className={`w-1.5 h-1.5 ${
                          m.isSelf ? "bg-pit-signal" : "bg-pit-bone/70"
                        }`}
                      />
                    ) : (
                      <SkullIcon key={m.id} className="w-2 h-2 text-pit-blood" />
                    )
                  )}
                </div>
                {fl.isCctvWatched && (
                  <span className="absolute -right-1 -top-1 w-2 h-2 bg-pit-blood animate-pulse" />
                )}
              </div>
            );
          })}
        </div>

        {/* Compact [C] CCTV Trigger */}
        <button
          type="button"
          disabled={!canPeekCctv}
          onClick={() => {
            pitAudio.playClick();
            void actions.peekCctv();
          }}
          title="Peek active Slab floor via CCTV [C]"
          className="w-11 h-10 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-35 flex flex-col items-center justify-center text-pit-signal transition-colors"
        >
          <CctvLensIcon className="w-4 h-4" />
          <span className="text-[8px] font-mono tabular-nums text-pit-bone">
            [C]{room.self.cctvChargesLeft}
          </span>
        </button>
      </aside>

      {/* Top-Left Grainy CCTV Picture-in-Picture Feed */}
      {cctvActive && room.activeCctv && (
        <div className="pit-cctv-scanlines fixed top-14 left-16 z-20 w-52 sm:w-56 border border-pit-signal bg-pit-void/92 p-2 space-y-1.5 font-mono">
          <div className="flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1 text-pit-blood font-bold animate-pulse">
              ● REC {formatFloorCode(room.activeCctv.targetFloor)}
            </span>
            <span className="text-pit-signal tabular-nums">{cctvLeftSec}s</span>
          </div>
          {room.activeCctv.inmates.map((w) => (
            <div
              key={w.id}
              className="flex items-center justify-between gap-2 text-[10px] border-t border-pit-border/60 pt-1"
            >
              <div className="min-w-0">
                <div className="text-pit-bone font-bold truncate">{w.nickname}</div>
                <div className="text-[9px] text-pit-signal truncate">
                  {w.lastAction}
                </div>
              </div>
              <span className={w.alive ? "text-pit-bone tabular-nums" : "text-pit-blood"}>
                {w.alive ? `${w.hp}` : "DEAD"}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ------------------ BOTTOM HUD DOCK (ZERO OVERLAP ALL VIEWPORTS) ----- */}
      <div className="pointer-events-none fixed bottom-3 left-3 right-3 z-20 flex items-end justify-between gap-2">
        {/* Left: L4D2 Survivor & Cellmate Bars */}
        <div className="flex items-end gap-2 min-w-0">
          <div className="w-[138px] sm:w-48 bg-pit-void/82 border border-pit-border p-1.5 sm:p-2 space-y-1 sm:space-y-1.5 font-mono shrink-0">
            <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
              <span className="font-display text-xs sm:text-sm uppercase tracking-wider text-pit-bone truncate">
                {room.self.nickname}
              </span>
              {room.self.alive ? (
                <span
                  className={`font-bold tabular-nums ${
                    room.self.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                      ? "text-pit-blood animate-pulse"
                      : "text-pit-bone"
                  }`}
                >
                  {room.self.hp}
                </span>
              ) : (
                <SkullIcon className="w-3.5 h-3.5 text-pit-blood shrink-0" />
              )}
            </div>
            <div className="w-full h-2 sm:h-2.5 bg-pit-steel border border-pit-border/70 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  room.self.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                    ? "bg-pit-blood"
                    : room.self.hp > GAME_CONFIG.MAX_HP
                      ? "bg-pit-signal"
                      : "bg-pit-bone"
                }`}
                style={{
                  width: `${
                    room.self.alive
                      ? Math.min(100, (room.self.hp / GAME_CONFIG.MAX_HP) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex items-center gap-1.5 text-[9px] tabular-nums">
              <span className="text-pit-stencil">HGR</span>
              <div className="flex-1 h-1.5 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    room.self.hunger < 25 ? "bg-pit-blood" : "bg-pit-amber"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, room.self.hunger))}%` }}
                />
              </div>
              <span className="text-pit-bone w-5 text-right">{room.self.hunger}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[9px] tabular-nums">
              <span className="text-pit-stencil">PNC</span>
              <div className="flex-1 h-1 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    room.self.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD
                      ? "bg-pit-blood"
                      : "bg-pit-stencil"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, room.self.panic))}%` }}
                />
              </div>
              <span className="text-pit-stencil w-5 text-right">{room.self.panic}</span>
            </div>
          </div>

          {/* Compact Cellmate Status Bar (shown lg+ so mid-widths never touch center belt) */}
          {room.cellmate && (
            <div className="hidden lg:block w-32 bg-pit-void/72 border border-pit-border/80 p-1.5 space-y-1 font-mono shrink-0">
              <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className="truncate text-pit-bone/90 uppercase">
                  {room.cellmate.nickname}
                </span>
                {!room.cellmate.alive ? (
                  <SkullIcon className="w-3 h-3 text-pit-blood shrink-0" />
                ) : (
                  <span className="text-pit-stencil tabular-nums">
                    {room.cellmate.hp}
                  </span>
                )}
              </div>
              <div className="w-full h-1.5 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full ${
                    room.cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                      ? "bg-pit-blood"
                      : "bg-pit-bone/75"
                  }`}
                  style={{
                    width: `${
                      room.cellmate.alive
                        ? Math.min(100, (room.cellmate.hp / GAME_CONFIG.MAX_HP) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Center: Equipped Item & Pocket Ration Belt */}
        {room.self.alive && (
          <div className="pointer-events-auto flex items-end gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!primaryItemAction.enabled || busy}
              onClick={() => triggerItem(primaryItemAction.mode)}
              title={`${primaryItemAction.label} [Q]`}
              className="w-12 h-12 sm:w-14 sm:h-14 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 transition-colors relative"
            >
              <ItemIcon
                item={room.self.item}
                className={`w-5 h-5 sm:w-6 sm:h-6 ${
                  room.self.itemChargesLeft > 0 ? "text-pit-bone" : "text-pit-stencil"
                }`}
              />
              <span className="text-[7px] sm:text-[8px] font-mono uppercase text-pit-signal leading-none truncate max-w-full px-0.5">
                [Q] {primaryItemAction.label}
              </span>
            </button>

            {secondaryItemAction && (
              <button
                type="button"
                disabled={!secondaryItemAction.enabled || busy}
                onClick={() => triggerItem(secondaryItemAction.mode)}
                title={`${secondaryItemAction.label} [2]`}
                className="w-11 h-12 sm:w-12 sm:h-14 border border-pit-border bg-pit-void/80 hover:border-pit-amber disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-amber transition-colors"
              >
                <span className="font-display text-[11px] sm:text-xs uppercase leading-none">
                  {secondaryItemAction.label}
                </span>
                <span className="text-[8px] font-mono text-pit-stencil">[2]</span>
              </button>
            )}

            <button
              type="button"
              disabled={!canEatPocket}
              onClick={() => {
                pitAudio.playEat();
                void actions.eatPocketRation();
              }}
              title="Eat pocket ration [F]"
              className="w-12 h-12 sm:w-14 sm:h-14 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-colors relative"
            >
              <RationPlateIcon
                className={`w-4 h-4 sm:w-5 sm:h-5 ${
                  room.self.pocketRations > 0 ? "text-pit-signal" : "text-pit-stencil"
                }`}
              />
              <span className="text-[8px] font-mono tabular-nums text-pit-bone leading-none">
                [F] ×{room.self.pocketRations}
              </span>
            </button>
          </div>
        )}

        {/* Right: Collapsible Radio / Shout Toggle */}
        <div className="pointer-events-auto relative flex flex-col items-end shrink-0">
          {shoutOpen && (
            <div className="absolute bottom-14 right-0 w-64 sm:w-72 border border-pit-border bg-pit-void/92 p-2 space-y-1.5 font-mono">
              {room.self.alive ? (
                <div className="grid grid-cols-3 gap-1 text-[9px]">
                  <button
                    type="button"
                    disabled={!canAbove}
                    onClick={() => setShoutChannel("ABOVE")}
                    className={`py-0.5 border ${
                      shoutChannel === "ABOVE"
                        ? "border-pit-signal text-pit-signal bg-pit-slab"
                        : "border-pit-border text-pit-stencil disabled:opacity-30"
                    }`}
                  >
                    ▲ ABOVE
                  </button>
                  <button
                    type="button"
                    onClick={() => setShoutChannel("CELL")}
                    className={`py-0.5 border ${
                      shoutChannel === "CELL"
                        ? "border-pit-signal text-pit-signal bg-pit-slab"
                        : "border-pit-border text-pit-stencil"
                    }`}
                  >
                    ● CELL
                  </button>
                  <button
                    type="button"
                    disabled={!canBelow}
                    onClick={() => setShoutChannel("BELOW")}
                    className={`py-0.5 border ${
                      shoutChannel === "BELOW"
                        ? "border-pit-signal text-pit-signal bg-pit-slab"
                        : "border-pit-border text-pit-stencil disabled:opacity-30"
                    }`}
                  >
                    ▼ BELOW
                  </button>
                </div>
              ) : (
                <div className="text-[9px] text-pit-blood uppercase font-bold">
                  DEAD CHANNEL
                </div>
              )}

              <div className="flex items-center gap-1">
                {["SPARE!", "TRUCE", "ALARM!"].map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => void handleShoutSend(word)}
                    className="flex-1 border border-pit-border hover:border-pit-signal py-0.5 text-[9px] uppercase text-pit-stencil hover:text-pit-bone transition-colors"
                  >
                    {word}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleShoutSend(shoutText);
                }}
                className="flex items-center gap-1"
              >
                <input
                  ref={shoutInputRef}
                  type="text"
                  value={shoutText}
                  onChange={(e) => setShoutText(e.target.value)}
                  maxLength={100}
                  placeholder={`SHOUT ${shoutChannel}...`}
                  className="flex-1 min-w-0 bg-pit-steel border border-pit-border focus:border-pit-signal focus:outline-none px-2 py-1 text-[11px] text-pit-bone"
                />
                <button
                  type="submit"
                  disabled={busy || !shoutText.trim()}
                  className="px-2 py-1 bg-pit-signal text-pit-void font-display text-xs uppercase disabled:opacity-40"
                >
                  OK
                </button>
              </form>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              pitAudio.playClick();
              setShoutOpen((prev) => {
                const next = !prev;
                if (next) window.setTimeout(() => shoutInputRef.current?.focus(), 20);
                return next;
              });
            }}
            aria-label="Toggle radio shout"
            className={`h-12 px-2.5 sm:px-3 border flex items-center gap-2 font-mono text-[10px] uppercase transition-colors ${
              shoutOpen
                ? "border-pit-signal bg-pit-slab text-pit-signal"
                : "border-pit-border bg-pit-void/85 text-pit-bone hover:border-pit-signal"
            }`}
          >
            <IntercomIcon className="w-4 h-4" />
            <span className="hidden sm:inline">[ENTER]</span>
          </button>
        </div>
      </div>

      {/* L4D2 Grindhouse Progressive Vital & Panic Edge Overlays */}
      {isLowHunger && !isLowHp && (
        <div className="pit-hunger-warn" aria-hidden="true" />
      )}
      {isLowHp && <div className="pit-bleedout" aria-hidden="true" />}
      {isElevatedPanic && (
        <div className="pit-panic-crt-mild" aria-hidden="true" />
      )}
      {isHighPanic && <div className="pit-panic-crt" aria-hidden="true" />}

      {/* Chapter Card / Purge Banner / Match Finale */}
      <ChapterCardOverlay
        room={room}
        actions={actions}
        now={now}
        busy={busy}
      />
    </div>
  );
}
