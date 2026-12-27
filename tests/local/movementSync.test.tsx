// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 0;
  sent: any[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: string }) => void;
  constructor() {
    FakeSocket.last = this;
  }
  send(data: string) {
    if (data !== "ping") this.sent.push(JSON.parse(data));
  }
  close() {}
}

async function mount(relay: boolean, write: (...args: any[]) => Promise<void>) {
  vi.stubEnv("NEXT_PUBLIC_MOVEMENT_WS_URL", relay ? "wss://relay.test" : "");
  vi.resetModules();
  const { useMovementSync } = await import("../../src/lib/useMovementSync");
  return renderHook(() =>
    useMovementSync({
      enabled: true,
      roomId: "room",
      playerId: "me",
      floor: 1,
      onConvexFallbackMove: write,
    })
  );
}

describe("useMovementSync", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    vi.stubGlobal("WebSocket", FakeSocket);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("skips outdated positions while a Convex write is in flight", async () => {
    const done: (() => void)[] = [];
    const write = vi.fn(() => new Promise<void>((resolve) => done.push(resolve)));
    const { result } = await mount(false, write);
    for (let i = 0; i < 4; i++) {
      result.current.sendMove(i * 70, 148, "RIGHT", 200, 0);
      await vi.advanceTimersByTimeAsync(400);
    }
    result.current.sendMove(300, 148, "RIGHT", 0, 0);
    expect(write).toHaveBeenCalledTimes(1);
    done[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith(300, 148, "RIGHT", 0, 0);
  });

  it("restates an unchanged position when forced", async () => {
    const write = vi.fn(async () => {});
    const { result } = await mount(false, write);
    result.current.sendMove(0, 148, "UP");
    await vi.advanceTimersByTimeAsync(10);
    result.current.sendMove(0, 148, "UP");
    expect(write).toHaveBeenCalledTimes(1);
    result.current.sendMove(0, 148, "UP", 0, 0, true);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("announces itself on relay connect, heartbeats, and falls back when the relay drops", async () => {
    const write = vi.fn(async () => {});
    const { result } = await mount(true, write);
    const socket = FakeSocket.last;
    result.current.sendMove(40, 148, "UP");
    expect(write).toHaveBeenCalledTimes(1);

    socket.readyState = 1;
    act(() => socket.onopen!());
    expect(socket.sent).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(socket.sent).toHaveLength(2);
    expect(socket.sent[1].s).toBeGreaterThan(socket.sent[0].s);

    const peer = { t: "m", p: "peer", x: 1, y: 2, vx: 0, vy: 0, f: "UP", fl: 1, s: 9 };
    socket.onmessage!({ data: JSON.stringify(peer) });
    expect(result.current.livePositionsRef.current.has("peer")).toBe(true);

    socket.readyState = 3;
    act(() => socket.onclose!());
    expect(result.current.livePositionsRef.current.has("peer")).toBe(false);
    expect(write).toHaveBeenCalledTimes(2);
  });
});
