import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computeShoveKnockback } from "../../convex/game";
import { qry, scenario, setupFakes, teardownFakes } from "../helpers";

describe("player positions", () => {
  beforeEach(() => setupFakes(9));
  afterEach(teardownFakes);

  const rows = (s: Awaited<ReturnType<typeof scenario>>, floor: number): Promise<any[]> =>
    s.t.query(qry("game:getFloorPositions"), { roomId: s.roomId, floor });
  const move = { x: 150, y: 60, facing: "RIGHT", vx: 200, vy: 0, floor: 1 };

  it("knocks a victim back from where they stand, not from their spawn", async () => {
    const s = await scenario(4);
    const [attacker, victim] = [await s.at(1, 0), await s.at(1, 1)];
    await s.patch(attacker._id, { hunger: 20 });
    await s.call("updatePlayerPosition", victim, move);
    const [before] = await rows(s, 1);
    await s.call("shoveCellmate", attacker);
    const kb = computeShoveKnockback({ posX: before.x, posY: before.y });
    expect(await s.get(victim)).toMatchObject({ posX: kb.x, posY: kb.y });
    expect((await rows(s, 1))[0]).toMatchObject({ x: kb.x, y: kb.y, vx: 0 });
  });

  it("records a restrained player as stopped", async () => {
    const s = await scenario(4);
    const p = await s.at(1, 0);
    await s.call("updatePlayerPosition", p, move);
    await s.patch(p._id, { restrainedUntil: Date.now() + 5000 });
    await s.call("updatePlayerPosition", p, move);
    expect((await rows(s, 1))[0].vx).toBe(0);
  });

  it("ignores a move that was sent from another floor", async () => {
    const s = await scenario(4);
    await s.call("updatePlayerPosition", await s.at(2, 0), move);
    expect(await rows(s, 2)).toEqual([]);
  });
});
