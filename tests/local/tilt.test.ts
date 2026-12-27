import { describe, expect, test } from "vitest";
import { bolted, screenToWorld, worldToScreen, type RoomProjection } from "../../src/components/game/cellPhysics";
import { HANG, hanging } from "../../src/components/game/tableArt";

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
    const plate = bolted(150, 60, proj, 0);
    expect([foot.x, foot.y].map(Math.round)).toEqual([plate.x, plate.y].map(Math.round));
    expect(worldToScreen(150, 60, proj, 84).x).toBeCloseTo(foot.x);
  });
});
