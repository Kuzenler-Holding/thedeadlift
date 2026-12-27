import { ROOM } from "@/game/rules";
import {
  clamp01, ramp, reducedMotion, seeded, worldToScreen, type RoomProjection, type ScreenPoint,
} from "./cellPhysics";
import { furnish } from "./furniture";
import { glowAt, makeCanvas, quad, seg, stencil, trace, weather, type Ctx, type Pt } from "./paint";

/**
 * The cell. Concrete, scars and furniture are painted once per level into one picture and moved
 * around as a whole; only the hole, the slab and the light are drawn every frame.
 */

const TAU = Math.PI * 2;
const HW = 310;
const HH = 230;
const WALL = 300;
export const RIM_RX = ROOM.HOLE_RX + 4;
export const RIM_RY = ROOM.HOLE_RY + 4;
/** How far the slab hangs above (or below) a cell before it lands. */
export const SLAB_DROP = 330;
/** The cell below, seen through the hole, is this much smaller. */
export const BELOW_SCALE = 0.47;
/** The cell below hangs a little low in the opening, so whoever stands at its back wall keeps a head. */
export const BELOW_SHIFT = 21;

const COS = [0, 1, 2, 3, 4, 5].map((i) => Math.cos((i / 6) * TAU));
const SIN = [0, 1, 2, 3, 4, 5].map((i) => Math.sin((i / 6) * TAU));

export function hexRing(rx: number, ry: number, proj: RoomProjection, z = 0): ScreenPoint[] {
  return COS.map((c, i) => worldToScreen(c * rx, SIN[i] * ry, proj, z));
}

/* ------------------------------------------------------------------ */
/*                           PAINTED ONCE                             */
/* ------------------------------------------------------------------ */

export interface Room {
  el: HTMLCanvasElement;
  /** Room centre inside the picture, CSS pixels. */
  ox: number;
  oy: number;
  w: number;
  h: number;
  base: number;
}

export interface RoomSpec {
  /** CSS pixels the picture has to cover around the room centre. */
  left: number;
  right: number;
  up: number;
  down: number;
  base: number;
  dpr: number;
  floor: number;
  day: number;
  /** The cell below: nothing but its pool of light. */
  below: boolean;
}

const rooms = new Map<string, Room>();

export function roomFor(spec: RoomSpec): Room {
  const key = [
    spec.floor, spec.day, spec.below ? 1 : 0, Math.round(spec.base * 50), Math.ceil(spec.left / 40),
    Math.ceil(spec.right / 40), Math.ceil(spec.up / 40), Math.ceil(spec.down / 40), spec.dpr,
  ].join();
  const hit = rooms.get(key);
  if (hit) return hit;
  // Your cell, the one below, and the one you just left
  if (rooms.size > 3) rooms.delete(rooms.keys().next().value!);
  const room = paintRoom(spec);
  rooms.set(key, room);
  return room;
}

export function drawRoom(ctx: Ctx, proj: RoomProjection, room: Room): void {
  const z = proj.baseScale / room.base;
  const x = proj.cx - proj.camX * proj.baseScale - room.ox * z;
  const y = proj.cy - proj.camY * proj.baseScale - room.oy * z;
  ctx.drawImage(room.el, x, y, room.w * z, room.h * z);
}

