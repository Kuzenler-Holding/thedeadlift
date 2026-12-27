import { afterEach, describe, expect, it } from "vitest";
import { lobby, scenario, setupFakes, teardownFakes, type Match } from "../helpers";

afterEach(teardownFakes);

const COVERT_ACTION =
  /LACED|AMBUSH|TENDED|STASHED|FORCE-ATE|PACT ->|CCTV|SNAG|CURED|POISONED \(|OWN DISH|RIVAL DISH|EMPTY SEAT DISH|RESTED/;

/** Everything a client may learn about others, checked against the database. */
async function auditViewer(m: Match, viewer: any) {
  const state = await m.state(viewer);
  const room = await m.room();
  const players = await m.players();
  const me = players.find((p) => p._id === viewer._id)!;
  const events = await m.events();
  const where = `day ${room.day} ${room.phase} viewer ${me.nickname}`;
  if (room.phase === "ENDED") return;

  const inmates = [...state.players, ...state.floors.flatMap((f: any) => f.inmates), state.cellmate].filter(
    (p) => p && !p.isSelf
  );
  for (const p of inmates) {
    expect([p.role, p.alignment, p.subRole, p.trust], where).toEqual([null, null, null, null]);
    for (const key of [
      "hostileActs", "poisonedPending", "poisonedLingering", "pendingThermal", "codeBroken", "gluttonQuota",
      "restedToday", "attackGateReason", "canAttackCellmate", "hasGrudgeOnCellmate", "frameUsed",
      "warrantUsedToday", "score", "rank",
      "accuseChargesLeft", "accusedToday", "scoringToday", "ledgerPoints",
      "freeActionsLeft", "freeActionsUsed", "activity",
    ]) {
      expect(p[key], `${where} ${p.nickname}.${key}`).toBeUndefined();
    }
    expect(p.lastAction, where).not.toMatch(COVERT_ACTION);
    if (p.item === "TAINTED_CAN") expect(p.itemChargesLeft, where).toBe(1);
  }
  for (const p of state.activeCctv?.inmates ?? []) {
    if (p.id !== String(me._id)) expect(p.lastAction, where).not.toMatch(COVERT_ACTION);
  }
  expect(state.dossier, where).toBeUndefined();
  expect(JSON.stringify(state), where).not.toContain("poisonedByPlayerId");
  // Downtime: nothing about who is watching or what anyone threw
  expect(JSON.stringify(state), where).not.toMatch(/botSkips|vouchedFor|fromPick|toPick|bonesOffered|fromMark/);
  for (const p of state.look?.inmates ?? []) {
    expect(Object.keys(p).sort(), where).toEqual([
      "alive", "bloodStained", "facing", "id", "lastAction", "nickname", "pose", "poseUntil",
      "posX", "posY", "repTier", "slotIndex",
    ].sort());
    expect(p.lastAction, where).not.toMatch(COVERT_ACTION);
  }
  for (const d of state.watchedFrom ?? []) expect(["ABOVE", "BELOW"], where).toContain(d);
  if (state.bones && state.bones.status !== "DONE") expect(state.bones.opponentPick, where).toBeNull();
  // Daily ledger flags never leave the server, not even the viewer's own
  expect(JSON.stringify(state), where).not.toMatch(/crimeToday|deedToday|caughtToday|stoleToday/);
  expect(state.ledger, where).toEqual({ order: room.ledgerOrder ?? 0, ravagers: room.ledgerRavagers ?? 0 });

  for (const d of state.slab.tableDishes) {
    expect(d.poisoned, where).toBeUndefined();
    if (d.eatenBy && d.eatenBy !== me.nickname) expect(d.eatenFloor, where).toBe(me.floor);
    const real = room.tableDishes.find((x: any) => x.id === d.id);
    if (d.poisonedBySelf) expect(real.poisonedByPlayerId, where).toBe(me._id);
  }

  for (const e of state.events) {
    if (e.isHallucination) continue;
    const doc = events.find((x) => x._id === e.id)!;
    if (doc.visibleOnlyTo) expect(doc.visibleOnlyTo, where).toBe(me._id);
    else expect(e.text, where).not.toMatch(/AMBUSH|PROVEN JUSTICE|GRUDGE|STARVATION RAGE|PACT HONORED|LACE|FRAME/);
  }

  for (const [channel, list] of Object.entries(state.messages) as [string, any[]][]) {
    for (const msg of list) {
      if (msg.isHallucination) continue;
      if (channel === "DEAD") expect(me.alive, where).toBe(false);
      else expect(Math.abs(msg.senderFloor - me.floor), where).toBeLessThanOrEqual(1);
    }
  }

  for (const pact of state.activePacts) {
    if (pact.status !== "BROKEN") expect([pact.fromId, pact.toId], where).toContain(String(me._id));
  }
}

describe("getRoomState over whole bot matches", () => {
  it.each([
    [8, 1, false],
    [8, 2, false],
    [12, 3, false],
    [12, 4, true],
    [5, 5, false],
  ])("%i inmates, seed %i, leaks nothing", async (count, seed, smuggler) => {
    setupFakes(seed);
    const m = await lobby({ count, allBots: true, smuggler });
    await m.start();
    let n = 0;
    await m.runUntil((r) => r.phase === "ENDED", async () => {
      const players = await m.players();
      // Rotate through viewers, and audit everyone every few steps
      const viewers = n++ % 4 === 0 ? players : [players[n % players.length]];
      for (const v of viewers) await auditViewer(m, v);
    });
  });
});

describe("covert lastAction and dish data", () => {
  it.each([
    ["ATE RIVAL DISH", "ATE PLATE"],
    ["ATE OWN DISH", "ATE PLATE"],
    ["LACED THE SLAB", "WAITING"],
    ["LACED BEEF RIBS", "WAITING"],
    ["TENDED PLATES", "WAITING"],
    ["AMBUSH STRIKE", "CROWBAR STRIKE"],
    ["AMBUSHED P1", "SHOVED P1"],
    ["TOOK PILLS (CURED)", "TOOK PILLS"],
    ["POISONED (-30 HP)", "WAITING"],
    ["STASHED UNSEALED PLATE", "WAITING"],
    ["SNAGGED LVL 01", "WAITING"],
  ])("%s reads as %s to others, true to self and after ENDED", async (real, seen) => {
    setupFakes(3);
    const s = await scenario(4);
    const actor = await s.at(1, 0);
    const other = await s.at(2, 0);
    await s.patch(actor._id, { lastAction: real });
    const read = async (viewer: any) =>
      (await s.state(viewer)).players.find((p: any) => p.id === actor._id).lastAction;
    expect(await read(actor)).toBe(real);
    expect(await read(other)).toBe(seen);
    await s.phase("ENDED", { winnerType: "ORDER_WIN" });
    expect(await read(other)).toBe(real);
  });

  it("lacing is invisible to others, and the thief is named only on their floor", async () => {
    setupFakes(4);
    const s = await scenario(4);
    const lacer = await s.at(1, 0);
    const mate = await s.at(1, 1);
    const far = await s.at(2, 0);
    await s.patch(lacer._id, { item: "TAINTED_CAN", itemChargesLeft: 1 });
    await s.call("useItem", lacer, { mode: "LACE_SLAB" });
    const dish = (await s.room()).tableDishes.find((d: any) => d.ownerId === far._id);
    await s.call("takeRation", lacer, { dishId: dish.id });
    for (const viewer of [mate, far]) await auditViewer(s, viewer);
    const eatenBy = async (viewer: any) =>
      (await s.state(viewer)).slab.tableDishes.find((d: any) => d.id === dish.id).eatenBy;
    expect(await eatenBy(mate)).toBe(lacer.nickname);
    expect(await eatenBy(far)).toBeUndefined();
  });

  it("an ambush is not announced as one", async () => {
    setupFakes(6);
    const s = await scenario(4);
    const a = await s.at(1, 0);
    await s.patch(a._id, { alignment: "RAVAGERS" });
    await s.phase("DROP", { day: 2 });
    await s.call("shoveCellmate", a);
    await auditViewer(s, await s.at(2, 0));
  });
});
