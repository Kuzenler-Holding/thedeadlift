"use client";

import React from "react";
import {
  GAME_CONFIG,
  GAME_TITLE,
  RANK_THRESHOLDS,
  formatDayCode,
} from "@/config/game";
import type { ClientRoomState, GameActions, RoleId } from "@/types/game";
import {
  ContrabandTrayIcon,
  GluttonIcon,
  ItemIcon,
  KeeperIcon,
  SkullIcon,
} from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";

export interface ChapterCardOverlayProps {
  room: ClientRoomState;
  actions: GameActions;
  now: number;
  busy: boolean;
}

function roleBadgeClass(role: RoleId): string {
  switch (role) {
    case "SMUGGLER":
      return "border-pit-amber text-pit-amber";
    case "GLUTTON":
      return "border-pit-blood text-pit-blood";
    case "KEEPER":
      return "border-pit-signal text-pit-signal";
    case "INMATE":
    default:
      return "border-pit-border text-pit-stencil";
  }
}

function getRankColor(grade: string | undefined): string {
  return RANK_THRESHOLDS.find((t) => t.grade === grade)?.color ?? "#858479";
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
    const role = room.self.role;
    const isSmuggler = role === "SMUGGLER";
    const isGlutton = role === "GLUTTON";
    const isKeeper = role === "KEEPER";
    const shortcutEligible =
      room.totalCount >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS;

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

          {room.self.alive && isSmuggler && (
            <div className="inline-flex items-center gap-2 border border-pit-amber bg-pit-void px-4 py-1.5 font-mono text-xs uppercase text-pit-amber tabular-nums">
              <ContrabandTrayIcon className="w-4 h-4 shrink-0" />
              <span>
                SMUGGLER · {GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}× SEALED (
                {room.smugglerDeliveries}/{GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED})
                {shortcutEligible
                  ? ` OR 1× LVL ${String(room.totalFloors).padStart(2, "0")} DAY ${GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_DAY}+`
                  : ""}
              </span>
            </div>
          )}

          {room.self.alive && isGlutton && (
            <div className="inline-flex items-center gap-2 border border-pit-blood bg-pit-void px-4 py-1.5 font-mono text-xs uppercase text-pit-blood tabular-nums">
              <GluttonIcon className="w-4 h-4 shrink-0" />
              <span>
                GLUTTON · QUOTA {GAME_CONFIG.GLUTTON_QUOTA}+ ({room.self.gluttonQuota ?? 0}/
                {GAME_CONFIG.GLUTTON_QUOTA})
              </span>
            </div>
          )}

          {room.self.alive && isKeeper && (
            <div className="inline-flex items-center gap-2 border border-pit-signal bg-pit-void px-4 py-1.5 font-mono text-xs uppercase text-pit-signal tabular-nums">
              <KeeperIcon className="w-4 h-4 shrink-0" />
              <span>KEEPER · CCTV CODE CHECK</span>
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
          <div
            className="font-display text-4xl sm:text-6xl uppercase tracking-wider text-pit-blood animate-pulse"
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

  // ENDED — L4D2 Finale Credits & S–F Rank Dossier
  const headline =
    room.winnerType === "ALL_DEAD"
      ? "PIT WIPED // NO SURVIVORS"
      : room.winnerType === "GLUTTON_DOMINANT"
        ? "GLUTTON DOMINANT"
        : room.winnerType === "SMUGGLER"
          ? "SMUGGLER ESCAPED"
          : room.winnerType === "LAST_ALIVE"
            ? "LAST INMATE ALIVE"
            : `DAY ${String(room.maxDays).padStart(2, "0")} SURVIVED`;
  const headlineColor =
    room.winnerType === "ALL_DEAD" || room.winnerType === "GLUTTON_DOMINANT"
      ? "text-pit-blood"
      : room.winnerType === "SMUGGLER"
        ? "text-pit-amber"
        : "text-pit-signal";

  const dossierById = new Map(
    (room.dossier ?? []).map((row) => [row.playerId, row])
  );
  const specialRoles = room.players.filter(
    (p) => p.role === "SMUGGLER" || p.role === "GLUTTON" || p.role === "KEEPER"
  );
  const orderedPlayers = room.dossier && room.dossier.length > 0
    ? [...room.players].sort((a, b) => {
        const sa = dossierById.get(a.id)?.score ?? a.score ?? 0;
        const sb = dossierById.get(b.id)?.score ?? b.score ?? 0;
        return sb - sa;
      })
    : room.players;

  const formattedTags = (room.winnerTags ?? []).map((tag) =>
    tag.replaceAll("_", " ")
  );

  return (
    <div className="fixed inset-0 z-40 bg-pit-void/94 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="text-center pb-4 border-b border-pit-border space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-[0.3em] text-pit-stencil tabular-nums">
            {GAME_TITLE} · {room.aliveCount}/{room.totalCount} SURVIVED
          </div>
          <h1
            className={`font-display text-4xl sm:text-6xl uppercase tracking-wide leading-none ${headlineColor}`}
          >
            {headline}
          </h1>
          {formattedTags.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 font-mono text-[11px] uppercase tracking-[0.18em] text-pit-amber">
              {formattedTags.map((tag) => (
                <span key={tag} className="border border-pit-amber/70 px-2 py-0.5">
                  // {tag}
                </span>
              ))}
            </div>
          )}
          {specialRoles.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] font-mono uppercase">
              {specialRoles.map((sp) => (
                <span
                  key={sp.id}
                  className={`inline-flex items-center gap-1.5 ${
                    sp.role === "SMUGGLER"
                      ? "text-pit-amber"
                      : sp.role === "GLUTTON"
                        ? "text-pit-blood"
                        : "text-pit-signal"
                  }`}
                >
                  {sp.role === "SMUGGLER" && <ContrabandTrayIcon className="w-3.5 h-3.5" />}
                  {sp.role === "GLUTTON" && <GluttonIcon className="w-3.5 h-3.5" />}
                  {sp.role === "KEEPER" && <KeeperIcon className="w-3.5 h-3.5" />}
                  <span>
                    {sp.role}: {sp.nickname}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pit-scroll py-3 space-y-1">
          {orderedPlayers.map((p) => {
            const dRow = dossierById.get(p.id);
            const role: RoleId | null = dRow?.role ?? p.role;
            const rank = dRow?.rank ?? p.rank;
            const score = dRow?.score ?? p.score;
            const rankColor = getRankColor(rank);

            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 px-3 py-2 border-b border-pit-border/50 font-mono text-xs ${
                  p.isSelf ? "bg-pit-slab/65" : ""
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {rank && (
                    <div
                      className="w-7 h-7 border flex items-center justify-center font-display text-lg leading-none shrink-0"
                      style={{ borderColor: rankColor, color: rankColor }}
                      title={
                        RANK_THRESHOLDS.find((t) => t.grade === rank)?.label ?? rank
                      }
                    >
                      {rank}
                    </div>
                  )}
                  {p.alive ? (
                    <span className="w-2 h-2 bg-pit-signal shrink-0" />
                  ) : (
                    <SkullIcon className="w-3.5 h-3.5 text-pit-blood shrink-0" />
                  )}
                  <span className="font-display text-base uppercase tracking-wide text-pit-bone truncate">
                    {p.nickname}
                  </span>
                  {role && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 border uppercase font-bold shrink-0 ${roleBadgeClass(role)}`}
                    >
                      {role}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 tabular-nums shrink-0 text-[11px]">
                  {score !== undefined && (
                    <span className="text-pit-stencil hidden sm:inline">
                      {score} PTS
                    </span>
                  )}
                  <ItemIcon item={p.item} className="w-3.5 h-3.5 text-pit-stencil" />
                  {p.alive ? (
                    <span className="text-pit-signal font-bold w-12 text-right">
                      {p.hp} HP
                    </span>
                  ) : (
                    <span className="text-pit-blood text-right max-w-[140px] truncate">
                      {dRow?.deathReason ?? p.deathReason ?? "DEAD"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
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
