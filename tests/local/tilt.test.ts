import { describe, expect, test } from "vitest";
import { roll, screenToWorld, worldToScreen, type RoomProjection } from "../../src/components/game/cellPhysics";
import { HANG, hanging, strandAt } from "../../src/components/game/rigging";

const flat: RoomProjection = { cx: 700, cy: 460, baseScale: 1.4, camX: 12, camY: -8 };

describe("a lift with one rope", () => {
  const proj = { ...flat, tilt: hanging(1, 2) };
  test("hangs down on the side whose rope is gone, and level with both", () => {
    expect(hanging(0, 2)).toBe(0);
    expect(hanging(1, 2)).toBe(HANG);
    expect(worldToScreen(200, 0, proj).y).toBeGreaterThan(worldToScreen(-200, 0, proj).y + 50);
  });
  test("a tap still finds the spot it lands on", () => {
    for (const [x, y] of [[0, 0], [200, 90], [-180, -120], [40, 170]]) {
      const at = worldToScreen(x, y, proj);
      const back = screenToWorld(at.x, at.y, proj);
      expect(Math.hypot(back.x - x, back.y - y)).toBeLessThan(1);
    }
  });
  test("feet stay on what is bolted down, heads stay above the feet", () => {
    const foot = worldToScreen(150, 60, proj);
    const plate = roll(worldToScreen(150, 60, flat), proj);
    expect([foot.x, foot.y].map(Math.round)).toEqual([plate.x, plate.y].map(Math.round));
    expect(worldToScreen(150, 60, proj, 84).x).toBeCloseTo(foot.x);
  });
  test("slides along the rope that is left until its knot jams, on the high side only", () => {
    const up = (p: { x: number; y: number }) => ({ x: p.x, y: p.y - 900 });
    for (const open of [0, 1]) {
      // Rope 0 breaks on the right, so rope 1 is the one that holds
      const slack = (on: RoomProjection, side: number) => {
        const s = strandAt(on, 1, side, open, up);
        return Math.hypot(s.knot.x - s.a.x, s.knot.y - s.a.y) / s.w;
      };
      expect(slack(proj, -1)).toBeLessThan(3);
      expect(slack(flat, -1)).toBeGreaterThan(slack(proj, -1) + 1);
      expect(slack(flat, 1)).toBeCloseTo(slack(flat, -1), 0);
      expect(slack(proj, 1)).toBeGreaterThan(slack(flat, 1) + 1);
    }
  });
});
