"use client";

import React from "react";
import { useGameSession } from "@/lib/useGameSession";
import { ConvexPositionSync } from "@/components/ConvexPositionSync";
import { LobbyView } from "@/components/lobby/LobbyView";
import { TacticalCockpit } from "@/components/hud/TacticalCockpit";

export default function HomePage() {
  const {
    mode,
    room,
    error,
    busy,
    createRoom,
    joinRoom,
    actions,
    livePositionsRef,
    relayConnected,
  } = useGameSession();

  const floorToWatch = !room
    ? 0
    : room.phase === "LOBBY"
      ? 0
      : room.self.alive
        ? room.self.floor
        : (room.activeCctv?.targetFloor ??
          (room.slab.currentFloor > 0 ? room.slab.currentFloor : 1));

  const positionSyncNode = room ? (
    <ConvexPositionSync
      roomId={room.roomId}
      floor={floorToWatch}
      selfId={room.self.id}
      enabled={mode === "CONVEX" && !relayConnected}
      livePositionsRef={livePositionsRef}
    />
  ) : null;

  if (!room || room.phase === "LOBBY") {
    return (
      <>
        {positionSyncNode}
        <LobbyView
          mode={mode}
          room={room}
          error={error}
          busy={busy}
          onCreateRoom={createRoom}
          onJoinRoom={joinRoom}
          actions={actions}
          livePositionsRef={livePositionsRef}
        />
      </>
    );
  }

  return (
    <>
      {positionSyncNode}
      <TacticalCockpit
        room={room}
        actions={actions}
        busy={busy}
        error={error}
        livePositionsRef={livePositionsRef}
      />
    </>
  );
}
