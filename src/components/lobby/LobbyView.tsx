"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BOT_CALLSIGNS,
  GAME_CONFIG,
  GAME_TITLE,
  LOADOUT_ITEMS,
  MAX_DAYS_OPTIONS,
  type ItemId,
} from "@/config/game";
import type { ClientRoomState, GameActions } from "@/types/game";
import {
  ItemIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/icons/PrisonIcons";
import { ConcreteCellCanvas } from "@/components/game/ConcreteCellCanvas";
import { pitAudio } from "@/lib/audio";

export interface LobbyViewProps {
  mode: "CONVEX" | "LOCAL_SIM";
  room: ClientRoomState | null;
  error: string | null;
  busy: boolean;
  onCreateRoom: (nickname: string, fillWithBots: boolean) => Promise<void>;
  onJoinRoom: (code: string, nickname: string) => Promise<void>;
  actions: GameActions;
}

export function LobbyView({
  mode,
  room,
  error,
  busy,
  onCreateRoom,
  onJoinRoom,
  actions,
}: LobbyViewProps) {
  const [nickname, setNickname] = useState("VANCE");
  const [joinCode, setJoinCode] = useState("");
  const [showJoinInput, setShowJoinInput] = useState(false);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    setMuted(pitAudio.isMuted());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const handleToggleMute = () => {
    const next = pitAudio.toggleMute();
    setMuted(next);
    if (!next) pitAudio.playClick();
  };

  const cleanNickname = nickname.trim().toUpperCase().slice(0, 14) || "INMATE";
  const cleanCode = joinCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4);

  const projectedBots = useMemo(() => {
    if (!room || !room.fillWithBots) return [];
    const targetTotal = Math.min(
      GAME_CONFIG.MAX_PLAYERS,
      Math.max(room.players.length, GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)
    );
    const botCount = Math.max(0, targetTotal - room.players.length);
    return Array.from({ length: botCount }).map((_, idx) => ({
      id: `proj-bot-${idx}`,
      nickname: BOT_CALLSIGNS[idx % BOT_CALLSIGNS.length] ?? `UNIT-${idx + 1}`,
      slotIndex: room.players.length + idx,
    }));
  }, [room]);

  const handlePlaySolo = async () => {
    pitAudio.playSlabClank();
    await onCreateRoom(cleanNickname, true);
  };

  const handleHostMultiplayer = async () => {
    pitAudio.playClick();
    await onCreateRoom(cleanNickname, false);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanCode.length < 4) return;
    pitAudio.playClick();
    await onJoinRoom(cleanCode, cleanNickname);
  };

  const handleCopyCode = async () => {
    if (!room) return;
    pitAudio.playClick();
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const handleSelectItem = async (item: ItemId) => {
    pitAudio.playClick();
    await actions.setLoadout(item);
  };

  const selectedItemDef =
    LOADOUT_ITEMS.find((i) => i.id === room?.self.item) ?? LOADOUT_ITEMS[0];

  const totalProjected = room
    ? room.players.length + projectedBots.length
    : GAME_CONFIG.DEFAULT_BOT_FILL_COUNT;
  const canStart =
    room !== null &&
    room.self.isHost &&
    totalProjected >= GAME_CONFIG.MIN_PLAYERS &&
    totalProjected <= GAME_CONFIG.MAX_PLAYERS;

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-pit-void text-pit-bone">
      {/* Full-Viewport Live 2D Concrete Cell World (Title Backdrop or Walkable Holding Cell) */}
      <ConcreteCellCanvas
        mode={room ? "LOBBY" : "TITLE"}
        room={room}
        actions={actions}
        now={now}
        projectedLobbyBots={projectedBots}
        className="absolute inset-0 w-full h-full"
      />

      {/* Minimal Top-Right Icon-Only Audio Toggle */}
      <button
        type="button"
        onClick={handleToggleMute}
        aria-label={muted ? "Unmute audio" : "Mute audio"}
        className="fixed top-4 right-4 z-30 w-9 h-9 border border-pit-border bg-pit-void/75 hover:border-pit-signal flex items-center justify-center transition-colors"
      >
        {muted ? (
          <VolumeOffIcon className="w-4 h-4 text-pit-blood" />
        ) : (
          <VolumeOnIcon className="w-4 h-4 text-pit-signal" />
        )}
      </button>

      {/* ------------------------- TITLE SCREEN OVERLAY ------------------------ */}
      {!room ? (
        <main className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-end sm:justify-center p-6 sm:p-12 lg:p-16">
          {/* Dark left-edge campaign poster wash for razor-sharp stencil contrast */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#080a09]/90 via-[#080a09]/45 to-transparent"
          />

          <div className="pointer-events-auto relative z-10 max-w-md space-y-6">
            <h1
              className="font-display text-6xl sm:text-7xl lg:text-8xl uppercase tracking-wide text-pit-bone leading-[0.9] select-none"
              style={{ textShadow: "0 4px 20px rgba(0,0,0,0.9)" }}
            >
              {GAME_TITLE}
            </h1>

            {error && (
              <div
                role="alert"
                className="border-l-2 border-pit-blood bg-pit-void/85 px-3 py-1.5 text-xs font-mono text-pit-bone"
              >
                {error}
              </div>
            )}

            {/* Minimal Stencil Callsign Line */}
            <div className="flex items-center gap-3 border-b border-pit-bone/35 pb-1.5 w-64">
              <label
                htmlFor="inmate-callsign"
                className="text-[11px] font-mono uppercase tracking-[0.2em] text-pit-stencil shrink-0"
              >
                NAME
              </label>
              <input
                id="inmate-callsign"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value.toUpperCase())}
                maxLength={14}
                spellCheck={false}
                className="w-full bg-transparent focus:outline-none font-display text-2xl uppercase tracking-wider text-pit-signal placeholder:text-pit-stencil/40"
              />
            </div>

            {/* L4D2-Style Bare Campaign Menu Triggers */}
            <nav aria-label="Main menu" className="flex flex-col items-start gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handlePlaySolo}
                className="group font-display text-2xl sm:text-3xl uppercase tracking-wider text-pit-signal hover:text-pit-bone disabled:opacity-50 flex items-center gap-2 transition-colors"
              >
                <span className="transition-transform group-hover:translate-x-1">▸</span>
                <span>{busy ? "ENTERING..." : "PLAY SOLO (BOTS)"}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleHostMultiplayer}
                className="group font-display text-2xl sm:text-3xl uppercase tracking-wider text-pit-bone/85 hover:text-pit-signal disabled:opacity-50 flex items-center gap-2 transition-colors"
              >
                <span className="text-pit-stencil group-hover:text-pit-signal transition-transform group-hover:translate-x-1">
                  ▸
                </span>
                <span>HOST MULTIPLAYER</span>
              </button>

              {!showJoinInput ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    pitAudio.playClick();
                    setShowJoinInput(true);
                  }}
                  className="group font-display text-2xl sm:text-3xl uppercase tracking-wider text-pit-bone/85 hover:text-pit-signal disabled:opacity-50 flex items-center gap-2 transition-colors"
                >
                  <span className="text-pit-stencil group-hover:text-pit-signal transition-transform group-hover:translate-x-1">
                    ▸
                  </span>
                  <span>JOIN BY CODE</span>
                </button>
              ) : (
                <form
                  onSubmit={handleJoinSubmit}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={joinCode}
                    autoFocus
                    onChange={(e) =>
                      setJoinCode(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                      )
                    }
                    maxLength={4}
                    placeholder="CODE"
                    aria-label="4-letter room code"
                    className="w-28 bg-pit-void/85 border-b-2 border-pit-signal px-2 py-1 font-mono text-xl text-center tracking-[0.3em] uppercase tabular-nums text-pit-bone focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || cleanCode.length < 4}
                    className="font-display text-xl uppercase tracking-wider text-pit-signal hover:text-pit-bone disabled:opacity-35 px-2"
                  >
                    ENTER ▸
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowJoinInput(false)}
                    className="font-mono text-xs uppercase text-pit-stencil hover:text-pit-bone px-1"
                  >
                    ESC
                  </button>
                </form>
              )}
            </nav>

            <div className="pt-2 flex items-center gap-3 text-[10px] font-mono uppercase tracking-[0.2em] text-pit-stencil">
              <span
                className={`w-1.5 h-1.5 ${
                  mode === "CONVEX" ? "bg-pit-signal" : "bg-pit-amber"
                }`}
              />
              <span>{mode === "CONVEX" ? "LIVE SERVERS" : "LOCAL SIM"}</span>
            </div>
          </div>
        </main>
      ) : (
        /* --------------------- WALKABLE HOLDING CELL LOBBY -------------------- */
        <main className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5 pr-14 sm:pr-16">
          {/* Minimal Top Stencil Strip */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={handleCopyCode}
              className="flex items-baseline gap-2 border-b border-pit-signal/70 pb-0.5 hover:border-pit-bone transition-colors"
            >
              <span className="text-[10px] font-mono uppercase tracking-widest text-pit-stencil">
                CODE
              </span>
              <span className="font-mono text-xl font-bold tracking-[0.25em] tabular-nums text-pit-signal">
                {room.code}
              </span>
              {copied && (
                <span className="text-[10px] font-mono uppercase text-pit-bone">
                  COPIED
                </span>
              )}
            </button>

            {/* Fixed Days Selector (5 / 7 / 10) */}
            <div className="flex items-center gap-1 font-mono text-xs">
              <span className="text-[10px] uppercase tracking-widest text-pit-stencil mr-1">
                DAYS
              </span>
              {MAX_DAYS_OPTIONS.map((opt) => {
                const active = room.maxDays === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={!room.self.isHost || busy}
                    onClick={() => {
                      pitAudio.playClick();
                      void actions.setMaxDays(opt);
                    }}
                    className={`px-2 py-0.5 tabular-nums font-bold border transition-colors ${
                      active
                        ? "border-pit-signal bg-pit-signal text-pit-void"
                        : "border-pit-border bg-pit-void/75 text-pit-stencil hover:text-pit-bone"
                    } disabled:opacity-70`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {/* Bot Fill Toggle */}
            <button
              type="button"
              disabled={!room.self.isHost || busy}
              onClick={() => {
                pitAudio.playClick();
                void actions.setFillWithBots(!room.fillWithBots);
              }}
              className={`border px-2 py-0.5 text-[11px] font-mono uppercase tabular-nums transition-colors ${
                room.fillWithBots
                  ? "border-pit-signal bg-pit-void/80 text-pit-signal"
                  : "border-pit-border bg-pit-void/75 text-pit-stencil"
              } disabled:opacity-70`}
            >
              BOTS {room.fillWithBots ? "ON" : "OFF"} · {totalProjected}
            </button>

            <button
              type="button"
              onClick={() => {
                pitAudio.playClick();
                actions.leaveRoom();
              }}
              className="text-[11px] font-mono uppercase tracking-wider text-pit-stencil hover:text-pit-blood transition-colors"
            >
              LEAVE
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="pointer-events-auto self-start border-l-2 border-pit-blood bg-pit-void/90 px-3 py-1.5 text-xs font-mono text-pit-bone"
            >
              {error}
            </div>
          )}

          {/* Minimal Bottom Weapon Belt & Start Trigger */}
          <div className="pointer-events-auto w-full flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                {LOADOUT_ITEMS.map((item) => {
                  const active = room.self.item === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={busy}
                      onClick={() => handleSelectItem(item.id)}
                      title={`${item.label} (${item.chargeText})`}
                      aria-label={item.label}
                      className={`w-12 h-12 sm:w-14 sm:h-14 border flex flex-col items-center justify-center transition-colors ${
                        active
                          ? "border-pit-signal bg-pit-void/90 text-pit-signal"
                          : "border-pit-border bg-pit-void/70 text-pit-bone/75 hover:border-pit-bone hover:text-pit-bone"
                      }`}
                    >
                      <ItemIcon item={item.id} className="w-6 h-6" />
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] font-mono text-pit-bone/90 bg-pit-void/65 px-2 py-0.5 inline-block">
                <strong className="text-pit-signal uppercase mr-2">
                  {selectedItemDef.label}
                </strong>
                <span className="text-pit-stencil">{selectedItemDef.chargeText}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 self-end">
              {room.self.isHost ? (
                <button
                  type="button"
                  disabled={!canStart || busy}
                  onClick={() => {
                    pitAudio.playSlabClank();
                    void actions.startMatch();
                  }}
                  className="bg-pit-signal hover:bg-[#c8d85a] disabled:opacity-35 text-pit-void font-display text-2xl sm:text-3xl uppercase tracking-wider px-6 py-2 transition-colors"
                >
                  {busy ? "DROPPING..." : "DROP THE SLAB ▸"}
                </button>
              ) : (
                <span className="font-mono text-xs uppercase tracking-widest text-pit-stencil bg-pit-void/80 px-3 py-2 border border-pit-border">
                  WAITING FOR HOST...
                </span>
              )}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
