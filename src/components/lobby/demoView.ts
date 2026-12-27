import { RULES } from "@/game/rules";
import type { NightReport, PitView, PlayerView } from "@/game/types";
import { getServerNow, observeServerNow } from "@/lib/serverClock";

/**
 * Situations for the how-to-play pages, drawn by the real canvas. Nobody is playing: `me` is a
 * ghost, so the camera watches and nothing can be pressed.
 */
export type Demo = "PIT" | "FEED" | "SWEAR" | "POINT" | "CLIMB" | "WIN";

const DAY = 86_400_000;
const CAST = ["OKAFOR", "SATO", "RUIZ", "KOWALSKI", "VARGAS", "MORROW", "NILES", "HARKER"];
const SPOTS: [number, number][] = [[-150, 95], [150, 80], [40, 170], [-175, 20], [170, 0], [-90, -95], [95, -100], [0, -120]];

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

export function demoView(demo: Demo): PitView | null {
  if (demo === "PIT") return null;
  // Far in the past, so it can never win over a real reading of the server's clock
  const stale = getServerNow() - DAY;
  observeServerNow(stale);
  const now = getServerNow();
  if (demo === "WIN") {
    const players: PlayerView[] = CAST.slice(0, 6).map((_, i) => ({
      id: `d${i}`,
      name: "",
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
      role: "INMATE",
      job: null,
      death: null,
      stats: null,
    }));
    return {
      roomId: "DEMO:WIN",
      code: "",
      hostId: "",
      comms: "TEXT",
      serverNow: stale,
      phase: "ENDED",
      phaseStartedAt: now - 4000,
      phaseEndsAt: now + DAY,
      stage: null,
      stageStartedAt: now,
      day: RULES.MAX_DAYS,
      maxDays: RULES.MAX_DAYS,
      height: RULES.SURFACE,
      surface: RULES.SURFACE,
      floors: 3,
      twist: "NONE",
      fillBots: false,
      snapped: 0,
      cables: RULES.CABLES,
      platesToday: 6,
      players,
      shadows: [],
      partnerOaths: [],
      deck: { sure: [], maybe: [], hidden: 0 },
      slab: { where: "NONE", floor: null, nextAt: null, plates: null },
      me: {
        id: "nobody",
        role: "INMATE",
        job: "NONE",
        cover: null,
        alive: true,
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
        jobUsed: false, canUseJob: false,
        canSkip: false,
        note: null,
        noteDone: false,
        saw: null,
        oath: null,
        ready: false,
        point: null,
        intel: [],
      },
      waitingFor: 0,
      doomed: null,
      report: null,
      reports: [],
      fingersNeeded: 3,
      chat: [],
      events: [],
      starvedLastNight: [],
      missing: [],
      winner: "INMATES",
      winReason: "THE LIFT MADE IT OUT",
      baitWon: null,
      goingOver: null,
      truths: null,
      awards: null,
    };
  }
  const feed = demo === "FEED";
  const climb = demo === "CLIMB";
  const cast = feed ? CAST.slice(0, 3) : CAST;

  const players: PlayerView[] = cast.map((name, i) => ({
    id: `d${i}`,
    name,
    bot: true,
    away: false,
    look: i,
    alive: !(climb && i === 4),
    life: null,
    condition: null,
    floor: feed ? 1 : 0,
    doing: feed && i === 0 ? "EAT" : "IDLE",
    riding: false,
    x: SPOTS[i][0],
    y: SPOTS[i][1],
    path: [],
    stunUntil: 0,
    sworn: true,
    ready: false,
    point: demo === "POINT" && [0, 1, 3, 6].includes(i) ? "d4" : null,
    role: null,
    job: null,
    death: null,
    stats: null,
  }));

  return {
    roomId: `DEMO:${demo}`,
    code: "",
    hostId: "",
    comms: "TEXT",
    serverNow: stale,
    phase: feed ? "FEED" : climb ? "RECKONING" : "LIFT",
    // The evening has long begun: everybody is on
    phaseStartedAt: feed || climb ? now : now - DAY,
    phaseEndsAt: now + DAY,
    stage: feed || climb ? null : demo === "SWEAR" ? "SWEAR" : "POINT",
    stageStartedAt: now,
    day: 2,
    maxDays: RULES.MAX_DAYS,
    height: climb ? 6 : 4,
    surface: RULES.SURFACE,
    floors: 3,
    twist: "NONE",
    fillBots: false,
    snapped: 0,
    cables: RULES.CABLES,
    platesToday: 8,
    players,
    shadows: [],
    partnerOaths: [],
    deck: { sure: [], maybe: [], hidden: 0 },
    slab: feed
      ? {
          where: "HERE",
          floor: 1,
          nextAt: now + DAY,
          plates: Array.from({ length: 8 }, (_, i) => ({
            id: i,
            dish: i,
            state: i === 1 ? ("BEING_EATEN" as const) : i === 4 ? ("GONE" as const) : ("FULL" as const),
          })),
        }
      : { where: "NONE", floor: null, nextAt: null, plates: null },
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
      jobUsed: false, canUseJob: false,
      canSkip: false,
      note: null,
      noteDone: false,
      saw: null,
      oath: null,
      ready: false,
      point: null,
      intel: [],
    },
    waitingFor: 0,
    doomed: climb ? "d4" : null,
    report: feed
      ? null
      : climb
        ? { ...DEMO_REPORT, thrownId: "d4", thrownRole: "GLUTTON", thrownJob: "NONE", load: "HOLDS", climbed: 2, outcome: "CAUGHT" }
        : DEMO_REPORT,
    reports: [],
    fingersNeeded: 3,
    chat: [],
    events: [],
    starvedLastNight: [],
    missing: [],
    winner: null,
    winReason: "",
    baitWon: null,
    goingOver: null,
    truths: null,
    awards: null,
  };
}
