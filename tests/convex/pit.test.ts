import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import schema from "../../convex/schema";
import type { Action, PitView } from "@/game/types";

const modules = {
  ...import.meta.glob("../../convex/*.ts"),
  // convex-test only uses this path to find the functions root
  "../../convex/_generated/api.js": async () => ({}),
};
const m = (name: string) => makeFunctionReference<"mutation", any, any>(`pit:${name}`);
const q = (name: string) => makeFunctionReference<"query", any, any>(`pit:${name}`);
const A = "session-aaaa", B = "session-bbbb";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

async function room() {
  const t = convexTest(schema, modules);
  const { pitId } = await t.mutation(m("create"), { name: "ANA", session: A, look: 1, fillBots: true });
  const view = (session: string): Promise<PitView> => t.query(q("view"), { pitId, session });
  const act = (session: string, action: Action, at?: { x: number; y: number }) =>
    t.mutation(m("act"), { pitId, session, action, at });
  await t.mutation(m("join"), { code: (await view(A)).code.toLowerCase(), name: "BO", session: B, look: 2 });
  const run = async (ms: number) => {
    for (let left = ms; left > 0; left -= 250) {
      vi.advanceTimersByTime(250);
      await t.finishInProgressScheduledFunctions();
    }
  };
  return { t, pitId, view, act, run };
}

test("a hosted match runs to the end on scheduled ticks alone", async () => {
  const { view, act, run } = await room();
  expect((await view(B)).players).toHaveLength(8);
  await act(A, { type: "START" });
  const phases = new Set<string>();
  for (let i = 0; i < 800; i++) {
    await run(1000);
    const v = await view(A);
    phases.add(v.phase);
    if (v.phase === "ENDED") break;
  }
  expect([...phases]).toEqual(expect.arrayContaining(["FEED", "LIFT", "RECKONING", "ENDED"]));
  await act(A, { type: "REMATCH" });
  expect((await view(B)).phase).toBe("LOBBY");
});

test("strangers get nothing; rule errors reach the player as text", async () => {
  const { t, pitId, view, act } = await room();
  expect(await t.query(q("view"), { pitId, session: "someone-else" })).toBeNull();
  await expect(act("someone-else", { type: "START" })).rejects.toThrow(/NOT IN THIS PIT/);
  await expect(act(B, { type: "START" })).rejects.toThrow(/ONLY THE HOST/);
  await expect(t.mutation(m("join"), { code: "NOPE22", name: "X", session: "session-cccc", look: 0 })).rejects.toThrow(/NO PIT/);
  expect(JSON.stringify(await view(B))).not.toContain(A);
});

test("walking is visible in the same room only", async () => {
  const { t, pitId, act, run, view } = await room();
  const move = (session: string, x: number, floor: number) =>
    t.mutation(m("move"), { pitId, session, x, y: 150, vx: 0, vy: 0, facing: "UP", floor });
  const see = (session: string, floor: number) => t.query(q("positions"), { pitId, session, floor });
  await move(A, 120, 0);
  expect((await see(B, 0))[0].x).toBe(120);
  await act(A, { type: "START" });
  await run(10_000);
  const mine = (await view(A)).me.floor;
  await move(A, 200, mine);
  const other = (await view(B)).me.floor;
  expect(await see(B, mine)).toHaveLength(other === mine ? 1 : 0);
});
