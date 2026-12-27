import { describe, expect, test } from "vitest";
import {
  advance, alive, applyAction, byId, comeBack, createGame, joinGame, leaveGame, loadOf, nextWake, slabFloor, weigh, whereIs,
} from "@/game/engine";
import { INMATE_ARCHETYPES } from "@/components/game/inmateAppearance";
import { INMATE_JOBS, RULES, boardingMs, gluttonCount, inHole, jobCount, maybeCount, rosterFor, trickCount } from "@/game/rules";
import { viewFor } from "@/game/view";
import { startBots } from "../playOut";
import { feeding, lobby, nextDay, now, onFloor, setRoles, stand, toStage, vote } from "../pit";

describe("lobby", () => {
  test("bots fill to the default and make room for people", () => {
    const s = createGame({ code: "T", name: "can", session: "a", look: 0, fillBots: true, seed: 1, now: 0 });
    expect(s.players).toHaveLength(RULES.DEFAULT_PLAYERS);
    joinGame(s, { name: "can", session: "b", look: 1, now: 0 });
    expect(s.players).toHaveLength(RULES.DEFAULT_PLAYERS);
    expect(new Set(s.players.map((p) => p.name)).size).toBe(s.players.length);
    expect(joinGame(s, { name: "x", session: "b", look: 1, now: 0 }).name).toBe("CAN 2");
  });
  test("needs enough people and a host", () => {
    const s = lobby(3);
    expect(() => applyAction(s, "p1", { type: "START" }, 0)).toThrow();
    expect(() => applyAction(lobby(5), "p2", { type: "START" }, 0)).toThrow();
  });
  test("Turkish names survive", () => {
    expect(joinGame(lobby(1), { name: "Çağrı", session: "q", look: 0, now: 0 }).name).toBe("ÇAĞRI");
  });
});

describe("looks", () => {
  test("there is a body for every look the rules allow, and bots wear all of them", () => {
    expect(INMATE_ARCHETYPES).toHaveLength(RULES.LOOKS);
    expect(new Set(INMATE_ARCHETYPES.map((a) => a.id)).size).toBe(RULES.LOOKS);
    const room = (seed: number) => createGame({ code: "T", name: "can", session: "a", look: 0, fillBots: true, seed, now: 0 });
    const worn = new Set(Array.from({ length: 60 }, (_, i) => room(i + 1).players.map((p) => p.look)).flat());
    expect(worn.size).toBe(RULES.LOOKS);
  });
});

describe("the slab", () => {
  test("eating takes time, feeds you, and is counted against the cell", () => {
    const s = feeding();
    advance(s, s.slabNextAt);
    const f = slabFloor(s);
    const p = onFloor(s, f)[0];
    stand(p, 140, 60);
    applyAction(s, p.id, { type: "EAT" }, now(s));
    expect(p.ateToday).toBe(0);
    advance(s, now(s) + RULES.EAT_MS);
    expect(p.ateToday).toBe(1);
    expect(p.life).toBe(RULES.LIFE_START + RULES.LIFE_PER_PLATE);
    advance(s, s.slabNextAt);
    expect(s.counts[f - 1]).toEqual({ came: 6, left: 5 });
    expect(p.saw).toEqual({ floor: f, came: 6, left: 5 });
  });
  test("the slab leaving takes a half-eaten plate with it", () => {
    const s = feeding();
    advance(s, s.slabNextAt);
    const p = onFloor(s, slabFloor(s))[0];
    stand(p, 140, 60);
    advance(s, s.slabNextAt - 200);
    applyAction(s, p.id, { type: "EAT" }, now(s));
    advance(s, now(s) + RULES.EAT_MS);
    expect(p.ateToday).toBe(0);
    expect(s.plates.every((x) => x.state === "FULL")).toBe(true);
  });
  test("nobody eats out of reach or on another level", () => {
    const s = feeding();
    advance(s, s.slabNextAt);
    const [a] = onFloor(s, slabFloor(s));
    stand(a, 280, 200);
    expect(() => applyAction(s, a.id, { type: "EAT" }, now(s))).toThrow(/CLOSER/);
    const [b] = onFloor(s, slabFloor(s) + 1);
    expect(() => applyAction(s, b.id, { type: "EAT" }, now(s))).toThrow(/NO FOOD HERE/);
  });
  test("one ride is one level, and riders do not eat", () => {
    const s = feeding(9);
    advance(s, s.slabNextAt);
    const p = onFloor(s, 1)[0];
    stand(p, 140, 60);
    applyAction(s, p.id, { type: "RIDE", on: true }, now(s));
    expect(() => applyAction(s, p.id, { type: "EAT" }, now(s))).toThrow(/RIDERS/);
    advance(s, s.slabNextAt);
    expect(() => applyAction(s, p.id, { type: "RIDE", on: false }, now(s))).toThrow();
    advance(s, s.slabNextAt);
    expect([p.floor, p.riding]).toEqual([2, false]);
    expect(inHole(p.x, p.y)).toBe(false);
    stand(p, 140, 60);
    expect(() => applyAction(s, p.id, { type: "EAT" }, now(s))).toThrow(/RIDERS/);
    expect(() => applyAction(s, p.id, { type: "RIDE", on: true }, now(s))).toThrow(/ONE RIDE/);
  });
  test("every level, the last one included, knows what the slab left with", () => {
    const s = feeding(8);
    toStage(s, "TALK");
    expect(s.reports[0].board.flatMap((r) => r.oaths.map((o) => o.left))).toEqual(Array(8).fill(8));
  });
  test("as many plates as mouths", () => {
    expect(feeding(8).platesToday).toBe(8);
  });
  test("a forged plate counts as full, feeds nobody, and only the eater learns it", () => {
    const s = feeding(9);
    advance(s, s.slabNextAt);
    const [f, x] = onFloor(s, 1);
    setRoles(s, [f.id]);
    f.job = "FORGER";
    stand(f, 140, 60);
    expect(() => applyAction(s, f.id, { type: "FORGE" }, now(s))).toThrow(/NO EMPTY/);
    applyAction(s, f.id, { type: "EAT" }, now(s));
    advance(s, now(s) + RULES.EAT_MS);
    applyAction(s, f.id, { type: "FORGE" }, now(s));
    const fake = s.plates.find((p) => p.fake)!;
    expect(viewFor(s, x.id, now(s), "r")!.slab.plates!.every((p) => p.state === "FULL" && !("fake" in p))).toBe(true);
    stand(x, 140, 60);
    applyAction(s, x.id, { type: "EAT", plateId: fake.id }, now(s));
    advance(s, now(s) + RULES.EAT_MS);
    expect([x.ateToday, x.life, x.intel.map((i) => i.kind)]).toEqual([0, RULES.LIFE_START, ["FAKE_PLATE"]]);
    expect(() => applyAction(s, f.id, { type: "FORGE" }, now(s))).toThrow(/ONCE A DAY/);
  });
});

