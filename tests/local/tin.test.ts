import { describe, expect, test } from "vitest";
import { flick, newTin, stepTin, type Foot, type Tin, type TinNoise } from "@/components/game/tin";
import { ROOM, inHole } from "@/game/rules";

const DT = 1 / 60;
function play(t: Tin, seconds: number, feet: (at: number) => Foot[] = () => [], blocked = false): TinNoise[] {
  const heard: TinNoise[] = [];
  for (let i = 0; i < seconds * 60; i++) heard.push(...stepTin(t, feet(i * DT), blocked, DT, t.since + 1000 + i * DT * 1000));
  return heard;
}

describe("the tin on the floor", () => {
  test("lies still until a foot comes at it, then goes the way of the foot", () => {
    const t = newTin(2);
    const { x, y } = t;
    expect(play(t, 1)).toEqual([]);
    expect(play(t, 0.2, () => [{ x: x - 15, y, dx: -1, dy: 0 }])).toEqual([]);
    expect([t.x, t.y]).toEqual([x, y]);
    const heard = play(t, 0.2, () => [{ x: x - 15, y, dx: 1, dy: 0 }]);
    expect(heard[0].kind).toBe("KICK");
    expect(t.x).toBeGreaterThan(x + 20);
  });

  test("stays in the cell, rings off the walls and comes to rest", () => {
    for (let seed = 0; seed < 40; seed++) {
      const t = newTin(seed);
      flick(t, { x: t.x + Math.cos(seed) * 20, y: t.y + Math.sin(seed) * 20 }, 0);
      const w = ROOM.WALK;
      const heard: TinNoise[] = [];
      for (let i = 0; i < 480; i++) {
        heard.push(...stepTin(t, [], true, DT, i * DT * 1000));
        expect(t.x >= w.minX && t.x <= w.maxX && t.y >= w.minY && t.y <= w.maxY).toBe(true);
        expect(inHole(t.x, t.y, 10)).toBe(false);
      }
      expect([t.vx, t.vy, t.state]).toEqual([0, 0, "FLOOR"]);
      expect(heard.every((h) => h.kind === "WALL")).toBe(true);
    }
  });

  test("falls down an open hole once, and another one rolls in", () => {
    const t = newTin(1);
    flick(t, { x: t.x * 1.2, y: t.y * 1.2 }, 0);
    const heard: TinNoise[] = [];
    let clock = 0;
    const run = (s: number) => { for (let i = 0; i < s * 60; i++) heard.push(...stepTin(t, [], false, DT, (clock += DT * 1000))); };
    run(1.5);
    expect(t.state).toBe("AWAY");
    expect(heard.filter((h) => h.kind === "DROP")).toHaveLength(1);
    expect(flick(t, { x: 0, y: 0 }, clock)).toBeNull();
    run(9);
    expect(t.state).toBe("FLOOR");
    expect(inHole(t.x, t.y)).toBe(false);
  });
});
