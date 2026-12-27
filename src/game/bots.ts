import {
  alive, applyAction, byId, claim, rand, slabAt, slabFloor, stopOrder, verdict, walkTo, whereIs, winchDone,
} from "./engine";
import { ROOM, RULES, atEdge, atWinch, inHole } from "./rules";
import type { BotBrain, ChatLine, ClaimKind, GameState, NightReport, PlayerState } from "./types";

export function newBrain(s: GameState): BotBrain {
  return {
    nextAt: 0, greed: rand(s), nerve: rand(s), suspicion: {}, reasons: {}, spoke: 0,
    plan: "NONE", jamToday: false, targetPlates: 1,
  };
}

const roll = (s: GameState, p: number) => rand(s) < p;

function suspect(b: PlayerState, id: string, amount: number, reason?: ClaimKind | null): void {
  if (!b.brain || id === b.id) return;
  b.brain.suspicion[id] = Math.max(0, Math.min(120, (b.brain.suspicion[id] ?? 0) + amount));
  if (reason) b.brain.reasons[id] = reason;
}

export function prepareBotDay(s: GameState, p: PlayerState): void {
  const b = p.brain;
  if (!b) return;
  b.plan = "NONE";
  b.reasons = {};
  for (const id of Object.keys(b.suspicion)) b.suspicion[id] *= 0.55;
  const tonight = RULES.LIFE_NIGHT;
  const survive = Math.ceil((tonight + 1 - p.life) / RULES.LIFE_PER_PLATE);
  if (p.role === "GLUTTON") {
    b.targetPlates = Math.max(survive, roll(s, 0.12) ? 3 : roll(s, 0.2 + b.greed * 0.35) ? 2 : 1);
    b.jamToday = roll(s, 0.3);
  } else {
    const hungry = p.life <= tonight + 12;
    b.targetPlates = hungry && roll(s, 0.25 + b.greed * 0.6) ? 2 : p.life >= 85 && roll(s, 0.4) ? 0 : 1;
    b.targetPlates = Math.max(b.targetPlates, survive > 0 ? 1 : 0);
    b.jamToday = false;
  }
}

/** `p` did something in plain sight of bot `w`. */
export function botWitness(w: PlayerState, p: PlayerState, reason: ClaimKind | null, weight: number): void {
  // Gluttons know their own, and keep their mouths shut
  if (w.role === "GLUTTON" && p.role === "GLUTTON") return;
  suspect(w, p.id, weight, reason);
}

export function botReadLedger(s: GameState, w: PlayerState, report: NightReport): void {
  for (const row of report.ledger) {
    const others = row.residents.filter((id) => id !== w.id && byId(s, id)?.alive);
    if (!others.length) continue;
    const mine = row.residents.includes(w.id);
    const extra = row.platesTaken - row.residents.length - (mine ? Math.max(0, w.ateToday - 1) : 0);
    for (const id of others) {
      if (w.role === "GLUTTON" && byId(s, id)?.role === "GLUTTON") continue;
      if (extra > 0) suspect(w, id, (extra * 30) / others.length, mine || others.length === 1 ? "ATE_EXTRA" : null);
      if (row.winch === "JAMMED") {
        suspect(w, id, (mine ? 80 : 50) / others.length, mine || others.length === 1 ? "JAMMED" : null);
      }
    }
  }
  if (report.heaviestId) suspect(w, report.heaviestId, 45, "ATE_EXTRA");
  if (w.role === "GLUTTON") {
    for (const id of Object.keys(w.brain?.suspicion ?? {})) {
      if (byId(s, id)?.role === "GLUTTON") w.brain!.suspicion[id] = 0;
    }
  }
}

const ACCUSING = /\b(ate|eat|fat|heavy|jam|broke|lie|liar|lying|glutton|throw|him|her|them|yedi|attı|at|itti|yalan|obur)\b/i;

export function botHear(s: GameState, b: PlayerState, from: PlayerState, text: string, c?: ChatLine["claim"]): void {
  if (!b.brain) return;
  const believed = Math.max(0.1, 1 - (b.brain.suspicion[from.id] ?? 0) / 90);
  let kind = c?.kind;
  let target = byId(s, c?.targetId);
  if (!c) {
    const upper = text.toUpperCase();
    target = alive(s).find((p) => p !== from && upper.includes(p.name));
    if (!target || !ACCUSING.test(text)) return;
    kind = "ATE_EXTRA";
  }
  if (!target || !target.alive) return;
  if (kind === "TRUST") return suspect(b, target.id, -10 * believed);
  if (target === b) return suspect(b, from.id, 14);
  if (b.role === "GLUTTON" && target.role === "GLUTTON") return suspect(b, from.id, 10);
  suspect(b, target.id, 15 * believed);
}

