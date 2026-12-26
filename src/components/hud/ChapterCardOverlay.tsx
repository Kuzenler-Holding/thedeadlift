"use client";

import React from "react";
import {
  GAME_CONFIG,
  GAME_TITLE,
  formatDayCode,
  formatFloorCode,
} from "@/config/game";
import type { ClientRoomState, GameActions } from "@/types/game";
import {
  ContrabandTrayIcon,
  ItemIcon,
  SkullIcon,
} from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";

export interface ChapterCardOverlayProps {
  room: ClientRoomState;
  actions: GameActions;
  now: number;
  busy: boolean;
}

export function ChapterCardOverlay({
  room,
  actions,
  now,
  busy,
}: ChapterCardOverlayProps) {
  if (
    room.phase !== "CHAPTER_CARD" &&
    room.phase !== "PURGE" &&
    room.phase !== "ENDED"
  ) {
    return null;
  }

  const remainingMs = Math.max(0, room.phaseEndsAt - now);
  const remainingSec = (remainingMs / 1000).toFixed(1);

  if (room.phase === "CHAPTER_CARD") {
    const pct = Math.max(
      0,
      Math.min(100, (remainingMs / GAME_CONFIG.CHAPTER_CARD_MS) * 100)
    );
    const isSmuggler = room.self.role === "SMUGGLER";

    return (
      <div className="fixed inset-0 z-40 bg-pit-void/95 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-2xl border-y-2 border-pit-border py-8 px-4 sm:px-8 space-y-6 bg-pit-void">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.25em] text-pit-stencil">
            <span>{GAME_TITLE}</span>
            <span className="tabular-nums">
              {formatDayCode(room.day)} / 0{room.maxDays}
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-wide text-pit-bone leading-none">
              {formatDayCode(room.day)} // CONCRETE PIT
            </h1>
            <p className="font-mono text-sm sm:text-base uppercase tracking-widest text-pit-signal tabular-nums">
              INMATES ALIVE: {room.aliveCount}/{room.totalCount} — ACTIVE
              LEVELS: {room.totalFloors}
            </p>
          </div>

          {/* Floor Assignment Strip */}
          {room.self.alive ? (
            <div className="border border-pit-border bg-pit-steel p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
              <div>
                <div className="text-[10px] uppercase text-pit-stencil">
                  ASSIGNED CONCRETE CELL
                </div>
                <div className="font-display text-2xl text-pit-bone mt-0.5 tabular-nums">
                  {formatFloorCode(room.self.floor)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-pit-stencil">
                  CELLMATE ASSIGNMENT
                </div>
                <div className="font-display text-2xl text-pit-bone mt-0.5 truncate">
                  {room.cellmate ? room.cellmate.nickname : "SOLO CELL"}
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-pit-blood bg-pit-blood/15 p-3.5 flex items-center gap-2.5 font-mono text-xs uppercase text-pit-bone">
              <SkullIcon className="w-4 h-4 text-pit-blood shrink-0" />
              <span>DECEASED // SPECTATOR TELEMETRY ACTIVE</span>
            </div>
          )}

          {/* Secret Smuggler Briefing */}
          {isSmuggler && room.self.alive && (
            <div className="border border-pit-amber bg-pit-slab p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 font-display text-sm uppercase tracking-wider text-pit-amber">
                <ContrabandTrayIcon className="w-4 h-4" />
                <span>CLASSIFIED BRIEFING // YOU ARE THE SMUGGLER</span>
              </div>
              <p className="font-mono text-xs text-pit-bone leading-relaxed">
                Keep the sealed{" "}
                <strong className="text-pit-amber">CONTRABAND TRAY</strong>{" "}
                untouched until The Slab reaches the bottom floor. Win solo by
                delivering it{" "}
                <span className="tabular-nums text-pit-signal font-bold">
                  {GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}x
                </span>{" "}
                in the match (progress:{" "}
                <span className="tabular-nums">
                  {room.smugglerDeliveries}/
                  {GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}
                </span>
                ) or{" "}
                <span className="tabular-nums text-pit-signal font-bold">
                  1x on DAY 0{GAME_CONFIG.SMUGGLER_LATE_DAY_THRESHOLD}+
                </span>
                .
              </p>
            </div>
          )}

          {/* Slab Release Countdown */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-pit-stencil tabular-nums">
              <span>RELEASING RATION PLATFORM FROM LVL 01</span>
              <span className="text-pit-signal font-bold">{remainingSec}s</span>
            </div>
            <div className="w-full h-1.5 bg-pit-steel border border-pit-border overflow-hidden">
              <div
                className="h-full bg-pit-signal transition-all duration-100"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (room.phase === "PURGE") {
    const pct = Math.max(
      0,
      Math.min(100, (remainingMs / GAME_CONFIG.PURGE_MS) * 100)
    );
    return (
      <div className="fixed inset-0 z-40 bg-pit-void/95 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-2xl border-2 border-pit-blood bg-pit-steel p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.2em] text-pit-blood">
            <span className="font-bold animate-pulse">
              EMERGENCY KLAXON // VENTS OPEN
            </span>
            <span className="tabular-nums">{formatDayCode(room.day)}</span>
          </div>

          <div className="space-y-2 border-l-4 border-pit-blood pl-4">
            <h1 className="font-display text-4xl sm:text-6xl uppercase tracking-wide text-pit-blood leading-none">
              GAS BLACKOUT
            </h1>
            <p className="font-mono text-xs sm:text-sm uppercase tracking-wider text-pit-bone">
              SEDATION GAS DEPLOYED // RESHUFFLING SURVIVING INMATES ACROSS
              CONCRETE LEVELS
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs tabular-nums">
            <div className="border border-pit-border bg-pit-void p-2.5">
              <div className="text-[10px] text-pit-stencil">HUNGER DRAIN</div>
              <div className="text-pit-blood font-bold text-base">
                -{GAME_CONFIG.PURGE_HUNGER_DRAIN}
              </div>
            </div>
            <div className="border border-pit-border bg-pit-void p-2.5">
              <div className="text-[10px] text-pit-stencil">STARVATION HIT</div>
              <div className="text-pit-blood font-bold text-base">
                -{GAME_CONFIG.STARVATION_HP_DAMAGE} HP
              </div>
            </div>
            <div className="border border-pit-border bg-pit-void p-2.5">
              <div className="text-[10px] text-pit-stencil">YOUR HP</div>
              <div className="text-pit-bone font-bold text-base">
                {room.self.alive ? `${room.self.hp}` : "DEAD"}
              </div>
            </div>
            <div className="border border-pit-border bg-pit-void p-2.5">
              <div className="text-[10px] text-pit-stencil">ALIVE IN PIT</div>
              <div className="text-pit-bone font-bold text-base">
                {room.aliveCount}/{room.totalCount}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-pit-stencil tabular-nums">
              <span>RESHUFFLE COMPLETE IN</span>
              <span className="text-pit-blood font-bold">{remainingSec}s</span>
            </div>
            <div className="w-full h-1.5 bg-pit-void border border-pit-blood/60 overflow-hidden">
              <div
                className="h-full bg-pit-blood transition-all duration-100"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ENDED — Match Dossier
  const smuggler = room.players.find((p) => p.role === "SMUGGLER") ?? null;
  const headline =
    room.winnerType === "SMUGGLER"
      ? "SMUGGLER VICTORY // CONTRABAND DELIVERED"
      : room.winnerType === "LAST_ALIVE"
        ? "SOLE SURVIVOR // PIT CLEARED"
        : "DAY 05 SURVIVED // LOCKDOWN LIFTED";

  const headlineColor =
    room.winnerType === "SMUGGLER" ? "text-pit-amber" : "text-pit-signal";

  const handlePlayAgain = async () => {
    pitAudio.playClick();
    await actions.resetMatch();
  };

  const handleExit = () => {
    pitAudio.playClick();
    actions.leaveRoom();
  };

  return (
    <div className="fixed inset-0 z-40 bg-pit-void/95 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-3xl max-h-[92dvh] border border-pit-border bg-pit-steel flex flex-col overflow-hidden">
        {/* Dossier Header */}
        <div className="shrink-0 border-b border-pit-border bg-pit-void px-4 sm:px-6 py-4 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.2em] text-pit-stencil tabular-nums">
            <span>{GAME_TITLE} // POST-MATCH DOSSIER</span>
            <span>
              ENDED ON {formatDayCode(room.day)} // SURVIVORS: {room.aliveCount}/
              {room.totalCount}
            </span>
          </div>
          <h1
            className={`font-display text-3xl sm:text-4xl uppercase tracking-wide leading-none ${headlineColor}`}
          >
            {headline}
          </h1>
          {room.winnerSummary && (
            <p className="font-mono text-xs text-pit-bone">
              {room.winnerSummary}
            </p>
          )}
        </div>

        {/* Smuggler Identity Reveal */}
        <div className="shrink-0 border-b border-pit-border bg-pit-slab px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
          <div className="flex items-center gap-2">
            <ContrabandTrayIcon className="w-4 h-4 text-pit-amber" />
            <span className="text-pit-stencil uppercase">
              SMUGGLER IDENTITY:
            </span>
            <span className="text-pit-amber font-bold uppercase">
              {smuggler ? smuggler.nickname : "NONE ASSIGNED"}
            </span>
            {smuggler && !smuggler.alive && (
              <span className="text-[10px] text-pit-blood uppercase">
                (DECEASED)
              </span>
            )}
          </div>
          <span className="text-[11px] text-pit-stencil tabular-nums">
            TRAY DELIVERIES: {room.smugglerDeliveries}
          </span>
        </div>

        {/* Full Inmate Roster */}
        <div className="flex-1 min-h-0 overflow-y-auto pit-scroll p-3 sm:p-4 space-y-1.5">
          {room.players.map((player) => {
            const isSmuggler = player.role === "SMUGGLER";
            return (
              <div
                key={player.id}
                className={`border px-3 py-2 flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-3 font-mono text-xs ${
                  isSmuggler
                    ? "border-pit-amber bg-pit-void"
                    : player.alive
                      ? "border-pit-border bg-pit-void"
                      : "border-pit-border/60 bg-pit-void/60 opacity-75"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 shrink-0">
                  {player.alive ? (
                    <span className="w-2 h-2 bg-pit-signal shrink-0" />
                  ) : (
                    <SkullIcon className="w-3.5 h-3.5 text-pit-blood shrink-0" />
                  )}
                  <span className="font-semibold uppercase text-pit-bone truncate">
                    {player.nickname}
                  </span>
                  {player.isSelf && (
                    <span className="bg-pit-signal text-pit-void text-[9px] px-1 font-bold shrink-0">
                      YOU
                    </span>
                  )}
                  {isSmuggler && (
                    <span className="border border-pit-amber text-pit-amber text-[9px] px-1 font-bold uppercase shrink-0">
                      SMUGGLER
                    </span>
                  )}
                  {player.isBot && (
                    <span className="border border-pit-border text-pit-stencil text-[9px] px-1 uppercase shrink-0">
                      BOT
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-baseline sm:items-start sm:justify-end gap-x-3 gap-y-1 text-[11px] tabular-nums min-w-0">
                  <span className="flex items-center gap-1 text-pit-stencil shrink-0">
                    <ItemIcon
                      item={player.item}
                      className="w-3.5 h-3.5 text-pit-bone shrink-0"
                    />
                    <span className="hidden sm:inline">
                      {player.item.replace("_", " ")}
                    </span>
                  </span>
                  <span className="text-pit-stencil shrink-0">
                    {player.floor > 0 ? formatFloorCode(player.floor) : "--"}
                  </span>
                  {player.alive ? (
                    <span className="text-pit-signal font-semibold shrink-0">
                      SURVIVED ({player.hp} HP)
                    </span>
                  ) : (
                    <span className="text-pit-blood whitespace-normal break-words sm:text-right leading-snug">
                      {player.deathReason ?? "DECEASED"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 border-t border-pit-border bg-pit-void px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleExit}
            className="border border-pit-border bg-pit-steel hover:border-pit-bone px-4 py-2 font-display text-sm uppercase tracking-wider text-pit-bone transition-colors"
          >
            EXIT TO INTAKE
          </button>

          {room.self.isHost || room.mode === "LOCAL_SIM" ? (
            <button
              type="button"
              disabled={busy}
              onClick={handlePlayAgain}
              className="bg-pit-signal hover:bg-[#c8d85a] disabled:opacity-40 text-pit-void px-6 py-2 font-display text-base uppercase tracking-wider transition-colors"
            >
              {busy ? "RESETTING..." : "PLAY AGAIN // RETURN TO LOBBY"}
            </button>
          ) : (
            <span className="text-xs font-mono uppercase text-pit-stencil">
              AWAITING HOST TO RESET PIT...
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
