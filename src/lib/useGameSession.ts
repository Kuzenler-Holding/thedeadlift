"use client";

import { useMutation, useQuery } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isConvexConfigured } from "@/components/ConvexClientProvider";
import type {
  CommsMode,
  DishKind,
  ItemId,
  LobbyPreset,
  PactKind,
  PlateId,
  QuickPingText,
} from "@/config/game";
import {
  useLocalGameSession,
  type UseGameSessionResult,
} from "@/lib/localEngine";
import type {
  BonesPick,
  LookDirection,
  RoomActivity,
  ClientCctvView,
  ClientRoomState,
  GameActions,
  IntercomChannel,
  ItemUseMode,
  ThermalChoice,
  PlayerFacing,
} from "@/types/game";
import { observeServerNow } from "@/lib/serverClock";
import { useMovementSync } from "@/lib/useMovementSync";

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

const setSmugglerEnabledRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; enabled: boolean },
  null
>("game:setSmugglerEnabled");

const setLobbyPresetRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; preset: LobbyPreset },
  null
>("game:setLobbyPreset");

const setCommsModeRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; mode: CommsMode },
  null
>("game:setCommsMode");

const setChosenPlateRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; plate: PlateId },
  null
>("game:setChosenPlate");

const setPreferredDishRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; kind: DishKind },
  null
>("game:setPreferredDish");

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
    vx?: number;
    vy?: number;
    floor?: number;
  },
  { serverNow: number } | null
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

const resolveThermalRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; choice: ThermalChoice },
  null
>("game:resolveThermal");

const scrapeTrayRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:scrapeTray");

const passRationDownRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:passRationDown");

const restAtBunkRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:restAtBunk");

const proposePactRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; targetPlayerId: string; kind: PactKind },
  null
>("game:proposePact");

const respondPactRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; pactId: string; accept: boolean },
  null
>("game:respondPact");

const frameDishesRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; dishIdA: string; dishIdB: string },
  null
>("game:frameDishes");

const issueWarrantRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:issueWarrant");

const startActivityRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string } & { kind: RoomActivity },
  null
>("downtime:startActivity");

const cancelActivityRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("downtime:cancelActivity");

const lookAtRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string } & { direction: LookDirection | null },
  null
>("downtime:lookAt");

const patchUpRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("downtime:patchUp");

const shareFoodRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("downtime:shareFood");

const offerBonesRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("downtime:offerBones");

const respondBonesRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string } & { accept: boolean },
  null
>("downtime:respondBones");

const pickBonesRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string } & { pick: BonesPick },
  null
>("downtime:pickBones");

const vouchRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string } & { targetPlayerId: string },
  null
>("downtime:vouch");

const accuseRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; targetPlayerId: string },
  null
>("game:accuse");

const shoveCellmateRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:shoveCellmate");

const brawlCellmateRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:brawlCellmate");

const toggleReadyRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string },
  null
>("game:toggleReady");

const sendQuickPingRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; ping: QuickPingText },
  null
>("game:sendQuickPing");

const spectateFloorRef = makeFunctionReference<
  "mutation",
  { roomId: string; sessionId: string; floor: number },
  { targetFloor: number }
>("game:spectateFloor");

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
  if (err instanceof ConvexError) {
    if (typeof err.data === "string" && err.data.trim()) return err.data.trim();
    if (
      err.data &&
      typeof err.data === "object" &&
      "message" in err.data &&
      typeof (err.data as { message?: unknown }).message === "string"
    ) {
      return (err.data as { message: string }).message.trim();
    }
  }
  const maybeData = (err as { data?: unknown } | null)?.data;
  if (typeof maybeData === "string" && maybeData.trim()) {
    return maybeData.trim();
  }
  const raw = err instanceof Error ? err.message : String(err ?? "ACTION FAILED");
  const convexErrMatch = raw.match(/Uncaught ConvexError:\s*(?:"([^"]+)"|([^\n]+))/i);
  if (convexErrMatch) {
    return (convexErrMatch[1] || convexErrMatch[2] || "").trim();
  }
  const match = raw.match(/Uncaught Error:\s*([^\n]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  if (/\[Request ID:[^\]]+\]\s*Server Error/i.test(raw)) {
    return "ACTION REJECTED — TRY AGAIN OR CHECK PIT STATE";
  }
  return raw.split("\n")[0].trim() || "ACTION FAILED";
}