function paintRoom(spec: RoomSpec): Room {
  const { base, floor, day, below } = spec;
  const w = Math.ceil((spec.left + spec.right) / 40 + 1) * 40;
  const h = Math.ceil((spec.up + spec.down) / 40 + 1) * 40;
  const { el, c } = makeCanvas(w * spec.dpr, h * spec.dpr);
  c.scale(spec.dpr, spec.dpr);
  c.lineCap = "round";
  c.lineJoin = "round";
  const proj: RoomProjection = { cx: spec.left + 20, cy: spec.up + 20, baseScale: base, camX: 0, camY: 0 };
  const P = (x: number, y: number, z = 0) => worldToScreen(x, y, proj, z);
  const rnd = seeded(floor * 131 + day * 17 + 5);
  // The bones of the building stay the same all match; only the dirt moves
  const fixed = seeded(floor * 977 + 3);
  const k = base;

  c.fillStyle = "#070807";
  c.fillRect(0, 0, w, h);

  /* floor */
  const front = HH + 320;
  /** The floor runs on under any panel at the bottom of a phone. */
  const end = HH + 760;
  const floorPts = [P(-HW, -HH), P(HW, -HH), P(HW, front), P(HW, end), P(-HW, end), P(-HW, front)];
  quad(c, floorPts, "#59605a");
  c.save();
  trace(c, floorPts);
  c.clip();
  // Cast slabs, no two poured on the same day
  const xs = [-HW, -150, 12, 168, HW];
  const ys = [-HH, -96, 46, 176, 320, 480, front, 700, 850, end];
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < ys.length - 1; j++) {
      const v = fixed();
      quad(
        c, [P(xs[i], ys[j]), P(xs[i + 1], ys[j]), P(xs[i + 1], ys[j + 1]), P(xs[i], ys[j + 1])],
        v > 0.5 ? `rgba(196,202,184,${(v - 0.5) * 0.17})` : `rgba(10,16,12,${(0.5 - v) * 0.34})`
      );
    }
  for (const x of xs.slice(1, -1)) {
    seg(c, P(x, -HH), P(x, front), "rgba(12,15,12,0.62)", 2.2 * k);
    seg(c, P(x, front), P(x, end), "rgba(12,15,12,0.62)", 2.2 * k);
    seg(c, P(x + 2.4, -HH), P(x + 2.4, front), "rgba(200,206,190,0.12)", 1.1 * k);
  }
  for (const y of ys.slice(1, -1)) {
    seg(c, P(-HW, y), P(HW, y), "rgba(12,15,12,0.62)", 2 * k);
    seg(c, P(-HW, y + 2.6), P(HW, y + 2.6), "rgba(200,206,190,0.12)", 1.1 * k);
  }
  // Cracks
  for (let i = 0; i < 4 + (floor % 3); i++) {
    let x = (fixed() - 0.5) * 540;
    let y = (fixed() - 0.4) * 400;
    let a = fixed() * TAU;
    for (let n = 0; n < 7; n++) {
      const nx = x + Math.cos(a) * (12 + fixed() * 22);
      const ny = y + Math.sin(a) * (10 + fixed() * 18);
      seg(c, P(x, y), P(nx, ny), "rgba(8,11,8,0.55)", (1.9 - n * 0.2) * k);
      x = nx;
      y = ny;
      a += (fixed() - 0.5) * 1.5;
    }
  }
  // Spills that get worse with the days
  for (let i = 0; i < 6 + day * 2; i++) {
    const p = P((rnd() - 0.5) * 560, (rnd() - 0.42) * 420);
    const r = (10 + rnd() * 34) * k;
    c.fillStyle = rnd() > 0.45 ? `rgba(20,22,15,${0.1 + rnd() * 0.16})` : `rgba(68,36,18,${0.08 + rnd() * 0.15})`;
    c.beginPath();
    c.ellipse(p.x, p.y, r, r * 0.6, rnd() * 0.6, 0, TAU);
    c.ellipse(p.x + r * 0.8, p.y + r * 0.2, r * 0.45, r * 0.26, 0, 0, TAU);
    c.fill();
  }
  // Boots have polished a track around the hole
  c.strokeStyle = "rgba(206,210,194,0.055)";
  for (const [rx, lw] of [[1.42, 46], [1.36, 26]] as const) {
    c.lineWidth = lw * k;
    quad(c, hexRing(RIM_RX * rx, RIM_RY * rx, proj), undefined, "rgba(206,210,194,0.055)", lw * k);
  }
  /* the level, stencilled on the floor where everybody walks over it */
  if (floor > 0) {
    const p = P(floor % 2 ? -212 : 206, 184);
    stencil(c, String(floor), p.x, p.y, 118 * k, 0.8, fixed, "#c9c4ae", below ? 0.7 : 0.34);
  }
  c.restore();

  /* walls */
  const bL = P(-HW, -HH);
  const bR = P(HW, -HH);
  const tL = P(-HW, -HH, WALL);
  const tR = P(HW, -HH, WALL);
  const fL = P(-HW, front);
  const fR = P(HW, front);
  const gl = P(-HW, front, WALL * 2.6);
  const gr = P(HW, front, WALL * 2.6);
  const back = c.createLinearGradient(0, tL.y, 0, bL.y);
  back.addColorStop(0, "#1c211d");
  back.addColorStop(0.5, "#3b453f");
  back.addColorStop(1, "#55605a");
  quad(c, [tL, tR, bR, bL], back);
  const side = (a: Pt, b: Pt, d: Pt, e: Pt, warm: boolean) => {
    const g = c.createLinearGradient(b.x, 0, a.x, 0);
    g.addColorStop(0, warm ? "#4e564f" : "#4a544d");
    g.addColorStop(0.5, "#2c332e");
    g.addColorStop(1, "#111411");
    quad(c, [a, b, d, e], g);
  };
  side({ x: fL.x, y: gl.y }, { x: tL.x, y: gl.y }, bL, fL, false);
  side({ x: fR.x, y: gr.y }, { x: tR.x, y: gr.y }, bR, fR, true);
  c.save();
  trace(c, [{ x: fL.x, y: gl.y }, { x: fR.x, y: gr.y }, fR, bR, bL, fL]);
  c.clip();
  // Shuttering boards and the holes their ties left
  for (let z = 22; z < 900; z += 27) {
    const a = 0.1 + fixed() * 0.18;
    if (z < WALL) seg(c, P(-HW, -HH, z), P(HW, -HH, z), `rgba(9,12,9,${a})`, 1.3 * k);
    seg(c, P(-HW, -HH, z), P(-HW, front, z), `rgba(9,12,9,${a})`, 1.3 * k);
    seg(c, P(HW, -HH, z), P(HW, front, z), `rgba(9,12,9,${a})`, 1.3 * k);
  }
  for (const x of [-156, 0, 156]) seg(c, P(x, -HH), P(x, -HH, WALL), "rgba(9,12,9,0.5)", 2 * k);
  for (const y of [-110, 40, 190]) {
    seg(c, P(-HW, y), P(-HW, y, 900), "rgba(9,12,9,0.5)", 2 * k);
    seg(c, P(HW, y), P(HW, y, 900), "rgba(9,12,9,0.5)", 2 * k);
  }
  const tie = (p: ScreenPoint, sx: number) => {
    const r = 3.1 * k;
    c.fillStyle = "rgba(6,8,6,0.8)";
    c.beginPath();
    c.ellipse(p.x, p.y, r * sx, r, 0, 0, TAU);
    c.fill();
    c.strokeStyle = "rgba(200,208,190,0.2)";
    c.lineWidth = k;
    c.beginPath();
    c.ellipse(p.x, p.y, r * sx, r, 0, 0.3, Math.PI - 0.3);
    c.stroke();
  };
  for (const z of [44, 118, 192]) {
    for (let x = -260; x <= 260; x += 104) tie(P(x, -HH, z), 1);
    for (let y = -150; y <= 260; y += 82) {
      tie(P(-HW, y, z), 0.5);
      tie(P(HW, y, z), 0.5);
    }
  }
  // Water finds its way down
  const drip = (p0: ScreenPoint, len: number, wide: number, rust: boolean) => {
    const g = c.createLinearGradient(0, p0.y, 0, p0.y + len);
    const col = rust ? "104,54,24" : "8,14,11";
    g.addColorStop(0, `rgba(${col},${rust ? 0.5 : 0.55})`);
    g.addColorStop(0.7, `rgba(${col},0.24)`);
    g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g;
    c.fillRect(p0.x - wide / 2, p0.y, wide, len);
    if (!rust) {
      c.fillStyle = "rgba(198,212,196,0.1)";
      c.fillRect(p0.x + wide / 2 - k, p0.y, 1.2 * k, len * 0.8);
    }
  };
  for (let i = 0; i < 10; i++) {
    const z = 100 + fixed() * 190;
    drip(P((fixed() - 0.5) * 600, -HH, z), (40 + fixed() * 130) * k, (3 + fixed() * 16) * k, fixed() > 0.72);
  }
  for (let i = 0; i < 8; i++) {
    const s = i % 2 ? 1 : -1;
    drip(P(s * HW, -200 + fixed() * 420, 90 + fixed() * 170), (40 + fixed() * 110) * k, (3 + fixed() * 10) * k, fixed() > 0.6);
  }
  c.restore();

  furnish(c, proj, floor, day, fixed, rnd);
  weather(c, w, h, k * 1.1, rnd, 26);

  /* where walls meet the floor the light never gets */
  for (const [lw, a] of [[26, 0.16], [13, 0.26], [5, 0.5]] as const) {
    c.strokeStyle = `rgba(4,6,4,${a})`;
    c.lineWidth = lw * k;
    c.beginPath();
    c.moveTo(fL.x, fL.y);
    c.lineTo(bL.x, bL.y);
    c.lineTo(bR.x, bR.y);
    c.lineTo(fR.x, fR.y);
    c.stroke();
  }

  /* one hard light: what falls through the hole in the ceiling */
  const mid = P(0, 0);
  const R = HW * 1.32 * k;
  c.save();
  c.translate(mid.x, mid.y);
  c.scale(1, 0.84);
  const night = c.createRadialGradient(0, 0, R * (below ? 0.28 : 0.3), 0, 0, R * (below ? 0.86 : 1.34));
  night.addColorStop(0, "rgba(5,7,6,0)");
  night.addColorStop(0.42, `rgba(5,7,6,${below ? 0.74 : 0.42})`);
  night.addColorStop(1, `rgba(5,7,6,${below ? 0.985 : 0.88})`);
  c.fillStyle = night;
  c.fillRect(-w * 1.5, -h * 1.5, w * 3, h * 3);
  c.restore();
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 9; i++) {
    const g = 1.3 + i * 0.052;
    quad(c, hexRing(RIM_RX * g, RIM_RY * g, proj), below ? "rgba(150,166,146,0.05)" : "rgba(150,166,146,0.024)");
  }
  c.restore();
  // Standing water throws it back
  for (let i = 0; i < 3; i++) {
    const a = fixed() * TAU;
    const p = P(Math.cos(a) * (190 + fixed() * 50), Math.sin(a) * 150 + 30);
    const r = (18 + fixed() * 26) * k;
    const g = c.createLinearGradient(0, p.y - r * 0.4, 0, p.y + r * 0.4);
    g.addColorStop(0, "rgba(14,19,17,0.72)");
    g.addColorStop(1, "rgba(58,70,64,0.6)");
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(p.x, p.y, r, r * 0.42, 0, 0, TAU);
    c.ellipse(p.x + r * 0.7, p.y + r * 0.16, r * 0.5, r * 0.2, 0, 0, TAU);
    c.fill();
    c.strokeStyle = "rgba(208,222,206,0.3)";
    c.lineWidth = 1.2 * k;
    c.beginPath();
    c.ellipse(p.x, p.y, r * 0.92, r * 0.37, 0, Math.PI * 1.08, Math.PI * 1.7);
    c.stroke();
  }

  collar(c, proj, fixed);
  return { el, ox: proj.cx, oy: proj.cy, w, h, base };
}