describe("shoving", () => {
  test("into the open hole drops one level; at the bottom they hang on, and only a second push drops them", () => {
    const s = feeding(9);
    const [a, b] = onFloor(s, 1);
    stand(a, 235, 0); stand(b, 175, 0);
    applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    expect(b.floor).toBe(2);
    expect(b.life).toBe(RULES.LIFE_START - RULES.LIFE_FALL);
    expect(() => applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 0, y: 0, tx: 0, ty: 0 }, now(s))).toThrow();
    const [c, d] = onFloor(s, s.floors);
    stand(c, 235, 0); stand(d, 175, 0);
    applyAction(s, c.id, { type: "SHOVE", targetId: d.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    const again = () => applyAction(s, c.id, { type: "SHOVE", targetId: d.id, x: 180, y: 0, tx: d.x, ty: d.y }, now(s));
    const seen = () => viewFor(s, c.id, now(s), "r")!.players.find((p) => p.id === d.id)!.doing;
    expect([d.alive, d.life, seen()]).toEqual([true, RULES.LIFE_START, "HANG"]);
    expect(again).toThrow(/WAIT/);
    // Day one: the second push costs skin, not the life
    advance(s, now(s) + RULES.HANG_SHOVE_MS);
    again();
    expect([d.alive, d.life, d.hangUntil]).toEqual([true, RULES.LIFE_START - RULES.LIFE_FALL, 0]);
    s.day = 2;
    c.shoveReadyAt = d.stunUntil = 0;
    d.hangUntil = now(s) + 1;
    again();
    expect(d.death?.cause).toBe("FELL");
    expect(c.shoveReadyAt - now(s)).toBe(RULES.SHOVE_KILL_COOLDOWN_MS);
    // Upstairs they hear a scream, not a name
    const up = viewFor(s, a.id, now(s), "r")!;
    expect(up.players.find((p) => p.id === d.id)).toMatchObject({ alive: true, death: null, role: null });
    expect(up.events.some((e) => e.kind === "SCREAM" && !e.targetId && !e.actorId)).toBe(true);
    expect(up.events.some((e) => e.targetId === d.id)).toBe(false);
  });
  test("a hand pulls them back up; alone they climb out after a while; the slab catches them too", () => {
    for (const how of ["PULL", "WAIT", "SLAB"]) {
      const s = feeding(9);
      const [c, d, e] = onFloor(s, s.floors);
      stand(c, 235, 0); stand(d, 175, 0); stand(e, -280, 0);
      applyAction(s, c.id, { type: "SHOVE", targetId: d.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
      expect(() => applyAction(s, e.id, { type: "PULL", targetId: d.id }, now(s))).toThrow(/CLOSER/);
      stand(e, d.x + 30, d.y);
      if (how === "PULL") applyAction(s, e.id, { type: "PULL", targetId: d.id }, now(s));
      if (how === "WAIT") advance(s, now(s) + RULES.HANG_MS);
      if (how === "SLAB") {
        s.slabStop = s.floors - 1;
        s.slabNextAt = now(s) + 10;
        advance(s, now(s) + 10);
      }
      expect([d.alive, d.hangUntil, d.life]).toEqual([true, 0, RULES.LIFE_START]);
      expect(s.events.at(how === "SLAB" ? -2 : -1)).toMatchObject({ kind: "PULL", targetId: d.id });
      expect(() => applyAction(s, e.id, { type: "PULL", targetId: d.id }, now(s))).toThrow(/NOBODY/);
    }
  });
  test("with the slab in the hole you only stumble", () => {
    const s = feeding(9);
    advance(s, s.slabNextAt);
    const [a, b] = onFloor(s, slabFloor(s));
    stand(a, 235, 0); stand(b, 175, 0);
    applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    expect(b.floor).toBe(a.floor);
    expect(inHole(b.x, b.y)).toBe(false);
  });
});

describe("the lift", () => {
  test("oaths open together; silence writes down the truth; numbers that do not meet are marked", () => {
    const s = feeding(9);
    setRoles(s, ["p1", "p2"]);
    toStage(s, "SWEAR");
    const [top, mid] = s.reports[0].board.map((r) => r.slept.map((id) => byId(s, id)!));
    const liar = top[0];
    applyAction(s, liar.id, { type: "SWEAR", came: 9, left: 7 }, now(s));
    expect(viewFor(s, mid[0].id, now(s), "r")!.report!.board.every((r) => r.oaths.length === 0)).toBe(true);
    expect(viewFor(s, mid[0].id, now(s), "r")!.players.find((p) => p.id === liar.id)!.sworn).toBe(true);
    expect(() => applyAction(s, liar.id, { type: "SWEAR", came: 1.5, left: 0 }, now(s))).toThrow();
    advance(s, s.phaseEndsAt);
    expect(s.stage).toBe("TALK");
    const board = s.reports[0].board;
    expect(board[0].oaths.find((o) => o.id === liar.id)).toEqual({ id: liar.id, came: 9, left: 7 });
    expect(board[0].oaths.filter((o) => o.left === 9)).toHaveLength(2);
    expect([board[0].clash, board[0].clashAbove, board[1].clash, board[1].clashAbove]).toEqual([true, false, false, false]);
  });
  test("the table comes back up first: nobody swears before everybody is on it, and it costs no time to swear", () => {
    const s = startBots(8, 5);
    Object.assign(byId(s, "p1")!, { bot: false, brain: null });
    toStage(s, "SWEAR");
    const on = s.phaseStartedAt + boardingMs(s.day);
    expect(s.phaseEndsAt - on).toBe(RULES.SWEAR_MS);
    advance(s, on);
    expect(alive(s).filter((p) => p.oath)).toEqual([]);
    advance(s, on + 6000);
    expect(alive(s).filter((p) => p.oath).length).toBeGreaterThan(3);
  });
  test("a whole cell lying together breaks against the level below", () => {
    const s = feeding(9);
    setRoles(s, ["p1", "p2"]);
    toStage(s, "SWEAR");
    for (const id of s.reports[0].board[0].slept) applyAction(s, id, { type: "SWEAR", came: 9, left: 5 }, now(s));
    advance(s, s.phaseEndsAt);
    const board = s.reports[0].board;
    expect([board[0].clash, board[1].clashAbove]).toEqual([false, true]);
  });
  test("everyone ready skips the talk", () => {
    const s = feeding();
    toStage(s, "TALK");
    alive(s).slice(1).forEach((p) => applyAction(s, p.id, { type: "READY", on: true }, now(s)));
    expect(s.phaseEndsAt - s.stageStartedAt).toBe(RULES.TALK_MS);
    expect(viewFor(s, "p1", now(s), "r")!.waitingFor).toBe(1);
    applyAction(s, "p1", { type: "READY", on: true }, now(s));
    expect(s.phaseEndsAt).toBe(now(s) + RULES.READY_GRACE_MS);
  });
  test("glutton thrown climbs two; innocent thrown climbs none and snaps a cable; two snaps lose it", () => {
    const s = feeding(8);
    setRoles(s, ["p1"]);
    s.gluttonsDealt = 1;
    const voters = alive(s).map((p) => p.id);
    const [i1, i2] = voters.filter((id) => id !== "p1");
    toStage(s, "POINT");
    vote(s, i1, voters.filter((id) => id !== i1).slice(0, 4));
    toStage(s, "LAST_WORDS");
    expect(s.doomed).toBe(i1);
    advance(s, s.phaseEndsAt);
    expect(s.reports[0]).toMatchObject({ outcome: "WRONG", climbed: 0, thrownId: i1, thrownRole: "INMATE" });
    expect([s.snapped, s.height]).toEqual([1, 0]);
    nextDay(s);
    alive(s).forEach((p) => (p.life = 100));
    toStage(s, "POINT");
    vote(s, i2, alive(s).map((p) => p.id).filter((id) => id !== i2).slice(0, 4));
    while (s.phase !== "ENDED" && s.day === 2) advance(s, nextWake(s));
    expect([s.phase, s.winner]).toEqual(["ENDED", "GLUTTONS"]);
    expect(s.winReason).toMatch(/CABLE/);
  });
  test("last words: a finger may be taken back, never swung", () => {
    const s = feeding(8);
    setRoles(s, ["p1", "p2"]);
    toStage(s, "POINT");
    const ids = alive(s).map((p) => p.id);
    const [victim, a, b, c, d] = ids;
    vote(s, victim, [a, b, c]);
    toStage(s, "LAST_WORDS");
    expect(() => applyAction(s, d, { type: "POINT", target: a }, now(s))).toThrow(/TOO LATE/);
    expect(() => applyAction(s, d, { type: "SAY", text: "do it" }, now(s))).toThrow(/LET THEM SPEAK/);
    applyAction(s, victim, { type: "SAY", text: "it was not me" }, now(s));
    applyAction(s, a, { type: "POINT", target: null }, now(s));
    advance(s, s.phaseEndsAt);
    expect(s.phase).toBe("RECKONING");
    expect(s.reports[0].thrownId).toBeUndefined();
  });
  test("too heavy and nobody thrown crawls one level and hurts everyone; the last night counts double", () => {
    for (const day of [1, RULES.MAX_DAYS]) {
      const s = feeding(8);
      setRoles(s, ["p1", "p2"]);
      s.day = day;
      toStage(s, "POINT");
      expect(s.reports[0].load).toBe("HOLDS");
      s.reports[0].load = "HEAVY";
      const life = alive(s)[0].life;
      advance(s, s.phaseEndsAt);
      expect(s.reports[0]).toMatchObject({ outcome: "STRAINED", climbed: day === 1 ? 1 : 2 });
      expect(alive(s)[0].life).toBe(life - RULES.LIFE_STRAINED);
    }
  });
  test("one plate each and it holds; a glutton's plate weighs double; an empty stomach makes up for one", () => {
    const s = feeding();
    setRoles(s, []);
    const all = alive(s);
    all.forEach((p) => (p.ateToday = 1));
    expect(weigh(all).loadKg).toBe(weigh(all).limitKg);
    all[0].role = "GLUTTON";
    expect(weigh(all).loadKg - weigh(all).limitKg).toBe(RULES.KG_PLATE);
    expect(loadOf(all)).toBe("HEAVY");
    for (const p of all.slice(0, 3)) p.role = "GLUTTON";
    expect(loadOf(all)).toBe("CRUSHING");
    for (const p of all.slice(1, 3)) p.role = "INMATE";
    all[1].ateToday = 0;
    expect(weigh(all).loadKg).toBe(weigh(all).limitKg);
  });
  test("most fingers goes over; a tie saves everyone", () => {
    for (const tie of [false, true]) {
      const s = feeding();
      setRoles(s, ["p2", "p3"]);
      toStage(s, "POINT");
      const ids = alive(s).map((p) => p.id);
      const [a, b, c, d, e] = ids;
      applyAction(s, a, { type: "POINT", target: b }, now(s));
      applyAction(s, c, { type: "POINT", target: b }, now(s));
      if (tie) for (const x of [d, e]) applyAction(s, x, { type: "POINT", target: a }, now(s));
      expect(viewFor(s, a, now(s), "r")!.goingOver).toBe(tie ? null : b);
      while (s.phase === "LIFT") advance(s, nextWake(s));
      expect(s.players.filter((p) => p.death?.cause === "THROWN").map((p) => p.id)).toEqual(tie ? [] : [b]);
    }
  });
});

describe("jobs", () => {
  test("every glutton gets a cover nobody else has", () => {
    for (const n of [4, 6, 8, 9, 10, 12]) for (let seed = 1; seed < 9; seed++) {
      const s = lobby(n, seed);
      applyAction(s, "p1", { type: "START" }, 0);
      const jobs = s.players.filter((p) => p.role === "INMATE" && p.job !== "NONE" && p.job !== "BAIT").map((p) => p.job);
      const covers = s.players.filter((p) => p.role === "GLUTTON").map((p) => p.cover!);
      expect(jobs).toHaveLength(jobCount(n));
      expect(new Set([...jobs, ...covers]).size).toBe(jobs.length + covers.length);
      expect(covers.every((c) => INMATE_JOBS.some((j) => j === c))).toBe(true);
    }
  });
  test("the weigher reads a glutton's single plate as heavy, once a night, up close", () => {
    const s = feeding(6);
    setRoles(s, ["p2", "p3"]);
    byId(s, "p1")!.job = "WEIGHER";
    toStage(s, "TALK");
    byId(s, "p2")!.ateToday = 1;
    stand(byId(s, "p1")!, 0, 0);
    stand(byId(s, "p2")!, 0, 150);
    stand(byId(s, "p1")!, 0, -149);
    expect(() => applyAction(s, "p1", { type: "WEIGH", targetId: "p2" }, now(s))).toThrow(/NEXT TO/);
    stand(byId(s, "p1")!, 0, 90);
    applyAction(s, "p1", { type: "WEIGH", targetId: "p2" }, now(s));
    expect(byId(s, "p1")!.intel.at(-1)).toMatchObject({ kind: "WEIGHED_HEAVY", targetId: "p2" });
    expect(() => applyAction(s, "p1", { type: "WEIGH", targetId: "p2" }, now(s))).toThrow(/ONCE/);
    expect(() => applyAction(s, "p4", { type: "WEIGH", targetId: "p2" }, now(s))).toThrow(/NOT YOUR JOB/);
  });
  test("the clerk counts one person's plates, and a glutton's plate counts as one", () => {
    const s = feeding(6);
    setRoles(s, ["p2", "p3"]);
    byId(s, "p1")!.job = "CLERK";
    toStage(s, "TALK");
    byId(s, "p2")!.ateToday = 1;
    applyAction(s, "p1", { type: "CHECK", targetId: "p2" }, now(s));
    expect(byId(s, "p1")!.intel.at(-1)).toMatchObject({ kind: "COUNTED", targetId: "p2", n: 1 });
  });
  test("a stone weighs a plate, reads as heavy, and its owner only finds it the next morning", () => {
    const s = feeding(6);
    setRoles(s, ["p2", "p3"]);
    const [smuggler, other] = onFloor(s, 1);
    const weigher = s.players.find((p) => p.floor !== 1)!;
    setRoles(s, [smuggler.id]);
    smuggler.job = "SMUGGLER";
    weigher.job = "WEIGHER";
    stand(smuggler, 200, 0); stand(other, -200, 0);
    const put = () => applyAction(s, smuggler.id, { type: "STONE", targetId: other.id }, now(s));
    expect(put).toThrow(/CLOSER/);
    stand(other, 280, 0);
    put();
    expect(put).toThrow(/ONCE A DAY/);
    expect(() => applyAction(s, other.id, { type: "STONE", targetId: smuggler.id }, now(s))).toThrow(/GLUTTONS/);
    expect(JSON.stringify(viewFor(s, other.id, now(s), "r"))).not.toMatch(/"STONE"|PLANTED|"stone"/);
    other.ateToday = 1;
    expect(weigh([other]).loadKg - weigh([other]).limitKg).toBe(RULES.KG_PLATE);
    toStage(s, "TALK");
    expect(other.intel).toEqual([]);
    expect(JSON.stringify(viewFor(s, other.id, now(s), "r"))).not.toMatch(/"STONE"|PLANTED|"stone"/);
    stand(weigher, other.x, other.y);
    other.ateToday = 1;
    applyAction(s, weigher.id, { type: "WEIGH", targetId: other.id }, now(s));
    expect(weigher.intel.at(-1)!.kind).toBe("WEIGHED_HEAVY");
    nextDay(s);
    expect([other.stone, smuggler.plantedToday]).toEqual([false, null]);
    expect(other.intel).toMatchObject([{ kind: "STONE", day: 2 }]);
  });
  test("the bait beats everybody, but only when thrown with two plates inside, and not on day one", () => {
    for (const [plates, day] of [[1, 2], [2, 1], [2, 2]]) {
      const won = plates === 2 && day === 2;
      const s = feeding(9);
      setRoles(s, ["p2", "p3", "p4"]);
      byId(s, "p1")!.job = "BAIT";
      if (day > 1) s.day = day;
      toStage(s, "POINT");
      byId(s, "p1")!.ateToday = plates;
      vote(s, "p1", ["p5", "p6", "p7"]);
      while (s.phase === "LIFT") advance(s, nextWake(s));
      expect(s.reports[0]).toMatchObject({ thrownId: "p1", thrownJob: "BAIT", outcome: "WRONG" });
      expect(s.phase).toBe("RECKONING");
      expect(viewFor(s, "p5", now(s), "r")!.baitWon).toBe(won ? "p1" : null);
      nextDay(s);
      expect([s.phase, s.winner]).toEqual(won ? ["ENDED", "BAIT"] : ["WAKE", null]);
    }
  });
  test("the roster everybody sees fits what was dealt, at every size", () => {
    for (const n of [4, 5, 6, 8, 9, 10, 12]) for (let seed = 1; seed < 12; seed++) {
      const s = lobby(n, seed);
      applyAction(s, "p1", { type: "START" }, 0);
      const r = rosterFor(n);
      const jobs = (role: string) => s.players.filter((p) => p.role === role && p.job !== "NONE").map((p) => p.job);
      expect(s.players.filter((p) => p.role === "GLUTTON")).toHaveLength(r.gluttons);
      expect(r.inmates + r.gluttons).toBe(n);
      expect(jobs("GLUTTON")).toHaveLength(trickCount(n));
      expect(jobs("GLUTTON").every((j) => r.gluttonJobs.includes(j))).toBe(true);
      for (const j of jobs("INMATE")) expect(j === "BAIT" ? r.maybeBait : r.inmateJobs.includes(j)).toBe(true);
    }
  });
  test("the deck tells the truth about what is sure, hides one job from seven players on, and backs every cover", () => {
    let hiddenOnes = new Set<string>();
    for (const n of [4, 5, 6, 7, 8, 9, 10, 12]) for (let seed = 1; seed < 40; seed++) {
      const s = lobby(n, seed);
      applyAction(s, "p1", { type: "START" }, 0);
      const dealt = s.players.map((p) => p.job as string).filter((j) => j !== "NONE");
      const { sure, maybe, hidden } = s.deck;
      const shown: string[] = [...sure, ...maybe];
      expect(new Set(shown).size).toBe(shown.length);
      expect(sure.length).toBe(n <= 5 ? 1 : 2);
      expect(sure.every((j) => dealt.includes(j))).toBe(true);
      // How long the list is says nothing about what was dealt
      expect(maybe).toHaveLength(maybeCount(n));
      const missing = dealt.filter((j) => !shown.includes(j));
      expect(missing).toHaveLength(n >= 7 ? 1 : 0);
      expect(hidden).toBe(missing.length);
      hiddenOnes = new Set([...hiddenOnes, ...missing]);
      for (const p of s.players) if (p.cover) expect([maybe.includes(p.cover), dealt.includes(p.cover)]).toEqual([true, false]);
      if (dealt.includes("COOK")) expect(dealt).toContain("FORGER");
      expect(viewFor(s, "p1", 0, "r")!.deck).toEqual(viewFor(s, "p2", 0, "r")!.deck);
    }
    expect(hiddenOnes.size).toBeGreaterThan(8);
  });
  test("the small cells are at the top", () => {
    for (const [n, cells] of [[6, [3, 3]], [7, [2, 2, 3]], [8, [2, 3, 3]], [9, [3, 3, 3]], [10, [2, 2, 3, 3]]] as const) {
      expect(feeding(n).residents.map((r) => r.length)).toEqual(cells);
    }
  });
  test("the catcher saves one a day, from a shove and from a greased edge", () => {
    const s = feeding(9);
    const [a, b, c] = onFloor(s, 1);
    c.job = "CATCHER";
    const push = () => {
      stand(a, 235, 0); stand(b, 175, 0); stand(c, -250, 0);
      a.shoveReadyAt = b.stunUntil = 0;
      applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    };
    push();
    expect([b.floor, b.life, c.intel.at(-1)]).toMatchObject([1, RULES.LIFE_START, { kind: "CAUGHT", targetId: b.id }]);
    push();
    expect(b.floor).toBe(2);
  });
  test("a greased edge takes the first one who looks down, never a glutton, and names nobody", () => {
    const s = feeding(9);
    const [g, x, y] = onFloor(s, 1);
    setRoles(s, [g.id]);
    g.job = "GREASER";
    stand(g, 0, 20);
    expect(() => applyAction(s, g.id, { type: "GREASE" }, now(s))).not.toThrow();
    expect(() => applyAction(s, g.id, { type: "GREASE" }, now(s))).toThrow(/ONCE A DAY/);
    expect(JSON.stringify(viewFor(s, x.id, now(s), "r"))).not.toMatch(/greased/i);
    applyAction(s, g.id, { type: "PEEK", on: true }, now(s));
    expect([g.floor, g.peeking]).toEqual([1, true]);
    stand(x, 0, 120); stand(y, 0, 120);
    applyAction(s, x.id, { type: "PEEK", on: true }, now(s));
    expect([x.floor, x.life, x.intel.at(-1)!.kind]).toEqual([2, RULES.LIFE_START - RULES.LIFE_FALL, "SLIPPED"]);
    expect(viewFor(s, y.id, now(s), "r")!.events.filter((e) => e.kind === "FALL")).toMatchObject([{ targetId: x.id, actorId: undefined }]);
    applyAction(s, y.id, { type: "PEEK", on: true }, now(s));
    expect([y.floor, y.peeking]).toEqual([1, true]);
    const [low] = onFloor(s, 3);
    setRoles(s, [low.id]);
    low.job = "GREASER";
    stand(low, 0, 120);
    expect(() => applyAction(s, low.id, { type: "GREASE" }, now(s))).toThrow(/LAST LEVEL/);
    nextDay(s);
    expect(s.history[0].people.filter((p) => p.slipped).map((p) => p.id)).toEqual([x.id]);
  });
  test("the climber goes up one level a day, where everybody sees who it is, and may eat there", () => {
    const s = feeding(9);
    const [top] = onFloor(s, 1);
    const [c, mate] = onFloor(s, 2);
    c.job = top.job = "CLIMBER";
    expect(() => applyAction(s, top.id, { type: "CLIMB" }, now(s))).toThrow(/NOT NOW/);
    expect(() => applyAction(s, mate.id, { type: "CLIMB" }, now(s))).toThrow(/NOT YOUR JOB/);
    applyAction(s, c.id, { type: "CLIMB" }, now(s));
    expect([c.floor, inHole(c.x, c.y)]).toEqual([1, false]);
    for (const w of [top, mate]) expect(viewFor(s, w.id, now(s), "r")!.events.at(-1)).toMatchObject({ kind: "CLIMB", actorId: c.id });
    expect(viewFor(s, onFloor(s, 3)[0].id, now(s), "r")!.events).toEqual([]);
    advance(s, s.slabNextAt);
    stand(c, 140, 60);
    applyAction(s, c.id, { type: "EAT" }, now(s));
    advance(s, now(s) + RULES.EAT_MS);
    expect([c.ateToday, c.saw!.floor]).toEqual([1, 1]);
    const d = onFloor(s, 2)[0];
    d.job = "CLIMBER";
    // The table is in the way up there
    expect(() => applyAction(s, d.id, { type: "CLIMB" }, now(s))).toThrow(/WAIT/);
  });
  test("the keyholder and the fixer decide who sleeps where, and the fixer has the last word", () => {
    for (const both of [false, true]) for (let seed = 1; seed < 12; seed++) {
      const s = feeding(9, seed);
      setRoles(s, ["p2", "p3", "p4"]);
      byId(s, "p1")!.job = "KEYHOLDER";
      byId(s, "p2")!.job = "FIXER";
      toStage(s, "TALK");
      applyAction(s, "p1", { type: "CHECK", targetId: "p5" }, now(s));
      applyAction(s, "p2", { type: "CHECK", targetId: both ? "p5" : "p6" }, now(s));
      expect(() => applyAction(s, "p1", { type: "CHECK", targetId: "p6" }, now(s))).toThrow(/ONCE/);
      nextDay(s);
      const at = (id: string) => byId(s, id)!.floor;
      expect(at(both ? "p5" : "p6")).toBe(s.floors);
      if (!both && at("p1") !== s.floors) expect(at("p5")).toBe(at("p1"));
      expect(s.residents.map((r) => r.length)).toEqual([3, 3, 3]);
      expect(s.residents.every((r, i) => r.every((id) => at(id) === i + 1))).toBe(true);
    }
  });
  test("nobody plans a morning that never comes", () => {
    const s = feeding(9);
    byId(s, "p1")!.job = "KEYHOLDER";
    toStage(s, "TALK");
    s.day = RULES.MAX_DAYS;
    expect(viewFor(s, "p1", now(s), "r")!.me.canUseJob).toBe(false);
    expect(() => applyAction(s, "p1", { type: "CHECK", targetId: "p5" }, now(s))).toThrow(/NOT YOUR JOB/);
  });
  test("a bait needs a crowd, is not always there and never gets a note", () => {
    const baits = (n: number) => Array.from({ length: 40 }, (_, seed) => {
      const s = lobby(n, seed + 1);
      applyAction(s, "p1", { type: "START" }, 0);
      return s.players.filter((p) => p.job === "BAIT" && p.role === "INMATE").length;
    });
    expect(baits(6).every((c) => c === 0)).toBe(true);
    const crowd = baits(7);
    expect(new Set(crowd)).toEqual(new Set([0, 1]));
  });
  test("a pit with one glutton has no weigher and no cook, not even as a lie", () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = lobby(5, seed);
      applyAction(s, "p1", { type: "START" }, 0);
      for (const p of s.players) expect(["WEIGHER", "COOK"]).not.toContain(p.cover ?? p.job);
    }
  });
  test("gluttons see what their partners swear before the board opens; nobody else does", () => {
    const s = feeding(8);
    setRoles(s, ["p2", "p3"]);
    toStage(s, "SWEAR");
    applyAction(s, "p2", { type: "SWEAR", came: 4, left: 1 }, now(s));
    const seen = (id: string) => viewFor(s, id, now(s), "r")!.partnerOaths;
    expect(seen("p3")).toMatchObject([{ id: "p2", came: 4, left: 1 }]);
    expect(seen("p2").some((o) => o.id === "p2")).toBe(false);
    expect(seen("p1")).toEqual([]);
    toStage(s, "TALK");
    expect(seen("p3")).toEqual([]);
  });
  test("nobody reads kilos off the scale before the end", () => {
    const s = feeding(8);
    toStage(s, "TALK");
    expect(JSON.stringify(viewFor(s, "p1", now(s), "r"))).not.toMatch(/Kg/);
  });
  test("the cook sees which plates are bad; the others at the table do not", () => {
    const s = feeding(8);
    advance(s, s.slabNextAt);
    const [cook, other] = onFloor(s, 1);
    setRoles(s, []);
    cook.job = "COOK";
    s.plates[0].fake = true;
    s.plates[1].rotten = true;
    const seen = (id: string) => viewFor(s, id, now(s), "r")!.slab.plates!.filter((p) => p.fake || p.rotten).length;
    expect([seen(cook.id), seen(other.id)]).toEqual([2, 0]);
  });
});

