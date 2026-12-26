"use client";

import { useMutation, useQuery } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isConvexConfigured } from "@/components/ConvexClientProvider";
import type { ItemId } from "@/config/game";
import {
  useLocalGameSession,
  type UseGameSessionResult,
} from "@/lib/localEngine";
import type {
  ClientRoomState,
  GameActions,
  IntercomChannel,
  ItemUseMode,
  PlayerFacing,
} from "@/types/game";

export type { UseGameSessionResult };

const SESSION_STORAGE_KEY = "deadlift_session_id";
const ROOM_STORAGE_KEY = "deadlift_room_id";

const getRoomStateRef = makeFunctionReference<
  "query",
  { roomId: string; sessionId: string },
  ClientRoomState | null
>("game:getRoomState");

const createRoomRef = makeFunctionReference<
  "mutation",
  { nickname: string; sessionId: string; fillWithBots: boolean },
  { roomId: string; code: string }
>("game:createRoom");

const joinRoomRef = makeFunctionReference<
  "mutation",
  { code: string; nickname: string; sessionId: string },
  { roomId: string; code: string }
>("game:joinRoom");

const setLoadoutRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; item: ItemId },
  null
>("game:setLoadout");

const setFillWithBotsRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; fillWithBots: boolean },
  null
>("game:setFillWithBots");

const setMaxDaysRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; maxDays: number },
  null
>("game:setMaxDays");

const updatePlayerPositionRef = makeFunctionReference<
  "mutation",
  {
    roomId: string;
    sessionId: string;
    x: number;
    y: number;
    facing: PlayerFacing;
  },
  null
>("game:updatePlayerPosition");

const startMatchRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:startMatch");

const takeRationRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; dishId?: string },
  null
>("game:takeRation");

const hoardRationRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; dishId?: string },
  null
>("game:hoardRation");

const eatPocketRationRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:eatPocketRation");

const crackContrabandTrayRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:crackContrabandTray");

const useItemRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; mode: ItemUseMode; dishId?: string },
  null
>("game:useItem");

const peekCctvRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:peekCctv");

const sendIntercomRef = makeFunctionReference<
  "mutation",
  {
    roomId: string;
    sessionId: string;
    channel: IntercomChannel;
    text: string;
  },
  null
>("game:sendIntercom");

const resetMatchRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:resetMatch");