/** Steel lip bolted around the hole, its warning paint kicked off by a thousand boots. */
function collar(c: Ctx, proj: RoomProjection, rnd: () => number): void {
  const k = proj.baseScale;
  const inner = hexRing(RIM_RX, RIM_RY, proj);
  const outer = hexRing(RIM_RX + 15, RIM_RY + 13, proj);
  const shade = hexRing(RIM_RX + 23, RIM_RY + 20, proj);
  quad(c, shade, "rgba(5,7,5,0.4)");
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    const lit = 0.5 + 0.5 * Math.sin(((i + 0.5) / 6) * TAU);
    const v = Math.round(48 + lit * 34);
    quad(c, [outer[i], outer[j], inner[j], inner[i]], `rgb(${v},${v + 3},${v - 7})`, "#10120f", 1.4 * k);
    // Hazard teeth, most of them worn away
    for (let t = 0; t < 7; t++) {
      if (rnd() < 0.3) continue;
      const a = (t + 0.12) / 7;
      const b = (t + 0.56) / 7;
      const at = (p: Pt, q: Pt, f: number) => ({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f });
      quad(
        c, [at(outer[i], outer[j], a), at(outer[i], outer[j], b), at(inner[i], inner[j], b + 0.04), at(inner[i], inner[j], a + 0.04)],
        `rgba(190,150,44,${0.12 + rnd() * 0.36})`
      );
    }
    seg(c, inner[i], inner[j], "rgba(226,226,204,0.34)", 1.6 * k);
    const m = { x: (outer[i].x + inner[i].x) / 2, y: (outer[i].y + inner[i].y) / 2 };
    c.fillStyle = "#171914";
    c.beginPath();
    c.arc(m.x, m.y, 4 * k, 0, TAU);
    c.fill();
    c.fillStyle = "#85806a";
    c.beginPath();
    c.arc(m.x - 0.6 * k, m.y - 0.8 * k, 2.5 * k, 0, TAU);
    c.fill();
  }
}

