import { RECKON, RULES, boardingMs } from "@/game/rules";
import type { NightReport, PitView, Plate, PlayerView } from "@/game/types";
import { getServerNow, observeServerNow } from "@/lib/serverClock";

/**
 * Situations for the how-to-play pages, drawn by the real canvas. Nobody is playing: `me` is a
 * ghost, so the camera watches and nothing can be pressed.
 */
export type Demo = "PIT" | "FEED" | "SWEAR" | "POINT" | "CLIMB" | "WIN";

/** One moment of a page. The words that go with it light up. */
export interface DemoBeat {
  /** Ms after the page (or its next round) begins. */
  at: number;
  view: (round: number) => PitView;
  lit?: number;
  /** The marker on the ladder beside the lift; no ladder without it. */
  climb?: { from: number; to: number; in: number; ms: number; tone: "go" | "blood" };
}

export interface DemoScript {
  beats: readonly DemoBeat[];
  /** Then it all starts over. */
  loop?: number;
}

const DAY = 86_400_000;
const CAST = ["OKAFOR", "SATO", "RUIZ", "KOWALSKI", "VARGAS", "MORROW", "NILES", "HARKER"];
const SPOTS: [number, number][] = [[-150, 95], [150, 80], [40, 170], [-175, 20], [170, 0], [-90, -95], [95, -100], [0, -120]];
/** Two at the top, three in every cell under it, as in a match of eight. */
const CELLS = [1, 1, 2, 2, 2, 3, 3, 3];
const IN_CELL: [number, number][] = [[-155, 70], [150, 90], [-60, 165], [165, 20], [-165, -10], [-150, 95], [160, 60], [55, 175]];

const swore = (ids: string[], came: number, left: number) => ids.map((id) => ({ id, came, left }));

export const DEMO_REPORT: NightReport = {
  day: 2,
  twist: "NONE",
  plates: 8,
  load: "HEAVY",
  board: [
    { floor: 1, slept: ["d0", "d1", "d2"], oaths: swore(["d0", "d1", "d2"], 8, 5), clash: false, clashAbove: false },
    { floor: 2, slept: ["d3", "d4"], oaths: swore(["d3", "d4"], 4, 2), clash: false, clashAbove: true },
    { floor: 3, slept: ["d5", "d6", "d7"], oaths: swore(["d5", "d6", "d7"], 2, 0), clash: false, clashAbove: false },
  ],
  climbed: 0,
  outcome: "PENDING",
};

const REPORT_CLIMB: NightReport = { ...DEMO_REPORT, thrownId: "d4", thrownRole: "GLUTTON", thrownJob: "NONE", load: "HOLDS", climbed: 2, outcome: "CAUGHT" };

const person = (i: number, more: Partial<PlayerView> = {}): PlayerView => ({
  id: `d${i}`,
  name: CAST[i],
  bot: true,
  away: false,
  look: i,
  alive: true,
  life: null,
  condition: null,
  floor: 0,
  doing: "IDLE",
  riding: false,
  x: SPOTS[i][0],
  y: SPOTS[i][1],
  path: [],
  stunUntil: 0,
  sworn: true,
  ready: false,
  point: null,
  role: null,
  job: null,
  death: null,
  stats: null,
  ...more,
});

const everybody = (more?: (i: number) => Partial<PlayerView>) => CAST.map((_, i) => person(i, more?.(i)));

const NO_SLAB: PitView["slab"] = { where: "NONE", floor: null, nextAt: null, plates: null };

/** A picture that stands still until something is changed about it. */
function scene(room: string, more: (now: number) => Partial<PitView>, me: Partial<PitView["me"]> = {}): PitView {
  // Far in the past, so it can never win over a real reading of the server's clock
  const stale = getServerNow() - DAY;
  observeServerNow(stale);
  const now = getServerNow();
  return {
    roomId: `DEMO:${room}`,
    code: "",
    hostId: "",
    comms: "TEXT",
    serverNow: stale,
    phase: "LIFT",
    // The evening has long begun: everybody is on
    phaseStartedAt: now - DAY,
    phaseEndsAt: now + DAY,
    stage: null,
    stageStartedAt: now,
    day: 2,
    maxDays: RULES.MAX_DAYS,
    height: 4,
    surface: RULES.SURFACE,
    floors: 3,
    twist: "NONE",
    fillBots: false,
    snapped: 0,
    cables: RULES.CABLES,
    platesToday: 8,
    players: everybody(),
    shadows: [],
    partnerOaths: [],
    deck: { sure: [], maybe: [], hidden: 0 },
    slab: NO_SLAB,
    waitingFor: 0,
    doomed: null,
    goingOver: null,
    report: null,
    reports: [],
    fingersNeeded: 3,
    chat: [],
    events: [],
    starvedLastNight: [],
    missing: [],
    winner: null,
    winReason: "",
    baitWon: null,
    truths: null,
    awards: null,
    ...more(now),
    me: {
      id: "nobody",
      role: "INMATE",
      job: "NONE",
      cover: null,
      alive: false,
      life: RULES.LIFE_START,
      floor: 1,
      ateToday: 0,
      doing: "IDLE",
      riding: false,
      rode: false,
      eatEndsAt: 0,
      stunUntil: 0,
      shoveReadyAt: 0,
      canForge: false,
      canPlant: false,
      canGrease: false,
      canClimb: false,
      canRot: false,
      jobUsed: false,
      canUseJob: false,
      canSkip: false,
      note: null,
      noteDone: false,
      saw: null,
      oath: null,
      ready: false,
      point: null,
      intel: [],
      ...me,
    },
  };
}

