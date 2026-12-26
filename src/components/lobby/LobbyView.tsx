"use client";

import React, { useEffect, useState } from "react";
import {
  BOT_CALLSIGNS,
  GAME_CONFIG,
  GAME_SUBTITLE,
  GAME_TITLE,
  LOADOUT_ITEMS,
  calcRationsForDay,
  calcTotalFloors,
  type ItemId,
} from "@/config/game";
import type { ClientRoomState, GameActions } from "@/types/game";
import {
  ContrabandTrayIcon,
  ItemIcon,
  RationPlateIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/icons/PrisonIcons";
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
  const [fillWithBots, setFillWithBots] = useState(true);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(pitAudio.isMuted());
  }, []);

  const handleToggleMute = () => {
    const next = pitAudio.toggleMute();
    setMuted(next);
    if (!next) {
      pitAudio.playClick();
    }
  };

  const cleanNickname = nickname.trim().toUpperCase().slice(0, 14) || "INMATE";
  const cleanCode = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    pitAudio.playClick();
    await onCreateRoom(cleanNickname, fillWithBots);
  };

  const handleJoin = async (e: React.FormEvent) => {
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
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleSelectLoadout = async (item: ItemId) => {
    pitAudio.playClick();
    await actions.setLoadout(item);
  };

  const handleToggleBotsInLobby = async () => {
    if (!room || !room.self.isHost) return;
    pitAudio.playClick();
    await actions.setFillWithBots(!room.fillWithBots);
  };

  const handleStartMatch = async () => {
    pitAudio.playSlabClank();
    await actions.startMatch();
  };

  const handleLeave = () => {
    pitAudio.playClick();
    actions.leaveRoom();
  };

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-pit-void text-pit-bone">
      {/* Top Industrial Status Strip */}
      <header className="h-11 shrink-0 border-b border-pit-border bg-pit-steel px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-xl tracking-wider uppercase text-pit-bone leading-none">
            {GAME_TITLE}
          </span>
          <span className="hidden md:inline-block h-4 w-px bg-pit-border" />
          <span className="hidden md:inline text-[11px] font-mono tracking-widest uppercase text-pit-stencil truncate">
            {GAME_SUBTITLE}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="border border-pit-border bg-pit-void px-2 py-1 flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
            <span
              className={`w-2 h-2 inline-block ${
                mode === "CONVEX" ? "bg-pit-signal" : "bg-pit-amber"
              }`}
            />
            <span className="text-pit-bone">
              {mode === "CONVEX" ? "CONVEX LIVE" : "LOCAL BOT SIM"}
            </span>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            className="border border-pit-border bg-pit-void hover:border-pit-signal px-2 py-1 flex items-center gap-1.5 text-[10px] font-mono uppercase text-pit-stencil hover:text-pit-bone transition-colors"
            aria-label={muted ? "Unmute audio" : "Mute audio"}
          >
            {muted ? (
              <VolumeOffIcon className="w-3.5 h-3.5 text-pit-blood" />
            ) : (
              <VolumeOnIcon className="w-3.5 h-3.5 text-pit-signal" />
            )}
            <span className="hidden sm:inline">{muted ? "MUTED" : "SFX ON"}</span>
          </button>
        </div>
      </header>

      {/* Main View: Entry Screen vs Pre-Match Lobby */}
      {!room ? (
        <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden pit-scroll">
          {/* Left Intake Terminal */}
          <section className="lg:col-span-7 flex flex-col justify-between p-4 sm:p-6 lg:p-8 min-h-0 overflow-y-auto pit-scroll">
            <div className="space-y-5 max-w-2xl">
              <div className="space-y-2 border-l-2 border-pit-signal pl-3.5">
                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-pit-signal">
                  INTAKE TERMINAL // VERTICAL CONCRETE PIT
                </div>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl uppercase tracking-wide text-pit-bone leading-[0.95]">
                  {GAME_TITLE}
                </h1>
                <p className="text-xs sm:text-sm font-mono text-pit-stencil leading-relaxed">
                  Two inmates per concrete cell. One descending Ration Platform
                  per day. Eat fast, guard your cellmate, survive{" "}
                  <span className="text-pit-bone tabular-nums">
                    {GAME_CONFIG.MAX_DAYS}
                  </span>{" "}
                  Gas Blackouts—or spot the Smuggler guiding the sealed{" "}
                  <span className="text-pit-amber">CONTRABAND TRAY</span> to the
                  bottom.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="border border-pit-blood bg-pit-blood/15 px-3 py-2 text-xs font-mono text-pit-bone"
                >
                  <span className="text-pit-blood font-bold mr-2">ERR //</span>
                  {error}
                </div>
              )}

              {/* Inmate Callsign Input */}
              <div className="border border-pit-border bg-pit-steel p-3.5 space-y-2">
                <label
                  htmlFor="inmate-nickname"
                  className="block text-[11px] font-mono uppercase tracking-widest text-pit-stencil"
                >
                  01 // INMATE CALLSIGN
                </label>
                <input
                  id="inmate-nickname"
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value.toUpperCase())}
                  maxLength={14}
                  placeholder="ENTER CALLSIGN"
                  className="w-full bg-pit-void border border-pit-border focus:border-pit-signal focus:outline-none px-3 py-2.5 font-mono text-base uppercase tracking-widest text-pit-bone placeholder:text-pit-stencil/50"
                />
              </div>

              {/* Action Split: Create vs Join */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Create Concrete Pit */}
                <form
                  onSubmit={handleCreate}
                  className="border border-pit-border bg-pit-steel p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-mono uppercase tracking-widest text-pit-signal">
                      02A // NEW CONCRETE PIT
                    </div>
                    <label className="flex items-start gap-2.5 cursor-pointer select-none border border-pit-border bg-pit-void p-2.5">
                      <input
                        type="checkbox"
                        checked={fillWithBots}
                        onChange={(e) => {
                          pitAudio.playClick();
                          setFillWithBots(e.target.checked);
                        }}
                        className="mt-0.5 accent-[#B8C94A] w-4 h-4 shrink-0"
                      />
                      <span className="text-xs font-mono leading-snug">
                        <span className="text-pit-bone block font-semibold">
                          FILL WITH BOTS ({GAME_CONFIG.DEFAULT_BOT_FILL_COUNT}{" "}
                          INMATES /{" "}
                          {calcTotalFloors(GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)}{" "}
                          LEVELS)
                        </span>
                        <span className="text-[11px] text-pit-stencil block mt-0.5">
                          Auto-populates empty bunks with autonomous inmates for
                          instant play.
                        </span>
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] bg-pit-signal hover:bg-[#c8d85a] disabled:opacity-50 text-pit-void font-display text-lg uppercase tracking-wider px-4 py-2 transition-colors"
                  >
                    {busy ? "INITIALIZING..." : "CREATE CONCRETE PIT"}
                  </button>
                </form>

                {/* Join Existing Pit */}
                <form
                  onSubmit={handleJoin}
                  className="border border-pit-border bg-pit-steel p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-mono uppercase tracking-widest text-pit-stencil">
                      02B // JOIN BY ROOM CODE
                    </div>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) =>
                        setJoinCode(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                        )
                      }
                      maxLength={4}
                      placeholder="XXXX"
                      aria-label="4-letter Room Code"
                      className="w-full bg-pit-void border border-pit-border focus:border-pit-signal focus:outline-none px-3 py-2.5 font-mono text-xl text-center uppercase tracking-[0.4em] tabular-nums text-pit-bone placeholder:text-pit-stencil/40"
                    />
                    <p className="text-[11px] font-mono text-pit-stencil">
                      {mode === "LOCAL_SIM"
                        ? "LOCAL BOT SIM runs in-browser. Connect Convex for cross-device room codes."
                        : "Enter the 4-character pit code provided by your cellblock host."}
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || cleanCode.length < 4}
                    className="w-full min-h-[48px] border border-pit-border bg-pit-slab hover:border-pit-signal hover:text-pit-signal disabled:opacity-40 text-pit-bone font-display text-lg uppercase tracking-wider px-4 py-2 transition-colors"
                  >
                    JOIN CONCRETE PIT
                  </button>
                </form>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-pit-border flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-pit-stencil">
              <span>
                CAPACITY: {GAME_CONFIG.MIN_PLAYERS}–{GAME_CONFIG.MAX_PLAYERS}{" "}
                INMATES // {GAME_CONFIG.INMATES_PER_FLOOR} PER CONCRETE CELL
              </span>
              <span className="tabular-nums">
                SLAB STOP: {GAME_CONFIG.DROP_FLOOR_MS / 1000}s // LOCKDOWN:{" "}
                {GAME_CONFIG.LOCKDOWN_MS / 1000}s
              </span>
            </div>
          </section>

          {/* Right Field Manual & Contraband Dossier */}
          <aside className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-pit-border bg-pit-steel flex flex-col min-h-0">
            <div className="px-4 py-2.5 border-b border-pit-border flex items-center justify-between">
              <span className="font-display text-sm uppercase tracking-wider text-pit-bone">
                PIT OPERATING PROTOCOL
              </span>
              <span className="text-[10px] font-mono text-pit-stencil uppercase">
                READ BEFORE DROP
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pit-scroll p-4 space-y-4">
              {/* Compact Telemetry Table */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                <div className="border border-pit-border bg-pit-void p-2">
                  <div className="text-pit-stencil text-[10px]">
                    SCARCITY RATIO
                  </div>
                  <div className="text-pit-bone font-semibold tabular-nums mt-0.5 flex items-center gap-1.5">
                    <RationPlateIcon className="w-3.5 h-3.5 text-pit-signal" />
                    <span>
                      {calcRationsForDay(GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)}{" "}
                      RATIONS / {GAME_CONFIG.DEFAULT_BOT_FILL_COUNT} ALIVE
                    </span>
                  </div>
                </div>
                <div className="border border-pit-border bg-pit-void p-2">
                  <div className="text-pit-stencil text-[10px]">
                    CONTRABAND TRAY
                  </div>
                  <div className="text-pit-amber font-semibold tabular-nums mt-0.5 flex items-center gap-1.5">
                    <ContrabandTrayIcon className="w-3.5 h-3.5 text-pit-amber" />
                    <span>+{GAME_CONFIG.CONTRA_BREACH_HP} HP OR SMUGGLER</span>
                  </div>
                </div>
                <div className="border border-pit-border bg-pit-void p-2">
                  <div className="text-pit-stencil text-[10px]">
                    WEIGHT-SENSOR ALARM
                  </div>
                  <div className="text-pit-blood font-semibold tabular-nums mt-0.5">
                    -{GAME_CONFIG.HOARD_OXYGEN_DAMAGE} HP FLOOR // +
                    {GAME_CONFIG.PANIC_ALARM_GAIN} PANIC
                  </div>
                </div>
                <div className="border border-pit-border bg-pit-void p-2">
                  <div className="text-pit-stencil text-[10px]">
                    GAS BLACKOUT DRAIN
                  </div>
                  <div className="text-pit-bone font-semibold tabular-nums mt-0.5">
                    -{GAME_CONFIG.PURGE_HUNGER_DRAIN} HUNGER / NIGHT
                  </div>
                </div>
              </div>

              {/* 5 Contraband Items Reference */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-widest text-pit-stencil">
                  AVAILABLE STARTING CONTRABAND (PICK 1 IN LOBBY)
                </div>
                <div className="space-y-1.5">
                  {LOADOUT_ITEMS.map((item) => (
                    <div
                      key={item.id}
                      className="border border-pit-border bg-pit-void px-2.5 py-2 flex items-start gap-2.5"
                    >
                      <div className="w-7 h-7 shrink-0 border border-pit-border bg-pit-steel flex items-center justify-center text-pit-bone mt-0.5">
                        <ItemIcon item={item.id} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm uppercase tracking-wide text-pit-bone">
                            {item.label}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 border border-pit-border bg-pit-steel text-pit-signal tabular-nums">
                            {item.chargeText}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-pit-stencil leading-snug mt-0.5">
                          {item.summary}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </main>
      ) : (
        /* Pre-Match Lobby */
        <PreMatchLobby
          room={room}
          error={error}
          busy={busy}
          copied={copied}
          onCopyCode={handleCopyCode}
          onSelectLoadout={handleSelectLoadout}
          onToggleBots={handleToggleBotsInLobby}
          onStartMatch={handleStartMatch}
          onLeave={handleLeave}
        />
      )}
    </div>
  );
}

interface PreMatchLobbyProps {
  room: ClientRoomState;
  error: string | null;
  busy: boolean;
  copied: boolean;
  onCopyCode: () => void;
  onSelectLoadout: (item: ItemId) => void;
  onToggleBots: () => void;
  onStartMatch: () => void;
  onLeave: () => void;
}

function PreMatchLobby({
  room,
  error,
  busy,
  copied,
  onCopyCode,
  onSelectLoadout,
  onToggleBots,
  onStartMatch,
  onLeave,
}: PreMatchLobbyProps) {
  const humanPlayers = room.players.filter((p) => !p.isBot);
  const existingBots = room.players.filter((p) => p.isBot);
  const targetTotal = room.fillWithBots
    ? Math.min(
        GAME_CONFIG.MAX_PLAYERS,
        Math.max(room.players.length, GAME_CONFIG.DEFAULT_BOT_FILL_COUNT)
      )
    : room.players.length;
  const projectedBotSlots = Math.max(0, targetTotal - room.players.length);
  const projectedFloors = calcTotalFloors(
    Math.max(GAME_CONFIG.MIN_PLAYERS, targetTotal)
  );
  const canStart =
    room.self.isHost &&
    targetTotal >= GAME_CONFIG.MIN_PLAYERS &&
    targetTotal <= GAME_CONFIG.MAX_PLAYERS;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Room Code & Controls Banner */}
      <div className="shrink-0 border-b border-pit-border bg-pit-slab px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 border border-pit-signal bg-pit-void px-3 py-1">
            <span className="text-[10px] font-mono uppercase tracking-widest text-pit-stencil">
              PIT CODE
            </span>
            <span className="font-mono text-xl font-bold tracking-[0.25em] tabular-nums text-pit-signal">
              {room.code}
            </span>
          </div>
          <button
            type="button"
            onClick={onCopyCode}
            className="border border-pit-border bg-pit-void hover:border-pit-signal px-2.5 py-1.5 text-[11px] font-mono uppercase tracking-wider text-pit-bone transition-colors"
          >
            {copied ? "COPIED" : "COPY CODE"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="text-xs font-mono tabular-nums text-pit-stencil">
            INMATES:{" "}
            <span className="text-pit-bone font-semibold">
              {targetTotal}/{GAME_CONFIG.MAX_PLAYERS}
            </span>{" "}
            <span className="text-pit-border mx-1">|</span> LEVELS:{" "}
            <span className="text-pit-bone font-semibold">
              {calcTotalFloors(Math.max(1, targetTotal))}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleBots}
            disabled={!room.self.isHost || busy}
            className={`border px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider transition-colors ${
              room.fillWithBots
                ? "border-pit-signal bg-pit-signal/15 text-pit-signal"
                : "border-pit-border bg-pit-void text-pit-stencil"
            } disabled:opacity-60`}
          >
            BOT FILL: {room.fillWithBots ? "ON (8 MIN)" : "OFF"}
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="border border-pit-border bg-pit-void hover:border-pit-blood hover:text-pit-blood px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider text-pit-stencil transition-colors"
          >
            LEAVE PIT
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="shrink-0 border-b border-pit-blood bg-pit-blood/15 px-4 py-1.5 text-xs font-mono text-pit-bone"
        >
          <span className="text-pit-blood font-bold mr-2">ERR //</span>
          {error}
        </div>
      )}

      {/* 2-Column Lobby Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left: Cell Block Roster */}
        <section className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-pit-border bg-pit-steel flex flex-col min-h-0">
          <div className="px-3.5 py-2 border-b border-pit-border flex items-center justify-between shrink-0">
            <span className="font-display text-sm uppercase tracking-wider text-pit-bone">
              INMATE ROSTER ({humanPlayers.length} LIVE
              {existingBots.length + projectedBotSlots > 0
                ? ` + ${existingBots.length + projectedBotSlots} BOTS`
                : ""}
              )
            </span>
            <span className="text-[10px] font-mono text-pit-stencil uppercase">
              2 INMATES / LEVEL
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pit-scroll p-3 space-y-1.5">
            {room.players.map((player, idx) => (
              <div
                key={player.id}
                className={`border px-3 py-2 flex items-center justify-between gap-2 ${
                  player.isSelf
                    ? "border-pit-signal bg-pit-slab"
                    : "border-pit-border bg-pit-void"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[11px] font-mono tabular-nums text-pit-stencil w-5">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold uppercase text-pit-bone truncate">
                        {player.nickname}
                      </span>
                      {player.isSelf && (
                        <span className="text-[9px] font-mono px-1 bg-pit-signal text-pit-void font-bold">
                          YOU
                        </span>
                      )}
                      {player.isHost && (
                        <span className="text-[9px] font-mono px-1 border border-pit-amber text-pit-amber">
                          HOST
                        </span>
                      )}
                      {player.isBot && (
                        <span className="text-[9px] font-mono px-1 border border-pit-border text-pit-stencil">
                          BOT
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-pit-stencil">
                  <ItemIcon item={player.item} className="w-3.5 h-3.5 text-pit-bone" />
                  <span className="hidden sm:inline uppercase">
                    {player.item.replace("_", " ")}
                  </span>
                </div>
              </div>
            ))}

            {/* Projected Bot Fill Slots */}
            {Array.from({ length: projectedBotSlots }).map((_, idx) => {
              const slotNum = room.players.length + idx + 1;
              const botName =
                BOT_CALLSIGNS[idx % BOT_CALLSIGNS.length] ?? `BOT-${slotNum}`;
              return (
                <div
                  key={`projected-bot-${slotNum}`}
                  className="border border-dashed border-pit-border bg-pit-void/60 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-mono tabular-nums text-pit-stencil/70 w-5">
                      {String(slotNum).padStart(2, "0")}
                    </span>
                    <span className="font-mono text-xs uppercase text-pit-stencil">
                      {botName}
                    </span>
                    <span className="text-[9px] font-mono px-1 border border-pit-border text-pit-stencil">
                      AUTO-BOT
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-pit-stencil/70">
                    RANDOM GEAR
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Starting Contraband Loadout Picker + Start Bar */}
        <section className="lg:col-span-7 flex flex-col min-h-0 bg-pit-void">
          <div className="px-3.5 py-2 border-b border-pit-border bg-pit-steel flex items-center justify-between shrink-0">
            <span className="font-display text-sm uppercase tracking-wider text-pit-bone">
              SELECT STARTING CONTRABAND (1 ITEM)
            </span>
            <span className="text-[10px] font-mono uppercase text-pit-signal">
              EQUIPPED: {room.self.item.replace("_", " ")}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pit-scroll p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
            {LOADOUT_ITEMS.map((item) => {
              const selected = room.self.item === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectLoadout(item.id)}
                  className={`text-left border p-3 flex flex-col justify-between gap-2 transition-colors ${
                    selected
                      ? "border-pit-signal bg-pit-slab"
                      : "border-pit-border bg-pit-steel hover:border-pit-stencil"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-9 h-9 border flex items-center justify-center shrink-0 ${
                          selected
                            ? "border-pit-signal bg-pit-void text-pit-signal"
                            : "border-pit-border bg-pit-void text-pit-bone"
                        }`}
                      >
                        <ItemIcon item={item.id} className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-display text-base uppercase tracking-wide text-pit-bone leading-none">
                          {item.label}
                        </div>
                        <div className="text-[10px] font-mono text-pit-stencil mt-1">
                          {item.phaseHint}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 border border-pit-border bg-pit-void text-pit-bone tabular-nums">
                        {item.chargeText}
                      </span>
                      {selected && (
                        <span className="text-[9px] font-mono px-1 bg-pit-signal text-pit-void font-bold">
                          EQUIPPED
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] font-mono text-pit-stencil leading-snug">
                    {item.summary}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Host Start Footer */}
          <div className="shrink-0 border-t border-pit-border bg-pit-steel px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono">
              {targetTotal < GAME_CONFIG.MIN_PLAYERS ? (
                <span className="text-pit-blood">
                  NEED AT LEAST {GAME_CONFIG.MIN_PLAYERS} INMATES (OR ENABLE BOT
                  FILL)
                </span>
              ) : (
                <span className="text-pit-stencil tabular-nums">
                  DROP CONFIG:{" "}
                  <span className="text-pit-bone">
                    {targetTotal} INMATES // {projectedFloors} LEVELS //{" "}
                    {calcRationsForDay(targetTotal)} RATIONS DAY 01
                  </span>
                </span>
              )}
            </div>

            {room.self.isHost ? (
              <button
                type="button"
                disabled={!canStart || busy}
                onClick={onStartMatch}
                className="min-h-[46px] bg-pit-signal hover:bg-[#c8d85a] disabled:opacity-40 text-pit-void font-display text-lg uppercase tracking-wider px-6 py-2 transition-colors"
              >
                {busy ? "DROPPING..." : "START MATCH // DROP THE SLAB"}
              </button>
            ) : (
              <div className="border border-pit-border bg-pit-void px-3 py-2 text-xs font-mono uppercase text-pit-stencil">
                AWAITING HOST TO RELEASE THE SLAB...
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
