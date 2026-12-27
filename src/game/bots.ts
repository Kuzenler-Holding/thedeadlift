import {
  alive, applyAction, byId, claim, fullCount, plateUnits, rand, say, slabAt, slabFloor, stopOrder, walkTo,
  whereIs, lied,
} from "./engine";
import { asideLine, crackLine, shoutLine } from "./lines";
import { INMATE_JOBS, ROOM, RULES, atEdge, fingersNeeded, inHole, picksTonight } from "./rules";
import type { BotBrain, ChatLine, Claim, ClaimKind, GameState, NightReport, PlayerState } from "./types";

/* ---------- belief: log-odds per person, scaled so they add up to the gluttons still aboard ---------- */

export function newBrain(s: GameState): BotBrain {
  return {
    nextAt: 0, greed: rand(s), nerve: rand(s), chatty: rand(s), voice: Math.floor(rand(s) * 5),
    odds: {}, reasons: {}, said: [], spoke: 0, heard: 0, asked: false,
    plan: "NONE", forgeToday: false, targetPlates: 1, sawTwoBelow: false,
  };
}

const roll = (s: GameState, p: number) => rand(s) < p;
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

function gauss(s: GameState): number {
  return Math.sqrt(-2 * Math.log(1 - rand(s))) * Math.cos(2 * Math.PI * rand(s));
}

function suspect(b: PlayerState, id: string, amount: number, reason?: ClaimKind | null): void {
  if (!b.brain || id === b.id) return;
  b.brain.odds[id] = Math.max(-5, Math.min(6, (b.brain.odds[id] ?? 0) + amount));
  if (reason) b.brain.reasons[id] = reason;
}

/** How likely `b` thinks each living person is a glutton. */
export function beliefs(s: GameState, b: PlayerState): Map<string, number> {
  const others = alive(s).filter((q) => q !== b);
  const caught = s.reports.filter((r) => r.thrownRole === "GLUTTON").length;
  const left = Math.max(0.5, Math.min(others.length - 0.05, s.gluttonsDealt - caught));
  const raw = others.map((q) => b.brain?.odds[q.id] ?? 0);
  let lo = -14;
  let hi = 14;
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2;
    if (raw.reduce((sum, x) => sum + sigmoid(x + mid), 0) > left) hi = mid;
    else lo = mid;
  }
  return new Map(others.map((q, i) => [q.id, sigmoid(raw[i] + lo)]));
}

export function prepareBotDay(s: GameState, p: PlayerState): void {
  const b = p.brain;
  if (!b) return;
  // A private hunch about everybody, so eight bots do not think with one head
  for (const q of s.players) if (q !== p && b.odds[q.id] === undefined) b.odds[q.id] = gauss(s) * 0.6;
  b.plan = "NONE";
  b.reasons = {};
  b.sawTwoBelow = b.shouted = false;
  const last = s.day >= RULES.MAX_DAYS;
  const survive = last ? 0 : Math.ceil((RULES.LIFE_NIGHT + 1 - p.life) / RULES.LIFE_PER_PLATE);
  b.forgeToday = false;
  if (p.role === "GLUTTON") {
    b.targetPlates = Math.max(survive, roll(s, 0.3 + b.greed * 0.4) ? 2 : 1);
    b.forgeToday = p.job === "FORGER" && (b.targetPlates > 1 || roll(s, 0.5));
  } else {
    const hungry = p.life <= RULES.LIFE_NIGHT + 10;
    b.targetPlates = Math.max(survive, hungry && roll(s, b.greed * 0.4) ? 2 : last && roll(s, 0.4) ? 0 : 1);
    if (p.note === "TWO" && roll(s, 0.65)) b.targetPlates = 2;
    if (p.job === "BAIT" && s.day >= RULES.BAIT_FROM_DAY) b.targetPlates = 2;
  }
}

const obeys = (p: PlayerState, note: PlayerState["note"]) => p.note === note && (p.brain?.nerve ?? 0) > 0.35;

/** `p` did something bot `w` could see from the same cell or down the hole. */
export function botWitness(s: GameState, w: PlayerState, p: PlayerState, reason: ClaimKind | null, weight: number): void {
  if (w.role === "GLUTTON" && p.role === "GLUTTON") return;
  if (w.floor !== p.floor && w.job !== "LOOKOUT") {
    // Down the hole they are only shadows: you know what happened, not who did it
    if (reason === "ATE_EXTRA" && w.brain) w.brain.sawTwoBelow = true;
    return;
  }
  suspect(w, p.id, weight * weightOf(s, reason), reason);
}

