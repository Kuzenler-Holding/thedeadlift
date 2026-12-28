import { drawTin, type Tin } from "./tin";
import { ROOM } from "@/game/rules";
import { drawActor, type Actor } from "./body";
import { clamp01, ramp, reducedMotion, rolled, worldToScreen, type RoomProjection } from "./cellPhysics";
import { HOT, drawDish, drawPlateMine, drawPlateSecret } from "./food";
import { drawDrip } from "./furniture";
import { drawHanging, drawLetGo } from "./hang";
import { glowAt, quad, seg, trace, type Ctx } from "./paint";
import { drawMotes } from "./particles";
import { drawCables, drawIrons, hanging } from "./rigging";
import {
  BELOW_SCALE, BELOW_SHIFT, RIM_RX, RIM_RY, SLAB_DROP, SLOT, drawBeam, drawPit, drawRoom, drawSlabDeck,
  lightPast, roomFor, slabScale, strokeRim, type RoomSpec,
} from "./room";
import { SLAB_TOP, drawCandles, hexRing } from "./tableArt";
import type { Table } from "./table";

/** One cell with everything in it, and the cell under it when somebody leans over the edge. */

export interface Stain {
  floor: number;
  x: number;
  y: number;
  seed: number;
}

export interface CellFrame {
  proj: RoomProjection;
  dpr: number;
  room: RoomSpec;
  floor: number;
  /** Behind everybody else first. */
  actors: Actor[];
  table: Table | null;
  /** Height of the slab over this floor, or null when it is elsewhere. */
  slabZ: number | null;
  /** Where the slab is by sound: the light tells. */
  far: "UP" | "DOWN" | "NONE";
  /** 0..1: how near it still sounds. */
  farAmount: number;
  lock: string;
  rim: string;
  ring: string;
  /** 0 = standing back, 1 = head over the edge. */
  lean: number;
  below: BelowFrame | null;
  stains: Stain[];
  /** Something to kick. */
  tin?: Tin | null;
  /** Ropes that are gone for good. */
  snapped: number;
  /** Lamp power; 0 in a blackout. */
  power: number;
  time: number;
}

export interface BelowFrame {
  room: RoomSpec;
  floor: number;
  actors: Actor[];
  table: Table | null;
  slabZ: number | null;
  /** Heads leaning over the hole throw a shadow into the light down there. */
  leaning: { x: number; y: number }[];
}

/** With a rope gone it comes and goes crooked. Only the locks of a level pull it straight. */
export function slabProjection(proj: RoomProjection, z: number, lean: number, snapped = 0, time = 0): RoomProjection {
  const { s, dy } = slabScale(z, lean);
  const m = worldToScreen(0, 0, proj);
  const loose = snapped ? ramp(Math.abs(z), 0, 64) : 0;
  const tilt = loose ? loose * (hanging(snapped, 2) + (reducedMotion() ? 0 : Math.sin(time * 0.0019) * 0.022)) : 0;
  return { cx: m.x, cy: m.y + dy * proj.baseScale, baseScale: proj.baseScale * s, camX: 0, camY: 0, tilt };
}

/** Between two levels nothing holds it straight. */
export function ridingProjection(proj: RoomProjection, snapped: number, time: number): RoomProjection {
  return { ...slabProjection(proj, 0, 0), tilt: slabProjection(proj, 100, 0, snapped, time).tilt };
}

export function belowProjection(proj: RoomProjection, lean: number): RoomProjection {
  const m = worldToScreen(0, 0, proj);
  return { cx: m.x, cy: m.y + BELOW_SHIFT * lean * proj.baseScale, baseScale: proj.baseScale * BELOW_SCALE * (0.8 + 0.2 * lean), camX: 0, camY: 0 };
}

const RIM_LIGHT = "rgba(206,210,190,0.36)";
const SHADOW_LIGHT = "rgba(214,226,206,0.8)";
/** Candlelight on whoever has their mouth full. */
const EATING_LIGHT = "rgba(255,190,96,0.95)";

