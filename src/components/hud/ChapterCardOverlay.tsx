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

  // L4D2 Full-Screen Campaign Title Card
  if (room.phase === "CHAPTER_CARD") {
    const pct = Math.max(
      0,
      Math.min(100, (remainingMs / GAME_CONFIG.CHAPTER_CARD_MS) * 100)
    );
    const isSmuggler = room.self.role === "SMUGGLER";

    return (
      <div className="fixed inset-0 z-40 bg-pit-void/94 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-full max-w-2xl space-y-5">
          <div className="text-xs font-mono uppercase tracking-[0.35em] text-pit-stencil">
            {GAME_TITLE} · {formatDayCode(room.day)} / {String(room.maxDays).padStart(2, "0")}
          </div>

          <h1 className="font-display text-5xl sm:text-7xl uppercase tracking-wide text-pit-bone leading-none">
            {room.self.alive && room.self.floor > 0
              ? `FLOOR ${String(room.self.floor).padStart(2, "0")}`
              : "SPECTATOR"}
          </h1>

          <div className="font-mono text-sm uppercase tracking-[0.22em] text-pit-signal tabular-nums">
            {room.aliveCount}/{room.totalCount} ALIVE
            {room.self.alive && (
              <>
                <span className="mx-3 text-pit-border">//</span>
                <span className="text-pit-bone">
                  {room.cellmate ? room.cellmate.nickname : "SOLO CELL"}
                </span>
              </>
            )}
          </div>

          {isSmuggler && room.self.alive && (
            <div className="inline-flex items-center gap-2 border border-pit-amber bg-pit-void px-4 py-1.5 font-mono text-xs uppercase text-pit-amber tabular-nums">
              <ContrabandTrayIcon className="w-4 h-4" />
              <span>
                SMUGGLER · LEAVE CLOCHE SEALED ({room.smugglerDeliveries}/
                {GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED})
              </span>
            </div>
          )}

          <div className="mx-auto w-64 h-1 bg-pit-steel overflow-hidden mt-4">
            <div
              className="h-full bg-pit-signal transition-all duration-100"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  // Gas Blackout: Keep the 2D concrete cell visible underneath as sedation gas floods it!
  if (room.phase === "PURGE") {
    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-between py-12 px-4">
        <div className="text-center space-y-1">
          <div className="font-display text-4xl sm:text-6xl uppercase tracking-wider text-pit-blood animate-pulse"
            style={{ textShadow: "0 2px 16px rgba(0,0,0,0.9)" }}
          >
            GAS BLACKOUT
          </div>
          <div className="font-mono text-xs uppercase tracking-[0.25em] text-pit-bone/90 tabular-nums">
            -{GAME_CONFIG.PURGE_HUNGER_DRAIN} HUNGER · LEVEL RESHUFFLE
          </div>
        </div>
      </div>
    );
  }

  // ENDED — L4D2 Finale Credits Roster
  const smuggler = room.players.find((p) => p.role === "SMUGGLER") ?? null;
  const headline =
    room.winnerType === "SMUGGLER"
      ? "SMUGGLER ESCAPED"
      : room.winnerType === "LAST_ALIVE"
        ? "LAST INMATE ALIVE"
        : `DAY ${String(room.maxDays).padStart(2, "0")} SURVIVED`;
  const headlineColor =
    room.winnerType === "SMUGGLER" ? "text-pit-amber" : "text-pit-signal";

  return (
    <div className="fixed inset-0 z-40 bg-pit-void/94 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="text-center pb-5 border-b border-pit-border space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.3em] text-pit-stencil tabular-nums">
            {GAME_TITLE} · {room.aliveCount}/{room.totalCount} SURVIVED
          </div>
          <h1 className={`font-display text-5xl sm:text-6xl uppercase tracking-wide leading-none ${headlineColor}`}>
            {headline}
          </h1>
          {smuggler && (
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase text-pit-amber pt-1">
              <ContrabandTrayIcon className="w-3.5 h-3.5" />
              <span>SMUGGLER: {smuggler.nickname}</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pit-scroll py-4 space-y-1.5">
          {room.players.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 px-3 py-2 border-b border-pit-border/50 font-mono text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {p.alive ? (
                  <span className="w-2 h-2 bg-pit-signal shrink-0" />
                ) : (
                  <SkullIcon className="w-3.5 h-3.5 text-pit-blood shrink-0" />
                )}
                <span className="font-display text-base uppercase tracking-wide text-pit-bone truncate">
                  {p.nickname}
                </span>
                {p.role === "SMUGGLER" && (
                  <span className="text-[10px] text-pit-amber uppercase font-bold">
                    SMUGGLER
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 tabular-nums shrink-0 text-[11px]">
                <ItemIcon item={p.item} className="w-3.5 h-3.5 text-pit-stencil" />
                {p.alive ? (
                  <span className="text-pit-signal font-bold">{p.hp} HP</span>
                ) : (
                  <span className="text-pit-blood text-right">
                    {p.deathReason ?? "DEAD"}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-pit-border flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              pitAudio.playClick();
              actions.leaveRoom();
            }}
            className="font-display text-lg uppercase tracking-wider text-pit-stencil hover:text-pit-bone transition-colors"
          >
            EXIT
          </button>

          {room.self.isHost || room.mode === "LOCAL_SIM" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                pitAudio.playClick();
                void actions.resetMatch();
              }}
              className="bg-pit-signal hover:bg-[#c8d85a] disabled:opacity-40 text-pit-void font-display text-xl uppercase tracking-wider px-6 py-2 transition-colors"
            >
              {busy ? "RESETTING..." : "PLAY AGAIN ▸"}
            </button>
          ) : (
            <span className="text-xs font-mono uppercase text-pit-stencil">
              WAITING FOR HOST...
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
