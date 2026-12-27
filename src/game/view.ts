/**
 * What one player may know. `viewFor` is the only way state leaves the server, so everything
 * secret is stripped here and nowhere else (tests/local/secrets.test.ts).
 */
import { awardsFor } from "./awards";
import {
  alive, byId, canSkip, doing, slabFloor, stopOrder, verdict, waitingFor,
} from "./engine";
import { RULES, fingersNeeded, picksTonight } from "./rules";
import type {
  ChatLine, Condition, GameState, PitEvent, PitView, Plate, PlayerState, PlayerView, ShadowView,
} from "./types";

function conditionOf(p: PlayerState): Condition {
  return p.life <= RULES.LIFE_NIGHT ? "STARVING" : p.life < 85 ? "THIN" : "FULL";
}

export function viewFor(s: GameState, playerId: string, now: number, roomId: string): PitView | null {
  const me = byId(s, playerId);
  if (!me) return null;
  const over = s.phase === "ENDED";
  const ghost = !me.alive;
  const lookout = me.job === "LOOKOUT";
  const medic = me.job === "MEDIC";
  const cells = s.phase === "FEED" || s.phase === "WAKE";
  const dark = s.twist === "BLACKOUT";
  const slabF = cells ? slabFloor(s) : 0;
  const myFloor = ghost && s.phase === "FEED" ? Math.max(1, Math.min(s.floors, slabF)) : me.floor;
  const lookingDown = me.alive && me.peeking && !dark && s.phase === "FEED";
  /** Levels where you can put a name to a body. */
  const facesOn = (f: number) => !cells || over || ghost || f === myFloor || (lookingDown && lookout && f === myFloor + 1);
  /** A death in the shaft today: only whoever was there knows before the lift. */
  const quietDeath = (p: PlayerState) =>
    cells && !ghost && !p.alive && p.death?.cause === "FELL" && p.death.day === s.day;

  const players: PlayerView[] = s.players.map((p) => {
    const self = p === me;
    const seen = self || (p.alive && facesOn(p.floor));
    const at = p.path.length ? p.path[0] : p;
    const quiet = quietDeath(p);
    const known =
      self || over || ghost ||
      (!p.alive && !quiet && (p.death?.cause === "THROWN" || medic)) ||
      (me.role === "GLUTTON" && p.role === "GLUTTON");
    return {
      id: p.id,
      name: p.name,
      bot: p.bot,
      away: p.away,
      look: p.look,
      alive: p.alive || quiet,
      life: self || over ? p.life : null,
      condition: medic && me.alive && s.phase === "LIFT" && p.alive && !self ? conditionOf(p) : null,
      floor: seen ? p.floor : null,
      doing: seen ? doing(p, now) : "IDLE",
      riding: seen && p.riding,
      x: seen ? at.x : 0,
      y: seen ? at.y : 0,
      path: seen ? p.path : [],
      stunUntil: seen ? p.stunUntil : 0,
      sworn: s.phase === "LIFT" && p.oath !== null,
      ready: p.ready,
      point: s.phase === "LIFT" || s.phase === "RECKONING" ? p.point : null,
      role: known ? p.role : null,
      job: known ? p.job : null,
      death: over || self ? p.death : quiet || !p.death ? null : { cause: p.death.cause, day: p.death.day },
      stats: over ? p.stats : null,
    };
  });

  const shadowsVisible = lookingDown && !lookout && myFloor < s.floors;
  const order = s.residents.flat();
  const shadows: ShadowView[] = shadowsVisible
    ? alive(s)
        .filter((p) => p.floor === myFloor + 1)
        .map((p) => {
          const at = p.path.length ? p.path[0] : p;
          return {
            // Cells are dealt at random every morning, so this number is no name
            key: `s${order.indexOf(p.id)}`,
            doing: doing(p, now), x: at.x, y: at.y, path: p.path, stunUntil: p.stunUntil,
          };
        })
    : [];

  const night = s.phase === "LIFT" || s.phase === "RECKONING" || over;

  return {
    roomId,
    code: s.code,
    hostId: s.hostId,
    comms: s.comms,
    serverNow: now,
    phase: s.phase,
    phaseStartedAt: s.phaseStartedAt,
    phaseEndsAt: s.phaseEndsAt,
    stage: s.stage,
    stageStartedAt: s.stageStartedAt,
    day: s.day,
    maxDays: RULES.MAX_DAYS,
    height: s.height,
    surface: RULES.SURFACE,
    floors: s.floors,
    twist: s.twist,
    fillBots: s.fillBots,
    snapped: s.snapped,
    cables: RULES.CABLES,
    platesToday: s.platesToday,
    players,
    shadows,
    partnerOaths:
      me.role === "GLUTTON" && me.alive && s.stage === "SWEAR"
        ? alive(s).filter((p) => p !== me && p.role === "GLUTTON" && p.oath).map((p) => ({ id: p.id, ...p.oath! }))
        : [],
    deck: s.deck,
    slab: slabView(s, me, myFloor, cells, lookingDown),
    me: {
      id: me.id,
      role: me.role,
      job: me.job,
      cover: me.cover,
      alive: me.alive,
      life: me.life,
      floor: myFloor,
      ateToday: me.ateToday,
      doing: doing(me, now),
      riding: me.riding,
      rode: me.rode,
      eatEndsAt: me.eating?.endsAt ?? 0,
      stunUntil: me.stunUntil,
      shoveReadyAt: me.shoveReadyAt,
      canForge: me.job === "FORGER" && !me.forgedToday && me.alive,
      canPlant: me.job === "SMUGGLER" && !me.plantedToday && me.alive && s.phase === "FEED",
      canGrease: me.job === "GREASER" && !me.didToday && me.alive && s.phase === "FEED" && me.floor < s.floors,
      canClimb: me.job === "CLIMBER" && !me.didToday && me.alive && s.phase === "FEED" && me.floor > 1,
      canRot: ghost && s.phase === "FEED" && s.rotsLeft > 0,
      jobUsed: me.usedJob || me.didToday || me.forgedToday || !!me.plantedToday,
      canUseJob:
        me.alive && !me.usedJob && s.phase === "LIFT" && s.stage === "TALK" && (me.job === "WEIGHER" || picksTonight(me.job, s.day)),
      canSkip: canSkip(s),
      note: me.note,
      noteDone: me.noteDone,
      saw: me.saw,
      oath: me.oath,
      ready: me.ready,
      point: me.point,
      intel: me.intel,
    },
    waitingFor: s.phase === "WAKE" || s.stage === "TALK" ? waitingFor(s) : 0,
    doomed: s.doomed,
    goingOver: s.stage === "POINT" ? verdict(s) : s.doomed,
    report: night ? (s.reports[s.reports.length - 1] ?? null) : null,
    reports: s.reports,
    fingersNeeded: fingersNeeded(alive(s).length),
    chat: chatFor(s, me, over, ghost),
    events: eventsFor(s, me, over || ghost),
    starvedLastNight: s.players.filter((p) => p.death?.cause === "STARVED" && p.death.day === (over ? s.day : s.day - 1)).map((p) => p.id),
    missing: night
      ? s.players.filter((p) => p.death?.cause === "FELL" && p.death.day === s.day).map((p) => p.id)
      : [],
    winner: s.winner,
    winReason: s.winReason,
    baitWon: s.baitWon,
    truths: over ? s.history : null,
    awards: over ? awardsFor(s) : null,
  };
}

