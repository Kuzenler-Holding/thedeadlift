"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RELAY_HEARTBEAT_MS,
  applyRelayPosition,
  dropRelayPositions,
} from "@/lib/livePositions";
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
  ) => Promise<void>;
}

interface Pose {
  x: number;
  y: number;
  facing: PlayerFacing;
  vx: number;
  vy: number;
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
  const poseRef = useRef<Pose | null>(null);
  const convexQueueRef = useRef<{ busy: boolean; next: Pose | null }>({
    busy: false,
    next: null,
  });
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
    // Time-based so a page reload continues above the numbers peers already saw
    seqRef.current = Date.now();
    poseRef.current = null;
    convexQueueRef.current.next = null;
    lastSentRef.current.floor = -1;
  }, [roomId]);

  // One write in flight, newest pose wins: a slow link must not build a backlog of old positions
  const sendConvex = useCallback((pose: Pose) => {
    const queue = convexQueueRef.current;
    queue.next = pose;
    if (queue.busy) return;
    queue.busy = true;
    void (async () => {
      while (queue.next) {
        const p = queue.next;
        queue.next = null;
        try {
          await fallbackRef.current(p.x, p.y, p.facing, p.vx, p.vy);
        } catch {
          // The next pose supersedes this one
        }
      }
      queue.busy = false;
    })();
  }, []);

  const sendRelay = useCallback((pose: Pose): boolean => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    seqRef.current += 1;
    try {
      socket.send(
        JSON.stringify({
          t: "m",
          x: Math.round(pose.x * 10) / 10,
          y: Math.round(pose.y * 10) / 10,
          vx: Math.round(pose.vx),
          vy: Math.round(pose.vy),
          f: pose.facing,
          fl: floorRef.current,
          s: seqRef.current,
        })
      );
      lastSentRef.current.wsAt = performance.now();
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (!enabled || !MOVEMENT_WS_BASE || !roomId || !playerId) {
      setRelayConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let heartbeatTimer: number | null = null;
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
      applyRelayPosition(livePositionsRef.current, p, {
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
        if (poseRef.current) sendRelay(poseRef.current);
        // Keeps idle players visible to late joiners and after a peer's reconnect
        heartbeatTimer = window.setInterval(() => {
          if (
            poseRef.current &&
            performance.now() - lastSentRef.current.wsAt >= RELAY_HEARTBEAT_MS - 500
          ) {
            sendRelay(poseRef.current);
          }
        }, RELAY_HEARTBEAT_MS);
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
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        setRelayConnected(false);
        if (!cancelled) {
          dropRelayPositions(livePositionsRef.current);
          if (poseRef.current) sendConvex(poseRef.current);
        }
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
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, "Leaving room");
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
    };
  }, [enabled, roomId, playerId, sendConvex, sendRelay]);

  const sendMove = useCallback(
    (x: number, y: number, facing: PlayerFacing, vx = 0, vy = 0, force = false) => {
      const now = performance.now();
      const curFloor = floorRef.current;
      const last = lastSentRef.current;
      const pose: Pose = { x, y, facing, vx, vy };
      poseRef.current = pose;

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
      const urgent =
        force ||
        floorChanged ||
        (isStop && (!last.stopped || directionChanged));

      const relayOpen = wsRef.current?.readyState === WebSocket.OPEN;
      let sent = false;
      if (relayOpen) {
        const elapsed = now - last.wsAt;
        if (
          urgent ||
          ((isStart || directionChanged) && elapsed >= 35) ||
          elapsed >= 100
        ) {
          sent = sendRelay(pose);
        }
      }

      // Convex `playerPositions` (never hits `getRoomState`): the main transport without
      // a relay. With one, a slow copy for peers off the relay and for server-side melee.
      const convexElapsed = now - last.convexAt;
      if (
        urgent ||
        (!relayOpen && (isStart || directionChanged) && convexElapsed >= 120) ||
        convexElapsed >= (relayOpen ? 1500 : 350)
      ) {
        last.convexAt = now;
        sendConvex(pose);
        sent = true;
      }

      if (!sent) return;
      last.vx = vx;
      last.vy = vy;
      last.facing = facing;
      last.floor = curFloor;
      last.stopped = isStop;
    },
    [sendConvex, sendRelay]
  );

  return {
    livePositionsRef,
    relayConnected,
    sendMove,
  };
}
