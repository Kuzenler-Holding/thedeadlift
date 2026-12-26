"use client";

import React from "react";
import { useGameSession } from "@/lib/useGameSession";
import { LobbyView } from "@/components/lobby/LobbyView";
import { TacticalCockpit } from "@/components/hud/TacticalCockpit";

export default function HomePage() {
  const { mode, room, error, busy, createRoom, joinRoom, actions } =
    useGameSession();

  if (!room || room.phase === "LOBBY") {
    return (
      <LobbyView
        mode={mode}
        room={room}
        error={error}
        busy={busy}
        onCreateRoom={createRoom}
        onJoinRoom={joinRoom}
        actions={actions}
      />
    );
  }

  return (
    <TacticalCockpit
      room={room}
      actions={actions}
      busy={busy}
      error={error}
    />
  );
}
