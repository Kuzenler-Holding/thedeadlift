"use client";

import { useMutation, useQuery } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isConvexConfigured } from "@/components/ConvexClientProvider";
import { generateRoomCode } from "@/config/game";
import { RuleError, advance, applyAction, createGame, nextWake } from "@/game/engine";
import { viewFor } from "@/game/view";
import { ROOM } from "@/game/rules";
import type { Action, GameState, PitSession, PitView } from "@/game/types";
import { applyConvexPositions, type FloorPositionRow } from "@/lib/livePositions";
import { fastForward } from "@/game/solo";
import { forgetServerNow, observeServerNow } from "@/lib/serverClock";
import { NO_VOICE } from "@/lib/voice";
import { useMovementSync } from "@/lib/useMovementSync";
import type { LiveRemotePosition, PlayerFacing } from "@/types/game";

const SESSION_KEY = "deadlift_session";
const PIT_KEY = "deadlift_pit";
const LOCAL_SESSION = "local-session";

type Ok = null;
const createRef = makeFunctionReference<
  "mutation", { name: string; session: string; look: number; fillBots: boolean }, { pitId: string }
>("pit:create");
const joinRef = makeFunctionReference<
  "mutation", { code: string; name: string; session: string; look: number }, { pitId: string }
>("pit:join");
const actRef = makeFunctionReference<
  "mutation",
  { pitId: string; session: string; action: Action; at?: { x: number; y: number } },
  Ok
>("pit:act");
const leaveRef = makeFunctionReference<"mutation", { pitId: string; session: string }, Ok>("pit:leave");
const viewRef = makeFunctionReference<"query", { pitId: string; session: string }, PitView | null>("pit:view");
const moveRef = makeFunctionReference<
  "mutation",
  { pitId: string; session: string; x: number; y: number; vx: number; vy: number; facing: PlayerFacing; floor: number },
  { serverNow: number } | null
>("pit:move");
const positionsRef = makeFunctionReference<
  "query", { pitId: string; session: string; floor: number }, FloorPositionRow[]
>("pit:positions");

function errorText(err: unknown): string {
  if (err instanceof RuleError) return err.message;
  if (err instanceof ConvexError && typeof err.data === "string") return err.data;
  const raw = err instanceof Error ? err.message : "";
  if (/Could not find public function/i.test(raw)) return "ONLINE ROOMS ARE BEING UPDATED. TRY AGAIN SOON";
  return "THE PIT DID NOT ANSWER. TRY AGAIN";
}

/** The movement-sync channel a view belongs to. */
export function syncFloor(view: PitView | null): number {
  if (!view || view.phase === "LOBBY" || view.phase === "ENDED") return ROOM.LOBBY_FLOOR;
  return view.phase === "LIFT" || view.phase === "RECKONING" ? ROOM.LIFT_FLOOR : view.me.floor;
}

type Core = Omit<PitSession, "mode" | "error" | "offline" | "rejoin"> & { active: boolean };

