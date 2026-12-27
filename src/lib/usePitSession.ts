"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isConvexConfigured } from "@/components/ConvexClientProvider";
import { generateRoomCode } from "@/config/game";
import { RuleError, advance, applyAction, createGame, nextWake } from "@/game/engine";
import { viewFor } from "@/game/view";
import type { Action, GameState, PitSession, PitView } from "@/game/types";
import { observeServerNow } from "@/lib/serverClock";
import { NO_VOICE } from "@/lib/voice";
import { useOnlinePit, type Core } from "@/lib/useOnlinePit";
import type { LiveRemotePosition } from "@/types/game";

const LOCAL_SESSION = "local-session";

const errorText = (err: unknown) => (err instanceof RuleError ? err.message : "THE PIT DID NOT ANSWER. TRY AGAIN");

/** Solo match: the engine runs right here, no server involved. */
function useLocalPit(setError: (e: string | null) => void): Core {
  const stateRef = useRef<GameState | null>(null);
  const [view, setView] = useState<PitView | null>(null);
  const livePositionsRef = useRef<Map<string, LiveRemotePosition>>(new Map());

  const publish = useCallback(() => {
    const s = stateRef.current;
    if (!s) return setView(null);
    const now = Date.now();
    observeServerNow(now);
    // The engine mutates in place; React and the canvas need a snapshot
    setView(structuredClone(viewFor(s, "p1", now, "LOCAL")));
  }, []);

  // Local builds only: lets a test rig hand itself any job, twist or day (see tools/playtest)
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_PIT_DEBUG !== "1") return;
    Object.assign(window, { __pit: { state: () => stateRef.current, publish } });
  }, [publish]);

  const active = view !== null;
  useEffect(() => {
    if (!active) return;
    let timer = 0;
    const loop = () => {
      const s = stateRef.current;
      if (!s) return;
      if (advance(s, Date.now())) publish();
      const wait = nextWake(s) - Date.now();
      timer = window.setTimeout(loop, Math.max(16, Math.min(wait, 120)));
    };
    loop();
    return () => window.clearTimeout(timer);
  }, [active, publish]);

  const act = useCallback(
    (action: Action) => {
      const s = stateRef.current;
      if (!s) return;
      try {
        const now = Date.now();
        advance(s, now);
        applyAction(s, "p1", action, now);
      } catch (err) {
        setError(errorText(err));
      }
      publish();
    },
    [publish, setError]
  );

  return {
    active,
    view,
    busy: false,
    offline: false,
    rejoin: null,
    create: async (name, look) => {
      try {
        const now = Date.now();
        stateRef.current = createGame({
          code: generateRoomCode(), name, look, session: LOCAL_SESSION, fillBots: true, now,
          seed: Math.floor(Math.random() * 2 ** 31),
        });
        publish();
      } catch (err) {
        setError(errorText(err));
      }
    },
    join: async () => setError("ONLINE PLAY IS NOT CONNECTED"),
    act,
    move: useCallback((x: number, y: number) => {
      const s = stateRef.current;
      // Straight into the engine, no re-render: only bots care where you stand
      if (s) applyMove(s, x, y);
    }, []),
    leave: () => {
      stateRef.current = null;
      setView(null);
    },
    voice: NO_VOICE,
    livePositionsRef,
  };
}

function applyMove(s: GameState, x: number, y: number): void {
  try {
    applyAction(s, "p1", { type: "MOVE", x, y }, Date.now());
  } catch {
    // Dead players keep a camera, not a body
  }
}

const ONLINE = isConvexConfigured();

export function usePitSession(): PitSession {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 3500);
    return () => window.clearTimeout(id);
  }, [error]);

  const local = useLocalPit(setError);
  // Build-time constant, so hook order never changes
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const online = ONLINE ? useOnlinePit(setError) : null;

  const core = local.active || !online ? local : online;
  return useMemo(
    () => ({
      mode: core === local ? ("LOCAL" as const) : ("CONVEX" as const),
      view: core.view,
      busy: core.busy,
      offline: core.offline,
      // Offered on the title screen, where nothing is being played yet
      rejoin: local.active ? null : (online?.rejoin ?? null),
      error,
      // Solo always runs in the browser: no lag, no server cost
      create: (name, look, { solo }) => (solo || !online ? local : online).create(name, look, { solo }),
      join: (code, name, look) => (online ?? local).join(code, name, look),
      act: core.act,
      move: core.move,
      leave: core.leave,
      voice: core.voice,
      livePositionsRef: core.livePositionsRef,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [core.view, core.busy, core.offline, core.voice, online?.rejoin, core.act, core.move, error, ONLINE]
  );
}
