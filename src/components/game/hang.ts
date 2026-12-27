import { RULES } from "@/game/rules";
import { drawActor, type Actor, type ActorPaint } from "./body";
import { clamp01, getPerspectiveScale, lerp, ramp, worldToScreen, type RoomProjection } from "./cellPhysics";
import { glowAt, type Ctx } from "./paint";
import { RIM_RX, RIM_RY } from "./room";
import { hexRing } from "./tableArt";

/** Holding on over the last edge: where the fingers are, how the body swings under them, and how it ends. */

/** A stretch of the concrete lip. */
export interface Grip {
  x: number;
  y: number;
  /** Along the lip, left to right on the picture. */
  dx: number;
  dy: number;
  /** Away from the hole. */
  nx: number;
  ny: number;
  /** The lip on the viewer's side hides everything below the chin. */
  near: boolean;
}

export interface Hold {
  grip: Grip;
  from: { x: number; y: number };
  /** On the picture's own clock, like everything here. */
  at: number;
  /** Fingers gone, but the fall was not the end of it (day one). */
  lostAt: number;
  /** When they started to come back over; -1 while they still hang. */
  outAt: number;
  helped: boolean;
}

export const FLY_MS = 300;
const SLIP_MS = 340;
export const HAUL_MS = 760;
const CRAWL_MS = 1050;
/** Part of the way out at which the hips are over the lip. */
const OVER = 0.52;

const VERT = [0, 1, 2, 3, 4, 5].map((i) => ({ x: Math.cos((i * Math.PI) / 3) * (RIM_RX - 2), y: Math.sin((i * Math.PI) / 3) * (RIM_RY - 2) }));

export function gripAt(x: number, y: number): Grip {
  const a = ((Math.atan2(y / RIM_RY, x / RIM_RX) / Math.PI) * 3 + 6) % 6;
  const i = Math.floor(a) % 6;
  const t = Math.max(0.32, Math.min(0.68, a - i));
  const v = VERT[i];
  const w = VERT[(i + 1) % 6];
  const len = Math.hypot(w.x - v.x, w.y - v.y);
  const s = w.x >= v.x ? 1 : -1;
  const dx = ((w.x - v.x) / len) * s;
  const dy = ((w.y - v.y) / len) * s;
  const gx = lerp(v.x, w.x, t);
  const gy = lerp(v.y, w.y, t);
  const out = -dy * gx + dx * gy >= 0 ? 1 : -1;
  return { x: gx, y: gy, dx, dy, nx: -dy * out, ny: dx * out, near: gy > 0 };
}

export function newHold(from: { x: number; y: number }, spot: { x: number; y: number }, at: number): Hold {
  return { grip: gripAt(spot.x, spot.y), from, at, lostAt: -1, outAt: -1, helped: false };
}

/** Height at which the shoulders hang `reach` (body units) under the lip. */
function under(a: Actor, reach: number): number {
  const p = getPerspectiveScale(a.y);
  return (-(46.5 + reach) * p * a.look.heightScale) / (0.9 + 0.1 * p);
}

function hands(a: Actor, g: Grip, out: number, z: number): void {
  const w = g.near ? 17 : 13;
  const x = g.x + g.nx * out;
  const y = g.y + g.ny * out;
  a.aim = { x: x - g.dx * w, y: y - g.dy * w, z };
  a.aim2 = { x: x + g.dx * w, y: y + g.dy * w, z };
}

function faceLip(a: Actor, g: Grip): void {
  a.facing = g.near ? "DOWN" : Math.abs(g.nx) > 0.5 ? (g.nx < 0 ? "LEFT" : "RIGHT") : "UP";
}