/* ---------- a day and a night, from the top cell to the lift ---------- */

const PLATES = 8;
/** The first `gone` are bones, the next `busy` are in somebody's mouth. */
const plates = (gone: number, busy = 0): Plate[] =>
  Array.from({ length: PLATES }, (_, i) => ({ id: i, dish: i, state: i < gone ? "GONE" : i < gone + busy ? "BEING_EATEN" : "FULL" }));

function cell(round: number, floor: number, where: "COMING" | "HERE" | "BELOW", gone: number, eating: readonly number[] = [], ms = 0): PitView {
  return scene(`PIT:${round}`, (now) => ({
    phase: "FEED",
    slab: { where, floor, nextAt: now + (ms || DAY), plates: plates(gone, eating.length) },
    players: everybody((i) => ({
      name: "", floor: CELLS[i], x: IN_CELL[i][0], y: IN_CELL[i][1],
      doing: eating.includes(i) ? "EAT" : "IDLE", condition: CELLS[i] === 3 ? "STARVING" : null,
    })),
  }));
}

function dayAndNight(): DemoScript {
  const beats: DemoBeat[] = [];
  let at = 0;
  const then = (ms: number, lit: number, view: DemoBeat["view"], climb?: DemoBeat["climb"]) => {
    beats.push({ at, view, lit, climb });
    at += ms;
  };
  const fall = 2300;
  // Full on top, half in the middle, bones at the bottom
  then(fall, 0, (r) => cell(r, 1, "COMING", 0, [], fall));
  then(1700, 0, (r) => cell(r, 1, "HERE", 0, [0, 1]));
  then(1700, 0, (r) => cell(r, 1, "HERE", 2, [0, 1]));
  then(500, 0, (r) => cell(r, 1, "HERE", 4));
  then(1300, 0, (r) => cell(r, 1, "BELOW", 4));
  then(fall, 1, (r) => cell(r, 2, "COMING", 4, [], fall));
  then(1700, 1, (r) => cell(r, 2, "HERE", 4, [2, 3, 4]));
  then(1500, 1, (r) => cell(r, 2, "HERE", 7, [3]));
  then(1100, 1, (r) => cell(r, 2, "BELOW", 8));
  then(fall, 1, (r) => cell(r, 3, "COMING", 8, [], fall));
  then(2300, 1, (r) => cell(r, 3, "HERE", 8));
  // The same table, unfolded, with everybody on it
  const night = (r: number, more: Partial<PitView>) =>
    scene(`PIT:${r}`, (now) => ({ phaseStartedAt: now, players: everybody(() => ({ name: "" })), report: DEMO_REPORT, ...more }));
  then(boardingMs(2) + 500, 2, (r) => night(r, { stage: "SWEAR" }));
  const calm = RECKON.CALM;
  then(calm.CLIMB_AT + calm.CLIMB_MS + 1500, 2, (r) => night(r, { phase: "RECKONING", height: 6, report: { ...DEMO_REPORT, load: "HOLDS", climbed: 2, outcome: "LIGHT" } }), {
    from: 4, to: 6, in: calm.CLIMB_AT, ms: calm.CLIMB_MS, tone: "go",
  });
  return { beats, loop: at };
}

/* ---------- three ways it ends ---------- */

const INMATES = 0;
const GLUTTONS = 1;
const BAIT = 2;

