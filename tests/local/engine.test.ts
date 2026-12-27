import { describe, expect, test } from "vitest";
import { advance, alive, applyAction, createGame, joinGame, leaveGame, nextWake, slabFloor, viewFor, weigh, whereIs } from "@/game/engine";
import { newBrain } from "@/game/bots";
import { ROOM, RULES, gluttonCount, inHole } from "@/game/rules";
import type { GameState, PlayerState } from "@/game/types";

function lobby(n: number, seed = 7): GameState {
  const s = createGame({ code: "T", name: "A0", session: "s0", look: 0, fillBots: false, seed, now: 0 });
  for (let i = 1; i < n; i++) joinGame(s, { name: `A${i}`, session: `s${i}`, look: i });
  return s;
}
/** Humans only, parked at the start of FEED. */
function feeding(n = 6, seed = 7): GameState {
  const s = lobby(n, seed);
  applyAction(s, "p1", { type: "START" }, 0);
  advance(s, s.phaseEndsAt);
  expect(s.phase).toBe("FEED");
  return s;
}
const now = (s: GameState) => s.accruedAt;
const onFloor = (s: GameState, f: number) => alive(s).filter((p) => p.floor === f);
function stand(p: PlayerState, x: number, y: number) { p.x = x; p.y = y; p.path = []; }
function toLift(s: GameState) { while (s.phase === "FEED") advance(s, nextWake(s)); }
const setRoles = (s: GameState, ids: string[]) => s.players.forEach((p) => (p.role = ids.includes(p.id) ? "GLUTTON" : "INMATE"));

describe("lobby", () => {
  test("bots fill to the default and make room for people", () => {
    const s = createGame({ code: "T", name: "can", session: "a", look: 0, fillBots: true, seed: 1, now: 0 });
    expect(s.players).toHaveLength(RULES.DEFAULT_PLAYERS);
    joinGame(s, { name: "can", session: "b", look: 1 });
    expect(s.players).toHaveLength(RULES.DEFAULT_PLAYERS);
    expect(new Set(s.players.map((p) => p.name)).size).toBe(s.players.length);
    expect(joinGame(s, { name: "x", session: "b", look: 1 }).name).toBe("CAN 2");
  });
  test("needs enough people, a host, and a name", () => {
    const s = lobby(3);
    expect(() => applyAction(s, "p1", { type: "START" }, 0)).toThrow();
    expect(() => applyAction(lobby(5), "p2", { type: "START" }, 0)).toThrow();
    expect(() => joinGame(s, { name: " !! ", session: "z", look: 0 })).toThrow();
  });
  test("Turkish names survive", () => {
    expect(joinGame(lobby(1), { name: "Çağrı", session: "q", look: 0 }).name).toBe("ÇAĞRI");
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
    expect(s.taken[f - 1]).toBe(1);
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
    expect(() => applyAction(s, b.id, { type: "EAT" }, now(s))).toThrow(/NOT HERE/);
  });
  test("riding carries you down a level", () => {
    const s = feeding();
    advance(s, s.slabNextAt);
    const p = onFloor(s, 1)[0];
    stand(p, 140, 60);
    applyAction(s, p.id, { type: "RIDE", on: true }, now(s));
    advance(s, s.slabNextAt);
    expect(() => applyAction(s, p.id, { type: "RIDE", on: false }, now(s))).toThrow();
    advance(s, s.slabNextAt);
    expect(p.floor).toBe(2);
    applyAction(s, p.id, { type: "RIDE", on: false }, now(s));
    expect(inHole(p.x, p.y)).toBe(false);
  });
});

describe("shoving", () => {
  test("into the open hole drops one level; at the bottom it kills", () => {
    const s = feeding(9);
    const [a, b] = onFloor(s, 1);
    stand(a, 235, 0); stand(b, 175, 0);
    applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    expect(b.floor).toBe(2);
    expect(b.life).toBe(RULES.LIFE_START - RULES.LIFE_FALL);
    expect(() => applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 0, y: 0, tx: 0, ty: 0 }, now(s))).toThrow();
    const [c, d] = onFloor(s, s.floors);
    applyAction(s, c.id, { type: "SHOVE", targetId: d.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    expect(d.death?.cause).toBe("FELL");
  });
  test("with the slab in the hole you only stumble", () => {
    const s = feeding(9);
    advance(s, s.slabNextAt);
    const [a, b] = onFloor(s, slabFloor(s));
    applyAction(s, a.id, { type: "SHOVE", targetId: b.id, x: 235, y: 0, tx: 175, ty: 0 }, now(s));
    expect(b.floor).toBe(a.floor);
    expect(inHole(b.x, b.y)).toBe(false);
  });
});

