import { RULES, clampWalk, inHole } from "@/game/rules";
import type { Doing, PathPoint } from "@/game/types";
import type { PlayerFacing } from "@/types/game";
import { newRig, type Act, type Actor, type Rig } from "./body";
import { clamp01, facingToward, lerp, ramp } from "./cellPhysics";
import { besides, newHold, poseHold, type Grip, type Hold } from "./hang";
import { ROPES } from "./rigging";
import { SLAB_TOP } from "./tableArt";
import type { Table } from "./table";

/** What a body carries from frame to frame, and how it decides what to do with itself. */

export interface Play {
  act: Act;
  at: number;
  ms: number;
  aim: { x: number; y: number; z: number } | null;
  aim2?: { x: number; y: number; z: number };
  /** Kneeling at this stretch of the edge. */
  grip?: Grip;
}

export interface Body {
  x: number;
  y: number;
  facing: PlayerFacing;
  walk: number;
  walking: boolean;
  floor: number;
  rig: Rig;
  /** Step out of somebody else's body. */
  sx: number;
  sy: number;
  /** Step toward the plate, the edge or the bed. */
  px: number;
  py: number;
  stillSince: number;
  stunFrom: number;
  stunUntil: number;
  tiredUntil: number;
  eatFrom: number;
  play: Play | null;
  /** Dropped in through the ceiling at this moment. */
  landAt: number;
  /** Holding on over the last edge, or climbing back from there. */
  hold: Hold | null;
  /** Its name is written under the feet right now. */
  low: boolean;
  seed: number;
}

export function newBody(id: string, x: number, y: number, floor: number): Body {
  let seed = 7;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) % 9973;
  return {
    x, y, facing: facingToward(x, y, 0, 0), walk: seed % 6, walking: false, floor, rig: newRig(),
    sx: 0, sy: 0, px: 0, py: 0, stillSince: 0, stunFrom: 0, stunUntil: 0, tiredUntil: 0, eatFrom: 0,
    play: null, landAt: -1e9, low: false, hold: null, seed,
  };
}

/** Where a brain is along its walk right now. */
export function alongPath(p: { x: number; y: number; path: PathPoint[] }, now: number): { x: number; y: number; moving: boolean } {
  const path = p.path;
  if (!path.length) return { x: p.x, y: p.y, moving: false };
  if (now <= path[0].t) return { x: path[0].x, y: path[0].y, moving: false };
  for (let i = 1; i < path.length; i++) {
    const b = path[i];
    if (now >= b.t) continue;
    const a = path[i - 1];
    const t = (now - a.t) / Math.max(1, b.t - a.t);
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), moving: true };
  }
  const end = path[path.length - 1];
  return { x: end.x, y: end.y, moving: false };
}

/** On the slab you stand among the plates, not around the hole. */
export function clampRide(x: number, y: number): { x: number; y: number } {
  const d = Math.hypot(x / 84, y / 60);
  return d > 1 ? { x: x / d, y: y / d } : { x, y };
}

export function chase(b: Body, x: number, y: number, moving: boolean, rate: number, dt: number, clock: number): void {
  const dx = x - b.x;
  const dy = y - b.y;
  const d = Math.hypot(dx, dy);
  b.walking = rate > 10 && (moving || d > 3);
  if (d > 260) {
    b.x = x;
    b.y = y;
  } else if (d > 0.01) {
    const k = 1 - Math.exp(-rate * dt);
    b.x += dx * k;
    b.y += dy * k;
  }
  if (b.walking && d > 1.2) b.facing = facingToward(0, 0, dx, dy);
  if (b.walking) b.stillSince = clock;
  b.walk += dt * (b.walking ? 9.2 : 1.6);
}

export interface CellMood {
  now: number;
  clock: number;
  dt: number;
  table: Table | null;
  /** The slab stands in this cell. */
  slabHere: boolean;
  doing: Doing;
  eatEndsAt: number;
  talking: boolean;
  /** Nobody idles about while the food is on its way or a hand is on the stick. */
  mayRest: boolean;
}

/** Keeps track of who hangs over the edge, whether or not we saw them go. */
export function trackHold(b: Body, doing: Doing, spot: { x: number; y: number }, now: number, clock: number): void {
  const h = b.hold;
  if (doing === "HANG") {
    if (!h || h.outAt >= 0) b.hold = newHold(b, spot, clock - 1000);
  } else if (h && h.outAt < 0 && !(h.lostAt >= 0 && now < b.stunUntil)) h.outAt = clock;
}