function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function cleanConvexError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "ACTION FAILED");
  const match = raw.match(/Uncaught Error:\s*([^\n]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return raw.split("\n")[0].trim() || "ACTION FAILED";
}

function useConvexGameSession(): UseGameSessionResult {
  const [sessionId, setSessionId] = useState<string>("");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let storedSession = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!storedSession) {
      storedSession = generateSessionId();
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, storedSession);
    }
    setSessionId(storedSession);

    const storedRoom = window.sessionStorage.getItem(ROOM_STORAGE_KEY);
    if (storedRoom) {
      setRoomId(storedRoom);
    }
  }, []);

  const roomState = useQuery(
    getRoomStateRef,
    roomId && sessionId ? { roomId, sessionId } : "skip"
  );

  // If the queried room no longer exists (null after load), clear stale storage
  useEffect(() => {
    if (roomId && roomState === null) {
      setRoomId(null);
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(ROOM_STORAGE_KEY);
      }
    }
  }, [roomId, roomState]);

  const createRoomMut = useMutation(createRoomRef);
  const joinRoomMut = useMutation(joinRoomRef);
  const setLoadoutMut = useMutation(setLoadoutRef);
  const setFillWithBotsMut = useMutation(setFillWithBotsRef);
  const setMaxDaysMut = useMutation(setMaxDaysRef);
  const updatePlayerPositionMut = useMutation(updatePlayerPositionRef);
  const startMatchMut = useMutation(startMatchRef);
  const takeRationMut = useMutation(takeRationRef);
  const hoardRationMut = useMutation(hoardRationRef);
  const eatPocketRationMut = useMutation(eatPocketRationRef);
  const crackContrabandTrayMut = useMutation(crackContrabandTrayRef);
  const useItemMut = useMutation(useItemRef);
  const peekCctvMut = useMutation(peekCctvRef);
  const sendIntercomMut = useMutation(sendIntercomRef);
  const resetMatchMut = useMutation(resetMatchRef);
  const lastMoveSentAtRef = useRef<number>(0);

  const ensureSessionId = useCallback((): string => {
    if (sessionId) return sessionId;
    const fresh = generateSessionId();
    setSessionId(fresh);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, fresh);
    }
    return fresh;
  }, [sessionId]);

  const runMutation = useCallback(async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(cleanConvexError(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const createRoom = useCallback(
    async (nickname: string, fillWithBots: boolean) => {
      await runMutation(async () => {
        const sid = ensureSessionId();
        const res = await createRoomMut({
          nickname,
          sessionId: sid,
          fillWithBots,
        });
        setRoomId(res.roomId);
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(ROOM_STORAGE_KEY, res.roomId);
        }
      });
    },
    [createRoomMut, ensureSessionId, runMutation]
  );

  const joinRoom = useCallback(
    async (code: string, nickname: string) => {
      await runMutation(async () => {
        const sid = ensureSessionId();
        const res = await joinRoomMut({
          code,
          nickname,
          sessionId: sid,
        });
        setRoomId(res.roomId);
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(ROOM_STORAGE_KEY, res.roomId);
        }
      });
    },
    [ensureSessionId, joinRoomMut, runMutation]
  );

  const actions: GameActions = useMemo(
    () => ({
      setLoadout: async (item: ItemId) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setLoadoutMut({ roomId, sessionId, item });
        });
      },
      setFillWithBots: async (fill: boolean) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setFillWithBotsMut({ roomId, sessionId, fillWithBots: fill });
        });
      },
      setMaxDays: async (maxDays: number) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setMaxDaysMut({ roomId, sessionId, maxDays });
        });
      },
      startMatch: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await startMatchMut({ roomId, sessionId });
        });
      },
      moveSelf: (x: number, y: number, facing: PlayerFacing) => {
        if (!roomId || !sessionId) return;
        const now = Date.now();
        if (now - lastMoveSentAtRef.current < 200) return;
        lastMoveSentAtRef.current = now;
        void updatePlayerPositionMut({ roomId, sessionId, x, y, facing }).catch(
          () => {}
        );
      },
      takeRation: async (dishId?: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await takeRationMut({ roomId, sessionId, dishId });
        });
      },
      hoardRation: async (dishId?: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await hoardRationMut({ roomId, sessionId, dishId });
        });
      },
      eatPocketRation: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await eatPocketRationMut({ roomId, sessionId });
        });
      },
      crackContrabandTray: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await crackContrabandTrayMut({ roomId, sessionId });
        });
      },
      useItem: async (mode: ItemUseMode, dishId?: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await useItemMut({ roomId, sessionId, mode, dishId });
        });
      },
      peekCctv: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await peekCctvMut({ roomId, sessionId });
        });
      },
      sendIntercom: async (channel: IntercomChannel, text: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await sendIntercomMut({ roomId, sessionId, channel, text });
        });
      },
      resetMatch: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await resetMatchMut({ roomId, sessionId });
        });
      },
      leaveRoom: () => {
        setRoomId(null);
        setError(null);
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(ROOM_STORAGE_KEY);
        }
      },
    }),
    [
      crackContrabandTrayMut,
      eatPocketRationMut,
      hoardRationMut,
      peekCctvMut,
      resetMatchMut,
      roomId,
      runMutation,
      sendIntercomMut,
      sessionId,
      setFillWithBotsMut,
      setLoadoutMut,
      setMaxDaysMut,
      startMatchMut,
      takeRationMut,
      updatePlayerPositionMut,
      useItemMut,
    ]
  );

  return {
    mode: "CONVEX",
    room: roomState ?? null,
    error,
    busy,
    createRoom,
    joinRoom,
    actions,
  };
}

const USE_CONVEX_RUNTIME = isConvexConfigured();

export function useGameSession(): UseGameSessionResult {
  // USE_CONVEX_RUNTIME is a build-time constant derived from NEXT_PUBLIC_CONVEX_URL,
  // so hook call order is invariant for the entire lifetime of the app.
  if (USE_CONVEX_RUNTIME) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useConvexGameSession();
  }
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useLocalGameSession();
}