describe("the dead", () => {
  test("spoil one plate; whoever eats it gets nothing and is seen being sick", () => {
    const s = feeding(8);
    const ghost = alive(s).find((p) => p.floor === s.floors)!;
    ghost.alive = false;
    ghost.death = { cause: "THROWN", day: 0 };
    s.rotsLeft = 1;
    advance(s, s.slabNextAt);
    expect(() => applyAction(s, onFloor(s, 1)[0].id, { type: "ROT", plateId: 0 }, now(s))).toThrow(/ONLY THE DEAD/);
    applyAction(s, ghost.id, { type: "ROT", plateId: 0 }, now(s));
    expect(() => applyAction(s, ghost.id, { type: "ROT", plateId: 1 }, now(s))).toThrow(/ONCE A DAY/);
    const [x, y] = onFloor(s, 1);
    expect(JSON.stringify(viewFor(s, x.id, now(s), "r"))).not.toMatch(/rotten/);
    stand(x, 140, 60);
    applyAction(s, x.id, { type: "EAT", plateId: 0 }, now(s));
    advance(s, now(s) + RULES.EAT_MS);
    expect([x.ateToday, x.life]).toEqual([0, RULES.LIFE_START]);
    expect(viewFor(s, y.id, now(s), "r")!.events.some((e) => e.kind === "VOMIT" && e.actorId === x.id)).toBe(true);
  });
  test("once every human is dead the rest can be skipped", () => {
    const s = lobby(1);
    s.fillBots = true;
    applyAction(s, "p1", { type: "START" }, 0);
    advance(s, s.phaseEndsAt);
    expect(() => applyAction(s, "p1", { type: "SKIP" }, now(s))).toThrow();
    s.players[0].alive = false;
    s.players[0].death = { cause: "FELL", day: 1 };
    applyAction(s, "p1", { type: "SKIP" }, now(s));
    expect(s.phase).toBe("ENDED");
    const end = viewFor(s, "p1", now(s), "r")!;
    expect(end.truths!.length).toBeGreaterThan(0);
    expect(end.awards!.length).toBeGreaterThan(0);
  });
});