describe("the lift", () => {
  test("polite inmates climb clean; a glutton's plate weighs double; jams weigh the lift", () => {
    const s = feeding();
    setRoles(s, ["p1"]);
    s.winches.forEach((w) => { w.work = RULES.WINCH_WORK_MS; });
    toLift(s);
    expect(s.phase).toBe("LIFT");
    s.players.forEach((p) => (p.ateToday = 1));
    const fair = weigh(s, alive(s));
    expect(fair.loadKg).toBe(6 * (RULES.KG_BODY + RULES.KG_PLATE) + RULES.KG_PLATE);
    expect(fair.loadKg).toBeLessThanOrEqual(fair.limitKg);
    s.winches[0].state = "JAMMED";
    expect(weigh(s, alive(s)).limitKg).toBe(fair.limitKg - RULES.KG_WINCH_JAM);
  });
  test("most fingers goes over; a tie saves everyone", () => {
    for (const tie of [false, true]) {
      const s = feeding();
      setRoles(s, ["p2", "p3"]);
      toLift(s);
      const ids = alive(s).map((p) => p.id);
      const [a, b, c, d, e] = ids;
      applyAction(s, a, { type: "POINT", target: b }, now(s));
      applyAction(s, c, { type: "POINT", target: b }, now(s));
      if (tie) for (const x of [d, e]) applyAction(s, x, { type: "POINT", target: a }, now(s));
      advance(s, s.phaseEndsAt);
      expect(s.players.filter((p) => p.death?.cause === "THROWN").map((p) => p.id)).toEqual(tie ? [] : [b]);
    }
  });
  test("only gluttons can jam, and the cellmates cannot tell", () => {
    const s = feeding();
    const [a, b] = onFloor(s, 1);
    setRoles(s, [a.id]);
    for (const p of [a, b]) stand(p, ROOM.WINCH.x, ROOM.WINCH.y);
    expect(() => applyAction(s, b.id, { type: "CRANK", jam: true }, now(s))).toThrow();
    applyAction(s, a.id, { type: "CRANK", jam: true }, now(s));
    const seen = viewFor(s, b.id, now(s), "r")!;
    expect(seen.players.find((p) => p.id === a.id)?.doing).toBe("CRANK");
    expect(JSON.stringify({ ...seen, serverNow: 0 })).not.toMatch(/JAM/);
    advance(s, now(s) + RULES.WINCH_WORK_MS);
    expect(viewFor(s, b.id, now(s), "r")!.winch.done).toBe(true);
    toLift(s);
    expect(s.reports[0].ledger[0].winch).toBe("JAMMED");
  });
});

describe("secrets", () => {
  test("a living inmate never receives roles, sessions, plate counts or far-off cells", () => {
    for (let seed = 1; seed < 12; seed++) {
      const s = lobby(8, seed);
      applyAction(s, "p1", { type: "START" }, 0);
      s.players.slice(1).forEach((p) => { p.brain = newBrain(s); });
      for (let i = 0; i < 700 && s.phase !== "ENDED"; i++) {
        advance(s, nextWake(s));
        const me = s.players[0];
        if (!me.alive || (s.phase as string) === "ENDED") break;
        const v = viewFor(s, me.id, now(s), "r")!;
        const raw = JSON.stringify(v);
        expect(raw).not.toMatch(/"session"|"brain"|suspicion|"s\d"/);
        for (const p of v.players) {
          const real = s.players.find((x) => x.id === p.id)!;
          if (p.id === me.id || !p.alive) continue;
          if (!(me.role === "GLUTTON" && real.role === "GLUTTON")) expect(p.role).toBeNull();
          expect(p.stats).toBeNull();
          if (s.phase === "FEED" && real.floor !== me.floor && !me.peeking) {
            expect([p.floor, p.x, p.life]).toEqual([null, 0, null]);
          }
        }
      }
    }
  });
});

describe("whole matches", () => {
  test("every size ends, and bots never stand in the hole or cheat death", () => {
    for (const n of [4, 5, 7, 8, 11, 12]) for (let seed = 1; seed <= 12; seed++) {
      const s = lobby(n, seed * 31);
      applyAction(s, "p1", { type: "START" }, 0);
      expect(s.players.filter((p) => p.role === "GLUTTON")).toHaveLength(gluttonCount(n));
      s.players.forEach((p) => { p.bot = true; p.brain = newBrain(s); });
      let guard = 0;
      while (s.phase !== "ENDED") {
        const t = nextWake(s);
        advance(s, t);
        if (++guard > 20_000) throw new Error("stuck");
        for (const p of alive(s)) {
          expect(p.life).toBeGreaterThan(0);
          expect(p.life).toBeLessThanOrEqual(RULES.LIFE_MAX);
          if (s.phase === "FEED" && !p.riding) {
            const at = whereIs(p, t);
            expect(inHole(at.x, at.y, -6)).toBe(false);
          }
        }
      }
      expect(s.winner).toBeTruthy();
    }
  });
  test("walking out hands your body to a bot and the host seat to a person", () => {
    const s = feeding(5);
    leaveGame(s, "p1", now(s));
    expect(s.players[0].bot).toBe(true);
    expect(s.hostId).toBe(s.players[1].id);
    while (s.phase !== "ENDED") advance(s, nextWake(s));
  });
});
