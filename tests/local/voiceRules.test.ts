import { describe, expect, it } from "vitest";
import { heard, voiceWord, type VoiceBody, type VoiceScene } from "@/lib/voiceRules";

const scene = (over: Partial<VoiceScene> = {}): VoiceScene => ({
  comms: "VOICE", phase: "FEED", stage: null, twist: "NONE", day: 2, doomed: null, ...over,
});
const body = (id: string, floor: number, over: Partial<VoiceBody> = {}): VoiceBody => ({
  id, floor, alive: true, job: "NONE", ...over,
});
/** Levels 1 to 3, an EAR on 2, and two dead people whose bodies lie on level 2. */
const PEOPLE = {
  a: body("a", 1), b: body("b", 1), ear: body("ear", 2, { job: "EAR" }), c: body("c", 2), d: body("d", 3), far: body("far", 4),
  x: body("x", 2, { alive: false }), y: body("y", 2, { alive: false, job: "EAR" }),
};
type Id = keyof typeof PEOPLE;
const ALL = Object.keys(PEOPLE) as Id[];
/** Who hears `who`: clear as "b", through a wall as "~ear". */
function audience(s: VoiceScene, who: Id): string {
  return ALL.filter((id) => id !== who)
    .flatMap((id) => {
      const h = heard(voiceWord(s, PEOPLE[id]), voiceWord(s, PEOPLE[who]));
      return h ? [h === "WALL" ? `~${id}` : id] : [];
    })
    .join(" ");
}
const table = (s: VoiceScene) => Object.fromEntries(ALL.map((id) => [id, audience(s, id)]));
const NOBODY = Object.fromEntries(ALL.map((id) => [id, ""]));
const EVERYBODY = Object.fromEntries(ALL.map((id) => [id, ALL.filter((x) => x !== id).join(" ")]));
/** The lift: the living to all, the dead among themselves. */
const LIFT = Object.fromEntries(
  ALL.map((id) => [id, PEOPLE[id].alive ? ALL.filter((x) => x !== id).join(" ") : ALL.filter((x) => x !== id && !PEOPLE[x].alive).join(" ")])
);

describe("who hears whom", () => {
  it("a cell keeps its voices, except from an EAR next door; the dead hear only each other", () => {
    for (const phase of ["WAKE", "FEED"] as const) {
      expect(table(scene({ phase }))).toEqual({
        a: "b ~ear", b: "a ~ear", ear: "c", c: "ear", d: "~ear", far: "", x: "y", y: "x",
      });
    }
  });

  it("the lift and the night belong to everybody, but no living person hears the dead", () => {
    for (const stage of ["SWEAR", "TALK", "POINT"] as const) expect(table(scene({ phase: "LIFT", stage }))).toEqual(LIFT);
    expect(table(scene({ phase: "RECKONING" }))).toEqual(LIFT);
  });

  it("last words are one person's", () => {
    const t = table(scene({ phase: "LIFT", stage: "LAST_WORDS", doomed: "c" }));
    expect(t).toEqual({ ...NOBODY, c: LIFT.c, x: "y", y: "x" });
  });

  it("a silent night is silent, until somebody's last words", () => {
    const silent = { phase: "LIFT", twist: "SILENCE" } as const;
    for (const stage of ["SWEAR", "TALK", "POINT"] as const) {
      expect(table(scene({ ...silent, stage }))).toEqual({ ...NOBODY, x: "y", y: "x" });
    }
    expect(table(scene({ ...silent, stage: "LAST_WORDS", doomed: "a" })).a).toBe(LIFT.a);
    // The rule is about the lift: the cells and the night talk
    expect(table(scene({ twist: "SILENCE" })).a).toBe("b ~ear");
    expect(table(scene({ twist: "SILENCE", phase: "RECKONING" }))).toEqual(LIFT);
  });

  it("everybody talks before and after, the dead too", () => {
    for (const phase of ["LOBBY", "ENDED"] as const) expect(table(scene({ phase }))).toEqual(EVERYBODY);
  });

  it("rooms that call or type never carry a voice", () => {
    for (const comms of ["CALL", "TEXT"] as const) {
      for (const phase of ["LOBBY", "FEED", "LIFT", "ENDED"] as const) expect(table(scene({ comms, phase }))).toEqual(NOBODY);
    }
  });

  it("a word from yesterday, or from before the lift, opens nothing", () => {
    const old = voiceWord(scene({ day: 1 }), PEOPLE.a);
    expect(heard(voiceWord(scene(), PEOPLE.b), old)).toBeNull();
    expect(heard(voiceWord(scene({ phase: "LIFT", stage: "TALK" }), PEOPLE.b), old)).toBeNull();
  });
});