function useConvexGameSession(): UseGameSessionResult {
  const [sessionId, setSessionId] = useState<string>("");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [spectatedFloor, setSpectatedFloor] = useState<number | null>(null);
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
      setSpectatedFloor(null);
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(ROOM_STORAGE_KEY);
      }
    }
  }, [roomId, roomState]);

  // Auto-clear transient mutation errors after 5 seconds so stale banners don't linger
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 5000);
    return () => window.clearTimeout(id);
  }, [error]);

  // Clear local dead-spectator camera when alive or lobby
  useEffect(() => {
    if (!roomState || roomState.self.alive || roomState.phase === "LOBBY") {
      setSpectatedFloor(null);
    }
  }, [roomState]);

  const createRoomMut = useMutation(createRoomRef);
  const joinRoomMut = useMutation(joinRoomRef);
  const setLoadoutMut = useMutation(setLoadoutRef);
  const setFillWithBotsMut = useMutation(setFillWithBotsRef);
  const setSmugglerEnabledMut = useMutation(setSmugglerEnabledRef);
  const setLobbyPresetMut = useMutation(setLobbyPresetRef);
  const setCommsModeMut = useMutation(setCommsModeRef);
  const setChosenPlateMut = useMutation(setChosenPlateRef);
  const setPreferredDishMut = useMutation(setPreferredDishRef);
  const setMaxDaysMut = useMutation(setMaxDaysRef);
  const updatePlayerPositionMut = useMutation(updatePlayerPositionRef);
  const startMatchMut = useMutation(startMatchRef);
  const takeRationMut = useMutation(takeRationRef);
  const hoardRationMut = useMutation(hoardRationRef);
  const resolveThermalMut = useMutation(resolveThermalRef);
  const scrapeTrayMut = useMutation(scrapeTrayRef);
  const passRationDownMut = useMutation(passRationDownRef);
  const restAtBunkMut = useMutation(restAtBunkRef);
  const proposePactMut = useMutation(proposePactRef);
  const respondPactMut = useMutation(respondPactRef);
  const frameDishesMut = useMutation(frameDishesRef);
  const issueWarrantMut = useMutation(issueWarrantRef);
  const accuseMut = useMutation(accuseRef);
  const startActivityMut = useMutation(startActivityRef);
  const cancelActivityMut = useMutation(cancelActivityRef);
  const lookAtMut = useMutation(lookAtRef);
  const patchUpMut = useMutation(patchUpRef);
  const shareFoodMut = useMutation(shareFoodRef);
  const offerBonesMut = useMutation(offerBonesRef);
  const respondBonesMut = useMutation(respondBonesRef);
  const pickBonesMut = useMutation(pickBonesRef);
  const vouchMut = useMutation(vouchRef);
  const shoveCellmateMut = useMutation(shoveCellmateRef);
  const brawlCellmateMut = useMutation(brawlCellmateRef);
  const toggleReadyMut = useMutation(toggleReadyRef);
  const sendQuickPingMut = useMutation(sendQuickPingRef);
  const spectateFloorMut = useMutation(spectateFloorRef);
  const eatPocketRationMut = useMutation(eatPocketRationRef);
  const crackContrabandTrayMut = useMutation(crackContrabandTrayRef);
  const applyItemMut = useMutation(useItemRef);
  const peekCctvMut = useMutation(peekCctvRef);
  const sendIntercomMut = useMutation(sendIntercomRef);
  const resetMatchMut = useMutation(resetMatchRef);

  const activePlayerId = roomState?.self.id ?? null;
  const activeFloor =
    roomState?.phase === "LOBBY" ? 0 : (roomState?.self.floor ?? 0);

  const handleConvexFallbackMove = useCallback(
    async (x: number, y: number, facing: PlayerFacing, vx: number, vy: number) => {
      if (!roomId || !sessionId) return;
      const res = await updatePlayerPositionMut({
        roomId,
        sessionId,
        x,
        y,
        facing,
        vx,
        vy,
        floor: activeFloor,
      });
      if (res) observeServerNow(res.serverNow);
    },
    [roomId, sessionId, activeFloor, updatePlayerPositionMut]
  );

  const { livePositionsRef, relayConnected, sendMove } = useMovementSync({
    enabled: Boolean(roomId && sessionId && roomState && roomState.phase !== "ENDED"),
    roomId,
    playerId: activePlayerId,
    floor: activeFloor,
    onConvexFallbackMove: handleConvexFallbackMove,
  });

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
        setSpectatedFloor(null);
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
        setSpectatedFloor(null);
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
      setSmugglerEnabled: async (enabled: boolean) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setSmugglerEnabledMut({ roomId, sessionId, enabled });
        });
      },
      setLobbyPreset: async (preset: LobbyPreset) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setLobbyPresetMut({ roomId, sessionId, preset });
        });
      },
      setCommsMode: async (mode: CommsMode) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setCommsModeMut({ roomId, sessionId, mode });
        });
      },
      setChosenPlate: async (plate: PlateId) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setChosenPlateMut({ roomId, sessionId, plate });
        });
      },
      setPreferredDish: async (kind: DishKind) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await setPreferredDishMut({ roomId, sessionId, kind });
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
          setSpectatedFloor(null);
          await startMatchMut({ roomId, sessionId });
        });
      },
      moveSelf: (
        x: number,
        y: number,
        facing: PlayerFacing,
        vx = 0,
        vy = 0,
        force = false
      ) => {
        if (!roomId || !sessionId) return;
        sendMove(x, y, facing, vx, vy, force);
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
      resolveThermal: async (choice: ThermalChoice) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await resolveThermalMut({ roomId, sessionId, choice });
        });
      },
      scrapeTray: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await scrapeTrayMut({ roomId, sessionId });
        });
      },
      passRationDown: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await passRationDownMut({ roomId, sessionId });
        });
      },
      restAtBunk: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await restAtBunkMut({ roomId, sessionId });
        });
      },
      proposePact: async (targetPlayerId: string, kind: PactKind) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await proposePactMut({ roomId, sessionId, targetPlayerId, kind });
        });
      },
      respondPact: async (pactId: string, accept: boolean) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await respondPactMut({ roomId, sessionId, pactId, accept });
        });
      },
      frameDishes: async (dishIdA: string, dishIdB: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await frameDishesMut({ roomId, sessionId, dishIdA, dishIdB });
        });
      },
      startActivity: async (kind: RoomActivity) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await startActivityMut({ roomId, sessionId, kind });
        });
      },
      cancelActivity: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await cancelActivityMut({ roomId, sessionId });
        });
      },
      lookAt: async (direction: LookDirection | null) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await lookAtMut({ roomId, sessionId, direction });
        });
      },
      patchUp: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await patchUpMut({ roomId, sessionId });
        });
      },
      shareFood: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await shareFoodMut({ roomId, sessionId });
        });
      },
      offerBones: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await offerBonesMut({ roomId, sessionId });
        });
      },
      respondBones: async (accept: boolean) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await respondBonesMut({ roomId, sessionId, accept });
        });
      },
      pickBones: async (pick: BonesPick) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await pickBonesMut({ roomId, sessionId, pick });
        });
      },
      vouch: async (targetPlayerId: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await vouchMut({ roomId, sessionId, targetPlayerId });
        });
      },
      accuse: async (targetPlayerId: string) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await accuseMut({ roomId, sessionId, targetPlayerId });
        });
      },
      issueWarrant: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await issueWarrantMut({ roomId, sessionId });
        });
      },
      shoveCellmate: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await shoveCellmateMut({ roomId, sessionId });
        });
      },
      brawlCellmate: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await brawlCellmateMut({ roomId, sessionId });
        });
      },
      toggleReady: async () => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await toggleReadyMut({ roomId, sessionId });
        });
      },
      sendQuickPing: async (ping: QuickPingText) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          await sendQuickPingMut({ roomId, sessionId, ping });
        });
      },
      spectateFloor: async (floor: number) => {
        if (!roomId || !sessionId) return;
        await runMutation(async () => {
          const res = await spectateFloorMut({ roomId, sessionId, floor });
          setSpectatedFloor(res.targetFloor);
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
          await applyItemMut({ roomId, sessionId, mode, dishId });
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
          setSpectatedFloor(null);
          await resetMatchMut({ roomId, sessionId });
        });
      },
      leaveRoom: () => {
        setRoomId(null);
        setSpectatedFloor(null);
        setError(null);
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(ROOM_STORAGE_KEY);
        }
      },
    }),
    [
      brawlCellmateMut,
      crackContrabandTrayMut,
      eatPocketRationMut,
      frameDishesMut,
      hoardRationMut,
      issueWarrantMut,
      accuseMut,
      startActivityMut,
      cancelActivityMut,
      lookAtMut,
      patchUpMut,
      shareFoodMut,
      offerBonesMut,
      respondBonesMut,
      pickBonesMut,
      vouchMut,
      passRationDownMut,
      peekCctvMut,
      proposePactMut,
      resetMatchMut,
      resolveThermalMut,
      respondPactMut,
      restAtBunkMut,
      roomId,
      runMutation,
      scrapeTrayMut,
      sendIntercomMut,
      sendMove,
      sendQuickPingMut,
      sessionId,
      setChosenPlateMut,
      setCommsModeMut,
      setFillWithBotsMut,
      setLoadoutMut,
      setLobbyPresetMut,
      setMaxDaysMut,
      setPreferredDishMut,
      setSmugglerEnabledMut,
      shoveCellmateMut,
      spectateFloorMut,
      startMatchMut,
      takeRationMut,
      toggleReadyMut,
      applyItemMut,
    ]
  );

  // Read-only dead spectator CCTV projection (zero cctvPeeks writes, zero REC leak)
  const projectedRoom: ClientRoomState | null = useMemo(() => {
    if (!roomState) return null;
    if (
      !roomState.self.alive &&
      spectatedFloor !== null &&
      spectatedFloor >= 1 &&
      spectatedFloor <= roomState.totalFloors
    ) {
      const floorView = roomState.floors.find(
        (f) => f.floor === spectatedFloor
      );
      if (floorView) {
        const spectatorCctv: ClientCctvView = {
          targetFloor: spectatedFloor,
          expiresAt: roomState.serverNow + 60000,
          inmates: floorView.inmates.map((p) => ({
            id: p.id,
            nickname: p.nickname,
            hp: p.hp,
            alive: p.alive,
            lastAction: !p.alive
              ? "ELIMINATED"
              : p.restrainedUntil > roomState.serverNow
              ? "RESTRAINED"
              : p.intimidatedUntil > roomState.serverNow
              ? "INTIMIDATED"
              : (p.shovedUntil ?? 0) > roomState.serverNow
              ? "SHOVED"
              : p.bloodStained
              ? "BLOOD-STAINED"
              : p.scar
              ? p.scar
              : "MONITORED",
          })),
          rationsRemaining: roomState.slab.rationsRemaining,
          contrabandIntact: roomState.slab.contrabandIntact,
        };
        return { ...roomState, activeCctv: spectatorCctv };
      }
    }
    return roomState;
  }, [roomState, spectatedFloor]);

  return {
    mode: "CONVEX",
    room: projectedRoom,
    error,
    busy,
    createRoom,
    joinRoom,
    actions,
    livePositionsRef,
    relayConnected,
    movementTransport: relayConnected ? "CLOUDFLARE_WS" : "CONVEX",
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