/* ------------------------------------------------------------------ */
/*                            EVERY FRAME                             */
/* ------------------------------------------------------------------ */

/** The hole itself: a shaft going down past your feet, or, leaning in, a tunnel to the next cell. */
export function drawPit(ctx: Ctx, proj: RoomProjection, lean: number, glow: number, inside?: () => void): void {
  const rim = hexRing(RIM_RX, RIM_RY, proj);
  const mid = worldToScreen(0, 0, proj);
  const k = proj.baseScale;
  ctx.save();
  trace(ctx, rim);
  ctx.clip();
  ctx.fillStyle = "#030403";
  ctx.fillRect(mid.x - RIM_RX * 1.2 * k, mid.y - RIM_RY * 1.2 * k, RIM_RX * 2.4 * k, RIM_RY * 2.4 * k);
  if (inside) inside();

  // Standing back you see the far wall sink away; leaning in, the tunnel closes around the view
  const deepAt = (d: number): Pt[] =>
    rim.map((p) => ({
      x: mid.x + (p.x - mid.x) * (1 - 0.2 * d * lean),
      y: mid.y + (p.y - mid.y) * (1 - 0.2 * d * lean) + 150 * d * k * (1 - lean),
    }));
  const deep = deepAt(1);
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    const far = Math.max(0, -(SIN[i] + SIN[j]) / 2);
    if (lean < 0.02 && far <= 0.01 && i < 3) continue;
    const g = ctx.createLinearGradient(
      (rim[i].x + rim[j].x) / 2, (rim[i].y + rim[j].y) / 2, (deep[i].x + deep[j].x) / 2, (deep[i].y + deep[j].y) / 2
    );
    const v = 0.35 + far * 0.75;
    g.addColorStop(0, `rgb(${Math.round(78 * v)},${Math.round(86 * v)},${Math.round(76 * v)})`);
    g.addColorStop(0.4, `rgb(${Math.round(34 * v)},${Math.round(39 * v)},${Math.round(34 * v)})`);
    g.addColorStop(1, "#050605");
    quad(ctx, [rim[i], rim[j], deep[j], deep[i]], g);
  }
  for (const [d, a] of [[0.16, 0.42], [0.4, 0.3], [0.68, 0.18]] as const) {
    quad(ctx, deepAt(d), undefined, `rgba(8,10,8,${a + 0.25})`, 2.4 * k);
    quad(ctx, deepAt(d + 0.03), undefined, `rgba(178,188,168,${a * 0.42})`, k);
  }
  for (const i of [1, 2, 4, 5]) seg(ctx, rim[i], deep[i], "rgba(118,112,88,0.5)", 2.2 * k);
  if (glow > 0.01) {
    // Food on its way down, somewhere under your feet
    const y = mid.y + 40 * k;
    const g = ctx.createRadialGradient(mid.x, y, 4, mid.x, y, 116 * k);
    g.addColorStop(0, `rgba(238,164,72,${0.42 * glow})`);
    g.addColorStop(1, "rgba(238,164,72,0)");
    ctx.fillStyle = g;
    ctx.fillRect(mid.x - 130 * k, mid.y - 100 * k, 260 * k, 200 * k);
  }
  ctx.restore();
}

