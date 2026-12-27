"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RELAY_HEARTBEAT_MS,
  applyRelayPosition,
  dropRelayPositions,
  isOnRelay,
} from "@/lib/livePositions";
import type { RelayLine } from "@/lib/voiceMesh";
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
export const HAS_RELAY = Boolean(MOVEMENT_WS_BASE);
/** Part of the address (realtime-relay/src/index.ts). A relay of another age answers 404 and we walk through Convex. */
const PROTOCOL = "v5";
const VALID_FACINGS = new Set<PlayerFacing>(["UP", "DOWN", "LEFT", "RIGHT"]);

/** Close code of the relay: another tab with the same seat took over. Coming back would only throw it out again. */
const REPLACED = 4001;
/** Convex steps while somebody around us depends on them. */
const STEP_MS = 350;
/** A new cell takes a moment to answer. Only after this long is somebody really missing from the relay. */
const PATIENCE_MS = 2500;
const PING_MS = 25_000;
const MAX_RETRY_MS = 30_000;

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export interface UseMovementSyncParams {
  roomId: string | null;
  /** Our key to the relay; null until the server handed it out. */
  seat: string | null;
  playerId: string | null;
  floor: number;
  /** The dead listen, they do not walk. */
  alive: boolean;
  /** Everything the server's answer to "whom may we hear" depends on, as one string. */
  place: string;
  /** People we can see right now. When the relay is silent about one of them, Convex takes over. */
  peers: readonly string[];
  /** While the relay shows our steps, the match itself wants to know this often where we are; 0 = never. */
  reportMs: number;
  /** Voices use the same socket (src/lib/voiceMesh.ts). */
  line?: RelayLine;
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

export function useMovementSync(params: UseMovementSyncParams) {
  const { roomId, seat, place } = params;
  const livePositionsRef = useRef<Map<string, LiveRemotePosition>>(new Map());
  /** Somebody we can see is not on the relay (or we are not): read their steps from Convex. */
  const [needRows, setNeedRows] = useState(false);

  const latest = useRef(params);
  latest.current = params;

  const wsRef = useRef<WebSocket | null>(null);
  const seqRef = useRef<number>(0);
  const poseRef = useRef<Pose | null>(null);
  const needRef = useRef(false);
  const missingSinceRef = useRef<number | null>(null);
  const enteredAtRef = useRef(0);
  const reportTimerRef = useRef(0);
  const convexQueueRef = useRef<{ busy: boolean; next: Pose | null }>({ busy: false, next: null });
  const lastSentRef = useRef<{
    wsAt: number;
    convexAt: number;
    vx: number;
    vy: number;
    facing: PlayerFacing;
    floor: number;
    stopped: boolean;
  }>({ wsAt: 0, convexAt: 0, vx: 0, vy: 0, facing: "UP", floor: -1, stopped: true });

  // Clear cached positions whenever switching rooms
  useEffect(() => {
    livePositionsRef.current.clear();
    // Time-based so a page reload continues above the numbers peers already saw
    seqRef.current = Date.now();
    poseRef.current = null;
    convexQueueRef.current.next = null;
    lastSentRef.current.floor = -1;
    return () => {
      window.clearTimeout(reportTimerRef.current);
      reportTimerRef.current = 0;
    };
  }, [roomId]);

  // One write in flight, newest pose wins: a slow link must not build a backlog of old positions
  const sendConvex = useCallback((pose: Pose) => {
    window.clearTimeout(reportTimerRef.current);
    reportTimerRef.current = 0;
    lastSentRef.current.convexAt = performance.now();
    const queue = convexQueueRef.current;
    queue.next = pose;
    if (queue.busy) return;
    queue.busy = true;
    void (async () => {
      while (queue.next) {
        const p = queue.next;
        queue.next = null;
        try {
          await latest.current.onConvexFallbackMove(p.x, p.y, p.facing, p.vx, p.vy);
        } catch {
          // The next pose supersedes this one
        }
      }
      queue.busy = false;
    })();
  }, []);

  const sendRelay = useCallback((pose: Pose): boolean => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !latest.current.alive) return false;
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
          fl: latest.current.floor,
          s: seqRef.current,
        })
      );
      lastSentRef.current.wsAt = performance.now();
      return true;
    } catch {
      return false;
    }
  }, []);

  /** Is everybody we can see also heard on the relay? */
  const lookAround = useCallback(() => {
    const at = performance.now();
    const missing = latest.current.peers.some((id) => !isOnRelay(livePositionsRef.current.get(id), at));
    if (!missing) missingSinceRef.current = null;
    else missingSinceRef.current ??= at;
    const since = missingSinceRef.current;
    // Without a connection there is nothing to be patient for, once it has had its chance
    const hopeless = wsRef.current?.readyState !== WebSocket.OPEN && at - enteredAtRef.current >= PATIENCE_MS;
    const need = since !== null && (needRef.current || !MOVEMENT_WS_BASE || hopeless || at - since >= PATIENCE_MS);
    if (need === needRef.current) return;
    needRef.current = need;
    setNeedRows(need);
    // They cannot see us either, and we may be standing still
    if (need && latest.current.alive && poseRef.current) sendConvex(poseRef.current);
  }, [sendConvex]);

  useEffect(() => {
    if (roomId) enteredAtRef.current = performance.now();
  }, [roomId]);
  const { peers } = params;
  useEffect(() => {
    if (!roomId) return;
    lookAround();
    const id = window.setInterval(lookAround, 1000);
    return () => window.clearInterval(id);
  }, [roomId, peers, lookAround]);

  const askForPlace = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send('{"t":"c"}');
  }, []);
  // The view changed because the server moved us, so the server's word to the relay is already newer
  useEffect(askForPlace, [place, askForPlace]);

  useEffect(() => {
    if (!MOVEMENT_WS_BASE || !roomId || !seat) return;

    let cancelled = false;
    let replaced = false;
    let reconnectTimer = 0;
    let pingTimer = 0;
    let heartbeatTimer = 0;
    let askTimer = 0;
    let attempt = 0;

    const applyIncoming = (entry: Record<string, unknown>) => {
      const p = entry.p;
      if (typeof p !== "string" || !p || p === latest.current.playerId) return;
      if (
        !isFiniteNum(entry.x) ||
        !isFiniteNum(entry.y) ||
        !isFiniteNum(entry.vx) ||
        !isFiniteNum(entry.vy) ||
        !isFiniteNum(entry.fl) ||
        !isFiniteNum(entry.s) ||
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

    const heard = livePositionsRef.current;
    const connect = () => {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = 0;
      if (cancelled) return;
      let socket: WebSocket;
      try {
        socket = new WebSocket(
          `${MOVEMENT_WS_BASE}/${PROTOCOL}/${encodeURIComponent(roomId)}?seat=${encodeURIComponent(seat)}`
        );
      } catch {
        retryLater();
        return;
      }
      wsRef.current = socket;
      const placeThen = latest.current.place;
      let openedAt: number | null = null;
      let heardAt = performance.now();

      socket.onopen = () => {
        if (cancelled) {
          socket.close(1000, "Unmounted");
          return;
        }
        openedAt = performance.now();
        if (latest.current.place !== placeThen) askForPlace();
        latest.current.line?.opened((msg) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
        });
        // Keeps idle players visible to late joiners and after a peer's reconnect
        heartbeatTimer = window.setInterval(() => {
          if (poseRef.current && performance.now() - lastSentRef.current.wsAt >= RELAY_HEARTBEAT_MS - 500) {
            sendRelay(poseRef.current);
          }
        }, RELAY_HEARTBEAT_MS);
        // Raw "ping": answered by Cloudflare's edge without waking the relay
        pingTimer = window.setInterval(() => {
          if (performance.now() - heardAt > PING_MS * 2.5) socket.close();
          else if (socket.readyState === WebSocket.OPEN) socket.send("ping");
        }, PING_MS);
      };

      socket.onmessage = (evt) => {
        heardAt = performance.now();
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
          // We stand somewhere new, or are new: these are all there are
          dropRelayPositions(livePositionsRef.current, new Set(msg.players.map((x) => x?.p)));
          for (const item of msg.players) {
            if (item && typeof item === "object") applyIncoming(item as Record<string, unknown>);
          }
          if (latest.current.alive && msg.fl !== latest.current.floor) {
            // The relay asked before the server had moved us
            window.clearTimeout(askTimer);
            askTimer = window.setTimeout(askForPlace, 500);
          } else if (poseRef.current) sendRelay(poseRef.current);
        } else if (msg.t === "l" && typeof msg.p === "string") {
          livePositionsRef.current.delete(msg.p);
        } else if (typeof msg.t === "string" && msg.t.startsWith("v")) {
          latest.current.line?.heard(msg);
        }
      };

      socket.onclose = (evt) => {
        window.clearInterval(pingTimer);
        window.clearInterval(heartbeatTimer);
        if (wsRef.current !== socket) return;
        wsRef.current = null;
        if (cancelled) return;
        dropRelayPositions(livePositionsRef.current);
        if (openedAt !== null) {
          // It worked until now, so do not wait to see who is missing
          missingSinceRef.current = -Infinity;
          lookAround();
        }
        replaced = evt?.code === REPLACED;
        latest.current.line?.closed(replaced);
        if (openedAt !== null && performance.now() - openedAt > 10_000) attempt = 0;
        if (!replaced) retryLater();
      };
    };

    const retryLater = () => {
      if (cancelled) return;
      const delay = Math.min(MAX_RETRY_MS, 1000 * 2 ** attempt) * (0.8 + Math.random() * 0.4);
      attempt += 1;
      reconnectTimer = window.setTimeout(connect, delay);
    };

    /** The phone woke up or the wifi is back: no need to sit out the delay. */
    const wake = () => {
      if (document.hidden || replaced || !reconnectTimer) return;
      attempt = 0;
      connect();
    };

    connect();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);

    return () => {
      cancelled = true;
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(askTimer);
      window.clearInterval(pingTimer);
      window.clearInterval(heartbeatTimer);
      const socket = wsRef.current;
      wsRef.current = null;
      latest.current.line?.closed(false);
      dropRelayPositions(heard);
      try {
        socket?.close(1000, "Leaving room");
      } catch {
        // Ignore
      }
    };
  }, [roomId, seat, askForPlace, lookAround, sendRelay]);

  const sendMove = useCallback(
    (x: number, y: number, facing: PlayerFacing, vx = 0, vy = 0, force = false) => {
      const at = performance.now();
      const { floor: curFloor, alive, peers, reportMs } = latest.current;
      const last = lastSentRef.current;
      const pose: Pose = { x, y, facing, vx, vy };
      poseRef.current = pose;
      if (!alive) return;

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
      const urgent = force || floorChanged || (isStop && (!last.stopped || directionChanged));

      const relayOpen = wsRef.current?.readyState === WebSocket.OPEN;
      let sent = false;
      if (relayOpen) {
        const elapsed = at - last.wsAt;
        if (urgent || ((isStart || directionChanged) && elapsed >= 35) || elapsed >= 100) sent = sendRelay(pose);
      }

      // Convex (`pit:move`, never the match itself): how others see us when one of us is off the relay
      const elapsed = at - last.convexAt;
      if (peers.length > 0 && (!relayOpen || needRef.current)) {
        if (urgent || ((isStart || directionChanged) && elapsed >= 120) || elapsed >= STEP_MS) {
          sendConvex(pose);
          sent = true;
        }
      } else if (reportMs > 0 && (!isStop || !last.stopped) && !reportTimerRef.current) {
        // Otherwise only bots and the referee care, and they can wait. The timer sends the pose of its moment
        reportTimerRef.current = window.setTimeout(
          () => poseRef.current && sendConvex(poseRef.current),
          Math.max(0, reportMs - elapsed)
        );
        if (!relayOpen) sent = true;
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

  return { livePositionsRef, needRows, sendMove };
}