/** Turns what somebody is doing into a pose, a place for the hands, and a step in that direction. */
export function poseInCell(a: Actor, b: Body, m: CellMood): void {
  let px = 0;
  let py = 0;
  a.tired = clamp01((b.tiredUntil - m.now) / RULES.SHOVE_COOLDOWN_MS) * 0.9;
  const p = b.play;
  const since = m.clock - b.landAt;
  const stunned = m.now < b.stunUntil;
  const plate = m.doing === "EAT" ? (m.table?.plateOf(a.id) ?? null) : null;

  if (b.hold) {
    if (poseHold(a, b.hold, m.clock, b.stunUntil - m.now)) {
      b.px = b.py = b.sx = b.sy = 0;
      return;
    }
    b.hold = null;
  }
  let quick = 11;
  if (since < 460) {
    a.act = "FALL";
    a.z = 430 * (1 - (since / 460) ** 1.7);
  } else if (stunned) {
    const t = m.now - b.stunFrom;
    const left = b.stunUntil - m.now;
    const landed = since < 5000;
    a.down = (landed ? 1 : ramp(t, 360, 560)) * ramp(left, 0, 380);
    a.act = t < 420 && !landed ? "TEETER" : "IDLE";
    a.tilt = landed ? 0 : Math.sin(Math.min(1, t / 420) * Math.PI) * 0.3 * (a.x < 0 ? -1 : 1);
  } else if (p && m.clock - p.at < p.ms) {
    a.act = p.act;
    a.k = (m.clock - p.at) / p.ms;
    a.aim = p.aim;
    a.aim2 = p.aim2 ?? null;
    if (p.aim) a.facing = facingToward(a.x, a.y, p.aim.x, p.aim.y);
    if (p.grip) {
      const to = besides(p.grip, a.x, a.y);
      const go = 1 - ramp(a.k, 0.72, 1);
      px = (to.x - a.x) * go;
      py = (to.y - a.y) * go;
      a.facing = p.grip.near ? (to.x < p.grip.x ? "RIGHT" : "LEFT") : "DOWN";
      quick = 26;
    } else if (p.act === "PLANT" && p.aim) {
      const d = Math.hypot(p.aim.x - a.x, p.aim.y - a.y) || 1;
      const go = Math.max(0, d - 30) * ramp(a.k, 0, 0.3) * (1 - ramp(a.k, 0.6, 0.95));
      px = ((p.aim.x - a.x) / d) * go;
      py = ((p.aim.y - a.y) / d) * go;
      quick = 26;
    } else if (p.act === "SHOVE" && p.aim) {
      const d = Math.hypot(p.aim.x - a.x, p.aim.y - a.y) || 1;
      const go = Math.sin(Math.min(1, a.k * 1.6) * Math.PI) * 13;
      px = ((p.aim.x - a.x) / d) * go;
      py = ((p.aim.y - a.y) / d) * go;
    }
  } else if (plate || m.doing === "EAT") {
    a.act = "EAT";
    a.k = clamp01(m.eatEndsAt ? 1 - (m.eatEndsAt - m.now) / RULES.EAT_MS : (m.now - b.eatFrom) / RULES.EAT_MS);
    const to = plate ?? { x: a.x * 0.55, y: a.y * 0.55, dish: 0 };
    a.dish = to.dish;
    a.aim = { x: to.x, y: to.y, z: SLAB_TOP + 5 };
    if (!a.walking) {
      a.facing = Math.abs(to.x - a.x) > Math.abs(to.y - a.y) * 0.8 ? (to.x > a.x ? "RIGHT" : "LEFT") : to.y > a.y ? "DOWN" : "UP";
      // Up against the slab, as far as the arm needs
      const d = Math.hypot(to.x - a.x, to.y - a.y) || 1;
      let go = Math.max(0, d - 34);
      while (go > 0 && inHole(a.x + ((to.x - a.x) / d) * go, a.y + ((to.y - a.y) / d) * go, a.y > 0 ? 2 : 5)) go -= 3;
      px = ((to.x - a.x) / d) * Math.max(0, go);
      py = ((to.y - a.y) / d) * Math.max(0, go);
    }
  } else if (a.riding) {
    a.act = "RIDE";
    let best = ROPES[0];
    for (const c of ROPES) if (Math.hypot(c.x - a.x, c.y - a.y) < Math.hypot(best.x - a.x, best.y - a.y)) best = c;
    a.facing = best.x > a.x ? "RIGHT" : "LEFT";
    if (!a.walking) {
      // Over to the rope, as far as the arm needs
      const go = Math.max(0, 1 - 34 / (Math.hypot(best.x - a.x, best.y - a.y) || 1));
      px = (best.x - a.x) * go;
      py = (best.y - a.y) * go;
    }
    // At the height of the head, wherever on the table that head is
    a.aim = { x: best.x, y: best.y, z: Math.max(46, Math.min(78, SLAB_TOP + 66 - (a.y + b.py) * 0.86)) };
  } else if (a.walking) {
    a.act = "IDLE";
  } else if (m.doing === "PEEK") {
    a.act = "PEEK";
    a.facing = Math.abs(a.x) * 0.7 > Math.abs(a.y) ? (a.x > 0 ? "LEFT" : "RIGHT") : a.y > 0 ? "UP" : "DOWN";
    const lip = clampWalk(a.x * 0.6, a.y * 0.6, false);
    px = (lip.x - a.x) * 0.8;
    py = (lip.y - a.y) * 0.8;
  } else if (m.talking) {
    a.act = "TALK";
  } else if (m.mayRest && !a.isSelf ? m.clock - b.stillSince > 1300 : m.mayRest && m.clock - b.stillSince > 3200) {
    // Nothing to do but wait: a bed if there is one, else a wall
    if (Math.abs(a.x) > 122 && Math.abs(a.x) < 266 && a.y < -92) {
      a.act = "SIT";
      a.facing = "DOWN";
      py = -157 - a.y;
      a.z = 16;
    } else if (Math.abs(a.x) > 258) {
      a.act = "LEAN";
      a.facing = a.x > 0 ? "LEFT" : "RIGHT";
      px = Math.sign(a.x) * 293 - a.x;
    } else if (Math.floor(m.clock / 6200 + b.seed) % 3 === 0) a.act = "WAIT";
  }
  const k = 1 - Math.exp(-(a.act === "SHOVE" ? 40 : quick) * m.dt);
  b.px += (px - b.px) * k;
  b.py += (py - b.py) * k;
  a.x += b.px;
  a.y += b.py;
}