export function strokeRim(ctx: Ctx, proj: RoomProjection, color: string, w: number): void {
  quad(ctx, hexRing(RIM_RX, RIM_RY, proj), undefined, color, w);
}

let beam: HTMLCanvasElement | null = null;
/** The shaft of light standing over the hole. `amount` 1 = nothing in its way. */
export function drawBeam(ctx: Ctx, proj: RoomProjection, amount: number, time: number): void {
  if (amount <= 0.01) return;
  if (!beam) {
    const m = makeCanvas(160, 200);
    // Hard edges, dying toward the floor
    for (let i = 0; i < 7; i++) {
      const g = m.c.createLinearGradient(0, 0, 0, 200);
      g.addColorStop(0, "rgba(204,220,204,0.05)");
      g.addColorStop(0.75, "rgba(204,220,204,0.022)");
      g.addColorStop(1, "rgba(204,220,204,0)");
      m.c.fillStyle = g;
      m.c.beginPath();
      m.c.moveTo(44 + i * 3, 0);
      m.c.lineTo(116 - i * 3, 0);
      m.c.lineTo(160 - i * 5, 200);
      m.c.lineTo(i * 5, 200);
      m.c.fill();
    }
    beam = m.el;
  }
  const c = worldToScreen(0, 26, proj);
  const top = Math.min(-20, c.y - 470 * proj.baseScale);
  const w = 372 * proj.baseScale;
  const flicker = reducedMotion() ? 1 : 0.95 + 0.05 * Math.sin(time * 0.0017) * Math.sin(time * 0.0071);
  ctx.save();
  ctx.globalAlpha = Math.min(1, amount * flicker);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(beam, c.x - w / 2, top, w, c.y + 66 * proj.baseScale - top);
  ctx.restore();
}

