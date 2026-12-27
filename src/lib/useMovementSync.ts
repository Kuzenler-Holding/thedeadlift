"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveRemotePosition, PlayerFacing } from "@/types/game";

const RAW_WS_URL = process.env.NEXT_PUBLIC_MOVEMENT_WS_URL?.trim() || "";

function normalizeWsBase(raw: string): string {
  if (!raw) return "";
  const cleaned = raw.replace(/\/+$/, "");
  if (cleaned.startsWith("https://")) return `wss://${cleaned.slice(8)}`;
  if (cleaned.startsWith("http://")) return `ws://${cleaned.slice(7)}`;
  if (cleaned.startsWith("wss://") || cleaned.startsWith("ws://")) return cleaned;
  return "";
}

const MOVEMENT_WS_BASE = normalizeWsBase(RAW_WS_URL);
const VALID_FACINGS = new Set<PlayerFacing>(["UP", "DOWN", "LEFT", "RIGHT"]);

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export interface UseMovementSyncParams {
  enabled: boolean;
  roomId: string | null;
  playerId: string | null;
  floor: number;
  onConvexFallbackMove: (
    x: number,
    y: number,
    facing: PlayerFacing,
    vx: number,
    vy: number
  ) => void;
}

export function useMovementSync({
  enabled,
  roomId,
  playerId,
  floor,
  onConvexFallbackMove,
}: UseMovementSyncParams) {
  const livePositionsRef = useRef<Map<string, LiveRemotePosition>>(new Map());
  const [relayConnected, setRelayConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const seqRef = useRef<number>(0);
  const floorRef = useRef<number>(floor);
  floorRef.current = floor;

  const fallbackRef = useRef(onConvexFallbackMove);
  fallbackRef.current = onConvexFallbackMove;

  const selfIdRef = useRef<string | null>(playerId);
  selfIdRef.current = playerId;

  const lastSentRef = useRef<{
    wsAt: number;
    convexAt: number;
    vx: number;
    vy: number;
    facing: PlayerFacing;
    floor: number;
    stopped: boolean;
  }>({
    wsAt: 0,
    convexAt: 0,
    vx: 0,
    vy: 0,
    facing: "UP",
    floor: -1,
    stopped: true,
  });

  // Clear cached positions whenever switching rooms
  useEffect(() => {
    livePositionsRef.current.clear();
    seqRef.current = 0;
    lastSentRef.current.floor = -1;
  }, [roomId]);

  useEffect(() => {
    if (!enabled || !MOVEMENT_WS_BASE || !roomId || !playerId) {
      setRelayConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const applyIncoming = (entry: Record<string, unknown>) => {
      const p = entry.p;
      if (typeof p !== "string" || !p || p === selfIdRef.current) return;
      if (
        !isFiniteNum(entry.x) ||
        !isFiniteNum(entry.y) ||
        !isFiniteNum(entry.vx) ||
        !isFiniteNum(entry.vy) ||
        !isFiniteNum(entry.fl) ||
        !isFiniteNum(entry.s) ||
        typeof entry.f !== "string" ||
        !VALID_FACINGS.has(entry.f as PlayerFacing)
      ) {
        return;
      }
      const prev = livePositionsRef.current.get(p);
      if (prev && entry.s < prev.seq && entry.s !== 1) return;
      livePositionsRef.current.set(p, {
        x: entry.x,
        y: entry.y,
        vx: entry.vx,
        vy: entry.vy,
        facing: entry.f as PlayerFacing,
        floor: entry.fl,
        seq: entry.s,
        receivedAt: performance.now(),
      });
    };

    const connect = () => {
      if (cancelled) return;
      const url = `${MOVEMENT_WS_BASE}/room/${encodeURIComponent(
        roomId
      )}?playerId=${encodeURIComponent(playerId)}`;

      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close(1000, "Unmounted");
          return;
        }
        attempt = 0;
        setRelayConnected(true);
        // Send raw "ping" every 25s — answered by Cloudflare edge auto-response without waking DO
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            try {
              socket.send("ping");
            } catch {
              // Ignore send errors; onclose will reconnect
            }
          }
        }, 25000);
      };

      socket.onmessage = (evt) => {
        if (typeof evt.data !== "string" || evt.data === "pong") return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(evt.data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.t === "m") {
          applyIncoming(msg);
        } else if (msg.t === "snap" && Array.isArray(msg.players)) {
          for (const item of msg.players) {
            if (item && typeof item === "object") {
              applyIncoming(item as Record<string, unknown>);
            }
          }
        } else if (msg.t === "l" && typeof msg.p === "string") {
          livePositionsRef.current.delete(msg.p);
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) wsRef.current = null;
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        setRelayConnected(false);
        if (!cancelled) scheduleReconnect();
      };

      socket.onerror = () => {
        // onclose handles reconnect cleanly
      };
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      const delay = Math.min(15000, 1000 * Math.pow(2, attempt));
      attempt += 1;
      reconnectTimer = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      cancelled = true;
      setRelayConnected(false);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, "Leaving room");
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
    };
  }, [enabled, roomId, playerId]);

  const sendMove = useCallback(
    (x: number, y: number, facing: PlayerFacing, vx = 0, vy = 0) => {
      const now = performance.now();
      const curFloor = floorRef.current;
      const last = lastSentRef.current;

      const isStop = Math.hypot(vx, vy) < 1;
      const isStart = last.stopped && !isStop;
      const floorChanged = curFloor !== last.floor;

      let directionChanged = facing !== last.facing;
      if (!directionChanged && !isStop && !last.stopped) {
        const prevLen = Math.hypot(last.vx, last.vy);
        const curLen = Math.hypot(vx, vy);
        if (prevLen > 1 && curLen > 1) {
          const dot = (last.vx * vx + last.vy * vy) / (prevLen * curLen);
          if (dot < 0.9) directionChanged = true;
        }
      }

      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        const elapsed = now - last.wsAt;
        const shouldSend =
          isStop ||
          floorChanged ||
          ((isStart || directionChanged) && elapsed >= 35) ||
          elapsed >= 100;
        if (!shouldSend) return;

        seqRef.current += 1;
        const payload = JSON.stringify({
          t: "m",
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          vx: Math.round(vx),
          vy: Math.round(vy),
          f: facing,
          fl: curFloor,
          s: seqRef.current,
        });
        try {
          socket.send(payload);
          last.wsAt = now;
          last.vx = vx;
          last.vy = vy;
          last.facing = facing;
          last.floor = curFloor;
          last.stopped = isStop;
        } catch {
          // Fall through cleanly on next frame once socket closes
        }
        return;
      }

      // Fallback to split Convex `playerPositions` table (never hits `getRoomState`)
      const elapsed = now - last.convexAt;
      const shouldFallbackSend =
        (isStop && (!last.stopped || directionChanged || floorChanged)) ||
        floorChanged ||
        ((isStart || directionChanged) && elapsed >= 120) ||
        elapsed >= 350;

      if (!shouldFallbackSend) return;

      last.convexAt = now;
      last.vx = vx;
      last.vy = vy;
      last.facing = facing;
      last.floor = curFloor;
      last.stopped = isStop;
      fallbackRef.current(x, y, facing, vx, vy);
    },
    []
  );

  return {
    livePositionsRef,
    relayConnected,
    sendMove,
  };
}