/** Idle people look at whoever is next to them, now and then at the hole. */
export function socialise(list: Actor[], bodies: (a: Actor) => Body | undefined, clock: number): void {
  for (const a of list) {
    const b = bodies(a);
    if (!b || a.isSelf || a.walking || a.riding || a.pit || (a.act !== "IDLE" && a.act !== "TALK" && a.act !== "WAIT")) continue;
    if (clock - b.stillSince < 500) continue;
    let near: Actor | null = null;
    let best = 150;
    for (const o of list) {
      const d = o === a ? 1e9 : Math.hypot(o.x - a.x, o.y - a.y);
      if (d < best) {
        best = d;
        near = o;
      }
    }
    const mood = Math.floor(clock / 3400 + b.seed) % 4;
    if (near && mood !== 0) a.facing = facingToward(a.x, a.y, near.x, near.y);
    else a.facing = facingToward(a.x, a.y, 0, 0);
  }
}

/** Two bodies never share one pair of boots. You are never the one who gives way. */
export function unstack(list: Actor[], bodies: (a: Actor) => Body | undefined, dt: number, onLift: boolean): void {
  const n = list.length;
  const ox = new Float32Array(n);
  const oy = new Float32Array(n);
  const loose = (a: Actor) => !a.isSelf && !a.riding && a.act !== "SIT" && a.act !== "HANG" && a.act !== "CLIMB" && a.act !== "HAUL" && a.act !== "FALL";
  for (let pass = 0; pass < 3; pass++)
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = list[i];
        const b = list[j];
        const fa = loose(a);
        const fb = loose(b);
        if (!fa && !fb) continue;
        let dx = b.x + ox[j] - a.x - ox[i];
        const dy = (b.y + oy[j] - a.y - oy[i]) * 1.35;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) dx = a.id < b.id ? 1 : -1;
        const d = Math.hypot(dx, dy) || 1;
        const want = 38;
        if (d >= want) continue;
        const push = (want - d) / (fa && fb ? 2 : 1);
        if (fa) {
          ox[i] -= (dx / d) * push;
          oy[i] -= ((dy / d) * push) / 1.35;
        }
        if (fb) {
          ox[j] += (dx / d) * push;
          oy[j] += ((dy / d) * push) / 1.35;
        }
      }
  const k = 1 - Math.exp(-9 * dt);
  for (let i = 0; i < n; i++) {
    const a = list[i];
    const b = bodies(a);
    if (!b) continue;
    b.sx += (ox[i] - b.sx) * k;
    b.sy += (oy[i] - b.sy) * k;
    if (Math.abs(b.sx) + Math.abs(b.sy) < 0.2) continue;
    const to = a.act === "EAT" || a.z ? { x: a.x + b.sx, y: a.y + b.sy } : clampWalk(a.x + b.sx, a.y + b.sy, onLift);
    a.x = to.x;
    a.y = to.y;
  }
}

/** What the MEDIC sees at a glance. */
export function starve(a: Actor, condition: "STARVING" | "THIN" | "FULL" | null): void {
  if (condition === "STARVING") {
    a.stoop = 1;
    a.girth = 0.72;
  } else if (condition === "THIN") {
    a.stoop = 0.35;
    a.girth = 0.88;
  } else if (condition === "FULL") a.girth = 1.34;
}