function threeEndings(): DemoScript {
  const beats: DemoBeat[] = [];
  let at = 0;
  const then = (ms: number, lit: number, view: DemoBeat["view"], climb?: DemoBeat["climb"]) => {
    beats.push({ at, view, lit, climb });
    at += ms;
  };
  const top = RULES.SURFACE;
  const last = { day: RULES.MAX_DAYS, height: top };

  const calm = RECKON.CALM;
  const quick = calm.CLIMB_AT - 500;
  then(500 + calm.CLIMB_MS, INMATES, (r) => scene(`WIN:${r}:A`, (now) => ({
    ...last, phase: "RECKONING", phaseStartedAt: now - quick, report: { ...DEMO_REPORT, load: "HOLDS", climbed: 2, outcome: "LIGHT" },
    players: everybody((i) => ({ alive: i < 6 })),
  })), { from: top - 2, to: top, in: 500, ms: calm.CLIMB_MS, tone: "go" });
  then(4600, INMATES, (r) => scene(`WIN:${r}:A`, (now) => ({
    ...last, phase: "ENDED", phaseStartedAt: now, winner: "INMATES", winReason: "THE LIFT MADE IT OUT",
    players: everybody((i) => ({ alive: i < 6, role: "INMATE" })),
  }), { alive: true }));

  // The second cable: straight to the snap
  const thrown = RECKON.THROW;
  const lead = 1100;
  then(lead + 3000, GLUTTONS, (r) => scene(`WIN:${r}:B`, (now) => ({
    phase: "RECKONING", phaseStartedAt: now - thrown.CLIMB_AT + lead, snapped: 2, report: { ...DEMO_REPORT, thrownId: "d4", thrownRole: "INMATE", thrownJob: "NONE", outcome: "WRONG" },
    players: everybody((i) => ({ alive: i !== 4 })),
  })), { from: 4, to: 0, in: lead + 700, ms: 1700, tone: "blood" });
  then(4200, GLUTTONS, (r) => scene(`WIN:${r}:B`, (now) => ({
    phase: "ENDED", phaseStartedAt: now, snapped: 2, winner: "GLUTTONS", winReason: "BOTH CABLES SNAPPED",
    players: everybody((i) => ({ alive: i !== 4, role: i === 0 || i === 6 ? "GLUTTON" : "INMATE" })),
  }), { role: "GLUTTON" }));

  // Walks to the edge with open arms
  const hooked: NightReport = { ...DEMO_REPORT, thrownId: "d2", thrownRole: "INMATE", thrownJob: "BAIT", outcome: "WRONG", hooked: true };
  then(thrown.FALL_AT + 1500, BAIT, (r) => scene(`WIN:${r}:C`, (now) => ({
    phase: "RECKONING", phaseStartedAt: now, report: hooked, players: everybody((i) => ({ alive: i !== 2 })),
  })));
  then(4300, BAIT, (r) => scene(`WIN:${r}:C`, (now) => ({
    phase: "ENDED", phaseStartedAt: now, winner: "BAIT", winReason: "YOU THREW THE BAIT", baitWon: "d2", report: hooked,
    players: everybody((i) => ({ alive: i !== 2, role: "INMATE", job: i === 2 ? "BAIT" : "NONE" })),
  })));
  return { beats, loop: at };
}

export function demoScript(demo: Demo): DemoScript {
  switch (demo) {
    case "PIT":
      return dayAndNight();
    case "WIN":
      return threeEndings();
    case "FEED":
      return {
        beats: [{
          at: 0,
          view: () => scene("FEED", (now) => ({
            phase: "FEED",
            phaseStartedAt: now,
            players: [0, 1, 2].map((i) => person(i, { floor: 1, doing: i === 0 ? "EAT" : "IDLE" })),
            slab: {
              where: "HERE", floor: 1, nextAt: now + DAY,
              plates: plates(0).map((p, i) => ({ ...p, state: i === 1 ? "BEING_EATEN" : i === 4 ? "GONE" : "FULL" })),
            },
          })),
        }],
      };
    case "CLIMB": {
      // The throw plays again and again
      const { CLIMB_AT, CLIMB_MS, END } = RECKON.THROW;
      return {
        beats: [{
          at: 0,
          climb: { from: 4, to: 6, in: CLIMB_AT, ms: CLIMB_MS, tone: "go" },
          view: (r) => scene(`CLIMB:${r}`, (now) => ({
            phase: "RECKONING", phaseStartedAt: now, height: 6, doomed: "d4", report: REPORT_CLIMB, players: everybody((i) => ({ alive: i !== 4 })),
          })),
        }],
        loop: END + 400,
      };
    }
    default:
      return {
        beats: [{
          at: 0,
          view: () => scene(demo, () => ({
            stage: demo,
            report: DEMO_REPORT,
            players: everybody((i) => ({ point: demo === "POINT" && [0, 1, 3, 6].includes(i) ? "d4" : null })),
          })),
        }],
      };
  }
}