/** Places and poses `a`. False once both feet are on the floor again. `left` = ms until they come out alone. */
export function poseHold(a: Actor, h: Hold, clock: number, left: number): boolean {
  const g = h.grip;
  const home = { x: a.x, y: a.y };
  const inX = g.x - g.nx * 7;
  const inY = g.y - g.ny * 7;
  a.tilt = 0;
  a.down = 0;
  a.walking = false;
  if (h.outAt >= 0) {
    const k = (clock - h.outAt) / (h.helped ? HAUL_MS : CRAWL_MS);
    if (k >= 1) return false;
    a.act = "CLIMB";
    a.k = k;
    if (k < OVER) {
      const up = ramp(k, 0, OVER);
      a.x = inX;
      a.y = inY;
      a.z = lerp(under(a, g.near ? 14 : 27), under(a, -27), up);
      a.pit = g;
      faceLip(a, g);
      hands(a, g, h.helped ? 12 * up : 0, h.helped ? 26 * up : 0);
    } else {
      const go = ramp(k, OVER, 0.94);
      a.x = lerp(g.x + g.nx * 5, home.x, go);
      a.y = lerp(g.y + g.ny * 5, home.y, go);
      faceLip(a, g);
    }
    return true;
  }
  const t = clock - h.at;
  if (t < FLY_MS && h.lostAt < 0) {
    // Out over the nothing, and an arm that finds the edge
    const s = t / FLY_MS;
    a.act = "FALL";
    a.x = lerp(h.from.x, inX, s);
    a.y = lerp(h.from.y, inY, s);
    a.z = Math.sin(Math.min(1, s * 1.3) * Math.PI) * 24 + s * s * under(a, 30);
    a.facing = g.nx < 0 ? "LEFT" : "RIGHT";
    if (s > 0.55) a.pit = g;
    return true;
  }
  a.pit = g;
  a.x = inX;
  a.y = inY;
  faceLip(a, g);
  if (h.lostAt >= 0) {
    const gone = clock - h.lostAt;
    if (gone < SLIP_MS) {
      a.act = "HANG";
      a.k = 1 + gone / SLIP_MS;
      a.z = under(a, (g.near ? 20 : 30) + (gone / SLIP_MS) * 14);
      hands(a, g, 0, 0);
    } else if (gone < 1000) {
      a.act = "FALL";
      const f = (gone - SLIP_MS) / 1000;
      a.z = under(a, 44) - 620 * f * f - 60 * f;
      a.alpha = 1 - ramp(gone, 560, 900);
    } else {
      // A long way back up
      const up = ramp(-left, -950, -60);
      a.act = "HANG";
      a.k = 0.5;
      a.z = under(a, lerp(120, g.near ? 14 : 27, up));
      a.alpha = ramp(up, 0, 0.35);
      hands(a, g, 0, lerp(-110, 0, up));
    }
    return true;
  }
  const u = clamp01(1 - left / RULES.HANG_MS);
  a.act = "HANG";
  a.k = Math.min(0.999, u);
  a.z = under(a, g.near ? 1 + 15 * u : 19 + 9 * u);
  const sway = Math.sin(clock * 0.0027) * (2 + 3 * u);
  a.x += g.dx * sway;
  a.y += g.dy * sway;
  hands(a, g, 0, 0);
  return true;
}

/** Which side of the hanging body a helper kneels on, and where. */
export function besides(g: Grip, x: number, y: number): { x: number; y: number } {
  const s = (x - g.x) * g.dx + (y - g.y) * g.dy >= 0 ? 1 : -1;
  const o = g.near ? 20 : 22;
  return { x: g.x + g.nx * o + g.dx * s * 30, y: g.y + g.ny * o + g.dy * s * 30 };
}

/** Everything under the concrete stays under it; only the fingers lie on top. */
export function drawHanging(ctx: Ctx, proj: RoomProjection, a: Actor, how: ActorPaint, sink?: () => void): void {
  const g = a.pit;
  if (!g) return;
  const lip = worldToScreen(g.x, g.y, proj);
  const s = lip.scale;
  ctx.save();
  ctx.beginPath();
  hexRing(RIM_RX - 1, RIM_RY - 1, proj).forEach((p, i) => {
    const y = i === 4 || i === 5 ? p.y - 110 * s : p.y;
    if (i) ctx.lineTo(p.x, y);
    else ctx.moveTo(p.x, y);
  });
  ctx.closePath();
  if (a.act !== "FALL")
    for (const to of [a.aim, a.aim2]) {
      if (!to || to.z < (g.near ? -2 : -20)) continue;
      const p = worldToScreen(to.x, to.y, proj, to.z);
      ctx.moveTo(p.x + 9 * s, p.y + 2 * s);
      ctx.ellipse(p.x, p.y + 2 * s, 9 * s, 10 * s, 0, 0, Math.PI * 2);
    }
  ctx.clip();
  sink?.();
  drawActor(ctx, proj, a, { ...how, ring: null, airborne: true });
  if (!g.near) {
    // The shaft already has the boots
    const feet = worldToScreen(a.x, a.y, proj, a.z);
    glowAt(ctx, feet.x, feet.y + 12 * s, 40 * s, "DARK", 0.72);
  }
  ctx.restore();
}

/** Nothing left to hold: one hand, then the other, then the dark. `t` ms since the shove. */
export function drawLetGo(ctx: Ctx, proj: RoomProjection, a: Actor, t: number, how: ActorPaint): void {
  const g = a.pit;
  if (!g) return;
  if (t < SLIP_MS) {
    const k = t / SLIP_MS;
    drawHanging(ctx, proj, { ...a, act: "HANG", k: 1 + k, z: a.z - 13 * k }, how);
    return;
  }
  const f = (t - SLIP_MS) / 1000;
  const c = worldToScreen(0, 0, proj);
  const shrink = 1 / (1 + 5.4 * f * f);
  const go = ramp(f, 0, 0.5);
  drawHanging(
    ctx, proj,
    { ...a, act: "FALL", x: lerp(a.x, a.x * 0.5, go), y: lerp(a.y, a.y * 0.5, go), z: a.z - 13 - 46 * f, spin: f * 2.2 * (a.x < 0 ? -1 : 1), alpha: 1 - ramp(f, 0.55, 0.9) },
    how,
    () => {
      ctx.translate(c.x, c.y);
      ctx.scale(shrink, shrink);
      ctx.translate(-c.x, -c.y);
    }
  );
}