function steam(ctx: Ctx, x: number, y: number, r: number, time: number, n: number): void {
  if (reducedMotion()) return;
  ctx.lineCap = "round";
  for (let i = 0; i < 2; i++) {
    const life = (time * 0.00042 + n * 0.37 + i * 0.5) % 1;
    const rise = r * (0.3 + life * 1.5);
    const sway = Math.sin(time * 0.0021 + n + i * 2) * r * 0.22;
    const px = x + (i - 0.5) * r * 0.5;
    ctx.strokeStyle = `rgba(244,238,220,${0.2 * Math.sin(life * Math.PI)})`;
    ctx.lineWidth = r * (0.1 + life * 0.16);
    ctx.beginPath();
    ctx.moveTo(px, y - rise * 0.45);
    ctx.quadraticCurveTo(px + sway, y - rise * 0.8, px - sway * 0.6, y - rise * 1.25);
    ctx.stroke();
  }
}

/** The slab with its plates, candles and whoever rides it. `p` is already its own projection. */
export function drawSlab(ctx: Ctx, p: RoomProjection, table: Table, riders: Actor[], lock: string, dpr: number, time: number, power = 1): void {
  const seen = 1 - table.veil;
  const full = (table.full() / Math.max(1, table.served.length)) * seen;
  const m = worldToScreen(0, 0, p, 10);
  glowAt(ctx, m.x, m.y, 300 * p.baseScale, "WARM", (0.1 + 0.26 * full) * power, 0.72);
  rolled(ctx, p, (flat) => drawSlabDeck(ctx, flat, dpr, lock));
  drawIrons(ctx, p);
  rolled(ctx, p, (flat) => {
    const r = table.layout.r;
    for (const s of table.served) {
      const q = worldToScreen(s.x, s.y, flat, SLAB_TOP);
      if (seen > 0) drawDish(ctx, q.x, q.y, r * q.scale, s.dish, s.state, dpr);
      if (seen < 1) {
        // Too high up to tell bones from bread
        ctx.globalAlpha = 1 - seen;
        ctx.fillStyle = "#15140f";
        ctx.strokeStyle = "rgba(150,138,108,0.4)";
        ctx.lineWidth = 1.6 * p.baseScale;
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, r * q.scale * 0.96, r * q.scale * 0.76, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    drawCandles(ctx, flat, time, 0.3 + 0.7 * seen);
    glowAt(ctx, m.x, m.y - 12 * p.baseScale, 210 * p.baseScale, "WARM", (0.04 + 0.13 * full) * power, 0.66);
    for (const s of table.served) {
      const q = worldToScreen(s.x, s.y, flat, SLAB_TOP);
      if (s.state === "FULL" && HOT[s.dish % HOT.length]) steam(ctx, q.x, q.y, r * q.scale, time, s.id);
      if (table.mine.has(s.id)) drawPlateMine(ctx, q.x, q.y, r * q.scale, s.state !== "FULL", time);
      if (s.secret) drawPlateSecret(ctx, q.x, q.y, r * q.scale, s.secret, time, s.id);
    }
  });
  for (const a of riders) drawActor(ctx, p, { ...a, z: SLAB_TOP }, { time, rim: RIM_LIGHT });
}

function drawStain(ctx: Ctx, proj: RoomProjection, s: Stain): void {
  const p = worldToScreen(s.x, s.y, proj);
  const k = p.scale;
  for (let i = 0; i < 7; i++) {
    const a = s.seed + i * 2.4;
    const d = i ? 8 + ((i * 13 + s.seed) % 15) : 0;
    const r = i ? 3 + ((i * 7) % 5) : 15;
    ctx.fillStyle = i % 2 ? "rgba(132,128,64,0.62)" : "rgba(98,98,48,0.66)";
    ctx.beginPath();
    ctx.ellipse(p.x + Math.cos(a) * d * 1.5 * k, p.y + Math.sin(a) * d * 0.8 * k, r * k, r * 0.55 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(196,190,122,0.4)";
  ctx.beginPath();
  ctx.ellipse(p.x - 4 * k, p.y - 2 * k, 6 * k, 2.4 * k, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBelow(ctx: Ctx, f: CellFrame, b: BelowFrame): void {
  const p = belowProjection(f.proj, f.lean);
  drawRoom(ctx, p, roomFor(b.room));
  const c = worldToScreen(0, 0, p);
  const lit = b.slabZ === null ? 1 : lightPast(b.slabZ);
  glowAt(ctx, c.x, c.y, 330 * p.baseScale, "COLD", 0.24 * lit, 0.76);
  drawPit(ctx, p, 0, 0);
  for (const h of b.leaning) {
    const s = worldToScreen(h.x * 0.95, h.y * 0.95, p);
    glowAt(ctx, s.x, s.y, 52 * s.scale, "DARK", 0.72 * f.lean, 0.62);
  }
  const one = (a: Actor) =>
    drawActor(ctx, p, a, { time: f.time, rim: !a.shadow ? RIM_LIGHT : a.act === "EAT" ? EATING_LIGHT : SHADOW_LIGHT });
  const slab = b.slabZ !== null && b.table && b.table.served.length ? b.table : null;
  const riders = slab ? b.actors.filter((a) => a.riding) : [];
  for (const a of b.actors) if (a.y < 0 && !a.pit && !riders.includes(a)) one(a);
  for (const a of b.actors) if (a.pit) drawHanging(ctx, p, a, { time: f.time, rim: a.shadow ? SHADOW_LIGHT : RIM_LIGHT });
  if (slab) drawSlab(ctx, slabProjection(p, b.slabZ ?? 0, 0, f.snapped, f.time), slab, riders, f.lock, f.dpr, f.time);
  for (const a of b.actors) if (a.y >= 0 && !a.pit && !riders.includes(a)) one(a);
  drawBeam(ctx, p, 0.7 * lit, f.time);
  drawMotes(ctx, p, f.time, lit);
  if (f.lean < 1) {
    ctx.fillStyle = `rgba(3,4,3,${(1 - f.lean) * 0.9})`;
    const r = 420 * p.baseScale;
    ctx.fillRect(c.x - r, c.y - r, r * 2, r * 2);
  }
}

export function drawCell(ctx: Ctx, f: CellFrame): void {
  const { proj, time, lean } = f;
  const k = proj.baseScale;
  drawRoom(ctx, proj, roomFor(f.room));
  if (f.power < 1) {
    ctx.fillStyle = `rgba(4,5,4,${0.55 * (1 - f.power)})`;
    ctx.fillRect(0, 0, 9999, 9999);
  }
  for (const s of f.stains) if (s.floor === f.floor) drawStain(ctx, proj, s);
  if (!reducedMotion()) drawDrip(ctx, proj, time, f.floor);
  if (f.tin?.state === "FLOOR") drawTin(ctx, proj, f.tin, time);

  const z = f.slabZ;
  const table = f.table && f.table.served.length ? f.table : null;
  const riders = z !== null && table ? f.actors.filter((a) => a.riding) : [];
  const rest = riders.length ? f.actors.filter((a) => !a.riding) : f.actors;

  const deep = f.far === "DOWN" ? f.farAmount * (1 - lean) : z !== null && z < 0 ? 1 - lean : 0;
  drawPit(ctx, proj, lean, deep, f.below ? () => drawBelow(ctx, f, f.below!) : undefined);
  if (f.tin?.state === "FALL") drawTin(ctx, proj, f.tin, time);
  const mouth = hexRing(RIM_RX, RIM_RY, proj);
  if (z !== null && z < 0 && table) {
    ctx.save();
    trace(ctx, mouth);
    ctx.clip();
    drawSlab(ctx, slabProjection(proj, z, lean, f.snapped, time), table, riders, f.lock, f.dpr, time);
    const gone = ramp(-z, 50, SLAB_DROP * 0.9) * (1 - lean);
    if (gone > 0) {
      ctx.fillStyle = `rgba(4,5,4,${gone * 0.94})`;
      ctx.fill();
    }
    ctx.restore();
  }

  // The slab hangs on its ropes wherever it goes: they come with it and leave with it
  const hum = z !== null && Math.abs(z) > 1 ? 1 : 0;
  const slack = 1 - lean * 0.72;
  const hung = z !== null && table ? slabProjection(proj, z, lean, f.snapped, time) : null;
  const up = z !== null && z >= 0 ? hung : null;

  const paint = (a: Actor) => {
    if (a.pit) return;
    // Bodies between you and the hole turn to glass while you look down it
    const glass = lean > 0.05 && a.y > 0 && a.y < RIM_RY + 70 && Math.abs(a.x) < RIM_RX ? 1 - 0.6 * lean : 1;
    drawActor(ctx, proj, glass < 1 ? { ...a, alpha: a.alpha * glass } : a, {
      time, ring: a.isSelf ? f.ring : null, rim: RIM_LIGHT, airborne: a.z > 40 || a.act === "FALL",
    });
  };
  for (const a of rest) if (a.y < 0) paint(a);
  if (z !== null && z > 0) quad(ctx, hexRing(RIM_RX * 1.04, RIM_RY * 1.04, proj), `rgba(3,4,3,${0.7 * (1 - clamp01(z / SLAB_DROP))})`);
  strokeRim(ctx, proj, f.rim, 2.6 * k);
  for (const a of rest) if (a.pit) drawHanging(ctx, proj, a, { time, rim: RIM_LIGHT });
  if (hung && z !== null && z < 0) {
    // Through the slots after the slab. The floor in front hides the rest, and the dark takes them before it stops
    const [r0, r1, r2, r3] = mouth;
    const lip = worldToScreen(0, SLOT.front, proj).y;
    const edge = 6 * k;
    ctx.save();
    trace(ctx, [
      { x: r3.x - 9999, y: -9999 }, { x: r3.x - 9999, y: lip }, { x: r3.x + edge, y: lip }, r2, r1, { x: r0.x - edge, y: lip },
      { x: r0.x + 9999, y: lip }, { x: r0.x + 9999, y: -9999 },
    ]);
    ctx.clip();
    drawCables(ctx, hung, hum, time, slack * (1 - ramp(-z, 45, 165)), f.snapped);
    drawIrons(ctx, hung);
    ctx.restore();
  }
  if (up && table) {
    drawCables(ctx, up, hum, time, slack, f.snapped);
    drawSlab(ctx, up, table, riders, f.lock, f.dpr, time);
  }
  if (lean > 0.02) {
    // Everything but the hole drops back
    ctx.beginPath();
    ctx.rect(0, 0, 9999, 9999);
    mouth.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = `rgba(4,5,4,${0.42 * lean})`;
    ctx.fill("evenodd");
  }
  for (const a of rest) if (a.y >= 0) paint(a);

  // A slab hanging overhead eats most of the light, and lets it through in pieces
  const shade = f.far === "UP" ? 1 - 0.5 * f.farAmount * (0.72 + 0.28 * Math.sin(time * 0.0031) * Math.sin(time * 0.0083)) : 1;
  const beam = f.power * shade * (z === null ? 1 : lightPast(z)) * (1 - 0.5 * lean);
  drawBeam(ctx, proj, beam, time);
  drawMotes(ctx, proj, time, beam * (1 - lean));
}

/** Falling into the cell below, or riding down to it: the mouth of the hole opens around you. `t` 0..1. */
export function drawDive(ctx: Ctx, w: number, h: number, proj: RoomProjection, t: number): void {
  if (t >= 1) return;
  const c = worldToScreen(0, 0, proj);
  const grow = 0.42 + 2.9 * t * t;
  const ring = (n: number) => {
    const s = grow * 1.42 ** n;
    return hexRing(RIM_RX, RIM_RY, { cx: c.x, cy: c.y, baseScale: proj.baseScale * s, camX: 0, camY: 0 });
  };
  const inner = ring(0);
  ctx.beginPath();
  ctx.rect(-10, -10, w + 20, h + 20);
  inner.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
  ctx.closePath();
  ctx.fillStyle = "#070807";
  ctx.fill("evenodd");
  // Slabs of concrete rushing past on every side
  for (let n = 0; n < 6; n++) {
    const a = ring(n);
    const b = ring(n + 1);
    const lit = 0.95 * 0.72 ** n;
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const v = (26 + 44 * Math.max(0, -Math.sin(((i + 0.5) / 6) * Math.PI * 2))) * lit;
      quad(ctx, [a[i], a[j], b[j], b[i]], `rgb(${v},${v + 3},${v - 3})`, "#050605", 3 * proj.baseScale * grow);
    }
    quad(ctx, a, undefined, `rgba(206,202,170,${(n ? 0.2 : 0.6) * lit})`, 2 * proj.baseScale * grow);
  }
}

/** Standing on the slab between two levels, walls sliding up on all sides. */
export function drawRide(ctx: Ctx, w: number, h: number, proj: RoomProjection, table: Table, riders: Actor[], dpr: number, time: number, snapped: number): void {
  ctx.fillStyle = "#050605";
  ctx.fillRect(0, 0, w, h);
  const c = worldToScreen(0, 0, proj);
  const run = reducedMotion() ? 0 : (time * 0.00062) % 1;
  const at = (s: number) => hexRing(RIM_RX * s, RIM_RY * s, { cx: c.x, cy: c.y, baseScale: proj.baseScale, camX: 0, camY: 0 });
  const steps = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => 1.06 * 1.34 ** (i + run - 1));
  for (let n = 0; n < steps.length - 1; n++) {
    const a = at(Math.max(1.06, steps[n]));
    const b = at(Math.max(1.06, steps[n + 1]));
    const light = clamp01(1.25 - n * 0.2);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const v = (0.55 + 0.45 * Math.max(0, -Math.sin(((i + 0.5) / 6) * Math.PI * 2))) * light;
      quad(ctx, [a[i], a[j], b[j], b[i]], `rgb(${Math.round(66 * v)},${Math.round(66 * v)},${Math.round(56 * v)})`);
      seg(ctx, b[i], b[j], `rgba(8,10,8,${0.9 * light})`, 5 * proj.baseScale);
      seg(ctx, a[i], b[i], `rgba(10,12,9,${0.8 * light})`, 3 * proj.baseScale);
    }
    quad(ctx, at(Math.max(1.06, steps[n] * 1.02)), undefined, `rgba(190,184,156,${0.24 * light})`, 1.6 * proj.baseScale);
  }
  glowAt(ctx, c.x, c.y, 420 * proj.baseScale, "WARM", 0.34, 0.8);
  const p = ridingProjection(proj, snapped, time);
  drawCables(ctx, p, 1, time, 1, snapped);
  drawSlab(ctx, p, table, riders, "#5c5d54", dpr, time);
}

/** Somebody going into the hole: arms, legs, and then only the dark. `t` ms since the lip. */
export function drawFaller(ctx: Ctx, proj: RoomProjection, a: Actor, t: number, time: number): void {
  if (a.pit) return drawLetGo(ctx, proj, a, t, { time, rim: RIM_LIGHT });
  const c = worldToScreen(0, 0, proj);
  const slide = ramp(t, 0, 260);
  const fall = Math.max(0, t - 160) / 1000;
  const s = 1 / (1 + 2.6 * fall * fall * 1.9);
  const body: Actor = {
    ...a, act: "FALL", facing: "DOWN", x: a.x * (1 - slide * 0.5), y: a.y * (1 - slide * 0.62), z: Math.sin(Math.min(1, t / 320) * Math.PI) * 26,
    spin: fall * 5.4 * (a.x < 0 ? -1 : 1),
  };
  ctx.save();
  if (t > 220) {
    trace(ctx, hexRing(ROOM.HOLE_RX + 3, ROOM.HOLE_RY + 3, proj).map((p, i) => (i === 4 || i === 5 ? { x: p.x, y: p.y - 60 * proj.baseScale } : p)));
    ctx.clip();
  }
  ctx.translate(c.x, c.y);
  ctx.scale(s, s);
  ctx.translate(-c.x, -c.y);
  ctx.globalAlpha = 1 - ramp(t, 900, 1250);
  drawActor(ctx, proj, body, { time, airborne: true });
  ctx.restore();
}