export function botThink(s: GameState, p: PlayerState, now: number): void {
  if (s.phase === "LIFT") return thinkOnLift(s, p, now);
  if (s.phase === "FEED") return thinkInCell(s, p, now);
}

function thinkInCell(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  b.nextAt = now + 450 + rand(s) * 700;
  if (p.stunUntil > now || p.eating || p.riding) return;

  const at = whereIs(p, now);
  const here = slabAt(s, p.floor);
  const mates = alive(s).filter((q) => q !== p && q.floor === p.floor && !q.riding);

  if (tryShove(s, p, mates, here, now)) return;

  if (here) {
    p.peeking = false;
    if (p.ateToday < b.targetPlates && s.plates.some((x) => x.state === "FULL")) {
      if (inHole(at.x, at.y, ROOM.SLAB_REACH)) {
        // Sneakier gluttons wait until nobody is close before the second plate
        const watched = mates.length > 0 && p.ateToday >= 1;
        if (watched && roll(s, p.role === "GLUTTON" ? 0.25 : 0.5)) return;
        const full = s.plates.filter((x) => x.state === "FULL");
        applyAction(s, p.id, { type: "EAT", plateId: full[Math.floor(rand(s) * full.length)].id }, now);
        b.nextAt = now + RULES.EAT_MS + 200 + rand(s) * 700;
      } else if (b.plan !== "SLAB") {
        p.cranking = null;
        b.plan = "SLAB";
        const side = at.x < 0 ? -1 : 1;
        walkTo(p, side * (90 + rand(s) * 70), rand(s) < 0.5 ? 100 : -95, now, false);
      }
      return;
    }
  } else if (b.plan === "SLAB") b.plan = "NONE";

  const w = s.winches[p.floor - 1];
  if (p.cranking) {
    if (p.cranking === "JAM" && w.jam >= RULES.JAM_WORK_MS) p.cranking = "RAISE";
    if (rand(s) < 0.05) p.cranking = null;
    return;
  }
  if (!winchDone(w) && b.plan !== "PEEK") {
    if (atWinch(at.x, at.y)) {
      const jam = b.jamToday && w.jam < RULES.JAM_WORK_MS && s.residents[p.floor - 1].length > 1;
      applyAction(s, p.id, { type: "CRANK", jam }, now);
      return;
    }
    if (b.plan !== "WINCH" || p.path.length === 0 || now > p.path[p.path.length - 1].t) {
      b.plan = "WINCH";
      walkTo(p, ROOM.WINCH.x + 8 - rand(s) * 30, ROOM.WINCH.y - 34 + rand(s) * 68, now, false);
    }
    return;
  }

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
      walkTo(p, at.x < 0 ? -150 : 150, 60, now, false);
    }
    return;
  }
  b.plan = "WANDER";
  if (roll(s, 0.35)) wander(s, p, now);
}

function wander(s: GameState, p: PlayerState, now: number): void {
  const side = rand(s) < 0.5 ? -1 : 1;
  walkTo(p, side * (185 + rand(s) * 90), -120 + rand(s) * 310, now, false);
}

