import { describe, expect, test } from "vitest";
import { advance, applyAction, byId, nextWake } from "@/game/engine";
import { newBrain } from "@/game/bots";
import { viewFor } from "@/game/view";
import { feeding, lobby, now, onFloor, setRoles } from "../pit";

describe("secrets", () => {
  test("nobody living receives what they could not know", () => {
    const jobs = new Set<string>();
    for (let seed = 1; seed < 25; seed++) {
      const s = lobby(8, seed);
      s.players.forEach((p) => { p.brain = newBrain(s); });
      applyAction(s, "p1", { type: "START" }, 0);
      const me = s.players[0];
      me.brain = null;
      jobs.add(me.job);
      for (let i = 0; i < 900 && s.phase !== "ENDED"; i++) {
        advance(s, nextWake(s));
        if (!me.alive || (s.phase as string) === "ENDED") break;
        // Look down whenever there is something down there
        me.peeking = s.phase === "FEED" && !s.slabHere;
        const v = viewFor(s, me.id, now(s), "r")!;
        const raw = JSON.stringify(v);
        expect(raw).not.toMatch(/"session"|"brain"|"odds"|"s\d+-/);
        if (me.role === "INMATE" && me.job !== "COOK") expect(raw).not.toMatch(/"fake"/);
        if (me.job !== "COOK") expect(raw).not.toMatch(/rotten/);
        expect([v.truths, v.awards]).toEqual([null, null]);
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
            // Their id must not turn up attached to anything that happened out of sight
            for (const e of v.events.filter((e) => e.floor > 0 && e.floor !== me.floor && e.targetId !== me.id && e.actorId !== me.id)) {
              if (me.job !== "LOOKOUT") expect([e.actorId, e.targetId]).toEqual([undefined, undefined]);
            }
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
