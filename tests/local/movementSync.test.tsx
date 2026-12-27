// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  static get last() { return FakeSocket.all[FakeSocket.all.length - 1]; }
  readyState = 0;
  sent: any[] = [];
  onopen?: () => void;
  onclose?: (e: { code: number }) => void;
  onmessage?: (e: { data: string }) => void;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    if (data !== "ping") this.sent.push(JSON.parse(data));
  }
  close() {}
  open() {
    this.readyState = 1;
    act(() => this.onopen!());
  }
  shut(code = 1006) {
    this.readyState = 3;
    act(() => this.onclose!({ code }));
  }
  hear(msg: object) {
    act(() => this.onmessage!({ data: JSON.stringify(msg) }));
  }
  steps() {
    return this.sent.filter((m) => m.t === "m");
  }
}

const step = (p: string, x = 1, fl = 1) => ({ t: "m", p, x, y: 2, vx: 0, vy: 0, f: "UP", fl, s: 9 });

async function mount(relay: boolean, write: (...args: any[]) => Promise<void>, over: object = {}) {
  vi.stubEnv("NEXT_PUBLIC_MOVEMENT_WS_URL", relay ? "https://relay.test/" : "");
  vi.resetModules();
  const { useMovementSync } = await import("../../src/lib/useMovementSync");
  const props = {
    roomId: "room", seat: "key", playerId: "me", floor: 1, alive: true, place: "1,1", peers: ["peer"], reportMs: 1200,
    onConvexFallbackMove: write, ...over,
  };
  const hook = renderHook((p: typeof props) => useMovementSync(p), { initialProps: props });
  return { ...hook, change: (more: Partial<typeof props>) => hook.rerender({ ...props, ...more }) };
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("useMovementSync", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    vi.stubGlobal("WebSocket", FakeSocket);
    FakeSocket.all = [];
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
      await wait(400);
    }
    result.current.sendMove(300, 148, "RIGHT", 0, 0);
    expect(write).toHaveBeenCalledTimes(1);
    done[0]();
    await wait(0);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith(300, 148, "RIGHT", 0, 0);
  });

  it("restates an unchanged position when forced", async () => {
    const write = vi.fn(async () => {});
    const { result } = await mount(false, write);
    result.current.sendMove(0, 148, "UP");
    await wait(10);
    result.current.sendMove(0, 148, "UP");
    expect(write).toHaveBeenCalledTimes(1);
    result.current.sendMove(0, 148, "UP", 0, 0, true);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("shows itself with a seat key only, answers a snapshot, heartbeats, and falls back when the relay drops", async () => {
    const write = vi.fn(async () => {});
    const { result } = await mount(true, write);
    const socket = FakeSocket.last;
    expect(socket.url).toBe("wss://relay.test/v5/room?seat=key");
    result.current.sendMove(40, 148, "UP");
    expect(write).toHaveBeenCalledTimes(1);

    socket.open();
    socket.hear({ t: "snap", fl: 1, players: [{ ...step("peer"), t: undefined }] });
    expect(socket.steps()).toHaveLength(1);
    await wait(5000);
    expect(socket.steps()).toHaveLength(2);
    expect(socket.steps()[1].s).toBeGreaterThan(socket.steps()[0].s);
    socket.hear(step("peer"));
    expect(result.current.livePositionsRef.current.has("peer")).toBe(true);
    expect(result.current.needRows).toBe(false);

    socket.shut();
    expect(result.current.livePositionsRef.current.has("peer")).toBe(false);
    expect(result.current.needRows).toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("leaves Convex almost alone while everybody is on the relay", async () => {
    const write = vi.fn(async () => {});
    const { result } = await mount(true, write);
    FakeSocket.last.open();
    for (let i = 0; i < 60; i++) {
      if (i % 20 === 0) FakeSocket.last.hear({ ...step("peer"), s: 9 + i });
      result.current.sendMove(i, 148, "RIGHT", 100, 0);
      await wait(100);
    }
    expect(FakeSocket.last.steps().length).toBeGreaterThan(50);
    // Six seconds of walking: one report every 1.2 s
    expect(write.mock.calls.length).toBeLessThanOrEqual(6);
    result.current.sendMove(60, 148, "RIGHT", 0, 0);
    await wait(1500);
    expect(write).toHaveBeenLastCalledWith(60, 148, "RIGHT", 0, 0);
    const calls = write.mock.calls.length;
    FakeSocket.last.hear({ ...step("peer"), s: 99 });
    await wait(4000);
    expect(write).toHaveBeenCalledTimes(calls);
  });

  it("steps through Convex at full pace, and reads it, while somebody in sight is missing from the relay", async () => {
    const write = vi.fn(async () => {});
    const { result, change } = await mount(true, write, { reportMs: 0 });
    FakeSocket.last.open();
    FakeSocket.last.hear({ t: "snap", fl: 1, players: [] });
    result.current.sendMove(10, 148, "RIGHT", 0, 0);
    expect(write).not.toHaveBeenCalled();
    await wait(4000);
    // They stand still, but the one off the relay has to see them at all
    expect([result.current.needRows, write.mock.calls.length]).toEqual([true, 1]);
    for (let i = 0; i < 20; i++) {
      result.current.sendMove(i, 148, "RIGHT", 100, 0);
      await wait(100);
    }
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(5);
    FakeSocket.last.hear(step("peer"));
    await wait(1100);
    expect(result.current.needRows).toBe(false);
    change({ peers: [], reportMs: 0 });
    await wait(9000);
    expect(result.current.needRows).toBe(false);
  });

  it("does not wait for a relay that never answered: a new cellmate is read from Convex at once", async () => {
    const { result, change } = await mount(true, async () => {}, { peers: [] });
    FakeSocket.last.shut();
    await wait(4000);
    expect(result.current.needRows).toBe(false);
    change({ peers: ["new"], floor: 2, place: "2,2" });
    await wait(0);
    expect(result.current.needRows).toBe(true);
  });

  it("asks the relay to look again when the server moves us", async () => {
    const { change } = await mount(true, async () => {});
    const socket = FakeSocket.last;
    socket.open();
    expect(socket.sent).toEqual([]);
    change({ floor: 2, place: "1,2" });
    expect(socket.sent).toEqual([{ t: "c" }]);
    // The relay still believes we are on the old level: ask once more
    socket.hear({ t: "snap", fl: 1, players: [] });
    await wait(600);
    expect(socket.sent).toEqual([{ t: "c" }, { t: "c" }]);
  });

  it("the dead hear everything and send nothing", async () => {
    const write = vi.fn(async () => {});
    const { result } = await mount(true, write, { alive: false });
    const socket = FakeSocket.last;
    socket.open();
    socket.hear(step("peer", 5, 2));
    result.current.sendMove(1, 148, "UP");
    await wait(6000);
    expect(result.current.livePositionsRef.current.get("peer")).toMatchObject({ x: 5, floor: 2 });
    expect([socket.sent.length, write.mock.calls.length]).toEqual([0, 0]);
  });

  it("comes back after a dropped line, ever more patiently, but not when another tab took the seat", async () => {
    await mount(true, async () => {});
    FakeSocket.last.shut();
    await wait(1500);
    expect(FakeSocket.all).toHaveLength(2);
    for (let i = 0; i < 100; i++) {
      if (FakeSocket.last.readyState !== 3) FakeSocket.last.shut();
      await wait(1000);
    }
    expect(FakeSocket.all.length).toBeLessThan(10);
    if (FakeSocket.last.readyState === 3) await wait(40_000);
    FakeSocket.last.open();
    const n = FakeSocket.all.length;
    FakeSocket.last.shut(4001);
    await wait(120_000);
    expect(FakeSocket.all).toHaveLength(n);
  });
});
