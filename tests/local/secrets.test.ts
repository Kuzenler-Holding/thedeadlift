import { describe, expect, test } from "vitest";
import { advance, applyAction, byId, nextWake } from "@/game/engine";
import { newBrain } from "@/game/bots";
import { viewFor } from "@/game/view";
import { feeding, lobby, now, onFloor, setRoles } from "../pit";

describe("secrets", () => {
  test("nobody living receives what they could not know", () => {
    const jobs = new Set<string>();
    let eaten = 0;
    for (let seed = 1; seed < 25; seed++) {
      const s = lobby(8, seed);
      // Bots, or START takes their brains away and nothing ever happens for anyone to see
      s.players.slice(1).forEach((p) => Object.assign(p, { bot: true, brain: newBrain(s) }));
      applyAction(s, "p1", { type: "START" }, 0);
      const me = s.players[0];
      jobs.add(me.job);
      const witnessed = new Set<number>();
      let known = 0;
      for (let i = 0; i < 900 && s.phase !== "ENDED"; i++) {
        const was = me.floor;
        advance(s, nextWake(s));
        for (const e of s.events.filter((x) => x.id > known)) {
          known = e.id;
          if (e.kind === "ATE") eaten++;
          if ([was, me.floor].includes(e.floor) || (me.job === "LOOKOUT" && e.floor === was + 1)) witnessed.add(e.id);
        }
        if (!me.alive || (s.phase as string) === "ENDED") break;
        // Look down whenever there is something down there
        me.peeking = s.phase === "FEED" && !s.slabHere;
        const v = viewFor(s, me.id, now(s), "r")!;
        const raw = JSON.stringify(v);
        expect(raw).not.toMatch(/"session"|"brain"|"odds"|"s\d+-/);
        if (me.role === "INMATE" && me.job !== "COOK") expect(raw).not.toMatch(/"fake"/);
        if (me.job !== "COOK") expect(raw).not.toMatch(/rotten/);
        expect([v.truths, v.awards]).toEqual([null, null]);
        // Not even hours later, on the lift or on the morning they wake up on that level
        for (const e of v.events) {
          if (e.floor > 0 && (e.actorId || e.targetId) && ![e.actorId, e.targetId].includes(me.id)) expect(witnessed.has(e.id)).toBe(true);
        }
        expect(raw).not.toMatch(/seenBy|shadowTo/);
        const cells = s.phase === "FEED" || s.phase === "WAKE";
        const below = cells && me.peeking && s.twist !== "BLACKOUT" && s.phase === "FEED";
        for (const p of v.players) {
          const real = byId(s, p.id)!;
          if (p.id === me.id) continue;
          expect([p.life, p.stats]).toEqual([null, null]);
          if (me.job !== "MEDIC") expect(p.condition).toBeNull();
          const thrown = real.death?.cause === "THROWN";
          const partner = me.role === "GLUTTON" && real.role === "GLUTTON";
          if (!thrown && !partner && !(me.job === "MEDIC" && !real.alive)) expect([p.role, p.job]).toEqual([null, null]);
          const faces = !cells || real.floor === me.floor || (below && me.job === "LOOKOUT" && real.floor === me.floor + 1);
          if (!faces) {
            expect([p.floor, p.x, p.path, p.doing]).toEqual([null, 0, [], "IDLE"]);
          }
        }
        if (me.job === "LOOKOUT" || !below) expect(v.shadows).toEqual([]);
        for (const d of v.shadows) expect(s.players.some((p) => JSON.stringify(d).includes(p.name))).toBe(false);
        if (cells && v.slab.where !== "HERE" && v.slab.where !== "COMING") expect([v.slab.floor, v.slab.nextAt]).toEqual([null, null]);
        for (const l of v.chat) {
          if (l.floor > 0 && l.floor !== me.floor && me.job !== "EAR") expect([l.fromId, l.fromName.slice(0, 7)]).toEqual(["", "A VOICE"]);
        }
        if (s.phase === "LIFT" && s.stage === "SWEAR") expect(v.report!.board.flatMap((r) => r.oaths)).toEqual([]);
      }
    }
    expect(jobs.size).toBeGreaterThan(4);
    expect(eaten).toBeGreaterThan(50);
  });
  test("a voice from another level has no name, except to the ear", () => {
    const s = feeding(9);
    setRoles(s, ["p1"]);
    const [up] = onFloor(s, 1);
    const [down, ear] = onFloor(s, 2);
    ear.job = "EAR";
    applyAction(s, up.id, { type: "SAY", text: "who is that" }, now(s));
    expect(viewFor(s, down.id, now(s), "r")!.chat.at(-1)).toMatchObject({ fromId: "", fromName: "A VOICE FROM ABOVE", voice: "ABOVE" });
    expect(viewFor(s, ear.id, now(s), "r")!.chat.at(-1)!.fromName).toBe(up.name);
    expect(viewFor(s, onFloor(s, 3)[0].id, now(s), "r")!.chat).toEqual([]);
  });
});
