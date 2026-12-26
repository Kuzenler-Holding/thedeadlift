"use client";

import React, { useEffect, useMemo, useRef } from "react";
import {
  GAME_CONFIG,
  LOADOUT_ITEMS,
  formatDayCode,
  formatFloorCode,
} from "@/config/game";
import type { ClientRoomState, GameActions, ItemUseMode } from "@/types/game";
import {
  CctvLensIcon,
  ContrabandTrayIcon,
  CrowbarIcon,
  ItemIcon,
  PillsIcon,
  RationPlateIcon,
  SkullIcon,
  TaintedCanIcon,
  WinchCableIcon,
  ZipTiesIcon,
} from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";

export interface CellCenterStageProps {
  room: ClientRoomState;
  actions: GameActions;
  now: number;
  busy: boolean;
  error: string | null;
}

function formatEventTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${mm}:${ss}`;
}

export function CellCenterStage({
  room,
  actions,
  now,
  busy,
  error,
}: CellCenterStageProps) {
  const self = room.self;
  const cellmate = room.cellmate;
  const feedRef = useRef<HTMLDivElement | null>(null);

  const currentFloorObj = useMemo(
    () => room.floors.find((f) => f.floor === self.floor) ?? null,
    [room.floors, self.floor]
  );

  const itemDef = useMemo(
    () => LOADOUT_ITEMS.find((i) => i.id === self.item) ?? LOADOUT_ITEMS[0],
    [self.item]
  );

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [room.events.length]);

  const phaseRemainingMs = Math.max(0, room.phaseEndsAt - now);
  const phaseRemainingSec = (phaseRemainingMs / 1000).toFixed(1);

  const isSlabHere =
    self.alive &&
    room.phase === "DROP" &&
    room.slab.currentFloor === self.floor;
  const isRestrained = self.restrainedUntil > now;
  const isIntimidated = self.intimidatedUntil > now;
  const slabBlocked = isRestrained || isIntimidated;
  const blockedLeftSec = Math.max(
    0,
    (Math.max(self.restrainedUntil, self.intimidatedUntil) - now) / 1000
  ).toFixed(1);

  const cellmateAlive = Boolean(cellmate && cellmate.alive);
  const cellmateRestrained = Boolean(
    cellmate && cellmate.restrainedUntil > now
  );
  const cellmateIntimidated = Boolean(
    cellmate && cellmate.intimidatedUntil > now
  );

  const cctvActive = Boolean(
    room.activeCctv && room.activeCctv.expiresAt > now
  );
  const cctvRemainingSec = room.activeCctv
    ? Math.max(0, (room.activeCctv.expiresAt - now) / 1000).toFixed(1)
    : "0.0";

  const canPeekCctv =
    self.alive &&
    room.phase === "DROP" &&
    !isSlabHere &&
    self.cctvChargesLeft > 0 &&
    !self.cctvUsedThisDrop &&
    !busy;

  const canEatPocket =
    self.alive &&
    self.pocketRations > 0 &&
    (room.phase === "LOCKDOWN" || room.phase === "DROP") &&
    !busy;

  const slabDistanceText =
    room.phase === "LOCKDOWN"
      ? `LOCKDOWN // SLAB AT ${formatFloorCode(room.slab.currentFloor)}`
      : room.slab.currentFloor === self.floor
        ? "THE SLAB IS ON YOUR LEVEL"
        : room.slab.currentFloor < self.floor
          ? `SLAB ${self.floor - room.slab.currentFloor} LVL ABOVE`
          : `SLAB PASSED (${formatFloorCode(room.slab.currentFloor)})`;

  const handleTakeRation = async () => {
    pitAudio.playClick();
    await actions.takeRation();
  };

  const handleHoardRation = async () => {
    pitAudio.playClick();
    await actions.hoardRation();
  };

  const handleCrackContraband = async () => {
    pitAudio.playContrabandBreach();
    await actions.crackContrabandTray();
  };

  const handleEatPocket = async () => {
    pitAudio.playClick();
    await actions.eatPocketRation();
  };

  const handlePeekCctv = async () => {
    pitAudio.playClick();
    await actions.peekCctv();
  };

  const handleUseItem = async (mode: ItemUseMode) => {
    if (mode === "STRIKE") {
      pitAudio.playStrike();
    } else {
      pitAudio.playClick();
    }
    await actions.useItem(mode);
  };

  return (
    <section className="h-full flex flex-col bg-pit-void min-h-0 overflow-hidden">
      {/* 1. Concrete Cell Header */}
      <div className="shrink-0 border-b border-pit-border bg-pit-steel px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="font-display text-2xl leading-none tracking-wide text-pit-bone tabular-nums">
            {self.alive && self.floor > 0
              ? formatFloorCode(self.floor)
              : "SPECTATOR"}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase tracking-widest text-pit-stencil">
              {self.alive ? "CONCRETE CELL" : "PIT OVERWATCH"}
            </span>

            {self.alive && currentFloorObj?.isSoloCell && (
              <span className="border border-pit-amber bg-pit-amber/15 text-pit-amber px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase">
                SOLO CELL
              </span>
            )}

            {self.role === "SMUGGLER" && (
              <span className="border border-pit-amber bg-pit-void text-pit-amber px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase flex items-center gap-1 tabular-nums">
                <ContrabandTrayIcon className="w-3 h-3" />
                <span>
                  SMUGGLER ({room.smugglerDeliveries}/
                  {GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED})
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentFloorObj?.isCctvWatched && (
            <div
              role="status"
              className="border border-pit-blood bg-pit-blood/20 px-2 py-0.5 flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase text-pit-blood animate-pulse"
            >
              <span className="w-2 h-2 bg-pit-blood inline-block" />
              <CctvLensIcon className="w-3.5 h-3.5" />
              <span>REC // WATCHED</span>
            </div>
          )}

          <span
            className={`border px-2 py-0.5 text-[10px] font-mono uppercase tabular-nums ${
              isSlabHere
                ? "border-pit-signal bg-pit-signal/20 text-pit-signal font-bold"
                : "border-pit-border bg-pit-void text-pit-stencil"
            }`}
          >
            {slabDistanceText}
          </span>
        </div>
      </div>

      {/* Inline Action Error Banner */}
      {error && (
        <div
          role="alert"
          className="shrink-0 border-b border-pit-blood bg-pit-blood/15 px-3 py-1 text-[11px] font-mono text-pit-bone"
        >
          <span className="text-pit-blood font-bold mr-1.5">DENIED //</span>
          {error}
        </div>
      )}

      {/* 2. Deceased Spectator Banner OR Live Vitals & Cellmate Telemetry */}
      {!self.alive ? (
        <div className="shrink-0 border-b border-pit-blood bg-pit-blood/15 px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SkullIcon className="w-5 h-5 text-pit-blood shrink-0" />
              <span className="font-display text-xl uppercase tracking-wider text-pit-blood leading-none">
                DECEASED // SPECTATOR FEED
              </span>
            </div>
            <span className="text-[10px] font-mono uppercase text-pit-bone border border-pit-blood px-1.5 py-0.5">
              READ-ONLY
            </span>
          </div>
          <p className="text-xs font-mono text-pit-bone">
            CAUSE:{" "}
            <span className="text-pit-stencil uppercase">
              {self.deathReason ?? "ELIMINATED IN THE CONCRETE PIT"}
            </span>
          </p>
          <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono tabular-nums">
            <div className="border border-pit-border bg-pit-void px-2 py-1.5">
              <span className="text-[9px] text-pit-stencil block">
                SLAB FLOOR
              </span>
              <strong className="text-pit-signal">
                {formatFloorCode(room.slab.currentFloor)}
              </strong>
            </div>
            <div className="border border-pit-border bg-pit-void px-2 py-1.5">
              <span className="text-[9px] text-pit-stencil block">
                SLAB RATIONS
              </span>
              <strong className="text-pit-bone">
                {room.slab.rationsRemaining}/{room.slab.rationsTotal}
              </strong>
            </div>
            <div className="border border-pit-border bg-pit-void px-2 py-1.5">
              <span className="text-[9px] text-pit-stencil block">
                CONTRABAND TRAY
              </span>
              <strong
                className={
                  room.slab.contrabandIntact
                    ? "text-pit-amber"
                    : "text-pit-blood"
                }
              >
                {room.slab.contrabandIntact ? "INTACT" : "BREACHED"}
              </strong>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Self Vitals + Cellmate Status Strip */}
          <div className="shrink-0 border-b border-pit-border bg-pit-steel/70 px-3 py-2 grid grid-cols-1 xl:grid-cols-12 gap-2.5">
            {/* Self Vitals */}
            <div className="xl:col-span-7 space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <VitalBar
                  label="HP"
                  value={self.hp}
                  max={
                    self.hp > GAME_CONFIG.MAX_HP
                      ? GAME_CONFIG.MAX_TEMP_HP
                      : GAME_CONFIG.MAX_HP
                  }
                  barColor={
                    self.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                      ? "bg-pit-blood"
                      : self.hp > GAME_CONFIG.MAX_HP
                        ? "bg-pit-signal"
                        : "bg-pit-bone"
                  }
                  critical={self.hp < GAME_CONFIG.LOW_HP_THRESHOLD}
                />
                <VitalBar
                  label="HUNGER"
                  value={self.hunger}
                  max={GAME_CONFIG.MAX_HUNGER}
                  barColor={
                    self.hunger <= GAME_CONFIG.PANIC_STARVE_HUNGER_THRESHOLD
                      ? "bg-pit-blood"
                      : self.hunger <= 50
                        ? "bg-pit-amber"
                        : "bg-pit-bone"
                  }
                  critical={
                    self.hunger <= GAME_CONFIG.PANIC_STARVE_HUNGER_THRESHOLD
                  }
                />
                <VitalBar
                  label="PANIC"
                  value={self.panic}
                  max={GAME_CONFIG.MAX_PANIC}
                  barColor={
                    self.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD
                      ? "bg-pit-blood"
                      : self.panic >= 40
                        ? "bg-pit-amber"
                        : "bg-pit-stencil"
                  }
                  critical={self.panic >= GAME_CONFIG.HIGH_PANIC_THRESHOLD}
                />
              </div>

              {/* Pocket Rations & Equipped Contraband Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-2">
                  <span className="border border-pit-border bg-pit-void px-2 py-0.5 flex items-center gap-1.5 tabular-nums">
                    <RationPlateIcon className="w-3.5 h-3.5 text-pit-signal" />
                    <span className="text-pit-stencil">POCKET:</span>
                    <strong className="text-pit-bone">
                      {self.pocketRations}
                    </strong>
                  </span>

                  <span className="border border-pit-border bg-pit-void px-2 py-0.5 flex items-center gap-1.5 tabular-nums">
                    <ItemIcon
                      item={self.item}
                      className="w-3.5 h-3.5 text-pit-bone"
                    />
                    <span className="text-pit-bone uppercase">
                      {itemDef.label}
                    </span>
                    <span
                      className={
                        self.itemChargesLeft > 0
                          ? "text-pit-signal font-bold"
                          : "text-pit-stencil"
                      }
                    >
                      [{self.itemChargesLeft}]
                    </span>
                  </span>
                </div>

                {slabBlocked && (
                  <span className="bg-pit-blood text-pit-bone px-1.5 py-0.5 text-[10px] font-bold uppercase tabular-nums animate-pulse">
                    {isRestrained ? "ZIP-TIED" : "INTIMIDATED"}{" "}
                    {blockedLeftSec}s
                  </span>
                )}
              </div>
            </div>

            {/* Cellmate Live Status */}
            <div className="xl:col-span-5 border-t xl:border-t-0 xl:border-l border-pit-border pt-2 xl:pt-0 xl:pl-2.5 flex flex-col justify-between gap-1.5">
              {cellmate ? (
                <>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-mono uppercase text-pit-stencil shrink-0">
                        CELLMATE
                      </span>
                      <span className="font-display text-sm uppercase tracking-wide text-pit-bone truncate">
                        {cellmate.nickname}
                      </span>
                      {cellmate.isBot && (
                        <span className="text-[9px] font-mono px-1 border border-pit-border text-pit-stencil">
                          BOT
                        </span>
                      )}
                    </div>
                    {!cellmate.alive ? (
                      <span className="flex items-center gap-1 text-[10px] font-mono font-bold text-pit-blood">
                        <SkullIcon className="w-3 h-3" />
                        <span>DEAD</span>
                      </span>
                    ) : (
                      <span
                        className={`text-[11px] font-mono font-bold tabular-nums ${
                          cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                            ? "text-pit-blood"
                            : "text-pit-bone"
                        }`}
                      >
                        {cellmate.hp} HP
                      </span>
                    )}
                  </div>

                  <div className="w-full h-1.5 bg-pit-void border border-pit-border overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        !cellmate.alive
                          ? "bg-pit-blood/40"
                          : cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                            ? "bg-pit-blood"
                            : "bg-pit-bone"
                      }`}
                      style={{
                        width: `${
                          cellmate.alive
                            ? Math.min(100, (cellmate.hp / GAME_CONFIG.MAX_HP) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono uppercase">
                    {cellmateRestrained && (
                      <span className="bg-pit-amber text-pit-void px-1 font-bold tabular-nums">
                        RESTRAINED{" "}
                        {(
                          Math.max(0, cellmate.restrainedUntil - now) / 1000
                        ).toFixed(1)}
                        s
                      </span>
                    )}
                    {cellmateIntimidated && (
                      <span className="bg-pit-blood text-pit-bone px-1 font-bold tabular-nums">
                        INTIMIDATED{" "}
                        {(
                          Math.max(0, cellmate.intimidatedUntil - now) / 1000
                        ).toFixed(1)}
                        s
                      </span>
                    )}
                    {cellmate.alive &&
                      !cellmateRestrained &&
                      !cellmateIntimidated && (
                        <span className="text-pit-stencil">
                          STATUS: ACTIVE IN CELL
                        </span>
                      )}
                    {!cellmate.alive && (
                      <span className="text-pit-blood">
                        CELLMATE DECEASED — ALONE ON FLOOR
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div className="h-full flex flex-col justify-center gap-1">
                  <div className="text-[11px] font-mono font-bold uppercase text-pit-amber">
                    SOLO CELL // NO CELLMATE
                  </div>
                  <div className="text-[10px] font-mono text-pit-stencil">
                    Uncontested Slab access. +{GAME_CONFIG.PANIC_SOLO_GAIN}{" "}
                    PANIC at Gas Blackout.
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Active Slab 8s Panic Window OR Waiting/Lockdown Utility Deck */}
          {isSlabHere ? (
            <div className="shrink-0 border-b-2 border-pit-signal bg-pit-slab p-3 space-y-2.5">
              {/* Slab Lock Header + 8s Countdown */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 bg-pit-signal animate-pulse" />
                    <span className="font-display text-lg uppercase tracking-wider text-pit-signal leading-none">
                      THE SLAB LOCKED — {formatFloorCode(self.floor)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="flex items-center gap-1 text-pit-bone">
                      <RationPlateIcon className="w-4 h-4 text-pit-signal" />
                      <strong>{room.slab.rationsRemaining}</strong> LEFT
                    </span>
                    <span
                      className={`font-bold text-base ${
                        phaseRemainingMs < 2500
                          ? "text-pit-blood animate-pulse"
                          : "text-pit-signal"
                      }`}
                    >
                      {phaseRemainingSec}s
                    </span>
                  </div>
                </div>

                {/* Depleting 8.0s Progress Bar */}
                <div className="w-full h-2 bg-pit-void border border-pit-border overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      phaseRemainingMs < 2500 ? "bg-pit-blood" : "bg-pit-signal"
                    }`}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          (phaseRemainingMs / GAME_CONFIG.DROP_FLOOR_MS) * 100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {slabBlocked && (
                <div className="border border-pit-blood bg-pit-blood/20 px-2.5 py-1.5 text-xs font-mono font-bold uppercase text-pit-bone tabular-nums">
                  ACCESS BLOCKED ({isRestrained ? "ZIP-TIED" : "INTIMIDATED"}) —
                  CANNOT REACH THE SLAB FOR {blockedLeftSec}s
                </div>
              )}

              {/* Fitts's-Law Oversized Primary Triggers (>= 54px) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={
                    slabBlocked || room.slab.rationsRemaining <= 0 || busy
                  }
                  onClick={handleTakeRation}
                  className="min-h-[58px] border border-pit-signal bg-pit-signal hover:bg-[#c8d85a] disabled:opacity-35 disabled:bg-pit-steel disabled:border-pit-border disabled:text-pit-stencil text-pit-void px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div>
                    <div className="font-display text-lg uppercase tracking-wider leading-none">
                      TAKE RATION
                    </div>
                    <div className="text-[10px] font-mono font-semibold mt-1 tabular-nums">
                      +{GAME_CONFIG.RATION_HUNGER_GAIN} HUNGER // SILENT
                    </div>
                  </div>
                  <RationPlateIcon className="w-6 h-6 shrink-0" />
                </button>

                <button
                  type="button"
                  disabled={
                    slabBlocked || room.slab.rationsRemaining <= 0 || busy
                  }
                  onClick={handleHoardRation}
                  className="min-h-[58px] border border-pit-blood bg-pit-void hover:bg-pit-blood/20 disabled:opacity-35 text-pit-bone px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div>
                    <div className="font-display text-lg uppercase tracking-wider text-pit-amber leading-none">
                      HOARD EXTRA (ALARM)
                    </div>
                    <div className="text-[10px] font-mono text-pit-stencil mt-1 tabular-nums">
                      +1 POCKET // -{GAME_CONFIG.HOARD_OXYGEN_DAMAGE} HP FLOOR
                      // ALARM
                    </div>
                  </div>
                  <RationPlateIcon className="w-6 h-6 text-pit-blood shrink-0" />
                </button>

                {room.slab.contrabandIntact && (
                  <button
                    type="button"
                    disabled={slabBlocked || busy}
                    onClick={handleCrackContraband}
                    className="min-h-[56px] border border-pit-amber bg-pit-void hover:bg-pit-amber/15 disabled:opacity-35 text-pit-bone px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div>
                      <div className="font-display text-base uppercase tracking-wider text-pit-amber leading-none">
                        CRACK CONTRABAND TRAY
                      </div>
                      <div className="text-[10px] font-mono text-pit-stencil mt-1 tabular-nums">
                        {self.role === "SMUGGLER"
                          ? "WARNING: YOU ARE SMUGGLER — LEAVE SEALED!"
                          : `+${GAME_CONFIG.CONTRA_BREACH_HP} HP + 1 POCKET // PIT ALERT`}
                      </div>
                    </div>
                    <ContrabandTrayIcon className="w-6 h-6 text-pit-amber shrink-0" />
                  </button>
                )}

                {/* Context-Valid Drop Item Triggers (always visible; disabled when spent) */}
                {self.item === "CROWBAR" &&
                  (self.itemChargesLeft > 0 ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!cellmateAlive || busy}
                        onClick={() => handleUseItem("STRIKE")}
                        className="min-h-[56px] border border-pit-blood bg-pit-void hover:bg-pit-blood/20 disabled:opacity-35 px-2 py-1.5 text-left transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display text-sm uppercase text-pit-blood leading-none">
                            STRIKE
                          </span>
                          <CrowbarIcon className="w-4 h-4 text-pit-blood shrink-0" />
                        </div>
                        <div className="text-[9px] font-mono text-pit-stencil mt-1 tabular-nums">
                          -{GAME_CONFIG.CROWBAR_DAMAGE} HP CM
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={!cellmateAlive || busy}
                        onClick={() => handleUseItem("INTIMIDATE")}
                        className="min-h-[56px] border border-pit-amber bg-pit-void hover:bg-pit-amber/15 disabled:opacity-35 px-2 py-1.5 text-left transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display text-sm uppercase text-pit-amber leading-none">
                            INTIMIDATE
                          </span>
                          <CrowbarIcon className="w-4 h-4 text-pit-amber shrink-0" />
                        </div>
                        <div className="text-[9px] font-mono text-pit-stencil mt-1 tabular-nums">
                          BLOCK CM 4s
                        </div>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="min-h-[56px] border border-pit-border bg-pit-void opacity-40 px-3 py-2 flex items-center justify-between gap-2 text-left cursor-not-allowed"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-base uppercase tracking-wider text-pit-stencil leading-none">
                          CROWBAR // USED TODAY
                        </div>
                        <div className="text-[10px] font-mono text-pit-stencil mt-1">
                          RESETS NEXT DAY
                        </div>
                      </div>
                      <CrowbarIcon className="w-6 h-6 text-pit-stencil shrink-0" />
                    </button>
                  ))}

                {self.item === "PILLS" && (
                  <button
                    type="button"
                    disabled={self.itemChargesLeft <= 0 || busy}
                    onClick={() => handleUseItem("CONSUME")}
                    className="min-h-[56px] border border-pit-signal bg-pit-void hover:bg-pit-signal/15 disabled:opacity-35 disabled:border-pit-border px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-base uppercase tracking-wider text-pit-signal leading-none">
                        {self.itemChargesLeft > 0
                          ? "USE PILLS"
                          : "PILLS // DEPLETED"}
                      </div>
                      <div className="text-[10px] font-mono text-pit-stencil mt-1 tabular-nums">
                        {self.itemChargesLeft > 0
                          ? `0 PANIC // +${GAME_CONFIG.PILLS_HP_GAIN} TEMP HP`
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                    <PillsIcon className="w-6 h-6 text-pit-signal shrink-0" />
                  </button>
                )}

                {self.item === "TAINTED_CAN" && (
                  <button
                    type="button"
                    disabled={
                      self.itemChargesLeft <= 0 ||
                      slabBlocked ||
                      room.slab.rationsRemaining <= 0 ||
                      busy
                    }
                    onClick={() => handleUseItem("LACE_SLAB")}
                    className="min-h-[56px] border border-pit-blood bg-pit-void hover:bg-pit-blood/20 disabled:opacity-35 disabled:border-pit-border px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-base uppercase tracking-wider text-pit-blood leading-none">
                        {self.itemChargesLeft > 0
                          ? "LACE SLAB RATION"
                          : "TAINTED CAN // DEPLETED"}
                      </div>
                      <div className="text-[10px] font-mono text-pit-stencil mt-1 tabular-nums">
                        {self.itemChargesLeft > 0
                          ? `SECRET -${GAME_CONFIG.TAINTED_CAN_DAMAGE} HP NEXT TAKER`
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                    <TaintedCanIcon className="w-6 h-6 text-pit-blood shrink-0" />
                  </button>
                )}

                {self.item === "ZIP_TIES" && (
                  <button
                    type="button"
                    disabled={self.itemChargesLeft <= 0 || !cellmateAlive || busy}
                    onClick={() => handleUseItem("RESTRAIN")}
                    className="min-h-[56px] border border-pit-amber bg-pit-void hover:bg-pit-amber/15 disabled:opacity-35 disabled:border-pit-border px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-base uppercase tracking-wider text-pit-amber leading-none">
                        {self.itemChargesLeft > 0
                          ? "ZIP-TIE CELLMATE"
                          : "ZIP-TIES // DEPLETED"}
                      </div>
                      <div className="text-[10px] font-mono text-pit-stencil mt-1">
                        {self.itemChargesLeft > 0
                          ? "BLOCK CELLMATE FULL 8s STOP"
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                    <ZipTiesIcon className="w-6 h-6 text-pit-amber shrink-0" />
                  </button>
                )}

                {self.item === "WINCH_CABLE" && (
                  <button
                    type="button"
                    disabled
                    className="min-h-[56px] border border-pit-border bg-pit-void opacity-40 px-3 py-2 flex items-center justify-between gap-2 text-left cursor-not-allowed"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-base uppercase tracking-wider text-pit-stencil leading-none">
                        {self.itemChargesLeft > 0
                          ? "WINCH CABLE"
                          : "WINCH CABLE // DEPLETED"}
                      </div>
                      <div className="text-[10px] font-mono text-pit-stencil mt-1">
                        {self.itemChargesLeft > 0
                          ? "LOCKDOWN PHASE ONLY"
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                    <WinchCableIcon className="w-6 h-6 text-pit-stencil shrink-0" />
                  </button>
                )}
              </div>

              {/* Compact Secondary Pocket Ration Trigger During Slab Stop */}
              {self.pocketRations > 0 && (
                <button
                  type="button"
                  disabled={!canEatPocket}
                  onClick={handleEatPocket}
                  className="w-full min-h-[38px] border border-pit-border bg-pit-void hover:border-pit-signal disabled:opacity-35 px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <RationPlateIcon className="w-4 h-4 text-pit-signal shrink-0" />
                    <span className="font-display text-sm uppercase tracking-wider text-pit-bone leading-none tabular-nums">
                      EAT POCKET RATION ({self.pocketRations})
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-pit-stencil uppercase tabular-nums shrink-0">
                    +{GAME_CONFIG.RATION_HUNGER_GAIN} HUNGER // NO SLAB
                  </span>
                </button>
              )}
            </div>
          ) : (
            /* Waiting during DROP or LOCKDOWN Utility Deck */
            <div className="shrink-0 border-b border-pit-border bg-pit-steel/80 p-2.5 sm:p-3 space-y-2">
              {/* Active 3-Second CCTV Surveillance Readout */}
              {cctvActive && room.activeCctv && (
                <div className="pit-cctv-scanlines border border-pit-signal bg-pit-void p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <div className="flex items-center gap-1.5 text-pit-signal font-bold uppercase">
                      <span className="w-2 h-2 bg-pit-blood animate-pulse" />
                      <CctvLensIcon className="w-4 h-4" />
                      <span>
                        CCTV FEED // {formatFloorCode(room.activeCctv.targetFloor)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 tabular-nums text-pit-bone">
                      <span>RATIONS: {room.activeCctv.rationsRemaining}</span>
                      <span
                        className={
                          room.activeCctv.contrabandIntact
                            ? "text-pit-amber"
                            : "text-pit-blood"
                        }
                      >
                        TRAY:{" "}
                        {room.activeCctv.contrabandIntact
                          ? "INTACT"
                          : "BREACHED"}
                      </span>
                      <span className="text-pit-signal font-bold">
                        {cctvRemainingSec}s
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {room.activeCctv.inmates.map((watched) => (
                      <div
                        key={watched.id}
                        className="border border-pit-border bg-pit-steel/90 px-2 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <div className="min-w-0">
                          <div className="text-pit-bone font-bold uppercase truncate">
                            {watched.nickname}
                          </div>
                          <div className="text-[10px] text-pit-signal uppercase truncate">
                            {watched.lastAction}
                          </div>
                        </div>
                        <span
                          className={`tabular-nums shrink-0 ${
                            watched.alive ? "text-pit-bone" : "text-pit-blood"
                          }`}
                        >
                          {watched.alive ? `${watched.hp} HP` : "DEAD"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Locked 3-Column Utility Action Bar (clean single row at 1024x768) */}
              <div className="grid grid-cols-3 gap-1.5 items-stretch">
                {/* Col 1: CCTV Peek Trigger */}
                <button
                  type="button"
                  disabled={!canPeekCctv}
                  onClick={handlePeekCctv}
                  className="min-h-[44px] border border-pit-signal/80 bg-pit-void hover:bg-pit-signal/15 disabled:opacity-35 disabled:border-pit-border px-2 py-1.5 flex items-center gap-1.5 text-left transition-colors min-w-0"
                >
                  <CctvLensIcon className="w-4 h-4 text-pit-signal shrink-0" />
                  <div className="min-w-0">
                    <div className="font-display text-xs sm:text-sm uppercase tracking-wide text-pit-bone leading-none truncate tabular-nums">
                      CCTV ({self.cctvChargesLeft}/{GAME_CONFIG.CCTV_MAX_CHARGES})
                    </div>
                    <div className="text-[9px] font-mono text-pit-stencil mt-0.5 uppercase truncate tabular-nums">
                      {room.phase !== "DROP"
                        ? "DROP ONLY"
                        : self.cctvUsedThisDrop
                          ? "USED DROP"
                          : `PEEK ${formatFloorCode(room.slab.currentFloor)}`}
                    </div>
                  </div>
                </button>

                {/* Col 2: Eat Pocket Ration */}
                <button
                  type="button"
                  disabled={!canEatPocket}
                  onClick={handleEatPocket}
                  className="min-h-[44px] border border-pit-border bg-pit-slab hover:border-pit-signal disabled:opacity-35 px-2 py-1.5 flex items-center gap-1.5 text-left transition-colors min-w-0"
                >
                  <RationPlateIcon className="w-4 h-4 text-pit-signal shrink-0" />
                  <div className="min-w-0">
                    <div className="font-display text-xs sm:text-sm uppercase tracking-wide text-pit-bone leading-none truncate tabular-nums">
                      EAT POCKET ({self.pocketRations})
                    </div>
                    <div className="text-[9px] font-mono text-pit-stencil mt-0.5 truncate tabular-nums">
                      +{GAME_CONFIG.RATION_HUNGER_GAIN} HUNGER
                    </div>
                  </div>
                </button>

                {/* Col 3: Equipped Item Slot (always visible, disabled when spent/inactive) */}
                {self.item === "CROWBAR" && (
                  <button
                    type="button"
                    disabled={self.itemChargesLeft <= 0 || !cellmateAlive || busy}
                    onClick={() => handleUseItem("STRIKE")}
                    className={`min-h-[44px] border px-2 py-1.5 flex items-center gap-1.5 text-left transition-colors min-w-0 ${
                      self.itemChargesLeft > 0
                        ? "border-pit-blood bg-pit-void hover:bg-pit-blood/20 disabled:opacity-35"
                        : "border-pit-border bg-pit-void opacity-40 cursor-not-allowed"
                    }`}
                  >
                    <CrowbarIcon
                      className={`w-4 h-4 shrink-0 ${
                        self.itemChargesLeft > 0
                          ? "text-pit-blood"
                          : "text-pit-stencil"
                      }`}
                    />
                    <div className="min-w-0">
                      <div
                        className={`font-display text-xs sm:text-sm uppercase tracking-wide leading-none truncate ${
                          self.itemChargesLeft > 0
                            ? "text-pit-blood"
                            : "text-pit-stencil"
                        }`}
                      >
                        {self.itemChargesLeft > 0
                          ? "CROWBAR STRIKE"
                          : "CROWBAR"}
                      </div>
                      <div className="text-[9px] font-mono text-pit-stencil mt-0.5 truncate tabular-nums">
                        {self.itemChargesLeft > 0
                          ? `-${GAME_CONFIG.CROWBAR_DAMAGE} HP CM`
                          : "USED TODAY"}
                      </div>
                    </div>
                  </button>
                )}

                {self.item === "PILLS" && (
                  <button
                    type="button"
                    disabled={self.itemChargesLeft <= 0 || busy}
                    onClick={() => handleUseItem("CONSUME")}
                    className={`min-h-[44px] border px-2 py-1.5 flex items-center gap-1.5 text-left transition-colors min-w-0 ${
                      self.itemChargesLeft > 0
                        ? "border-pit-signal bg-pit-void hover:bg-pit-signal/15 disabled:opacity-35"
                        : "border-pit-border bg-pit-void opacity-40 cursor-not-allowed"
                    }`}
                  >
                    <PillsIcon
                      className={`w-4 h-4 shrink-0 ${
                        self.itemChargesLeft > 0
                          ? "text-pit-signal"
                          : "text-pit-stencil"
                      }`}
                    />
                    <div className="min-w-0">
                      <div
                        className={`font-display text-xs sm:text-sm uppercase tracking-wide leading-none truncate ${
                          self.itemChargesLeft > 0
                            ? "text-pit-signal"
                            : "text-pit-stencil"
                        }`}
                      >
                        {self.itemChargesLeft > 0 ? "TAKE PILLS" : "PILLS"}
                      </div>
                      <div className="text-[9px] font-mono text-pit-stencil mt-0.5 truncate tabular-nums">
                        {self.itemChargesLeft > 0
                          ? `0 PANIC +${GAME_CONFIG.PILLS_HP_GAIN} HP`
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                  </button>
                )}

                {self.item === "TAINTED_CAN" && (
                  <button
                    type="button"
                    disabled
                    className="min-h-[44px] border border-pit-border bg-pit-void opacity-40 px-2 py-1.5 flex items-center gap-1.5 text-left cursor-not-allowed min-w-0"
                  >
                    <TaintedCanIcon className="w-4 h-4 text-pit-stencil shrink-0" />
                    <div className="min-w-0">
                      <div className="font-display text-xs sm:text-sm uppercase tracking-wide text-pit-stencil leading-none truncate">
                        TAINTED CAN
                      </div>
                      <div className="text-[9px] font-mono text-pit-stencil mt-0.5 truncate">
                        {self.itemChargesLeft > 0
                          ? "SLAB STOP ONLY"
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                  </button>
                )}

                {self.item === "ZIP_TIES" && (
                  <button
                    type="button"
                    disabled
                    className="min-h-[44px] border border-pit-border bg-pit-void opacity-40 px-2 py-1.5 flex items-center gap-1.5 text-left cursor-not-allowed min-w-0"
                  >
                    <ZipTiesIcon className="w-4 h-4 text-pit-stencil shrink-0" />
                    <div className="min-w-0">
                      <div className="font-display text-xs sm:text-sm uppercase tracking-wide text-pit-stencil leading-none truncate">
                        ZIP-TIES
                      </div>
                      <div className="text-[9px] font-mono text-pit-stencil mt-0.5 truncate">
                        {self.itemChargesLeft > 0
                          ? "SLAB STOP ONLY"
                          : "ITEM DEPLETED"}
                      </div>
                    </div>
                  </button>
                )}

                {self.item === "WINCH_CABLE" &&
                  (self.itemChargesLeft > 0 && room.phase === "LOCKDOWN" ? (
                    <div className="grid grid-cols-2 gap-1 min-w-0">
                      <button
                        type="button"
                        disabled={
                          self.pocketRations <= 0 ||
                          self.floor >= room.totalFloors ||
                          busy
                        }
                        onClick={() => handleUseItem("WINCH_DROP")}
                        title={`Send 1 pocket ration to ${
                          self.floor < room.totalFloors
                            ? formatFloorCode(self.floor + 1)
                            : "N/A"
                        }`}
                        className="min-h-[44px] border border-pit-signal bg-pit-void hover:bg-pit-signal/15 disabled:opacity-35 px-1.5 py-1 text-left transition-colors min-w-0"
                      >
                        <div className="font-display text-xs uppercase text-pit-bone leading-none truncate">
                          DROP
                        </div>
                        <div className="text-[8px] font-mono text-pit-stencil mt-0.5 truncate tabular-nums">
                          {self.floor < room.totalFloors
                            ? formatFloorCode(self.floor + 1)
                            : "N/A"}
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={self.floor <= 1 || busy}
                        onClick={() => handleUseItem("WINCH_RAID")}
                        title={`Force floor swap with ${
                          self.floor > 1
                            ? formatFloorCode(self.floor - 1)
                            : "N/A"
                        }`}
                        className="min-h-[44px] border border-pit-amber bg-pit-void hover:bg-pit-amber/15 disabled:opacity-35 px-1.5 py-1 text-left transition-colors min-w-0"
                      >
                        <div className="font-display text-xs uppercase text-pit-amber leading-none truncate">
                          RAID
                        </div>
                        <div className="text-[8px] font-mono text-pit-stencil mt-0.5 truncate tabular-nums">
                          {self.floor > 1
                            ? `↔${String(self.floor - 1).padStart(2, "0")}`
                            : "N/A"}
                        </div>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="min-h-[44px] border border-pit-border bg-pit-void opacity-40 px-2 py-1.5 flex items-center gap-1.5 text-left cursor-not-allowed min-w-0"
                    >
                      <WinchCableIcon className="w-4 h-4 text-pit-stencil shrink-0" />
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm uppercase tracking-wide text-pit-stencil leading-none truncate">
                          WINCH CABLE
                        </div>
                        <div className="text-[9px] font-mono text-pit-stencil mt-0.5 truncate">
                          {self.itemChargesLeft > 0
                            ? "LOCKDOWN ONLY"
                            : "ITEM DEPLETED"}
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* 4. Scrollable Pit Event Feed */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 px-3 py-1.5 border-b border-pit-border bg-pit-steel flex items-center justify-between text-[10px] font-mono uppercase text-pit-stencil">
          <span>
            PIT TELEMETRY FEED // {formatDayCode(room.day)}
          </span>
          <span className="tabular-nums">{room.events.length} EVENTS</span>
        </div>

        <div
          ref={feedRef}
          className="flex-1 min-h-0 overflow-y-auto pit-scroll p-2.5 space-y-1.5"
        >
          {room.events.length === 0 ? (
            <div className="text-xs font-mono text-pit-stencil/70 py-4 text-center uppercase">
              // AWAITING SHAFT TELEMETRY...
            </div>
          ) : (
            room.events.map((ev) => {
              const styleByType =
                ev.type === "ALARM" || ev.type === "DEATH"
                  ? "border-l-2 border-pit-blood bg-pit-blood/10 text-pit-bone"
                  : ev.type === "BREACH" || ev.type === "VIOLENCE"
                    ? "border-l-2 border-pit-amber bg-pit-amber/10 text-pit-bone"
                    : ev.type === "HALLUCINATION" || ev.isHallucination
                      ? "border-l-2 border-pit-blood/60 bg-pit-steel/70 text-pit-bone/90 animate-pulse"
                      : "border-l-2 border-pit-border bg-pit-steel/40 text-pit-stencil";

              return (
                <div
                  key={ev.id}
                  className={`px-2.5 py-1.5 font-mono text-xs flex items-start justify-between gap-2 ${styleByType}`}
                >
                  <div className="min-w-0 leading-snug">
                    <span className="text-[10px] text-pit-stencil mr-2 tabular-nums">
                      [D{String(ev.day).padStart(2, "0")}
                      {ev.floor ? `/${formatFloorCode(ev.floor)}` : ""}]
                    </span>
                    <span className="break-words">{ev.text}</span>
                  </div>
                  <span className="text-[10px] text-pit-stencil/80 tabular-nums shrink-0">
                    {formatEventTime(ev.createdAt)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}

function VitalBar({
  label,
  value,
  max,
  barColor,
  critical,
}: {
  label: string;
  value: number;
  max: number;
  barColor: string;
  critical: boolean;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="border border-pit-border bg-pit-void px-2 py-1.5">
      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
        <span className="text-pit-stencil uppercase">{label}</span>
        <span
          className={`font-bold ${
            critical ? "text-pit-blood animate-pulse" : "text-pit-bone"
          }`}
        >
          {value}
        </span>
      </div>
      <div className="w-full h-1.5 bg-pit-steel border border-pit-border/70 mt-1 overflow-hidden">
        <div
          className={`h-full transition-all duration-150 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