function tryShove(s: GameState, p: PlayerState, mates: PlayerState[], here: boolean, now: number): boolean {
  const b = p.brain!;
  if (p.shoveReadyAt > now || !mates.length) return false;
  const at = whereIs(p, now);
  for (const q of mates) {
    if (p.role === "GLUTTON" && q.role === "GLUTTON") continue;
    const to = whereIs(q, now);
    const d = Math.hypot(to.x - at.x, to.y - at.y);
    const k = RULES.SHOVE_KNOCKBACK / Math.max(1, d);
    const wouldFall = !here && [0.3, 0.6, 1].some((f) => inHole(to.x + (to.x - at.x) * k * f, to.y + (to.y - at.y) * k * f));
    const grudge = b.suspicion[q.id] ?? 0;
    let chance = 0;
    if (wouldFall) {
      if (p.role === "GLUTTON") chance = 0.05 + b.nerve * 0.12;
      else if (grudge > 60) chance = b.nerve * 0.2;
    } else if (here && q.eating && q.ateToday >= 1 && grudge > 20) chance = 0.25; // Stop the thief
    if (!chance || !roll(s, chance)) continue;
    if (d <= RULES.SHOVE_REACH) {
      applyAction(s, p.id, { type: "SHOVE", targetId: q.id, x: at.x, y: at.y, tx: to.x, ty: to.y }, now);
      return true;
    }
    if (d < 190) {
      p.cranking = null;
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

function thinkOnLift(s: GameState, p: PlayerState, now: number): void {
  const b = p.brain!;
  const left = s.phaseEndsAt - now;
  b.nextAt = now + 2200 + rand(s) * 4200;
  const report = s.reports[s.reports.length - 1];
  const heavy = report.loadKg > report.limitKg;
  const others = alive(s).filter((q) => q !== p);
  const ranked = others
    .filter((q) => !(p.role === "GLUTTON" && q.role === "GLUTTON"))
    .map((q) => ({ q, v: (b.suspicion[q.id] ?? 0) + fingersOn(s, q.id) * (p.role === "GLUTTON" ? 25 : 5) }))
    .sort((x, y) => y.v - x.v);
  const top = ranked[0];
  if (!top) return;

  if (roll(s, 0.3)) {
    const a = rand(s) * Math.PI * 2;
    walkTo(p, Math.cos(a) * 190, Math.sin(a) * 115, now, true);
  }

  // Talk before pointing, and answer when accused
  const accused = s.chat.some((l) => l.day === s.day && l.claim?.targetId === p.id && l.claim.kind !== "TRUST" && now - l.at < 9000);
  if (b.spoke < 3 && left > 5000) {
    const reason = b.reasons[top.q.id];
    if (accused && roll(s, 0.6)) {
      b.spoke += 1;
      const ate: ClaimKind = p.ateToday === 0 ? "I_ATE_NOTHING" : "I_ATE_ONE";
      const fresh = (winchWasMine(s, p, report) ? [ate, "I_CRANKED" as const] : [ate]).filter(
        (k) => !s.chat.some((l) => l.day === s.day && l.fromId === p.id && l.claim?.kind === k)
      );
      if (fresh.length) claim(s, p, now, fresh[Math.floor(rand(s) * fresh.length)]);
    } else if (reason && (b.suspicion[top.q.id] ?? 0) >= 25 && roll(s, 0.8)) {
      b.spoke += 1;
      delete b.reasons[top.q.id];
      claim(s, p, now, reason, top.q.id);
    } else if (p.role === "GLUTTON" && heavy && b.spoke === 0 && roll(s, 0.75)) {
      b.spoke += 1;
      claim(s, p, now, "ATE_EXTRA", top.q.id);
      suspect(p, top.q.id, 20);
    } else if (b.spoke === 0 && roll(s, 0.3)) {
      b.spoke += 1;
      claim(s, p, now, p.ateToday === 0 ? "I_ATE_NOTHING" : "I_ATE_ONE");
    }
  }

  if (now - s.phaseStartedAt < 9000) return;
  let choice: string | null = p.point;
  if (p.role === "GLUTTON") {
    // A stalled lift is a good night; a dead inmate is a fine one too
    choice = heavy ? (top.v > 25 || fingersOn(s, top.q.id) > 0 ? top.q.id : "NOBODY") : "NOBODY";
  } else if (heavy) {
    const leader = verdict(s);
    if (top.v >= 18) choice = top.q.id;
    else if (left < 16000) choice = leader && leader !== p.id ? leader : top.q.id;
  } else {
    choice = top.v >= 75 ? top.q.id : "NOBODY";
  }
  if (choice && choice !== p.point) {
    applyAction(s, p.id, { type: "POINT", target: choice }, now);
  }
  if (left < 9000) b.nextAt = Math.min(b.nextAt, now + 1500 + rand(s) * 2500);
}

function winchWasMine(s: GameState, p: PlayerState, report: NightReport): boolean {
  return report.ledger.some((r) => r.residents.includes(p.id) && r.winch !== "IDLE");
}

function fingersOn(s: GameState, id: string): number {
  return alive(s).filter((q) => q.point === id).length;
}