/** Corner positions of the four lifting cables. */
export const CLAMPS = [1, 2, 4, 5].map((i) => ({ x: COS[i] * (ROOM.HOLE_RX - 3), y: SIN[i] * (ROOM.HOLE_RY - 3) }));

/** Taut cables running past: the slab hangs on them, somewhere below. */
export function drawCables(ctx: Ctx, proj: RoomProjection, front: boolean, fromZ: number, hum: number, time: number, alpha: number): void {
  ctx.lineCap = "butt";
  for (const c of CLAMPS) {
    if (c.y > 0 !== front) continue;
    const a = worldToScreen(c.x, c.y, proj, fromZ);
    const b = { x: a.x, y: Math.min(-10, a.y - 520 * proj.baseScale) };
    const dx = Math.sin(time * 0.09 + c.x) * hum * 1.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(a.x + dx * 2, (a.y + b.y) / 2, b.x, b.y);
    ctx.strokeStyle = `rgba(8,9,7,${0.8 * alpha})`;
    ctx.lineWidth = 3.8 * proj.baseScale;
    ctx.stroke();
    ctx.strokeStyle = `rgba(150,146,124,${0.75 * alpha})`;
    ctx.lineWidth = 1.5 * proj.baseScale;
    ctx.stroke();
  }
}

/* ---------------- the slab ---------------- */

const DECK_Z = 22;
export const SLAB_TOP = DECK_Z + 1.5;
let slabArt: { el: HTMLCanvasElement; ox: number; oy: number; base: number; w: number; h: number } | null = null;

