import { vi, afterEach, beforeEach, describe, expect, it } from "vitest";
import { mut, scenario, setupFakes, teardownFakes } from "../helpers";

beforeEach(() => setupFakes(9));
afterEach(teardownFakes);

/** The Slab is on LVL 01; `a` and `b` wait together on LVL 02. */
async function waiting() {
  const s = await scenario(6);
  const act = (name: string, who: any, args: object = {}) =>
    s.t.mutation(mut(`downtime:${name}`), { roomId: s.roomId, sessionId: who.sessionId, ...args });
  const run = async (name: string, args: object) => await s.t.mutation(mut(`downtime:${name}`), args);
  const elapse = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await s.t.finishInProgressScheduledFunctions();
  };
  const a = await s.at(2, 0);
  const b = await s.at(2, 1);
  await s.patch(a._id, { energy: 50 });
  await s.patch(b._id, { energy: 50 });
  return { s, act, run, elapse, a, b };
}

describe("room activities", () => {
  it("decides the result after the wait, and a repeated finish does nothing", async () => {
    const { s, act, run, elapse, a } = await waiting();
    await act("startActivity", a, { kind: "REST" });
    const { id } = (await s.get(a)).activity!;
    expect((await s.state(a)).self.activity).toMatchObject({ kind: "REST" });
    await run("finishActivity", { playerId: a._id, activityId: "stale" });
    expect((await s.get(a)).energy).toBe(50);
    await elapse(3500);
    await run("finishActivity", { playerId: a._id, activityId: id });
    expect(await s.get(a)).toMatchObject({ energy: 65, restedToday: true, freeActionsUsed: ["REST"] });
    expect((await s.state(a)).self).toMatchObject({ activity: null, freeActionsLeft: 2 });
  });

  it.each([
    ["the Slab arrives", async (s: any) => await s.patch(s.roomId, { slabFloor: 2 })],
    ["the phase changes", async (s: any) => await s.phase("PURGE")],
    ["a blow lands", async (s: any, a: any) => await s.patch(a._id, { hp: 50 })],
    ["they die", async (s: any, a: any) => await s.patch(a._id, { alive: false })],
  ])("costs nothing when %s first", async (_name, disturb) => {
    const { s, act, elapse, a } = await waiting();
    await act("startActivity", a, { kind: "LISTEN" });
    await disturb(s, a);
    await elapse(3500);
    expect(await s.get(a)).toMatchObject({ energy: 50 });
    expect((await s.get(a)).freeActionsUsed ?? []).toEqual([]);
  });

  it("cancels when the live position has left the spot", async () => {
    const { s, act, elapse, a } = await waiting();
    await act("startActivity", a, { kind: "LISTEN" });
    await elapse(1000);
    await s.t.mutation(mut("game:updatePlayerPosition"), {
      roomId: s.roomId, sessionId: a.sessionId, x: 0, y: 150, facing: "UP",
    });
    await elapse(2500);
    expect((await s.get(a)).energy).toBe(50);
  });

  it("keeps restAtBunk as an alias on the same budget", async () => {
    const { s, elapse, a } = await waiting();
    await s.call("restAtBunk", a);
    await elapse(3500);
    expect((await s.get(a)).freeActionsUsed).toEqual(["REST"]);
  });

  it("refuses when the Slab is here, restrained, holding a plate or out of actions", async () => {
    const { s, act, a } = await waiting();
    const search = () => act("startActivity", a, { kind: "SEARCH" });
    await expect(act("startActivity", await s.at(1, 0), { kind: "SEARCH" })).rejects.toThrow("SLAB");
    await s.patch(a._id, { restrainedUntil: Date.now() + 60_000 });
    await expect(search()).rejects.toThrow("RESTRAINED");
    await s.patch(a._id, { restrainedUntil: 0, pendingThermal: true });
    await expect(search()).rejects.toThrow("HOT PLATE");
    await s.patch(a._id, { pendingThermal: false, freeActionsUsed: ["REST", "WASH", "LISTEN"] });
    await expect(search()).rejects.toThrow("NO ACTIONS LEFT");
  });
});

describe("looking", () => {
  it("shows the next cell without secrets and tells the watched nothing but a direction", async () => {
    const { s, act, a } = await waiting();
    const above = await s.at(1, 0);
    await act("lookAt", a, { direction: "ABOVE" });
    const view = await s.state(a);
    expect(view.look).toMatchObject({ direction: "ABOVE", floor: 1, slabHere: true });
    expect(view.look.inmates).toHaveLength(2);
    expect((await s.state(above)).watchedFrom).toEqual(["BELOW"]);
    expect(JSON.stringify(await s.state(above))).not.toContain("EYES");
    await expect(act("startActivity", a, { kind: "SEARCH" })).rejects.toThrow("LOOK BACK");
    await s.patch(s.roomId, { slabFloor: 2 });
    expect((await s.state(a)).look).toBeNull();
    expect((await s.state(above)).watchedFrom).toEqual([]);
  });

  it("gives an eyewitness a private name they can accuse on", async () => {
    const { s, act, a } = await waiting();
    const thief = await s.at(1, 0);
    const owner = await s.at(3, 0);
    await s.patch(thief._id, { hunger: 10 });
    await act("lookAt", a, { direction: "ABOVE" });
    const dish = (await s.room()).tableDishes.find((d: any) => d.ownerId === owner._id);
    await s.call("takeRation", thief, { dishId: dish.id });
    const saw = (await s.events()).filter((e) => e.text.startsWith("EYEWITNESS"));
    expect(saw).toHaveLength(1);
    expect(saw[0]).toMatchObject({ visibleOnlyTo: a._id });
    expect((await s.get(thief)).caughtToday).toBeFalsy();
  });
});

describe("bones", () => {
  it("hides the other throw until both are in", async () => {
    const { s, act, a, b } = await waiting();
    await act("offerBones", a);
    await act("respondBones", b, { accept: true });
    await act("pickBones", a, { pick: "SKULL" });
    expect((await s.state(b)).bones).toMatchObject({ status: "PICKING", ownPick: null, opponentPick: null });
    await act("pickBones", b, { pick: "RIB" });
    expect((await s.state(b)).bones).toMatchObject({ status: "DONE", opponentPick: "SKULL", result: "LOST" });
    expect([(await s.get(a)).energy, (await s.get(b)).energy]).toEqual([60, 40]);
  });

  it("lapses unanswered, and stale timers change nothing", async () => {
    const { s, act, run, elapse, a, b } = await waiting();
    await act("offerBones", a);
    const bonesId = (await s.room()).bones[0].id;
    await elapse(6500);
    expect((await s.room()).bones).toEqual([]);
    await run("expireBones", { roomId: s.roomId, bonesId, stage: "OFFERED" });
    await run("botBones", { roomId: s.roomId, bonesId });
    await expect(act("respondBones", b, { accept: true })).rejects.toThrow("NO WAGER");
    await expect(act("offerBones", a)).rejects.toThrow("ONE BONES OFFER");
    expect((await s.get(a)).energy).toBe(50);
  });

  it("forfeits the side that never throws", async () => {
    const { s, act, elapse, a, b } = await waiting();
    await act("offerBones", a);
    await act("respondBones", b, { accept: true });
    await act("pickBones", b, { pick: "FIST" });
    await elapse(6500);
    expect([(await s.get(a)).energy, (await s.get(b)).energy]).toEqual([40, 60]);
  });
});
