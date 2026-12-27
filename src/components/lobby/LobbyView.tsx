"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BOT_CALLSIGNS,
  GAME_CONFIG,
  GAME_SUBTITLE,
  GAME_TITLE,
  LOADOUT_ITEMS,
  MAX_DAYS_OPTIONS,
  ROOM_CODE_LENGTH,
  SLAB_DISH_CATALOG,
  type DishDef,
  type DishKind,
  type ItemId,
} from "@/config/game";
import type {
  ClientRoomState,
  GameActions,
  LiveRemotePosition,
} from "@/types/game";
import {
  ItemIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/icons/PrisonIcons";
import { ConcreteCellCanvas } from "@/components/game/ConcreteCellCanvas";
import { PitBriefingPanel } from "@/components/lobby/PitBriefingPanel";
import {
  INMATE_ARCHETYPES,
  getSavedSelfAppearanceIndex,
  setSavedSelfAppearanceIndex,
} from "@/components/game/inmateAppearance";
import { useFocusTrap } from "@/components/useFocusTrap";
import { pitAudio } from "@/lib/audio";

export interface LobbyViewProps {
  mode: "CONVEX" | "LOCAL_SIM";
  room: ClientRoomState | null;
  error: string | null;
  busy: boolean;
  onCreateRoom: (nickname: string, fillWithBots: boolean) => Promise<void>;
  onJoinRoom: (code: string, nickname: string) => Promise<void>;
  actions: GameActions;
  livePositionsRef?: React.RefObject<Map<string, LiveRemotePosition>>;
}

export function LobbyView({
  mode,
  room,
  error,
  busy,
  onCreateRoom,
  onJoinRoom,
  actions,
  livePositionsRef,
}: LobbyViewProps) {
  const [nickname, setNickname] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const nicknameInputRef = useRef<HTMLInputElement | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [showJoinInput, setShowJoinInput] = useState(false);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());
  const [localPreferredDish, setLocalPreferredDish] = useState<DishKind>(
    SLAB_DISH_CATALOG[0].kind
  );
  const [selfLookIdx, setSelfLookIdx] = useState<number>(0);
  const [showBriefing, setShowBriefing] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const hasRoom = Boolean(room);

  useEffect(() => {
    setMuted(pitAudio.isMuted());
    const saved = getSavedSelfAppearanceIndex();
    if (saved !== null) setSelfLookIdx(saved);
  }, []);

  useEffect(() => {
    if (!hasRoom) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [hasRoom]);

  useFocusTrap(dialogRef, showBriefing);

  // Return focus to whatever opened the codex once it closes
  useEffect(() => {
    if (!showBriefing) return;
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
    return () => opener?.focus();
  }, [showBriefing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
      if (e.key === "Escape" && showBriefing) {
        setShowBriefing(false);
        return;
      }
      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "?" || e.key.toLowerCase() === "h") {
        e.preventDefault();
        pitAudio.playClick();
        setShowBriefing((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showBriefing]);

  const handleCycleLook = (delta: 1 | -1) => {
    pitAudio.playClick();
    setSelfLookIdx((prev) => {
      const next =
        (prev + delta + INMATE_ARCHETYPES.length) % INMATE_ARCHETYPES.length;
      setSavedSelfAppearanceIndex(next);
      return next;
    });
  };

  const handleToggleMute = () => {
    const next = pitAudio.toggleMute();
    setMuted(next);
    if (!next) pitAudio.playClick();
  };

  const cleanNickname = nickname
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, "")
    .slice(0, 14)
    .trim();
  const hasNickname = cleanNickname.length > 0;
  const cleanCode = joinCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ROOM_CODE_LENGTH);

  const requireNickname = (): boolean => {
    if (hasNickname) {
      setNameError(null);
      return true;
    }
    setNameError("ENTER YOUR NAME TO CONTINUE");
    nicknameInputRef.current?.focus();
    return false;
  };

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
    if (!requireNickname()) return;
    pitAudio.playSlabClank();
    await onCreateRoom(cleanNickname, true);
  };

  const handleHostMultiplayer = async () => {
    if (!requireNickname()) return;
    pitAudio.playClick();
    await onCreateRoom(cleanNickname, false);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireNickname()) return;
    if (cleanCode.length < ROOM_CODE_LENGTH) return;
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

  const activeDishKind: DishKind = room?.self.preferredDish ?? localPreferredDish;
  const selectedDishDef: DishDef =
    SLAB_DISH_CATALOG.find((d) => d.kind === activeDishKind) ?? SLAB_DISH_CATALOG[0];

  const handleSelectDish = async (kind: DishKind) => {
    pitAudio.playClick();
    setLocalPreferredDish(kind);
    await actions.setPreferredDish?.(kind);
  };

  const handleCycleDish = async (dir: -1 | 1) => {
    const idx = SLAB_DISH_CATALOG.findIndex((d) => d.kind === activeDishKind);
    const nextIdx = (idx + dir + SLAB_DISH_CATALOG.length) % SLAB_DISH_CATALOG.length;
    await handleSelectDish(SLAB_DISH_CATALOG[nextIdx].kind);
  };

  const formatDishPerk = (_dish: DishDef): string => {
    return `+${GAME_CONFIG.OWN_PLATE_HUNGER_GAIN} HGR · +${GAME_CONFIG.OWN_PLATE_ENERGY_GAIN} ENR · +${GAME_CONFIG.OWN_PLATE_HP_GAIN} HP · +${GAME_CONFIG.OWN_PLATE_TRUST_GAIN} TRST`;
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

  const displayError = nameError ?? error;

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-pit-void text-pit-bone">
      {/* Full-Viewport Live 2D Concrete Cell World (Title Backdrop or Walkable Holding Cell) */}
      <ConcreteCellCanvas
        mode={room ? "LOBBY" : "TITLE"}
        room={room}
        actions={actions}
        now={now}
        projectedLobbyBots={projectedBots}
        livePositionsRef={livePositionsRef}
        className="absolute inset-0 w-full h-full"
      />

      {/* Minimal Top-Right Icon-Only Audio Toggle */}
      <button
        type="button"
        onClick={handleToggleMute}
        aria-label={muted ? "Unmute audio" : "Mute audio"}
        className="fixed top-4 right-4 z-30 w-9 h-9 border border-pit-bone/30 bg-pit-void/90 hover:border-pit-signal flex items-center justify-center transition-colors"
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
            className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#080a09]/90 via-[#080a09]/50 to-transparent"
          />

          <div className="pointer-events-auto relative z-10 max-w-md space-y-6">
            <div className="space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.26em] text-pit-signal/90">
                {GAME_SUBTITLE}
              </div>
              <h1
                className="font-display text-6xl sm:text-7xl lg:text-8xl uppercase tracking-wide text-pit-bone leading-[0.9] select-none"
                style={{ textShadow: "0 4px 20px rgba(0,0,0,0.9)" }}
              >
                {GAME_TITLE}
              </h1>
            </div>

            {displayError && (
              <div
                role="alert"
                className="border-l-2 border-pit-blood bg-pit-void/85 px-3 py-1.5 text-xs font-mono text-pit-bone"
              >
                {displayError}
              </div>
            )}

            {/* Minimal Stencil Callsign Line */}
            <div
              className={`flex items-center gap-3 border-b pb-1.5 w-64 transition-colors ${
                nameError
                  ? "border-pit-blood"
                  : "border-pit-bone/35 focus-within:border-pit-signal"
              }`}
            >
              <label
                htmlFor="inmate-callsign"
                className="text-[11px] font-mono uppercase tracking-[0.2em] text-pit-stencil shrink-0"
              >
                NAME
              </label>
              <input
                ref={nicknameInputRef}
                id="inmate-callsign"
                type="text"
                value={nickname}
                placeholder="ENTER NAME"
                required
                aria-invalid={Boolean(nameError)}
                onChange={(e) => {
                  setNickname(e.target.value.toUpperCase());
                  if (nameError) setNameError(null);
                }}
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
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setShowJoinInput(false);
                  }}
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
                    maxLength={ROOM_CODE_LENGTH}
                    placeholder="CODE"
                    aria-label="6-character room code"
                    className="w-36 bg-pit-void/85 border-b-2 border-pit-signal px-2 py-1 font-mono text-xl text-center tracking-[0.22em] uppercase tabular-nums text-pit-bone focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || cleanCode.length < ROOM_CODE_LENGTH}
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
              <button
                type="button"
                onClick={() => {
                  pitAudio.playClick();
                  setShowBriefing(true);
                }}
                className="group mt-2 pt-2.5 border-t border-pit-bone/15 w-52 font-display text-xl sm:text-2xl uppercase tracking-wider text-pit-bone/75 hover:text-pit-amber flex items-center gap-2 transition-colors"
              >
                <span className="text-pit-stencil group-hover:text-pit-amber transition-transform group-hover:translate-x-1">
                  ▸
                </span>
                <span>HOW TO PLAY</span>
              </button>
            </nav>

            <div className="pt-2 flex items-center gap-2.5 text-[10px] font-mono uppercase tracking-[0.2em] text-pit-bone/80">
              <span
                className={`w-2 h-2 ${
                  mode === "CONVEX" ? "bg-pit-signal" : "bg-pit-amber"
                }`}
              />
              <span>{mode === "CONVEX" ? "ONLINE" : "OFFLINE"}</span>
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
              className="flex items-baseline gap-2 border border-pit-signal/70 bg-pit-void/90 px-2.5 py-0.5 hover:border-pit-bone transition-colors"
            >
              <span className="text-[10px] font-mono uppercase tracking-widest text-pit-bone/75">
                CODE
              </span>
              <span className="font-mono text-lg font-bold tracking-[0.2em] tabular-nums text-pit-signal leading-none">
                {room.code}
              </span>
              {copied && (
                <span className="text-[10px] font-mono uppercase text-pit-bone">
                  COPIED
                </span>
              )}
            </button>

            {/* Fixed Days Selector (5 / 7 / 10) */}
            <div className="flex items-center gap-1 font-mono text-xs bg-pit-void/85 border border-pit-border px-1.5 py-0.5">
              <span className="text-[10px] uppercase tracking-widest text-pit-bone/75 mr-1">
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

            {/* Optional Smuggler Toggle (10-12p veteran toggle or host override) */}
            <button
              type="button"
              disabled={!room.self.isHost || busy}
              onClick={() => {
                pitAudio.playClick();
                void actions.setSmugglerEnabled?.(!Boolean(room.smugglerEnabled));
              }}
              title={
                totalProjected >= GAME_CONFIG.SMUGGLER_SHORTCUT_MIN_PLAYERS
                  ? "Toggle optional SMUGGLER role & sealed Contraband Cloche"
                  : "Optional SMUGGLER & Contraband Cloche (recommended for 10p+, host toggle)"
              }
              className={`border px-2 py-0.5 text-[11px] font-mono uppercase transition-colors ${
                room.smugglerEnabled
                  ? "border-pit-amber bg-pit-void/85 text-pit-amber"
                  : "border-pit-border bg-pit-void/75 text-pit-stencil hover:text-pit-bone"
              } disabled:opacity-70`}
            >
              SMUGGLER {room.smugglerEnabled ? "ON" : "OFF"}
            </button>

            {/* Comms Mode Toggle (DISCORD / STRICT) */}
            <button
              type="button"
              disabled={!room.self.isHost || busy}
              onClick={() => {
                pitAudio.playClick();
                const next =
                  (room.commsMode ?? "OPEN_DISCORD") === "OPEN_DISCORD"
                    ? "STRICT_SHAFT"
                    : "OPEN_DISCORD";
                void actions.setCommsMode?.(next);
              }}
              title="Toggle OPEN DISCORD vs STRICT SHAFT advisory comms mode"
              className={`border px-2 py-0.5 text-[11px] font-mono uppercase transition-colors ${
                (room.commsMode ?? "OPEN_DISCORD") === "STRICT_SHAFT"
                  ? "border-pit-blood bg-pit-blood text-pit-bone"
                  : "border-pit-border bg-pit-void/75 text-pit-stencil"
              } disabled:opacity-70`}
            >
              {(room.commsMode ?? "OPEN_DISCORD") === "STRICT_SHAFT"
                ? "STRICT"
                : "DISCORD"}
            </button>

            <button
              type="button"
              onClick={() => {
                pitAudio.playClick();
                setShowBriefing(true);
              }}
              className="border border-pit-bone/35 bg-pit-void/90 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-wider text-pit-bone hover:border-pit-signal hover:text-pit-signal transition-colors"
            >
              HOW TO PLAY
            </button>

            <button
              type="button"
              onClick={() => {
                pitAudio.playClick();
                actions.leaveRoom();
              }}
              className="border border-pit-border bg-pit-void/90 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-wider text-pit-bone/85 hover:border-pit-blood hover:text-pit-blood transition-colors"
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

          {/* Minimal Bottom Weapon Belt, Favorite Dish & Start Trigger */}
          <div className="pointer-events-auto w-full flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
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
                <div className="text-[11px] font-mono text-pit-bone/90 bg-pit-void/80 px-2 py-0.5 inline-flex items-center gap-1.5">
                  <strong className="text-pit-signal uppercase">
                    {selectedItemDef.label}
                  </strong>
                  <span className="text-pit-border">·</span>
                  <span className="text-pit-bone/75">{selectedItemDef.chargeText}</span>
                </div>
              </div>

              {/* Compact Favorite Dish Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center border border-pit-border bg-pit-void/90 h-12 sm:h-14">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCycleDish(-1)}
                    aria-label="Previous favorite dish"
                    className="h-full px-2 border-r border-pit-border text-pit-stencil hover:text-pit-bone hover:bg-pit-slab transition-colors font-mono text-sm"
                  >
                    ◂
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCycleDish(1)}
                    title="Cycle preferred dish placed on The Slab"
                    className="h-full px-3 flex flex-col items-start justify-center min-w-[144px] sm:min-w-[158px] text-left hover:bg-pit-slab/60 transition-colors"
                  >
                    <span className="text-[9px] font-mono uppercase tracking-[0.15em] text-pit-signal leading-none">
                      ★ PERSONAL PLATE
                    </span>
                    <span className="font-display text-sm sm:text-base uppercase tracking-wide text-pit-bone leading-tight mt-0.5">
                      {selectedDishDef.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCycleDish(1)}
                    aria-label="Next favorite dish"
                    className="h-full px-2 border-l border-pit-border text-pit-stencil hover:text-pit-bone hover:bg-pit-slab transition-colors font-mono text-sm"
                  >
                    ▸
                  </button>
                </div>
                <div className="text-[11px] font-mono text-pit-bone/90 bg-pit-void/65 px-2 py-0.5 inline-block tabular-nums">
                  <span className="text-pit-amber font-bold">
                    {formatDishPerk(selectedDishDef)}
                  </span>
                </div>
              </div>

              {/* Compact Inmate Look / Style Cycler */}
              <div className="space-y-1.5">
                <div className="flex items-center border border-pit-border bg-pit-void/90 h-12 sm:h-14">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCycleLook(-1)}
                    aria-label="Previous inmate style"
                    className="h-full px-2 border-r border-pit-border text-pit-stencil hover:text-pit-bone hover:bg-pit-slab transition-colors font-mono text-sm"
                  >
                    ◂
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCycleLook(1)}
                    title="Cycle character appearance (ethnicity, age, hair, outfit)"
                    className="h-full px-2.5 flex flex-col items-start justify-center min-w-[130px] text-left hover:bg-pit-slab/60 transition-colors"
                  >
                    <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-pit-stencil leading-none">
                      INMATE LOOK ({selfLookIdx + 1}/{INMATE_ARCHETYPES.length})
                    </span>
                    <span className="flex items-center gap-1.5 mt-1">
                      <span
                        className="inline-block w-3 h-3 border border-pit-border shrink-0"
                        style={{
                          backgroundColor: INMATE_ARCHETYPES[selfLookIdx].skinColor,
                        }}
                      />
                      <span
                        className="inline-block w-3 h-3 border border-pit-border shrink-0"
                        style={{
                          backgroundColor: INMATE_ARCHETYPES[selfLookIdx].hairColor,
                        }}
                      />
                      <span className="font-display text-xs sm:text-sm uppercase tracking-wide text-pit-bone leading-none">
                        {INMATE_ARCHETYPES[selfLookIdx].age} ·{" "}
                        {INMATE_ARCHETYPES[selfLookIdx].hairStyle}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCycleLook(1)}
                    aria-label="Next inmate style"
                    className="h-full px-2 border-l border-pit-border text-pit-stencil hover:text-pit-bone hover:bg-pit-slab transition-colors font-mono text-sm"
                  >
                    ▸
                  </button>
                </div>
                <div className="text-[10px] font-mono text-pit-stencil bg-pit-void/65 px-2 py-0.5 inline-block uppercase">
                  {INMATE_ARCHETYPES[selfLookIdx].label}
                </div>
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
      {showBriefing && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`How to play ${GAME_TITLE}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowBriefing(false);
          }}
          className="fixed inset-0 z-50 bg-[#070806]/90 flex items-center justify-center p-3 sm:p-6"
        >
          <PitBriefingPanel onClose={() => setShowBriefing(false)} />
        </div>
      )}
    </div>
  );
}
