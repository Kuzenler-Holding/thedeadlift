import { describe, expect, it } from "vitest";
import {
  applyConvexPositions,
  applyRelayPosition,
  dropRelayPositions,
  extrapolationSec,
  isLiveMoving,
  type FloorPositionRow,
} from "../../src/lib/livePositions";
import type { LiveRemotePosition } from "../../src/types/game";

const row = (playerId: string, updatedAt: number, x: number, vx = 0): FloorPositionRow => ({
  playerId, updatedAt, x, y: 148, vx, vy: 0, facing: "RIGHT", floor: 1,
});
const packet = (seq: number, x: number, receivedAt: number) => ({
  x, y: 148, vx: 0, vy: 0, facing: "RIGHT" as const, floor: 1, seq, receivedAt,
});
const newMap = () => new Map<string, LiveRemotePosition>();

describe("live position merge", () => {
  it("does not rewind a walking peer when someone else's row changes", () => {
    const map = newMap();
    applyConvexPositions(map, [row("me", 10, 0), row("peer", 20, 50, 200)], "me", 1, 1000, 1000);
    applyConvexPositions(map, [row("me", 30, 5), row("peer", 20, 50, 200)], "me", 1, 1300, 1300);
    expect(map.get("peer")!.receivedAt).toBe(1000);
    expect(extrapolationSec(map.get("peer")!, 1300)).toBeCloseTo(0.3);
    expect(map.has("me")).toBe(false);
  });

  it("accepts relay packets after a Convex row, and the reverse once the relay goes quiet", () => {
    const map = newMap();
    applyConvexPositions(map, [row("peer", 1_800_000_000_000, 10)], "me", 1, 0, 0);
    applyRelayPosition(map, "peer", packet(2, 20, 100));
    expect(map.get("peer")!.x).toBe(20);
    const later = [row("peer", 1_800_000_000_500, 30)];
    applyConvexPositions(map, later, "me", 1, 200, 200);
    expect(map.get("peer")!.x).toBe(20);
    applyConvexPositions(map, later, "me", 1, 200, 8000);
    expect(map.get("peer")!.x).toBe(30);
  });

  it("hands over to Convex as soon as our own relay socket closes", () => {
    const map = newMap();
    applyRelayPosition(map, "peer", packet(5, 20, 100));
    dropRelayPositions(map);
    applyConvexPositions(map, [row("peer", 1, 30)], "me", 1, 200, 200);
    expect(map.get("peer")!.x).toBe(30);
  });

  it("forgets rows the server deleted", () => {
    const map = newMap();
    applyConvexPositions(map, [row("peer", 1, 30)], "me", 1, 0, 0);
    applyConvexPositions(map, [], "me", 1, 10, 10);
    expect(map.size).toBe(0);
  });

  it("reads the whole pit at once for the dead", () => {
    const map = newMap();
    applyConvexPositions(map, [row("a", 1, 30), { ...row("b", 1, 40), floor: 3 }], "me", -1, 0, 0);
    expect([...map.keys()]).toEqual(["a", "b"]);
    applyConvexPositions(map, [{ ...row("b", 1, 40), floor: 3 }], "me", -1, 10, 10);
    expect([...map.keys()]).toEqual(["b"]);
  });

  it("stops the walk animation when the stop packet never arrives", () => {
    const map = newMap();
    applyConvexPositions(map, [row("peer", 1, 30, 200)], "me", 1, 0, 0);
    expect(isLiveMoving(map.get("peer")!, 500)).toBe(true);
    expect(isLiveMoving(map.get("peer")!, 2000)).toBe(false);
  });

  it("accepts a relay position when a peer reloads and seq restarts below the last seen value", () => {
    const map = newMap();
    applyRelayPosition(map, "peer", packet(20, 50, 100));
    applyRelayPosition(map, "peer", packet(2, -10, 200));
    expect(map.get("peer")).toMatchObject({ x: -10, seq: 2, source: "RELAY" });
  });
});