describe("whole matches", () => {
  test("every size ends, and bots never stand in the hole or cheat death", () => {
    for (const n of [4, 5, 7, 8, 11, 12]) for (let seed = 1; seed <= 12; seed++) {
      const s = startBots(n, seed * 31);
      expect(s.players.filter((p) => p.role === "GLUTTON")).toHaveLength(gluttonCount(n));
      let guard = 0;
      while (s.phase !== "ENDED") {
        const t = nextWake(s);
        advance(s, t);
        if (++guard > 20_000) throw new Error("stuck");
        // Plain checks: expect() a million times is what made this file slow
        for (const p of alive(s)) {
          const at = whereIs(p, t);
          if (p.life <= 0 || p.life > RULES.LIFE_MAX) throw new Error(`${p.name} lives on ${p.life}`);
          if (s.phase === "FEED" && !p.riding && inHole(at.x, at.y, -6)) throw new Error(`${p.name} stands in the hole`);
        }
      }
      expect(s.winner).toBeTruthy();
    }
  });
  test("walking out hands your body to a brain and the host seat to a person; you can walk back in", () => {
    const s = feeding(5);
    leaveGame(s, "p1", now(s));
    expect(s.players[0]).toMatchObject({ away: true, bot: false, session: "s0" });
    expect(s.hostId).toBe(s.players[1].id);
    advance(s, now(s) + 5000);
    const back = joinGame(s, { name: "whoever", session: "s0", look: 9, now: now(s) });
    expect(back.id).toBe("p1");
    expect([back.away, back.brain]).toEqual([false, null]);
    leaveGame(s, "p1", now(s));
    comeBack(s, "p1", now(s));
    expect(s.players[0].brain).toBeNull();
    while (s.phase !== "ENDED") advance(s, nextWake(s));
  });
  test("a broken look cannot get in, and two people never look the same", () => {
    const s = lobby(1);
    const looks = [-5.5, NaN, 0, 0, 99].map((look, i) => joinGame(s, { name: `X${i}`, session: `x${i}`, look, now: 0 }).look);
    expect(new Set([0, ...looks]).size).toBe(6);
    expect(looks.every((l) => Number.isInteger(l) && l >= 0 && l < RULES.LOOKS)).toBe(true);
  });
});