function paintSlab(base: number, dpr: number): NonNullable<typeof slabArt> {
  const w = 300 * base;
  const h = 240 * base;
  const { el, c } = makeCanvas(w * dpr, h * dpr);
  c.scale(dpr, dpr);
  c.lineJoin = "round";
  const proj: RoomProjection = { cx: w / 2, cy: h * 0.56, baseScale: base, camX: 0, camY: 0 };
  const k = base;
  const rnd = seeded(4242);
  const top = hexRing(ROOM.HOLE_RX, ROOM.HOLE_RY, proj, DECK_Z);
  const bot = hexRing(ROOM.HOLE_RX - 5, ROOM.HOLE_RY - 4, proj, -7);
  for (const [i, j, a, b] of [[0, 1, "#22251f", "#0f110e"], [2, 3, "#2d3029", "#12140f"], [1, 2, "#474b40", "#191b16"]] as const) {
    const g = c.createLinearGradient(0, top[i].y, 0, bot[1].y);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    quad(c, [top[i], top[j], bot[j], bot[i]], g, "#0a0b09", 1.6 * k);
    for (let t = 0.12; t < 1; t += 0.19) {
      const x = top[i].x + (top[j].x - top[i].x) * t;
      const y = top[i].y + (top[j].y - top[i].y) * t + 13 * k;
      c.fillStyle = "#0c0d0b";
      c.beginPath();
      c.arc(x, y, 2.5 * k, 0, TAU);
      c.fill();
      c.fillStyle = "rgba(200,196,170,0.4)";
      c.beginPath();
      c.arc(x - 0.5 * k, y - 0.7 * k, 1.3 * k, 0, TAU);
      c.fill();
    }
  }
  const rim = c.createLinearGradient(top[3].x, top[4].y, top[0].x, top[1].y);
  rim.addColorStop(0, "#8b8a78");
  rim.addColorStop(0.45, "#55564a");
  rim.addColorStop(1, "#2e3029");
  quad(c, top, rim, "#0a0b09", 2 * k);
  // Oiled boards, dark with everything that was ever spilled on them
  const deck = hexRing(ROOM.HOLE_RX - 7, ROOM.HOLE_RY - 6, proj, DECK_Z);
  quad(c, deck, "#3a2817", "#0f0b07", 2.4 * k);
  c.save();
  trace(c, deck);
  c.clip();
  for (let i = 0; i < 9; i++) {
    const y0 = -ROOM.HOLE_RY + i * 22;
    const a = worldToScreen(-160, y0, proj, DECK_Z);
    const b = worldToScreen(160, y0, proj, DECK_Z);
    const d = worldToScreen(160, y0 + 22, proj, DECK_Z);
    const e = worldToScreen(-160, y0 + 22, proj, DECK_Z);
    const v = rnd();
    quad(c, [a, b, d, e], `rgb(${Math.round(56 + v * 30)},${Math.round(37 + v * 20)},${Math.round(21 + v * 11)})`);
    for (let n = 0; n < 5; n++) {
      const yy = a.y + (e.y - a.y) * rnd();
      const x0 = a.x + (b.x - a.x) * rnd();
      c.beginPath();
      c.moveTo(x0, yy);
      c.quadraticCurveTo(x0 + 40 * k, yy + (rnd() - 0.5) * 5 * k, x0 + (60 + rnd() * 90) * k, yy);
      c.strokeStyle = rnd() > 0.5 ? "rgba(18,10,4,0.4)" : "rgba(170,122,70,0.18)";
      c.lineWidth = (0.8 + rnd()) * k;
      c.stroke();
    }
    seg(c, a, b, "rgba(8,5,2,0.8)", 1.8 * k);
  }
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd());
    const p = worldToScreen(Math.cos(a) * d * 108, Math.sin(a) * d * 78, proj, DECK_Z);
    const r = (4 + rnd() * 15) * k;
    c.fillStyle = i % 3 ? "rgba(20,8,3,0.32)" : "rgba(94,24,14,0.3)";
    c.beginPath();
    c.ellipse(p.x, p.y, r, r * 0.66, rnd(), 0, TAU);
    c.fill();
  }
  c.fillStyle = "rgba(224,196,142,0.55)";
  for (let i = 0; i < 46; i++) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd());
    const p = worldToScreen(Math.cos(a) * d * 112, Math.sin(a) * d * 82, proj, DECK_Z);
    c.fillRect(p.x, p.y, (1 + rnd() * 1.8) * k, (0.8 + rnd()) * k);
  }
  c.restore();
  seg(c, top[2], top[1], "rgba(232,228,204,0.4)", 1.6 * k);
  return { el, ox: proj.cx, oy: proj.cy, base, w, h };
}

