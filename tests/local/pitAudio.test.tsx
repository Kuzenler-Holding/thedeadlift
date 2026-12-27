// @vitest-environment jsdom
/** Whole bot matches with every seat listening. What the loudspeakers say must not depend on who owns them. */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePitAudio } from "@/components/hud/usePitAudio";
import { advance, nextWake } from "@/game/engine";
import { viewFor } from "@/game/view";
import type { GameState, PitView } from "@/game/types";
import { startBots } from "../playOut";

type Heard = { at: number; phase: string; day: number; what: string };
const desk = vi.hoisted(() => ({ out: null as null | ((what: string) => void), unknown: new Set<string>() }));

vi.mock("@/lib/audio", async (original) => {
  const { PitAudio } = await original<typeof import("@/lib/audio")>();
  const pitAudio = new Proxy({}, {
    get: (_, name: string) => {
      if (!(name in PitAudio.prototype)) desk.unknown.add(name);
      return (...args: unknown[]): void => void desk.out?.(`${name}(${JSON.stringify(args)})`);
    },
  });
  return { pitAudio };
});

/** What only you know may make a small sound of its own. Nothing else may. */
const PRIVATE = /^(playNote|playStone|playHollowPlate|playHeartbeat|playReady)\(/;
/** The same view in the hands of somebody with nothing to hide. */
const innocent = (v: PitView): PitView => ({
  ...v,
  me: { ...v.me, role: "INMATE", job: null as never, intel: [] },
  players: v.players.map((p) => ({ ...p, role: v.phase === "ENDED" ? p.role : undefined })) as PitView["players"],
});

/** Plays a match to the end; returns what each seat heard. */
function listen(players: number, seed: number, seats: string[], disguise = false): { heard: Map<string, Heard[]>; s: GameState } {
  const s = startBots(players, seed);
  vi.setSystemTime(s.clock);
  const heard = new Map(seats.map((id) => [id, [] as Heard[]]));
  let owner = seats[0];
  const say = (id: string) => (what: string) => heard.get(id)!.push({ at: Date.now(), phase: s.phase, day: s.day, what });
  const look = (id: string): PitView => {
    const v = viewFor(s, id, s.clock, "room")!;
    return disguise ? innocent(v) : v;
  };
  // Timers belong to the seat that set them
  const real = { t: window.setTimeout, i: window.setInterval };
  const tag = <F extends typeof window.setTimeout>(f: F): F =>
    ((fn: () => void, ms?: number) => {
      const id = owner;
      return f(() => { owner = id; desk.out = say(id); fn(); }, ms);
    }) as unknown as F;
  window.setTimeout = tag(real.t);
  window.setInterval = tag(real.i as never) as never;
  try {
    const as = <T,>(id: string, f: () => T): T => { owner = id; desk.out = say(id); return f(); };
    const rooms = new Map(seats.map((id) => [id, as(id, () => renderHook(({ v }) => usePitAudio(v), { initialProps: { v: look(id) } }))]));
    for (let guard = 0; s.phase !== "ENDED" && guard < 20_000; guard++) {
      const next = nextWake(s);
      vi.advanceTimersByTime(Math.max(0, next - Date.now()));
      advance(s, next);
      for (const id of seats) as(id, () => rooms.get(id)!.rerender({ v: look(id) }));
    }
    vi.advanceTimersByTime(4000);
    for (const r of rooms.values()) r.unmount();
  } finally {
    window.setTimeout = real.t;
    window.setInterval = real.i;
  }
  return { heard, s };
}

const seatsOf = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const kind = (h: Heard): string => h.what.slice(0, h.what.indexOf("("));

describe("what the loudspeakers give away", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 0 }));
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("the reckoning sounds the same for everybody who is not falling", () => {
    let nights = 0;
    for (const seed of [3, 11, 28]) {
      const { heard, s } = listen(8, seed, seatsOf(8));
      for (const r of s.reports) {
        const logs = seatsOf(8)
          .filter((id) => id !== r.thrownId)
          .map((id) => heard.get(id)!.filter((h) => h.phase === "RECKONING" && h.day === r.day && !PRIVATE.test(h.what)).map((h) => `${h.at} ${h.what}`).join("\n"));
        expect(new Set(logs).size, `day ${r.day}\n${logs.join("\n---\n")}`).toBe(1);
        nights++;
      }
    }
    expect(nights).toBeGreaterThan(5);
    expect([...desk.unknown]).toEqual([]);
  });

  it("a glutton's speakers say what an inmate's would", () => {
    for (const seed of [5, 17]) {
      const seats = seatsOf(8);
      const open = listen(8, seed, seats);
      const hidden = listen(8, seed, seats, true);
      for (const id of seats) {
        const clean = (h: Heard[]): string[] => h.filter((x) => !PRIVATE.test(x.what)).map((x) => `${x.at} ${x.what}`);
        const [a, b] = [clean(open.heard.get(id)!), clean(hidden.heard.get(id)!)];
        // A hollow plate replaces the normal one for whoever was fooled, and only for them
        const fooled = open.heard.get(id)!.filter((x) => kind(x) === "playHollowPlate").length;
        const extra = b.filter((x) => !a.includes(x));
        expect(extra.length, extra.join("\n")).toBe(fooled);
        expect(a.filter((x) => !b.includes(x))).toEqual([]);
      }
    }
  });

  it("keeps the beats of the throw in order and never plays a morning twice", () => {
    const { heard } = listen(8, 3, ["p2"]);
    const all = heard.get("p2")!;
    const days = new Set(all.map((h) => h.day));
    for (const day of days) {
      const beats = all.filter((h) => h.day === day && h.phase === "RECKONING").map(kind);
      const order = ["playHush", "playPush", "playLongFall", "playStamp", "playVerdict"].map((k) => beats.indexOf(k)).filter((i) => i >= 0);
      expect(order).toEqual([...order].sort((a, b) => a - b));
      for (const once of ["playDay", "playRoster", "playBoard", "playScale", "playVerdict", "playGas"]) {
        expect(all.filter((h) => h.day === day && kind(h) === once).length, `${once} on day ${day}`).toBeLessThanOrEqual(1);
      }
    }
    expect(all.filter((h) => kind(h) === "playWin")).toHaveLength(1);
    if (process.env.PIT_LOG) console.log(all.filter((h) => !/setDread|playTick|Heartbeat/.test(h.what)).map((h) => `${h.day} ${h.phase} ${(h.at / 1000).toFixed(1)} ${h.what}`).join("\n"));
  });
});