test("a typed question gets an answer from the one who was named", () => {
  const s = startBots(8, 77);
  const me = byId(s, "p1")!;
  Object.assign(me, { bot: false, brain: null });
  toStage(s, "TALK");
  const other = alive(s).find((p) => p.brain)!;
  applyAction(s, me.id, { type: "SAY", text: `${other.name.toLowerCase()} why did you eat two?` }, now(s));
  const asked = now(s);
  while (s.stage === "TALK" && now(s) < asked + 12000) advance(s, nextWake(s));
  expect(s.chat.some((l) => l.at > asked && l.fromId === other.id)).toBe(true);
});

test("no name is no problem, and a name can be changed until the match starts", () => {
  const s = lobby(1);
  s.fillBots = true;
  const a = joinGame(s, { name: "  ", session: "x", look: 3, now: 0 });
  const b = joinGame(s, { name: "", session: "y", look: 4, now: 0 });
  expect(a.name).toMatch(/^[A-Z]+$/);
  expect(b.name).not.toBe(a.name);
  const bot = s.players.find((p) => p.bot)!.name;
  applyAction(s, a.id, { type: "NAME", name: bot }, 0);
  expect(a.name).toBe(bot);
  applyAction(s, b.id, { type: "NAME", name: bot.toLowerCase() }, 0);
  expect(new Set(s.players.map((p) => p.name)).size).toBe(s.players.length);
  expect(s.players).toHaveLength(8);
  applyAction(s, "p1", { type: "START" }, 0);
  expect(() => applyAction(s, a.id, { type: "NAME", name: "LATE" }, 0)).toThrow(/TOO LATE/);
});