function slabView(
  s: GameState, me: PlayerState, myFloor: number, cells: boolean, lookingDown: boolean
): PitView["slab"] {
  if (!cells) return { where: "NONE", floor: null, nextAt: null, plates: null };
  const at = slabFloor(s);
  const mine = stopOrder(s).indexOf(myFloor);
  const plates = (): Plate[] =>
    s.plates.map((p) => ({
      id: p.id, dish: p.dish, state: p.state,
      ...(p.fake && (me.role === "GLUTTON" || me.job === "COOK" || !me.alive) ? { fake: true } : {}),
      ...(p.rotten && (me.job === "COOK" || !me.alive) ? { rotten: true } : {}),
    }));
  if (s.phase === "WAKE") return { where: "ABOVE", floor: null, nextAt: null, plates: null };
  if (!me.alive) {
    return { where: s.slabHere ? "HERE" : "COMING", floor: at, nextAt: s.slabNextAt, plates: plates() };
  }
  if (s.slabStop === mine) {
    return {
      where: s.slabHere ? "HERE" : "COMING", floor: myFloor, nextAt: s.slabNextAt,
      plates: s.slabHere ? plates() : null,
    };
  }
  const where = s.slabStop < mine ? ("ABOVE" as const) : ("BELOW" as const);
  const below = s.slabHere && at === myFloor + 1 && lookingDown;
  return { where, floor: null, nextAt: null, plates: below || me.riding ? plates() : null };
}

/** Lines from another level carry no name, unless you are the EAR. */
function chatFor(s: GameState, me: PlayerState, over: boolean, ghost: boolean): ChatLine[] {
  const out: ChatLine[] = [];
  for (const l of s.chat) {
    if (over || l.floor === 0) out.push(l);
    else if (l.floor === -1) {
      if (ghost) out.push(l);
    } else if (ghost) out.push(l);
    else if (l.day === s.day && s.phase === "FEED" && Math.abs(l.floor - me.floor) <= 1) {
      if (l.floor === me.floor) {
        out.push(l);
        continue;
      }
      const voice = l.floor < me.floor ? ("ABOVE" as const) : ("BELOW" as const);
      out.push(
        me.job === "EAR"
          ? { ...l, voice }
          : { ...l, voice, fromId: "", fromName: voice === "ABOVE" ? "A VOICE FROM ABOVE" : "A VOICE FROM BELOW" }
      );
    }
  }
  return out;
}

function eventsFor(s: GameState, me: PlayerState, all: boolean): PitEvent[] {
  const out: PitEvent[] = [];
  for (const { seenBy, shadowTo, ...e } of s.events) {
    if (all || e.floor === 0 || seenBy?.includes(me.id) || e.targetId === me.id || e.actorId === me.id) out.push(e);
    else if (shadowTo?.includes(me.id)) out.push({ id: e.id, at: e.at, kind: e.kind, floor: e.floor });
  }
  return out;
}

