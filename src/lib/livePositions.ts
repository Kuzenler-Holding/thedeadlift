import type { LiveRemotePosition, PlayerFacing } from "@/types/game";

/**
 * Relay clients heartbeat every RELAY_HEARTBEAT_MS, so a relay entry older than
 * RELAY_FRESH_MS belongs to a peer who is no longer on the relay.
 */
export const RELAY_HEARTBEAT_MS = 5000;
const RELAY_FRESH_MS = 7000;

/** Heard from on the relay lately. Whoever is not has to be read from Convex. */
export function isOnRelay(live: LiveRemotePosition | undefined, perfNow: number): boolean {
  return live?.source === "RELAY" && perfNow - live.receivedAt < RELAY_FRESH_MS;
}

/** A moving peer who goes quiet for this long lost its stop packet (hidden tab, dropped socket). */
const MOVING_STALE_MS = 1200;

export interface FloorPositionRow {
  playerId: string;
  floor: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: PlayerFacing;
  updatedAt: number;
}

type LiveMap = Map<string, LiveRemotePosition>;

/**
 * Relay `seq` and Convex `updatedAt` are different clocks; TCP WebSocket delivery
 * from the single Durable Object plus the server `replaced` guard preserve order,
 * so lower `seq` values after a peer reload/reconnect must be accepted.
 */
export function applyRelayPosition(
  map: LiveMap,
  playerId: string,
  next: Omit<LiveRemotePosition, "source">
): void {
  map.set(playerId, { ...next, source: "RELAY" });
}

/**
 * Merge one Convex result: the people on `floor`, or in the whole pit when it is -1. The query
 * returns every row on the floor whenever any of them changes, so unchanged rows must keep their
 * original `receivedAt`; restamping them would rewind a walking peer to an old spot.
 */
export function applyConvexPositions(
  map: LiveMap,
  rows: readonly FloorPositionRow[],
  selfId: string,
  floor: number,
  receivedAt: number,
  perfNow: number
): void {
  const present = new Set<string>();
  for (const row of rows) {
    present.add(row.playerId);
    if (row.playerId === selfId) continue;
    const prev = map.get(row.playerId);
    if (isOnRelay(prev, perfNow)) continue;
    if (prev?.source === "CONVEX" && row.updatedAt <= prev.seq) continue;
    map.set(row.playerId, {
      x: row.x,
      y: row.y,
      vx: row.vx,
      vy: row.vy,
      facing: row.facing,
      floor: row.floor,
      seq: row.updatedAt,
      receivedAt,
      source: "CONVEX",
    });
  }
  // The server deletes rows on a reshuffle or rematch
  for (const [id, entry] of map) {
    if (entry.source === "CONVEX" && (floor < 0 || entry.floor === floor) && !present.has(id)) {
      map.delete(id);
    }
  }
}

/** Our own relay socket closed or moved to another level: what it told us is over. */
export function dropRelayPositions(map: LiveMap, keep?: ReadonlySet<unknown>): void {
  for (const [id, entry] of map) {
    if (entry.source === "RELAY" && !keep?.has(id)) map.delete(id);
  }
}

/** Dead-reckoning window: long enough to bridge one send interval of the transport. */
export function extrapolationSec(live: LiveRemotePosition, perfNow: number): number {
  const cap = live.source === "RELAY" ? 0.28 : 0.48;
  return Math.min(cap, Math.max(0, (perfNow - live.receivedAt) / 1000));
}

export function isLiveMoving(live: LiveRemotePosition, perfNow: number): boolean {
  return (
    Math.hypot(live.vx, live.vy) > 6 && perfNow - live.receivedAt < MOVING_STALE_MS
  );
}
