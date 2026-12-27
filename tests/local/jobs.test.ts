import { describe, expect, test } from "vitest";
import { advance, applyAction } from "@/game/engine";
import { jobSlot, jobTargets, jobWhen, type JobReach } from "@/game/jobs";
import { RULES, type Job } from "@/game/rules";
import type { GameState } from "@/game/types";
import { viewFor } from "@/game/view";
import { en } from "@/i18n/locales/en";
import { feeding, now, onFloor, setRoles, stand, toStage } from "../pit";

const FAR: JobReach = { forge: false, grease: false, climb: false, riding: false, plantTarget: null, weighTarget: null };
const slot = (s: GameState, id: string, reach: Partial<JobReach> = {}, picked: string | null = null) =>
  jobSlot(viewFor(s, id, now(s), "r")!, { ...FAR, ...reach }, picked);

describe("the job key", () => {
  test("every job is a key by day, a key by night, or a badge", () => {
    const jobs = Object.keys(en.jobs) as Job[];
    const by = (w: string | null) => jobs.filter((j) => jobWhen(j) === w).sort();
    expect(by(null)).toEqual(["BAIT", "NONE"]);
    expect(by("ALWAYS")).toEqual(["CATCHER", "COOK", "EAR", "LOOKOUT", "MEDIC"]);
    expect(by("DAY")).toEqual(["CLIMBER", "FORGER", "GREASER", "SMUGGLER"]);
    expect(by("NIGHT")).toEqual(["CLERK", "FIXER", "KEYHOLDER", "WEIGHER"]);
    expect(Object.keys(en.job.does).sort()).toEqual([...by("DAY"), ...by("NIGHT")].sort());
  });

  test("the greaser: edge, table, last level, used", () => {
    const s = feeding(9);
    const [g] = onFloor(s, 1);
    setRoles(s, [g.id]);
    g.job = "GREASER";
    expect(slot(s, g.id)).toEqual({ mode: "LOCKED", why: "TO_THE_EDGE" });
    expect(slot(s, g.id, { grease: true })).toEqual({ mode: "READY", targetId: null });
    advance(s, s.slabNextAt);
    expect(slot(s, g.id)).toEqual({ mode: "LOCKED", why: "TABLE_IN_THE_WAY" });
    advance(s, s.slabNextAt);
    stand(g, 0, 120);
    applyAction(s, g.id, { type: "GREASE" }, now(s));
    expect(slot(s, g.id)).toEqual({ mode: "USED", when: "DAY" });
    const [low] = onFloor(s, 3);
    setRoles(s, [low.id]);
    low.job = "GREASER";
    expect(slot(s, low.id)).toEqual({ mode: "LOCKED", why: "LAST_LEVEL" });
  });

  test("the forger: food, an empty plate, the table", () => {
    const s = feeding(9);
    const [f] = onFloor(s, 1);
    setRoles(s, [f.id]);
    f.job = "FORGER";
    expect(slot(s, f.id)).toEqual({ mode: "LOCKED", why: "WAIT_FOR_FOOD" });
    advance(s, s.slabNextAt);
    expect(slot(s, f.id)).toEqual({ mode: "LOCKED", why: "EMPTY_PLATE" });
    s.plates[0].state = "GONE";
    expect(slot(s, f.id)).toEqual({ mode: "LOCKED", why: "TO_THE_TABLE" });
    expect(slot(s, f.id, { forge: true })!.mode).toBe("READY");
    advance(s, s.slabNextAt);
    expect(slot(s, f.id)).toEqual({ mode: "LOCKED", why: "FOOD_GONE" });
  });

  test("the smuggler sees whose pocket would do, never a partner's", () => {
    const s = feeding(9);
    const [a, b, c] = onFloor(s, 1);
    setRoles(s, [a.id, b.id]);
    a.job = "SMUGGLER";
    expect(jobTargets(viewFor(s, a.id, now(s), "r")!)).toEqual([c.id]);
    expect(slot(s, a.id)).toEqual({ mode: "LOCKED", why: "CLOSER" });
    expect(slot(s, a.id, { plantTarget: c.id })).toEqual({ mode: "READY", targetId: c.id });
    c.floor = 2;
    expect(slot(s, a.id)).toEqual({ mode: "LOCKED", why: "NOBODY_HERE" });
  });

  test("the climber at the top, and jobs of the night by day", () => {
    const s = feeding(9);
    const [top, w, k] = onFloor(s, 1);
    [top.job, w.job, k.job] = ["CLIMBER", "WEIGHER", "KEYHOLDER"];
    expect(slot(s, top.id)).toEqual({ mode: "LOCKED", why: "TOP_LEVEL" });
    expect(slot(s, w.id)).toEqual({ mode: "LOCKED", why: "ON_THE_LIFT" });
    s.day = RULES.MAX_DAYS;
    expect(slot(s, k.id)).toEqual({ mode: "LOCKED", why: "NO_TOMORROW" });
    expect(slot(s, w.id)).toEqual({ mode: "LOCKED", why: "ON_THE_LIFT" });
  });

  test("on the lift: swear first, then pick or come closer, then done", () => {
    const s = feeding(9);
    const [w, c, l] = onFloor(s, 1);
    [w.job, c.job, l.job] = ["WEIGHER", "CLERK", "LOOKOUT"];
    toStage(s, "SWEAR");
    expect(slot(s, c.id)).toEqual({ mode: "LOCKED", why: "WHEN_THEY_TALK" });
    toStage(s, "TALK");
    expect(slot(s, w.id)).toEqual({ mode: "LOCKED", why: "CLOSER" });
    expect(slot(s, w.id, { weighTarget: c.id })).toEqual({ mode: "READY", targetId: c.id });
    expect(slot(s, c.id)).toEqual({ mode: "LOCKED", why: "PICK" });
    expect(slot(s, c.id, {}, w.id)).toEqual({ mode: "READY", targetId: w.id });
    applyAction(s, c.id, { type: "CHECK", targetId: w.id }, now(s));
    expect(slot(s, c.id, {}, w.id)).toEqual({ mode: "USED", when: "NIGHT" });
    expect(jobTargets(viewFor(s, c.id, now(s), "r")!)).toEqual([]);
    expect(slot(s, l.id)).toEqual({ mode: "PASSIVE" });
    l.alive = false;
    expect(slot(s, l.id)).toBeNull();
  });
});
