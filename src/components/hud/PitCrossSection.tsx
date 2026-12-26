"use client";

import React from "react";
import { motion } from "framer-motion";
import { GAME_CONFIG, formatFloorCode } from "@/config/game";
import type { ClientPlayerView, ClientRoomState } from "@/types/game";
import {
  ContrabandTrayIcon,
  RationPlateIcon,
  SkullIcon,
} from "@/components/icons/PrisonIcons";

export interface PitCrossSectionProps {
  room: ClientRoomState;
  now: number;
}

export function PitCrossSection({ room, now }: PitCrossSectionProps) {
  const deadCount = room.totalCount - room.aliveCount;
  const slabActive =
    room.phase === "DROP" || room.phase === "LOCKDOWN" || room.phase === "PURGE";

  return (
    <aside className="h-full flex flex-col bg-pit-steel min-h-0 overflow-hidden">
      {/* Column Header */}
      <div className="shrink-0 px-3 py-2 border-b border-pit-border flex items-center justify-between gap-2 bg-pit-void">
        <div>
          <h2 className="font-display text-sm uppercase tracking-wider text-pit-bone leading-none">
            PIT CROSS-SECTION
          </h2>
          <div className="text-[10px] font-mono text-pit-stencil mt-0.5 tabular-nums">
            {room.totalFloors} LEVELS // 2 INMATES PER CELL
          </div>
        </div>
        <span className="border border-pit-border bg-pit-steel px-1.5 py-0.5 text-[10px] font-mono uppercase tabular-nums text-pit-signal">
          SLAB: {formatFloorCode(room.slab.currentFloor)}
        </span>
      </div>

      {/* Slab Ration & Contraband Status Strip */}
      <div className="shrink-0 px-3 py-1.5 border-b border-pit-border bg-pit-slab flex items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-1.5 tabular-nums">
          <RationPlateIcon className="w-3.5 h-3.5 text-pit-signal shrink-0" />
          <span className="text-pit-stencil">RATIONS</span>
          <span
            className={`font-bold ${
              room.slab.rationsRemaining > 0
                ? "text-pit-bone"
                : "text-pit-blood"
            }`}
          >
            {room.slab.rationsRemaining}/{room.slab.rationsTotal}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ContrabandTrayIcon
            className={`w-3.5 h-3.5 ${
              room.slab.contrabandIntact ? "text-pit-amber" : "text-pit-blood"
            }`}
          />
          <span
            className={`text-[10px] uppercase font-semibold ${
              room.slab.contrabandIntact ? "text-pit-amber" : "text-pit-blood"
            }`}
          >
            {room.slab.contrabandIntact
              ? "TRAY INTACT"
              : `BREACHED ${
                  room.slab.contrabandBreachedFloor
                    ? formatFloorCode(room.slab.contrabandBreachedFloor)
                    : ""
                }`}
          </span>
        </div>
      </div>

      {/* Vertical Concrete Shaft Elevation */}
      <div className="flex-1 min-h-0 overflow-y-auto pit-scroll p-2 space-y-1.5">
        {room.floors.map((floor) => {
          const isPlayerFloor =
            room.self.alive && room.self.floor === floor.floor;
          const isSlabHere = slabActive && room.slab.currentFloor === floor.floor;
          const alarmRecent =
            room.slab.weightAlarmFloor === floor.floor &&
            room.slab.weightAlarmAt !== null &&
            now - room.slab.weightAlarmAt < 7500;
          const hasAlarm = floor.hasWeightAlarm || alarmRecent;

          const slot0 = floor.inmates[0] ?? null;
          const slot1 = floor.inmates[1] ?? null;

          return (
            <div
              key={floor.floor}
              className={`border transition-colors ${
                hasAlarm
                  ? "border-pit-blood bg-pit-blood/20"
                  : isPlayerFloor
                    ? "border-pit-signal bg-pit-slab"
                    : "border-pit-border bg-pit-void"
              }`}
            >
              {/* Floor Header Rail */}
              <div className="px-2 py-1 border-b border-pit-border/80 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`font-display text-sm tracking-wide leading-none tabular-nums ${
                      hasAlarm
                        ? "text-pit-blood"
                        : isPlayerFloor
                          ? "text-pit-signal"
                          : "text-pit-bone"
                    }`}
                  >
                    {formatFloorCode(floor.floor)}
                  </span>

                  {isPlayerFloor && (
                    <span className="bg-pit-signal text-pit-void px-1 text-[9px] font-mono font-bold uppercase">
                      YOU
                    </span>
                  )}

                  {floor.isSoloCell && (
                    <span className="border border-pit-amber text-pit-amber px-1 text-[9px] font-mono uppercase">
                      SOLO CELL
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {floor.isCctvWatched && (
                    <span className="border border-pit-blood bg-pit-blood/20 text-pit-blood px-1 text-[9px] font-mono font-bold uppercase animate-pulse">
                      REC
                    </span>
                  )}
                  {hasAlarm && (
                    <span className="bg-pit-blood text-pit-bone px-1 text-[9px] font-mono font-bold uppercase animate-pulse">
                      ALARM
                    </span>
                  )}
                </div>
              </div>

              {/* 2-Inmate Concrete Cell Bays */}
              <div className="p-1.5 grid grid-cols-2 gap-1">
                <InmateCellSlot inmate={slot0} isSoloEmpty={false} />
                <InmateCellSlot
                  inmate={slot1}
                  isSoloEmpty={floor.isSoloCell && !slot1}
                />
              </div>

              {/* Central Floor Hole / Descending Ration Platform (The Slab) */}
              <div className="px-1.5 pb-1.5">
                {isSlabHere ? (
                  <motion.div
                    layoutId="pit-slab-platform"
                    transition={{
                      type: "spring",
                      stiffness: 520,
                      damping: 38,
                      mass: 0.85,
                    }}
                    className={`border px-2 py-1 flex items-center justify-between gap-1.5 ${
                      room.phase === "DROP"
                        ? "border-pit-signal bg-pit-signal/20 text-pit-bone"
                        : "border-pit-amber bg-pit-amber/15 text-pit-bone"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 shrink-0 ${
                          room.phase === "DROP"
                            ? "bg-pit-signal"
                            : "bg-pit-amber"
                        }`}
                      />
                      <span className="font-display text-[11px] uppercase tracking-wider truncate">
                        {room.phase === "DROP"
                          ? "THE SLAB // LOCKED"
                          : "THE SLAB // BOTTOM"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono tabular-nums">
                      <span className="flex items-center gap-1">
                        <RationPlateIcon className="w-3 h-3 text-pit-signal" />
                        <span>{room.slab.rationsRemaining}</span>
                      </span>
                      {room.slab.contrabandIntact && (
                        <ContrabandTrayIcon className="w-3 h-3 text-pit-amber" />
                      )}
                    </div>
                  </motion.div>
                ) : (
                  <div className="border border-dashed border-pit-border/70 bg-pit-steel/40 px-2 py-0.5 flex items-center justify-between text-[9px] font-mono uppercase text-pit-stencil/60">
                    <span>CENTRAL SHAFT</span>
                    <span>OPEN</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Roster Telemetry */}
      <div className="shrink-0 border-t border-pit-border bg-pit-void px-3 py-1.5 flex items-center justify-between text-[10px] font-mono uppercase tabular-nums text-pit-stencil">
        <span>
          ALIVE:{" "}
          <strong className="text-pit-bone">
            {room.aliveCount}/{room.totalCount}
          </strong>
        </span>
        <span className="flex items-center gap-1">
          <SkullIcon className="w-3 h-3 text-pit-blood" />
          <span>DEAD: {deadCount}</span>
        </span>
      </div>
    </aside>
  );
}

function InmateCellSlot({
  inmate,
  isSoloEmpty,
}: {
  inmate: ClientPlayerView | null;
  isSoloEmpty: boolean;
}) {
  if (!inmate) {
    return (
      <div className="border border-dashed border-pit-border/60 bg-pit-steel/30 px-1.5 py-1 flex items-center justify-center min-h-[34px]">
        <span className="text-[9px] font-mono uppercase text-pit-stencil/50">
          {isSoloEmpty ? "EMPTY BUNK" : "VACANT"}
        </span>
      </div>
    );
  }

  const hpPct = Math.max(
    0,
    Math.min(100, (inmate.hp / GAME_CONFIG.MAX_HP) * 100)
  );
  const lowHp = inmate.alive && inmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD;

  return (
    <div
      className={`border px-1.5 py-1 min-h-[34px] flex flex-col justify-between ${
        !inmate.alive
          ? "border-pit-border/60 bg-pit-void/60 opacity-65"
          : inmate.isSelf
            ? "border-pit-signal/70 bg-pit-void"
            : "border-pit-border bg-pit-steel/80"
      }`}
    >
      <div className="flex items-center justify-between gap-1 min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          {!inmate.alive ? (
            <SkullIcon className="w-3 h-3 text-pit-blood shrink-0" />
          ) : (
            <span
              className={`w-1.5 h-1.5 shrink-0 ${
                lowHp
                  ? "bg-pit-blood"
                  : inmate.isSelf
                    ? "bg-pit-signal"
                    : "bg-pit-bone"
              }`}
            />
          )}
          <span
            className={`text-[10px] font-mono uppercase truncate ${
              !inmate.alive
                ? "line-through text-pit-stencil"
                : inmate.isSelf
                  ? "text-pit-signal font-bold"
                  : "text-pit-bone"
            }`}
          >
            {inmate.nickname}
          </span>
        </div>

        <span
          className={`text-[9px] font-mono tabular-nums shrink-0 ${
            !inmate.alive
              ? "text-pit-blood"
              : lowHp
                ? "text-pit-blood font-bold"
                : "text-pit-stencil"
          }`}
        >
          {inmate.alive ? `${inmate.hp}` : "DEAD"}
        </span>
      </div>

      {inmate.alive && (
        <div className="w-full h-1 bg-pit-void border border-pit-border/60 mt-1 overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              lowHp
                ? "bg-pit-blood"
                : inmate.hp > GAME_CONFIG.MAX_HP
                  ? "bg-pit-signal"
                  : "bg-pit-bone"
            }`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
      )}
    </div>
  );
}
