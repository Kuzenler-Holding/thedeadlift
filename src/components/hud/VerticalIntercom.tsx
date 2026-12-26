"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatFloorCode } from "@/config/game";
import type {
  ClientRoomState,
  GameActions,
  IntercomChannel,
} from "@/types/game";
import { IntercomIcon, SkullIcon } from "@/components/icons/PrisonIcons";
import { pitAudio } from "@/lib/audio";

export interface VerticalIntercomProps {
  room: ClientRoomState;
  actions: GameActions;
  busy: boolean;
}

const PRESET_CALLOUTS: Record<IntercomChannel, readonly string[]> = {
  ABOVE: [
    "LEAVE A RATION FOR US.",
    "WHO TRIPPED THE WEIGHT ALARM?",
    "DON'T CLEAN THE SLAB OUT.",
  ],
  CELL: [
    "SPLIT IT FAIR — NO HOARDING.",
    "HANDS OFF THE CONTRABAND TRAY.",
    "WATCH THE CENTRAL HOLE.",
  ],
  BELOW: [
    "SLAB WAS ALREADY STRIPPED.",
    "SAVED ONE RATION FOR YOU.",
    "TRAY IS STILL SEALED.",
  ],
  DEAD: [
    "BRUTAL DROP.",
    "TOP FLOORS ARE BLEEDING THEM DRY.",
    "SMUGGLER IS PLAYING IT COLD.",
  ],
};