/** Something was done to `w`, and only one of these can have done it. */
export function botBlame(s: GameState, w: PlayerState, ids: string[], amount: number): void {
  const others = ids.filter((id) => id !== w.id && byId(s, id)?.alive);
  for (const id of others) suspect(w, id, amount / others.length);
}

const majority = (ns: (number | null)[]): number | null => {
  const seen = new Map<number, number>();
  for (const n of ns) if (n !== null) seen.set(n, (seen.get(n) ?? 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** The oaths just went public. */
export function botBoard(s: GameState, w: PlayerState, report: NightReport): void {
  if (!w.brain || !w.saw) return;
  const lower = new Map(report.board.map((r, i) => [r.floor, report.board[i + 1]]));
  for (const row of report.board) {
    const living = row.slept.filter((id) => byId(s, id)?.alive && id !== w.id);
    const mine = row.floor === w.saw.floor;
    const came = mine ? w.saw.came : majority(row.oaths.map((o) => o.came));
    const left = mine ? w.saw.left : majority(row.oaths.map((o) => o.left));
    for (const o of row.oaths) {
      if (o.id === w.id) continue;
      const off = (o.came !== null && came !== null && o.came !== came) || (o.left !== null && left !== null && o.left !== left);
      if (off) suspect(w, o.id, (mine ? 1.2 : row.oaths.length > 2 ? 0.8 : 0.4) * weightOf(s, "LIED"), "LIED");
    }
    if (mine || came === null || left === null) continue;
    const extra = came - left - row.slept.length;
    if (extra > 0) for (const id of living) suspect(w, id, 0.15 + (0.9 * extra) / Math.max(1, living.length));
    if (lower.get(row.floor)?.clashAbove) for (const id of living) suspect(w, id, 0.2);
  }
  // Somebody one level down ate twice: it is one of these
  if (w.brain.sawTwoBelow) {
    for (const id of s.residents[w.saw.floor] ?? []) suspect(w, id, 0.6);
  }
  forgetPartners(s, w);
}

/** Someone went over, and the pit saw what they were. */
export function botThrown(s: GameState, w: PlayerState, thrown: PlayerState, pushed: string[]): void {
  const guilty = thrown.role === "GLUTTON";
  for (const q of alive(s)) {
    if (q === w) continue;
    const did = pushed.includes(q.id);
    suspect(w, q.id, guilty ? (did ? -0.7 : 0.35) : did ? 0.35 : -0.2);
  }
  forgetPartners(s, w);
}

function forgetPartners(s: GameState, w: PlayerState): void {
  if (w.role !== "GLUTTON" || !w.brain) return;
  for (const q of s.players) if (q.role === "GLUTTON") w.brain.odds[q.id] = -5;
}

const ASKING = /\?|(?<![\p{L}\p{N}])(who|what|why|how many|kim|kaç|kac|neden|niye|wer|was|warum|wieso|wie viele|qui|quoi|pourquoi|combien|quién|quien|qué|que|por qué|por que|cuántos|cuantos)(?![\p{L}\p{N}])/iu;
/** In a crowd, somebody who eats two where everyone can see it may want to be caught. */
function weightOf(s: GameState, kind: ClaimKind | null): number {
  if (s.players.length < RULES.BAIT_FROM || s.day < RULES.BAIT_FROM_DAY) return 1;
  return kind === "ATE_EXTRA" || kind === "COUNTED_TWO" ? 0.25 : 1;
}
const DEFENDING = /(?<![\p{L}\p{N}])(clean|innocent|safe|spare|trust|believe|leave|mercy|fingers? off|not (him|her|them|a glutton)|let (him|her|them) (go|live)|don'?t throw|masum|temiz|suçsuz|atmayın|bırakın|güven|kefil|sauber|unschuldig|sicher|vertrau|nicht werfen|in ruhe|innocent|confiance|lâchez|lachez|ne jetez pas|limpio|inocente|seguro|confío|confio|no tiréis|no tiren|dejad|dejen)(?![\p{L}\p{N}])/iu;
const NEGATED_DEFENSE = /(?<![\p{L}\p{N}])(not|isn'?t|never|değil|degil|nicht|nie|pas|jamais|no|nunca)\s+(clean|innocent|safe|one of us|masum|temiz|suçsuz|sauber|unschuldig|sicher|limpio|inocente|seguro)(?![\p{L}\p{N}])/iu;
const ACCUSING = /(?<![\p{L}\p{N}])(ate|eat|fat|heavy|lie|lied|liar|lying|glutton|throw|him|her|them|sus|yedi|yedin|yemiş|attı|attın|at|itti|ittin|yalan|obur|kolpa|ağır|agir|schwer|gegessen|lügt|lugt|lüge|luge|lügner|lugner|gelogen|vielfraß|vielfrass|werft|werfen|geschubst|mangé|mange|lourd|ment|menti|menteur|mytho|glouton|jetez|virez|poussé|pousse|comió|comio|comiste|pesado|mintió|mintio|mintiste|miente|mentiste|mentiroso|trola|glotón|gloton|tirad|tiren|empujó|empujo|empujaste)(?![\p{L}\p{N}])/iu;

/** Something was said that this bot should not sleep through. */
function wake(s: GameState, b: PlayerState, now: number): void {
  b.brain!.nextAt = Math.min(b.brain!.nextAt, now + 1300 + rand(s) * 2200);
}

export function botHear(s: GameState, b: PlayerState, from: PlayerState, line: ChatLine): void {
  if (!b.brain) return;
  let kind = line.claim?.kind;
  let target = byId(s, line.claim?.targetId);
  if (!line.claim) {
    const upper = line.text.toUpperCase();
    target = alive(s).find((p) => p !== from && upper.includes(p.name));
    // A person asked something: whoever was named answers, else the two who like talking most
    if (ASKING.test(line.text) && from.brain === null) {
      const talkers = alive(s).filter((p) => p.brain && p !== from).sort((x, y) => y.brain!.chatty - x.brain!.chatty);
      if (target === b || (!target && talkers.indexOf(b) < 2)) wake(s, b, line.at);
      if (!target && talkers.indexOf(b) < 2) b.brain.asked = true;
    }
    if (!target) return;
    const defends = DEFENDING.test(line.text) && !NEGATED_DEFENSE.test(line.text);
    if (!defends && !ACCUSING.test(line.text)) return;
    // The same accusation typed five times is still one accusation
    const again = s.chat.some((l) => l !== line && l.day === s.day && l.fromId === from.id && !l.claim && l.text.toUpperCase().includes(target!.name));
    if (again) return;
    kind = defends ? "TRUST" : "ATE_EXTRA";
  }
  const trust = Math.max(-0.2, 1 - 2 * (beliefs(s, b).get(from.id) ?? 0.3));
  if (kind === "I_AM") {
    // Two people with the same job: one of them is lying
    const rival = s.chat.find((l) => l.claim?.kind === "I_AM" && l.claim.job === line.claim?.job && l.fromId !== from.id);
    if (rival || (b.job !== "NONE" && line.claim?.job === b.job)) suspect(b, from.id, b.job === line.claim?.job ? 4 : 0.9);
    else suspect(b, from.id, -0.3 * trust);
    return;
  }
  // A stone explains the weight and a note the lie, or it is what a glutton would say
  if (kind === "I_HAD_A_STONE") return suspect(b, from.id, -0.5 * trust);
  if (kind === "I_HAD_A_NOTE") return suspect(b, from.id, -0.35 * trust);
  if (!target || !target.alive || !kind) return;
  if (target === b) {
    wake(s, b, line.at);
    if (["TRUST", "WEIGHED_LIGHT", "COUNTED_ONE"].includes(kind)) return suspect(b, from.id, -0.4);
    const guilty = b.role === "GLUTTON" || (kind === "ATE_EXTRA" && b.ateToday > 1) || b.noteDone;
    return suspect(b, from.id, guilty ? 0.15 : 1);
  }
  if (b.role === "GLUTTON" && target.role === "GLUTTON") return suspect(b, from.id, 0.4);
  const weight: Partial<Record<ClaimKind, number>> = {
    ATE_EXTRA: 0.8, SHOVED_ME: 0.6, LIED: 0.5, WEIGHED_HEAVY: 1.3, COUNTED_TWO: 1,
    TRUST: -0.5, WEIGHED_LIGHT: -1, COUNTED_ONE: -0.4,
  };
  suspect(b, target.id, (weight[kind] ?? 0) * trust * weightOf(s, kind));
}

/* ---------- the day ---------- */

export function botThink(s: GameState, p: PlayerState, now: number): void {
  if (s.phase === "LIFT") return thinkOnLift(s, p, now);
  if (s.phase === "FEED") return thinkInCell(s, p, now);
}

/** Something for the next cells to chew on. They hear a voice, not a name. */
function shout(s: GameState, p: PlayerState, now: number): void {
  const recent = s.chat.filter((l) => l.day === s.day && l.floor === p.floor);
  if (recent.length > 1 || s.chat.some((l) => l.floor > 0 && Math.abs(l.floor - p.floor) < 2 && now - l.at < 6000)) return;
  p.brain!.shouted = true;
  const fed = s.slabStop > stopOrder(s).indexOf(p.floor) ? { ...s.counts[p.floor - 1] } : null;
  if (fed && p.role === "GLUTTON") {
    fed.came = Math.max(1, fed.came - 1);
    fed.left += 1;
  }
  const line = shoutLine(s, fed);
  say(s, p, now, line.text, undefined, line.spec);
}

function thinkInCell(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  b.nextAt = now + 450 + rand(s) * 700;
  if (p.stunUntil > now || p.eating || p.riding) return;

  const at = whereIs(p, now);
  const here = slabAt(s, p.floor);
  const mates = alive(s).filter((q) => q !== p && q.floor === p.floor && !q.riding);

  const hanging = mates.find((q) => q.hangUntil > now);
  if (hanging) return lendAHand(s, p, hanging, now);
  if (p.job === "SMUGGLER" && !p.plantedToday && plant(s, p, mates, now)) return;
  if (p.job === "CLIMBER" && !p.didToday && p.floor > 1 && !here && !slabAt(s, p.floor - 1) && s.slabStop < stopOrder(s).indexOf(p.floor) && roll(s, 0.06)) {
    applyAction(s, p.id, { type: "CLIMB" }, now);
    return;
  }
  if (p.job === "GREASER" && !p.didToday && p.floor < s.floors && !here && atEdge(at.x, at.y) && roll(s, 0.5)) {
    applyAction(s, p.id, { type: "GREASE" }, now);
    return;
  }
  if (tryShove(s, p, mates, here, now)) return;
  if (!here && !b.shouted && roll(s, 0.02 + b.chatty * 0.04)) shout(s, p, now);

  if (here && !p.rode) {
    p.peeking = false;
    const hungry = p.ateToday < b.targetPlates && fullCount(s) > 0;
    const forging = b.forgeToday && !p.forgedToday && !hungry && s.plates.some((x) => x.state === "GONE");
    if (hungry || forging) {
      if (inHole(at.x, at.y, ROOM.SLAB_REACH)) {
        // Sneakier ones wait until nobody is close before the second plate
        const watched = mates.length > 0 && p.ateToday >= 1;
        if (watched && roll(s, p.role === "GLUTTON" ? 0.25 : 0.5)) return;
        if (forging) {
          applyAction(s, p.id, { type: "FORGE" }, now);
          return;
        }
        const full = s.plates.filter(
          (x) => x.state === "FULL" && !(x.fake && (p.role === "GLUTTON" || p.job === "COOK")) && !(x.rotten && p.job === "COOK"));
        if (!full.length) return;
        applyAction(s, p.id, { type: "EAT", plateId: full[Math.floor(rand(s) * full.length)].id }, now);
        b.nextAt = now + RULES.EAT_MS + 200 + rand(s) * 700;
      } else if (b.plan !== "SLAB") {
        b.plan = "SLAB";
        const side = at.x < 0 ? -1 : 1;
        walkApart(s, p, now, false, () => ({ x: (rand(s) < 0.75 ? side : -side) * (70 + rand(s) * 90), y: rand(s) < 0.6 ? 104 : -98 }));
      }
      return;
    }
  } else if (b.plan === "SLAB") b.plan = "NONE";

  // Free time: look down the hole when the slab is about to be below, else pace
  if (p.path.length && now < p.path[p.path.length - 1].t) return;
  if (p.peeking) {
    if (roll(s, 0.12)) {
      p.peeking = false;
      b.plan = "WANDER";
      wander(s, p, now);
    }
    return;
  }
  const slabBelow = stopOrder(s).includes(p.floor + 1) && slabFloor(s) === p.floor + 1;
  if (!here && slabBelow && s.twist !== "BLACKOUT" && (b.plan === "PEEK" || roll(s, 0.35))) {
    if (atEdge(at.x, at.y)) {
      applyAction(s, p.id, { type: "PEEK", on: true }, now);
      b.nextAt = now + 2000 + rand(s) * 2500;
    } else {
      b.plan = "PEEK";
      walkApart(s, p, now, false, () => {
        const a = rand(s) * Math.PI * 2;
        return { x: Math.cos(a) * (ROOM.HOLE_RX + 24), y: Math.sin(a) * (ROOM.HOLE_RY + 20) };
      });
    }
    return;
  }
  b.plan = "WANDER";
  if (roll(s, 0.35)) wander(s, p, now);
}

/** Somebody holds on by their fingertips: pull, push, or look away. */
function lendAHand(s: GameState, p: PlayerState, q: PlayerState, now: number): void {
  const b = p.brain!;
  const at = whereIs(p, now);
  const doubt = beliefs(s, p).get(q.id) ?? 0.3;
  const push = p.role === "GLUTTON" ? q.role === "INMATE" && b.nerve > 0.45 : doubt > 0.7;
  if (push ? p.shoveReadyAt > now : p.role === "INMATE" && doubt > 0.55) return;
  const d = Math.hypot(q.x - at.x, q.y - at.y);
  if (d > RULES.SHOVE_REACH) {
    walkTo(p, q.x * 1.3, q.y * 1.3, now, false);
    b.nextAt = now + 350;
  } else if (push) applyAction(s, p.id, { type: "SHOVE", targetId: q.id, x: at.x, y: at.y, tx: q.x, ty: q.y }, now);
  else applyAction(s, p.id, { type: "PULL", targetId: q.id }, now);
}

/** A stone goes into the pocket of whoever happens to stand close; no glutton walks up to somebody in a straight line. */
function plant(s: GameState, p: PlayerState, mates: PlayerState[], now: number): boolean {
  const at = whereIs(p, now);
  const near = mates.find((q) => {
    const to = whereIs(q, now);
    return q.role === "INMATE" && Math.hypot(to.x - at.x, to.y - at.y) <= RULES.HAND_REACH;
  });
  // Alone with somebody, the stone has only one possible owner
  if (!near || !roll(s, mates.length > 1 ? 0.5 : 0.04)) return false;
  applyAction(s, p.id, { type: "STONE", targetId: near.id }, now);
  return true;
}

/** Of a few tries, the spot with the most air around it. Nobody stands inside somebody else. */
function walkApart(s: GameState, p: PlayerState, now: number, onLift: boolean, pick: () => { x: number; y: number }): void {
  const others = alive(s).filter((q) => q !== p && (onLift || q.floor === p.floor));
  let best = pick();
  let air = -1;
  for (let i = 0; i < 5; i++) {
    const spot = i ? pick() : best;
    const d = Math.min(400, ...others.map((q) => Math.hypot(q.x - spot.x, (q.y - spot.y) * 1.3)));
    if (d > air) [best, air] = [spot, d];
    if (air > 95) break;
  }
  walkTo(p, best.x, best.y, now, onLift);
}

function wander(s: GameState, p: PlayerState, now: number): void {
  walkApart(s, p, now, false, () => ({ x: (rand(s) < 0.5 ? -1 : 1) * (185 + rand(s) * 90), y: -120 + rand(s) * 310 }));
}

function tryShove(s: GameState, p: PlayerState, mates: PlayerState[], here: boolean, now: number): boolean {
  const b = p.brain!;
  if (p.shoveReadyAt > now || !mates.length) return false;
  const at = whereIs(p, now);
  const belief = beliefs(s, p);
  const ordered = obeys(p, "PUSH") && !p.noteDone;
  for (const q of mates) {
    if (p.role === "GLUTTON" && q.role === "GLUTTON") continue;
    const to = whereIs(q, now);
    const d = Math.hypot(to.x - at.x, to.y - at.y);
    const k = RULES.SHOVE_KNOCKBACK / Math.max(1, d);
    const wouldFall = !here && [0.3, 0.6, 1].some((f) => inHole(to.x + (to.x - at.x) * k * f, to.y + (to.y - at.y) * k * f));
    const grudge = belief.get(q.id) ?? 0;
    let chance = ordered ? 0.3 : 0;
    if (wouldFall) {
      if (p.role === "GLUTTON") chance = 0.06 + b.nerve * 0.16;
      else if (grudge > 0.7) chance = b.nerve * 0.2;
    } else if (here && q.eating && q.ateToday >= 1 && grudge > 0.35) chance = 0.25; // Stop the thief
    if (!chance || !roll(s, chance)) continue;
    if (d <= RULES.SHOVE_REACH) {
      applyAction(s, p.id, { type: "SHOVE", targetId: q.id, x: at.x, y: at.y, tx: to.x, ty: to.y }, now);
      return true;
    }
    if (d < 190) {
      p.peeking = false;
      // Come at them from the wall side, so they go toward the hole
      walkTo(p, to.x * 1.25, to.y * 1.25, now, false);
      b.plan = "WANDER";
      b.nextAt = now + 500;
      return true;
    }
  }
  return false;
}

/* ---------- the lift ---------- */

function thinkOnLift(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  if (s.stage !== "LAST_WORDS" && roll(s, 0.22)) {
    walkApart(s, p, now, true, () => {
      const a = rand(s) * Math.PI * 2;
      const r = 0.45 + rand(s) * 0.45;
      return { x: Math.cos(a) * ROOM.LIFT_RX * r, y: Math.sin(a) * ROOM.LIFT_RY * r };
    });
  }
  if (s.stage === "SWEAR") {
    if (!p.oath) swearAsBot(s, p, now);
    b.spoke = 0;
    b.nextAt = s.phaseEndsAt;
  } else if (s.stage === "TALK") {
    talk(s, p, now);
  } else if (s.stage === "POINT") {
    point(s, p, now);
  } else lastWords(s, p, now);
}

function swearAsBot(s: GameState, p: PlayerState, now: number): void {
  if (!p.saw) return;
  const { came } = p.saw;
  let { left } = p.saw;
  const extra = Math.max(0, p.ateToday - 1);
  if ((obeys(p, "LIE") || (p.job === "BAIT" && s.day >= RULES.BAIT_FROM_DAY && roll(s, 0.25))) && left !== null) left = Math.max(0, left + (roll(s, 0.5) ? 1 : -1));
  // A glutton who ate double hides it, now and then
  else if (p.role === "GLUTTON" && extra > 0 && left !== null && roll(s, 0.3)) left += extra;
  applyAction(s, p.id, { type: "SWEAR", came, left }, now);
}

function talk(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  b.nextAt = now + 7000 + rand(s) * 11000;
  if (s.twist === "SILENCE") {
    b.nextAt = s.phaseEndsAt;
    return;
  }
  const belief = beliefs(s, p);
  const ranked = [...belief]
    .filter(([id]) => !(p.role === "GLUTTON" && byId(s, id)?.role === "GLUTTON"))
    .sort((x, y) => y[1] - x[1]);
  const top = byId(s, ranked[0]?.[0]);
  if (!top) return;
  const speak = (c: Claim) => {
    b.spoke += 1;
    claim(s, p, now, c);
  };

  // Work first: the evidence is worth more early in the talk
  if (!p.usedJob && p.job === "WEIGHER") {
    const to = whereIs(top, now);
    const at = whereIs(p, now);
    if (Math.hypot(to.x - at.x, to.y - at.y) > RULES.WEIGH_REACH - 20) {
      walkTo(p, to.x * 0.8, to.y * 0.8, now, true);
      b.nextAt = now + 1500;
      return;
    }
    applyAction(s, p.id, { type: "WEIGH", targetId: top.id }, now);
    const heavy = plateUnits(top) >= 2;
    suspect(p, top.id, heavy ? 1.5 : -2.2);
    if (roll(s, 0.8)) speak({ kind: heavy ? "WEIGHED_HEAVY" : "WEIGHED_LIGHT", targetId: top.id });
    return;
  }
  if (!p.usedJob && p.job === "CLERK") {
    applyAction(s, p.id, { type: "CHECK", targetId: top.id }, now);
    const greedy = top.ateToday > 1;
    suspect(p, top.id, greedy ? 1.3 : -0.5);
    if (roll(s, 0.8)) speak({ kind: greedy ? "COUNTED_TWO" : "COUNTED_ONE", targetId: top.id });
    return;
  }
  if (!p.usedJob && picksTonight(p.job, s.day)) {
    // The key: whom you want to watch. The fixer: any inmate will do.
    const inmates = alive(s).filter((q) => q !== p && q.role === "INMATE");
    const who = p.job === "FIXER" ? inmates[Math.floor(rand(s) * inmates.length)] : top;
    if (who) applyAction(s, p.id, { type: "CHECK", targetId: who.id }, now);
    b.nextAt = now + 1500 + rand(s) * 4000;
    return;
  }

  const accused = s.chat.some(
    (l) => l.id > b.heard && l.day === s.day && l.fromId !== p.id &&
      ((l.claim?.targetId === p.id && !["TRUST", "WEIGHED_LIGHT", "COUNTED_ONE"].includes(l.claim.kind)) ||
        (!l.claim && l.text.toUpperCase().includes(p.name)))
  );
  b.heard = s.seq;
  if (accused && roll(s, 0.75)) return answer(s, p, speak);
  const asked = b.asked;
  b.asked = false;
  if (b.spoke >= 3 && !asked) {
    b.nextAt = s.phaseEndsAt; // Said their piece; being named wakes them up
    return;
  }
  if (!asked && !roll(s, 0.45 + b.chatty * 0.4)) return;

  const reason = b.reasons[top.id];
  if (reason && (belief.get(top.id) ?? 0) > 0.3) {
    delete b.reasons[top.id];
    return speak({ kind: reason, targetId: top.id });
  }
  if (b.sawTwoBelow) {
    b.sawTwoBelow = false;
    return speak({ kind: "SAW_TWO_BELOW" });
  }
  if (p.role === "GLUTTON" && b.spoke === 0 && roll(s, 0.5)) {
    suspect(p, top.id, 0.6);
    return speak({ kind: roll(s, 0.5) ? "ATE_EXTRA" : "LIED", targetId: top.id });
  }
  if (b.spoke === 0 && roll(s, 0.4)) return speak({ kind: p.ateToday === 0 ? "I_ATE_NOTHING" : "I_ATE_ONE" });
  if (asked) return speak({ kind: "LIED", targetId: top.id });
  if (pointAtCrack(s, p, now)) return;
  if (roll(s, 0.12)) {
    b.spoke += 1;
    const aside = asideLine(s, p);
    say(s, p, now, aside.text, undefined, aside.spec);
  }
}

/** Reads one crack in the board out loud, if nobody has yet and it is not their own. */
function pointAtCrack(s: GameState, p: PlayerState, now: number): boolean {
  const board = s.reports[s.reports.length - 1].board;
  const spoken = s.chat.filter((l) => l.day === s.day && !l.claim && l.floor === 0).map((l) => l.text).join(" ");
  const i = board.findIndex((r, k) =>
    (r.clash || (r.clashAbove && k > 0)) && !r.slept.includes(p.id) && !new RegExp(`LEVELS? ${r.floor}\\b|AND ${r.floor}\\b`, "i").test(spoken));
  if (i < 0) return false;
  p.brain!.spoke += 1;
  const crack = crackLine(s, p, board[i].floor, board[i].clash ? null : board[i - 1].floor);
  say(s, p, now, crack.text, undefined, crack.spec);
  return true;
}

function answer(s: GameState, p: PlayerState, speak: (c: Claim) => void): void {
  const used = (k: ClaimKind) => s.chat.some((l) => l.day === s.day && l.fromId === p.id && l.claim?.kind === k);
  const job = p.role === "GLUTTON" ? p.cover : p.job;
  const options: Claim[] = [];
  if (job && job !== "NONE" && INMATE_JOBS.some((j) => j === job)) options.push({ kind: "I_AM", job });
  if (p.noteDone) options.push({ kind: "I_HAD_A_NOTE" });
  // Who lied because a note said so owns up to it, mostly. A glutton likes the sound of that
  const excuse = p.noteDone && p.note === "LIE" ? 0.8 : p.role === "GLUTTON" && s.day >= RULES.NOTES_FROM_DAY && lied(p) ? 0.25 : 0;
  if (excuse && !used("I_HAD_A_NOTE") && roll(s, excuse)) return speak({ kind: "I_HAD_A_NOTE" });
  const weighed = s.chat.some((l) => l.day === s.day && l.claim?.kind === "WEIGHED_HEAVY" && l.claim.targetId === p.id);
  if (weighed && !used("I_HAD_A_STONE") && (p.role === "INMATE" ? p.ateToday < 2 : roll(s, 0.4))) return speak({ kind: "I_HAD_A_STONE" });
  options.push({ kind: p.ateToday === 0 ? "I_ATE_NOTHING" : "I_ATE_ONE" }, { kind: "NOT_ME" });
  const fresh = options.filter((o) => !used(o.kind));
  if (fresh.length) speak(fresh[Math.floor(rand(s) * fresh.length)]);
}

function tally(s: GameState): Map<string, number> {
  const t = new Map<string, number>();
  for (const q of alive(s)) if (q.point && q.point !== "NOBODY") t.set(q.point, (t.get(q.point) ?? 0) + 1);
  return t;
}

/** How sure a bot wants to be before it points. A second innocent loses the match. */
function threshold(s: GameState, heavy: boolean, id: string): number {
  // The first night they hold back, unless somebody has put their hands on this one and said so
  const proof = s.chat.some((l) => l.day === s.day && l.claim?.targetId === id && (l.claim.kind === "WEIGHED_HEAVY" || l.claim.kind === "COUNTED_TWO"));
  return (heavy ? 0.38 : 0.72) + (s.day === 1 ? (proof ? 0.06 : 0.24) : 0) + (s.snapped > 0 ? 0.12 : 0);
}

function point(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  const left = s.phaseEndsAt - now;
  b.nextAt = now + 2200 + rand(s) * 3600;
  if (now - s.stageStartedAt < 2500 && roll(s, 0.6)) return;
  const report = s.reports[s.reports.length - 1];
  const heavy = report.load !== "HOLDS";
  const belief = beliefs(s, p);
  const votes = tally(s);
  const leader = [...votes].filter(([id]) => id !== p.id).sort((x, y) => y[1] - x[1])[0]?.[0];
  let choice = "NOBODY";
  if (p.role === "GLUTTON") {
    const innocent = [...votes].filter(([id]) => id !== p.id && byId(s, id)?.role === "INMATE").sort((x, y) => y[1] - x[1])[0]?.[0];
    const doomed = leader && byId(s, leader)?.role === "GLUTTON" && (votes.get(leader) ?? 0) >= fingersNeeded(alive(s).length);
    if (doomed && roll(s, 0.4)) choice = leader;
    else if (innocent) choice = innocent;
    else if (heavy && roll(s, 0.5)) {
      choice = [...belief].filter(([id]) => byId(s, id)?.role === "INMATE").sort((x, y) => y[1] - x[1])[0]?.[0] ?? "NOBODY";
    }
  } else {
    const [top, sure] = [...belief].sort((x, y) => y[1] - x[1])[0] ?? ["", 0];
    if (sure >= threshold(s, heavy, top)) choice = top;
    // Join the crowd only if you half believe it yourself
    if (leader && (belief.get(leader) ?? 0) >= threshold(s, heavy, leader) * 0.75) choice = leader;
  }
  if (choice !== p.point && (choice === "NOBODY" || byId(s, choice)?.alive)) {
    applyAction(s, p.id, { type: "POINT", target: choice }, now);
  }
  if (left < 8000) b.nextAt = Math.min(b.nextAt, now + 1500 + rand(s) * 2000);
}

function lastWords(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  b.nextAt = now + 2500 + rand(s) * 3000;
  if (p.id === s.doomed) {
    if (now - s.stageStartedAt < 1200) return;
    answer(s, p, (c) => claim(s, p, now, c));
    if (roll(s, 0.4) && now - s.stageStartedAt > 5000) applyAction(s, p.id, { type: "READY", on: true }, now);
    return;
  }
  const report = s.reports[s.reports.length - 1];
  const sure = beliefs(s, p).get(s.doomed ?? "") ?? 0;
  // Somebody who begs is harder to push than somebody who says nothing
  const begged = s.chat.some((l) => l.fromId === s.doomed && l.at >= s.stageStartedAt);
  const nerve = threshold(s, report.load !== "HOLDS", s.doomed ?? "") * (begged ? 1.05 : 0.8);
  if (p.role === "INMATE" && p.point === s.doomed && sure < nerve && roll(s, 0.5)) {
    applyAction(s, p.id, { type: "POINT", target: null }, now);
  }
}