/** Screen transform of the slab at height z: overhead it looms, below it shrinks into the dark. */
export function slabScale(z: number, lean: number): { s: number; dy: number } {
  if (z >= 0) return { s: 1 + (z / SLAB_DROP) * 0.16, dy: -z * 0.99 };
  const d = clamp01(-z / SLAB_DROP);
  return { s: 1 - (1 - BELOW_SCALE) * d * (0.25 + 0.75 * lean), dy: -z * 0.99 * (1 - lean) + BELOW_SHIFT * d * lean };
}

export function drawSlabDeck(ctx: Ctx, proj: RoomProjection, dpr: number, lock: string): void {
  const want = proj.baseScale;
  // Repainted only when the picture would look soft or wasteful
  if (!slabArt || slabArt.base < want * 0.72 || slabArt.base > want * 2.4) slabArt = paintSlab(want, Math.max(1.25, dpr));
  const z = want / slabArt.base;
  const m = worldToScreen(0, 0, proj);
  ctx.drawImage(slabArt.el, m.x - slabArt.ox * z, m.y - slabArt.oy * z, slabArt.w * z, slabArt.h * z);
  for (const c of CLAMPS) {
    const p = worldToScreen(c.x, c.y, proj, DECK_Z + 1);
    const s = p.scale;
    ctx.fillStyle = "#0e100d";
    ctx.fillRect(p.x - 7 * s, p.y - 7 * s, 14 * s, 11 * s);
    ctx.fillStyle = lock;
    ctx.fillRect(p.x - 4.4 * s, p.y - 4.6 * s, 8.8 * s, 5.4 * s);
  }
}

/** Candle stubs on the two far corners, burning down as the days go by. */
export function drawCandles(ctx: Ctx, proj: RoomProjection, time: number, power: number): void {
  for (const [x, y, h, i] of [[-110, -4, 15, 0], [-103, 5, 10, 1], [111, 0, 13, 2], [103, 9, 8, 3]] as const) {
    const p = worldToScreen(x, y, proj, SLAB_TOP);
    const s = p.scale;
    const lick = Math.sin(time * 0.011 + i * 2.1) * 0.8 + Math.sin(time * 0.023 + i) * 0.5;
    ctx.fillStyle = "#16130d";
    ctx.fillRect(p.x - 4 * s, p.y - (h + 0.8) * s, 8 * s, (h + 2) * s);
    ctx.fillStyle = "#d8c9a0";
    ctx.fillRect(p.x - 3 * s, p.y - h * s, 6 * s, h * s);
    ctx.fillStyle = "#a88f5e";
    ctx.fillRect(p.x + s, p.y - h * s, 2 * s, h * s);
    if (power <= 0) continue;
    glowAt(ctx, p.x, p.y - (h + 5) * s, 30 * s, "WARM", (0.55 + lick * 0.06) * power);
    ctx.fillStyle = "#ffd98a";
    ctx.beginPath();
    ctx.moveTo(p.x - 2.6 * s, p.y - (h + 2) * s);
    ctx.quadraticCurveTo(p.x - 2 * s, p.y - (h + 7) * s, p.x + lick * s, p.y - (h + 12) * s);
    ctx.quadraticCurveTo(p.x + 2.6 * s, p.y - (h + 6) * s, p.x + 2.6 * s, p.y - (h + 2) * s);
    ctx.fill();
  }
}

/** How much of the overhead light still gets past a slab hanging at height z. */
export function lightPast(z: number | null): number {
  if (z === null || z <= 0) return 1;
  return 1 - 0.86 * ramp(z, 4, 90) * (1 - ramp(z, SLAB_DROP * 0.82, SLAB_DROP * 1.05));
}