function formatClock(timestamp: number): string {
  const date = new Date(timestamp);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function VerticalIntercom({
  room,
  actions,
  busy,
}: VerticalIntercomProps) {
  const isAlive = room.self.alive;
  const canAbove = isAlive && room.self.floor > 1;
  const canBelow = isAlive && room.self.floor < room.totalFloors;

  const [channel, setChannel] = useState<IntercomChannel>(
    isAlive ? "CELL" : "DEAD"
  );
  const [draft, setDraft] = useState("");
  const [seenCounts, setSeenCounts] = useState<Record<IntercomChannel, number>>({
    ABOVE: 0,
    CELL: 0,
    BELOW: 0,
    DEAD: 0,
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Enforce strict isolation bounds when player moves floors or dies
  useEffect(() => {
    if (!isAlive) {
      setChannel("DEAD");
      return;
    }
    if (channel === "DEAD") {
      setChannel("CELL");
      return;
    }
    if (channel === "ABOVE" && !canAbove) {
      setChannel("CELL");
    } else if (channel === "BELOW" && !canBelow) {
      setChannel("CELL");
    }
  }, [isAlive, canAbove, canBelow, channel]);

  const activeMessages = useMemo(
    () => room.messages[channel] ?? [],
    [room.messages, channel]
  );

  // Update seen count for active channel and auto-scroll
  useEffect(() => {
    setSeenCounts((prev) => {
      if (prev[channel] === activeMessages.length) return prev;
      return { ...prev, [channel]: activeMessages.length };
    });
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [channel, activeMessages.length]);

  const handleSelectChannel = (next: IntercomChannel) => {
    if (next === channel) return;
    pitAudio.playClick();
    setChannel(next);
  };

  const handleTransmit = async (text: string) => {
    const clean = text.trim().slice(0, 140);
    if (!clean || busy) return;
    pitAudio.playRadioStatic();
    await actions.sendIntercom(channel, clean);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const toSend = draft;
    setDraft("");
    await handleTransmit(toSend);
  };

  const getUnread = (ch: IntercomChannel) => {
    if (ch === channel) return 0;
    const total = room.messages[ch]?.length ?? 0;
    return Math.max(0, total - (seenCounts[ch] ?? 0));
  };

  const formatShaftPair = (upper: number, lower: number) =>
    `LVL ${String(upper).padStart(2, "0")}↔${String(lower).padStart(2, "0")}`;

  const aboveShaftPair = canAbove
    ? formatShaftPair(room.self.floor - 1, room.self.floor)
    : null;
  const belowShaftPair = canBelow
    ? formatShaftPair(room.self.floor, room.self.floor + 1)
    : null;

  const channelTargetLabel =
    channel === "DEAD"
      ? "DEAD [SPECTATOR]"
      : channel === "ABOVE" && aboveShaftPair
        ? `SHAFT ${aboveShaftPair}`
        : channel === "BELOW" && belowShaftPair
          ? `SHAFT ${belowShaftPair}`
          : `CELL [${formatFloorCode(room.self.floor)} LOCAL]`;

  return (
    <aside className="h-full flex flex-col bg-pit-steel min-h-0 overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-3 py-2 border-b border-pit-border bg-pit-void flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <IntercomIcon className="w-4 h-4 text-pit-signal shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm uppercase tracking-wider text-pit-bone leading-none">
              VERTICAL INTERCOM
            </h2>
            <div className="text-[10px] font-mono text-pit-stencil mt-0.5 whitespace-nowrap">
              SHAFT RADIO // ADJACENT ONLY
            </div>
          </div>
        </div>
        <span className="border border-pit-border bg-pit-steel px-1.5 py-0.5 text-[9px] font-mono uppercase text-pit-bone shrink-0">
          {channel}
        </span>
      </div>

      {/* 3-Channel Isolated Selector OR Spectator Channel */}
      {isAlive ? (
        <div className="shrink-0 grid grid-cols-3 border-b border-pit-border bg-pit-void">
          <ChannelTabButton
            label="ABOVE"
            sublabel={aboveShaftPair ?? "SEALED"}
            active={channel === "ABOVE"}
            disabled={!canAbove}
            unread={getUnread("ABOVE")}
            onClick={() => handleSelectChannel("ABOVE")}
          />
          <ChannelTabButton
            label="CELL"
            sublabel={formatFloorCode(room.self.floor)}
            active={channel === "CELL"}
            disabled={false}
            unread={getUnread("CELL")}
            onClick={() => handleSelectChannel("CELL")}
          />
          <ChannelTabButton
            label="BELOW"
            sublabel={belowShaftPair ?? "PIT FLOOR"}
            active={channel === "BELOW"}
            disabled={!canBelow}
            unread={getUnread("BELOW")}
            onClick={() => handleSelectChannel("BELOW")}
          />
        </div>
      ) : (
        <div className="shrink-0 border-b border-pit-blood bg-pit-blood/15 px-3 py-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-mono uppercase text-pit-bone">
            <SkullIcon className="w-3.5 h-3.5 text-pit-blood" />
            <span>DEAD [SPECTATOR CHANNEL]</span>
          </div>
          <span className="text-[10px] font-mono text-pit-stencil">
            ISOLATED
          </span>
        </div>
      )}

      {/* Active Frequency Strip */}
      <div className="shrink-0 px-3 py-1 border-b border-pit-border bg-pit-slab text-[10px] font-mono uppercase text-pit-stencil flex items-center justify-between gap-2">
        <span className="tabular-nums truncate">
          LINK: <strong className="text-pit-bone">{channelTargetLabel}</strong>
        </span>
        <span className="tabular-nums shrink-0">{activeMessages.length} MSG</span>
      </div>

      {/* Scrollable Isolated Message Feed */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto pit-scroll p-2.5 space-y-2 bg-pit-void/70"
      >
        {activeMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 text-[11px] font-mono text-pit-stencil/70">
            <span className="uppercase tracking-wider">
              // SHAFT CHANNEL QUIET
            </span>
            <span className="text-[10px] mt-1">
              {channel === "CELL"
                ? "Speak directly with your cellmate."
                : channel === "DEAD"
                  ? "Dead inmates observe the pit in isolation."
                  : `Two-way shout through central hole (${channelTargetLabel}).`}
            </span>
          </div>
        ) : (
          activeMessages.map((msg) => {
            const isOwn = msg.senderName === room.self.nickname;
            return (
              <div
                key={msg.id}
                className={`border px-2.5 py-1.5 ${
                  msg.isHallucination
                    ? "border-pit-blood/50 bg-pit-steel/90 animate-pulse"
                    : isOwn
                      ? "border-pit-signal/60 bg-pit-slab"
                      : "border-pit-border bg-pit-steel"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-pit-stencil tabular-nums shrink-0">
                      [{msg.senderFloor > 0 ? formatFloorCode(msg.senderFloor) : "DEAD"}]
                    </span>
                    <span
                      className={`font-semibold uppercase truncate ${
                        isOwn ? "text-pit-signal" : "text-pit-bone"
                      }`}
                    >
                      {msg.senderName}
                    </span>
                  </div>
                  <span className="text-pit-stencil/80 tabular-nums shrink-0">
                    {formatClock(msg.createdAt)}
                  </span>
                </div>
                <p
                  className={`mt-1 text-xs font-mono leading-snug break-words ${
                    msg.isHallucination
                      ? "text-pit-bone/90 tracking-wide"
                      : "text-pit-bone"
                  }`}
                >
                  {msg.text}
                </p>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Preset Prison Scarcity Callout Chips */}
      <div className="shrink-0 border-t border-pit-border bg-pit-steel px-2 py-1.5 flex flex-wrap gap-1">
        {PRESET_CALLOUTS[channel].map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={busy}
            onClick={() => handleTransmit(preset)}
            className="border border-pit-border bg-pit-void hover:border-pit-signal hover:text-pit-signal px-1.5 py-0.5 text-[10px] font-mono uppercase text-pit-stencil transition-colors text-left"
          >
            {preset}
          </button>
        ))}
      </div>

      {/* Transmit Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-pit-border bg-pit-void p-2 flex items-center gap-1.5"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={140}
          placeholder={
            channel === "ABOVE" && aboveShaftPair
              ? `TRANSMIT ${aboveShaftPair}...`
              : channel === "BELOW" && belowShaftPair
                ? `TRANSMIT ${belowShaftPair}...`
                : `TRANSMIT TO ${channel}...`
          }
          aria-label={`Intercom message to ${channel}`}
          className="flex-1 min-w-0 bg-pit-steel border border-pit-border focus:border-pit-signal focus:outline-none px-2.5 py-1.5 text-xs font-mono text-pit-bone placeholder:text-pit-stencil/60"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="border border-pit-border bg-pit-slab hover:border-pit-signal hover:text-pit-signal disabled:opacity-40 px-3 py-1.5 font-display text-sm uppercase tracking-wider text-pit-bone transition-colors shrink-0"
        >
          SEND
        </button>
      </form>
    </aside>
  );
}

function ChannelTabButton({
  label,
  sublabel,
  active,
  disabled,
  unread,
  onClick,
}: {
  label: string;
  sublabel: string;
  active: boolean;
  disabled: boolean;
  unread: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`relative px-1.5 py-2 border-r last:border-r-0 border-pit-border text-center transition-colors ${
        active
          ? "bg-pit-slab text-pit-signal border-b-2 border-b-pit-signal"
          : disabled
            ? "bg-pit-void text-pit-stencil/35 cursor-not-allowed"
            : "bg-pit-void text-pit-stencil hover:text-pit-bone hover:bg-pit-steel"
      }`}
    >
      <div className="font-display text-xs uppercase tracking-wider leading-none">
        {label}
      </div>
      <div className="text-[9px] font-mono tabular-nums mt-0.5">{sublabel}</div>
      {unread > 0 && !disabled && (
        <span className="absolute top-1 right-1 bg-pit-blood text-pit-bone text-[9px] font-mono font-bold px-1 leading-tight tabular-nums">
          {unread}
        </span>
      )}
    </button>
  );
}