/** Solo match: the engine runs right here, no server involved. */
function useLocalPit(setError: (e: string | null) => void): Core {
  const stateRef = useRef<GameState | null>(null);
  // How far this match has been wound forward
  const ahead = useRef(0);
  const [view, setView] = useState<PitView | null>(null);
  const livePositionsRef = useRef<Map<string, LiveRemotePosition>>(new Map());

  const publish = useCallback(() => {
    const s = stateRef.current;
    if (!s) return setView(null);
    const now = Date.now() + ahead.current;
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
      if (advance(s, Date.now() + ahead.current)) publish();
      const wait = nextWake(s) - (Date.now() + ahead.current);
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
        const now = Date.now() + ahead.current;
        advance(s, now);
        if (action.type === "READY" && s.phase === "FEED") ahead.current += fastForward(s, "p1", now) - now;
        else applyAction(s, "p1", action, now);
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
    create: async (name, look) => {
      try {
        ahead.current = 0;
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
      if (s) applyMove(s, x, y, Date.now() + ahead.current);
    }, []),
    leave: () => {
      stateRef.current = null;
      ahead.current = 0;
      forgetServerNow();
      setView(null);
    },
    voice: NO_VOICE,
    livePositionsRef,
  };
}

function applyMove(s: GameState, x: number, y: number, now: number): void {
  try {
    applyAction(s, "p1", { type: "MOVE", x, y }, now);
  } catch {
    // Dead players keep a camera, not a body
  }
}

function useOnlinePit(setError: (e: string | null) => void): Core {
  const [session, setSession] = useState("");
  const [pitId, setPitId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const spotRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let s = window.sessionStorage.getItem(SESSION_KEY);
    if (!s) {
      s = crypto.randomUUID();
      window.sessionStorage.setItem(SESSION_KEY, s);
    }
    setSession(s);
    setPitId(window.sessionStorage.getItem(PIT_KEY));
  }, []);

  const remember = useCallback((id: string | null) => {
    setPitId(id);
    if (id) window.sessionStorage.setItem(PIT_KEY, id);
    else window.sessionStorage.removeItem(PIT_KEY);
  }, []);

  const raw = useQuery(viewRef, pitId && session ? { pitId, session } : "skip");
  useEffect(() => {
    if (raw) observeServerNow(raw.serverNow);
    else if (raw === null) remember(null);
  }, [raw, remember]);
  const view = (pitId && raw) || null;

  const createMut = useMutation(createRef);
  const joinMut = useMutation(joinRef);
  const actMut = useMutation(actRef);
  const leaveMut = useMutation(leaveRef);
  const moveMut = useMutation(moveRef);

  const floor = syncFloor(view);
  const floorRef = useRef(floor);
  floorRef.current = floor;
  const { livePositionsRef, sendMove } = useMovementSync({
    enabled: Boolean(view && view.me.alive),
    roomId: pitId,
    playerId: view?.me.id ?? null,
    floor,
    onConvexFallbackMove: useCallback(
      async (x: number, y: number, facing: PlayerFacing, vx: number, vy: number) => {
        if (!pitId) return;
        const res = await moveMut({ pitId, session, x, y, vx, vy, facing, floor: floorRef.current });
        if (res) observeServerNow(res.serverNow);
      },
      [pitId, session, moveMut]
    ),
  });

  const rows = useQuery(positionsRef, view && pitId ? { pitId, session, floor } : "skip");
  const selfId = view?.me.id ?? "";
  useEffect(() => {
    if (!rows) return;
    const receivedAt = performance.now();
    const apply = () =>
      applyConvexPositions(livePositionsRef.current, rows, selfId, floor, receivedAt, performance.now());
    apply();
    const id = window.setInterval(apply, 1000);
    return () => window.clearInterval(id);
  }, [rows, selfId, floor, livePositionsRef]);

  const enter = useCallback(
    async (go: () => Promise<{ pitId: string }>) => {
      setBusy(true);
      try {
        remember((await go()).pitId);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setBusy(false);
      }
    },
    [remember, setError]
  );

  return {
    active: view !== null,
    view,
    busy: busy || Boolean(pitId && raw === undefined),
    create: (name, look) => enter(() => createMut({ name, look, session, fillBots: false })),
    join: (code, name, look) => enter(() => joinMut({ code, name, look, session })),
    act: useCallback(
      (action: Action) => {
        if (!pitId) return;
        const at = spotRef.current ?? undefined;
        actMut({ pitId, session, action, at }).catch((err) => setError(errorText(err)));
      },
      [pitId, session, actMut, setError]
    ),
    move: useCallback(
      (x: number, y: number, facing: PlayerFacing, vx: number, vy: number) => {
        spotRef.current = { x, y };
        sendMove(x, y, facing, vx, vy);
      },
      [sendMove]
    ),
    leave: () => {
      if (pitId) leaveMut({ pitId, session }).catch(() => undefined);
      remember(null);
    },
    voice: NO_VOICE,
    livePositionsRef,
  };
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
      offline: false,
      rejoin: null,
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
    [core.view, core.busy, core.act, core.move, error, ONLINE]
  );
}
