import { ROOM } from "@/game/rules";
import { bolted, reducedMotion, worldToScreen, type RoomProjection, type ScreenPoint } from "./cellPhysics";
import { drawDish, plateLayout } from "./food";
import { glowAt, quad, seg, trace, type Ctx, type Pt } from "./paint";

/**
 * What the slab by day and the lift by night have in common, because they are one thing: the same
 * six-cornered table, the same two ropes, the same scale. By night its steel leaves are out.
 */

const TAU = Math.PI * 2;

export const COS = [0, 1, 2, 3, 4, 5].map((i) => Math.cos((i / 6) * TAU));
export const SIN = [0, 1, 2, 3, 4, 5].map((i) => Math.sin((i / 6) * TAU));

export function hexRing(rx: number, ry: number, proj: RoomProjection, z = 0): ScreenPoint[] {
  return COS.map((c, i) => worldToScreen(c * rx, SIN[i] * ry, proj, z));
}

/** Height of the table top above the floor of a cell. */
export const DECK_Z = 22;
export const SLAB_TOP = DECK_Z + 1.5;

/** Steel edge and oiled boards, at height `z`. */
export function paintTop(c: Ctx, proj: RoomProjection, z: number, k: number, rnd: () => number): void {
  const top = hexRing(ROOM.HOLE_RX, ROOM.HOLE_RY, proj, z);
  const rim = c.createLinearGradient(top[3].x, top[4].y, top[0].x, top[1].y);
  rim.addColorStop(0, "#8b8a78");
  rim.addColorStop(0.45, "#55564a");
  rim.addColorStop(1, "#2e3029");
  quad(c, top, rim, "#0a0b09", 2 * k);
  // Oiled boards, dark with everything that was ever spilled on them
  const deck = hexRing(ROOM.HOLE_RX - 7, ROOM.HOLE_RY - 6, proj, z);
  quad(c, deck, "#3a2817", "#0f0b07", 2.4 * k);
  c.save();
  trace(c, deck);
  c.clip();
  for (let i = 0; i < 9; i++) {
    const y0 = -ROOM.HOLE_RY + i * 22;
    const a = worldToScreen(-160, y0, proj, z);
    const b = worldToScreen(160, y0, proj, z);
    const d = worldToScreen(160, y0 + 22, proj, z);
    const e = worldToScreen(-160, y0 + 22, proj, z);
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
    const p = worldToScreen(Math.cos(a) * d * 108, Math.sin(a) * d * 78, proj, z);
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
    const p = worldToScreen(Math.cos(a) * d * 112, Math.sin(a) * d * 82, proj, z);
    c.fillRect(p.x, p.y, (1 + rnd() * 1.8) * k, (0.8 + rnd()) * k);
  }
  c.restore();
}

/** Every dish of the day, licked clean. Always all of them: what was really left is for people to swear about. */
export function drawEmpties(ctx: Ctx, proj: RoomProjection, n: number, z: number, dpr: number): void {
  const { spots, r } = plateLayout(n);
  spots.forEach((s, i) => {
    const q = worldToScreen(s.x, s.y, proj, z);
    drawDish(ctx, q.x, q.y, r * q.scale, i, "GONE", dpr);
  });
}

/** Candle stubs on the two far corners, burning down as the days go by. */
export function drawCandles(ctx: Ctx, proj: RoomProjection, time: number, power: number, z = SLAB_TOP): void {
  for (const [x, y, h, i] of [[-110, -4, 15, 0], [-103, 5, 10, 1], [111, 0, 13, 2], [103, 9, 8, 3]] as const) {
    const p = worldToScreen(x, y, proj, z);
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

/* ---------------- the two ropes ---------------- */

/*
 * Each rope comes down on one side, runs under the table and goes up again on the other, so each of them
 * holds both sides. That is why one is enough: when the other goes, the table slides along the one that is
 * left until a knot in it jams in its eye, and hangs there, crooked.
 */

export type Strain = 0 | 1 | 2;

/** Where rope `i` breaks, and so which side of the table drops. */
export const cableSide = (i: number): 1 | -1 => (i % 2 ? -1 : 1);

const HEMP = ["#8d7d5c", "#99794a", "#a85f3c"] as const;
/** More turns than this never fit on a screen; past them a plain line does. */
const MAX_TURNS = 230;

/** Laid hemp from `a` to `b`. The turns are counted from `a`, so they travel with whatever hangs there. */
export function rope(ctx: Ctx, a: Pt, b: Pt, bend: number, w: number, strain: Strain): void {
  const mx = (a.x + b.x) / 2 + bend;
  const my = (a.y + b.y) / 2;
  const line = () => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
    ctx.stroke();
  };
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#0a0b09";
  ctx.lineWidth = w * 1.42;
  line();
  ctx.strokeStyle = HEMP[strain];
  ctx.lineWidth = w * 0.94;
  line();

  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const step = w * 0.7;
  const n = Math.min(MAX_TURNS, Math.floor(len / step));
  const turns: { x: number; y: number; ux: number; uy: number }[] = [];
  const screen = ctx.getTransform();
  for (let i = 0; i <= n; i++) {
    const u = (i * step) / len;
    const v = 1 - u;
    // Most of a rope is above the picture
    if ((v * v * a.y + 2 * v * u * my + u * u * b.y + w) * screen.d + screen.f < 0) continue;
    const dx = v * (mx - a.x) + u * (b.x - mx);
    const dy = v * (my - a.y) + u * (b.y - my);
    const l = Math.hypot(dx, dy) || 1;
    turns.push({ x: v * v * a.x + 2 * v * u * mx + u * u * b.x, y: v * v * a.y + 2 * v * u * my + u * u * b.y, ux: dx / l, uy: dy / l });
  }
  // Along the rope, then across it, in rope widths
  const at = (p: (typeof turns)[number], along: number, across: number): [number, number] => [
    p.x + (p.ux * along - p.uy * across) * w, p.y + (p.uy * along + p.ux * across) * w,
  ];
  const strands = (col: string, lw: number, from: [number, number], via: [number, number], to: [number, number]) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * lw;
    ctx.beginPath();
    for (const p of turns) {
      ctx.moveTo(...at(p, ...from));
      ctx.quadraticCurveTo(...at(p, ...via), ...at(p, ...to));
    }
    ctx.stroke();
  };
  ctx.lineCap = "round";
  // Every strand bulges a little past the edge, which is what makes it a rope and not a strap
  strands(HEMP[strain], 0.34, [-0.3, -0.38], [0, -0.1], [0.34, 0.38]);
  strands("rgba(26,20,11,0.82)", 0.13, [-0.42, -0.52], [0.14, -0.26], [0.02, 0]);
  strands("rgba(26,20,11,0.82)", 0.13, [0.02, 0], [-0.1, 0.26], [0.46, 0.52]);
  strands("rgba(240,226,184,0.46)", 0.13, [0.02, -0.34], [0.2, -0.18], [0.3, 0.02]);
  ctx.lineCap = "butt";
}

/** The fist of rope that stops it from running all the way through its eye. */
function knot(ctx: Ctx, p: Pt, w: number, strain: Strain): void {
  ctx.fillStyle = "#0a0b09";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w * 1.28, w * 1.12, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = HEMP[strain];
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w * 1.04, w * 0.88, 0, 0, TAU);
  ctx.fill();
  ctx.lineCap = "round";
  for (const [dy, bow] of [[-0.42, 0.34], [0.06, 0.4], [0.52, 0.3]] as const) {
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.8, p.y + (dy + 0.12) * w);
    ctx.quadraticCurveTo(p.x, p.y + (dy - bow) * w, p.x + w * 0.8, p.y + (dy + 0.12) * w);
    ctx.strokeStyle = "rgba(26,20,11,0.8)";
    ctx.lineWidth = w * 0.17;
    ctx.stroke();
  }
  seg(ctx, { x: p.x - w * 0.5, y: p.y - w * 0.52 }, { x: p.x + w * 0.1, y: p.y - w * 0.66 }, "rgba(240,226,184,0.5)", w * 0.16);
  ctx.lineCap = "butt";
}

/** One side of one rope, from its eye on the post (`a`) up into the dark (`b`). */
export interface Strand {
  a: Pt;
  b: Pt;
  knot: Pt;
  w: number;
}

/** `up`: where a rope that leaves the deck at a point is going. */
export function strandAt(proj: RoomProjection, i: number, side: number, open: number, up: (p: Pt) => Pt): Strand {
  const m = mastAt(side, open);
  const x = m.x + eyeOf(i, side) * m.size;
  const a = bolted(x, m.y, proj, m.ring);
  const b = up(a);
  const w = 7 * m.size ** 0.6 * proj.baseScale;
  // The rope stays where it is and the table slides along it: level, there is slack on both sides of the knots
  const level = bolted(x, m.y, { ...proj, tilt: 0 }, m.ring);
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  const run = Math.sin(HANG) * Math.abs(m.x) * proj.baseScale + (level.x - a.x) * u.x + (level.y - a.y) * u.y;
  const d = Math.max(w * 1.5, run + w * 1.5);
  return { a, b, w, knot: { x: a.x + u.x * d, y: a.y + u.y * d } };
}

export function drawStrand(ctx: Ctx, s: Strand, bend: number, strain: Strain): void {
  const w = s.w * (strain === 2 ? 0.88 : 1);
  rope(ctx, s.a, s.b, bend, w, strain);
  // On the bow of the rope, not beside it
  const t = Math.hypot(s.knot.x - s.a.x, s.knot.y - s.a.y) / (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1);
  knot(ctx, { x: s.knot.x + 2 * t * (1 - t) * bend, y: s.knot.y }, w, strain);
}

export function frayed(ctx: Ctx, p: Pt, dir: number, k: number, time: number, n = 7): void {
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const a = dir + (i - (n - 1) / 2) * 0.3 + Math.sin(time * 0.002 + i * 1.7) * 0.05;
    const len = (15 + ((i * 7) % 5) * 4) * k;
    const x = p.x + Math.cos(a) * len;
    const y = p.y + Math.sin(a) * len;
    const curl = (i % 2 ? 1 : -1) * 7 * k;
    for (const [col, w] of [["#0a0b09", 3.6], ["#a39d83", 1.6]] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w * k;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(p.x + Math.cos(a) * len * 0.6, p.y + Math.sin(a) * len * 0.6, x + Math.cos(a + 1.57) * curl, y + Math.sin(a + 1.57) * curl);
      ctx.stroke();
    }
  }
}

/** How far it hangs down on one side once that rope is gone. */
export const HANG = 0.125;
export function hanging(snapped: number, count: number): number {
  let t = 0;
  for (let i = 0; i < Math.min(snapped, count); i++) t += cableSide(i) * HANG;
  return t;
}

/** Where a rope takes hold: the left and right corners of the table, further out once the leaves are open. */
export const ROPES = [{ x: -(ROOM.HOLE_RX - 5), y: 0 }, { x: ROOM.HOLE_RX - 5, y: 0 }];
export const MAST = { x: 272, y: -8, z: 66 };
/** The post at that corner. `open`: 0 = table, 1 = lift. */
export function mastAt(side: number, open: number): { x: number; y: number; z: number; size: number; ring: number } {
  const size = 0.5 + 0.5 * open;
  const z = DECK_Z * (1 - open);
  return { x: side * (ROPES[1].x + (MAST.x - ROPES[1].x) * open), y: MAST.y * open, z, size, ring: z + (MAST.z + 5) * size };
}

/** Rope `i` runs through the outer eye of its posts or the inner one. World units off the middle of the post. */
const eyeOf = (i: number, side: number): number => (i ? -1 : 1) * side * 8;

/** The posts, and the ropes on their way under the table. `left`: how many of the two still hold. */
export function drawMasts(ctx: Ctx, proj: RoomProjection, open = 1, left = 2): void {
  for (const side of [-1, 1]) {
    const m = mastAt(side, open);
    const b = worldToScreen(m.x, m.y, proj, m.z);
    const s = b.scale * m.size;
    const y = b.y - MAST.z * s;
    // Over the corner of the deck, on a roller, and out of sight underneath
    const lip = worldToScreen(side * (ROOM.HOLE_RX + (300 - ROOM.HOLE_RX) * open), 0, proj, m.z);
    const drop = (14 + 15 * open) * b.scale;
    const w = 7 * m.size ** 0.6 * proj.baseScale;
    for (let i = 1; i >= 2 - left; i--) {
      const eye = { x: b.x + eyeOf(i, side) * s, y };
      const over = { x: lip.x + (i ? -5 : 2) * side * s, y: lip.y - 4 * s };
      rope(ctx, eye, over, side * 5 * s, w * 0.92, 0);
      rope(ctx, over, { x: over.x - side * 3 * s, y: over.y + drop }, 0, w * 0.92, 0);
    }
    seg(ctx, { x: lip.x - 13 * s, y: lip.y - 1 * s }, { x: lip.x + 9 * s, y: lip.y - 1 * s }, "#080908", 10 * s);
    seg(ctx, { x: lip.x - 11 * s, y: lip.y - 1.6 * s }, { x: lip.x + 7 * s, y: lip.y - 1.6 * s }, "#6d6a58", 5.6 * s);
    seg(ctx, { x: lip.x - 11 * s, y: lip.y - 3 * s }, { x: lip.x + 7 * s, y: lip.y - 3 * s }, "rgba(226,222,198,0.45)", 1.4 * s);
    quad(ctx, [{ x: b.x - 17 * s, y: b.y + 5 * s }, { x: b.x + 17 * s, y: b.y + 5 * s }, { x: b.x + 9 * s, y }, { x: b.x - 9 * s, y }], "#43463b", "#080908", 2 * s);
    quad(ctx, [{ x: b.x - 11 * s, y: b.y }, { x: b.x - 3 * s, y: b.y }, { x: b.x - 2 * s, y }, { x: b.x - 6 * s, y }], "rgba(212,212,190,0.2)");
    for (const z of [18, 38]) seg(ctx, { x: b.x - 13 * s, y: b.y - z * s }, { x: b.x + 13 * s, y: b.y - z * s }, "#14160f", 3 * s);
    // Two eyes side by side, one for each rope
    seg(ctx, { x: b.x - 15 * s, y: y - 1 * s }, { x: b.x + 15 * s, y: y - 1 * s }, "#080908", 9 * s);
    seg(ctx, { x: b.x - 13.5 * s, y: y - 1 * s }, { x: b.x + 13.5 * s, y: y - 1 * s }, "#5b5e50", 5.4 * s);
    for (const x of [-8, 8]) {
      ctx.fillStyle = "#1a1c16";
      ctx.strokeStyle = "#7c7864";
      ctx.lineWidth = 2.8 * s;
      ctx.beginPath();
      ctx.arc(b.x + x * s, y - 4 * s, 6.6 * s, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
}

/** The same ropes by day, from the corners of the table up into the dark. A snapped one stays snapped. */
export function drawCables(ctx: Ctx, slab: RoomProjection, hum: number, time: number, alpha: number, snapped: number): void {
  if (alpha <= 0.01) return;
  const k = slab.baseScale;
  const mid = worldToScreen(0, 0, slab);
  // The way the corner itself came down
  const up = (a: Pt): Pt => {
    const rise = Math.max(560 * k, a.y + 20);
    return { x: a.x + (a.x - mid.x) * 0.16 * (rise / (330 * k)), y: a.y - rise };
  };
  const still = reducedMotion();
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (let i = 1; i >= 0; i--) {
    const side = cableSide(i);
    const here = strandAt(slab, i, side, 0, up);
    const there = strandAt(slab, i, -side, 0, up);
    const shake = still ? 0 : Math.sin(time * 0.09 + i) * hum * 2;
    if (i < snapped) {
      drawStrand(ctx, there, -side * (12 + (still ? 0 : Math.sin(time * 0.002) * 2)) * k, 0);
      frayed(ctx, here.a, -1.57 + side * 0.9, k * 0.7, time);
      continue;
    }
    drawStrand(ctx, there, -shake, 0);
    drawStrand(ctx, here, shake, 0);
  }
  ctx.restore();
}

/* ---------------- the scale ---------------- */

/** The scale bolted to the front of the deck. Three colours, no numbers. `at` 0..1 is the needle. */
export function drawScale(ctx: Ctx, proj: RoomProjection, at: number, y0 = 172, z = -14, size = 1): void {
  const p = worldToScreen(0, y0, proj, z);
  const k = proj.baseScale * size;
  const R = 27 * k;
  const y = p.y + 11 * k;
  const arc = (r: number, from: number, to: number) => {
    ctx.beginPath();
    ctx.arc(p.x, y, r, Math.PI * (1 + from), Math.PI * (1 + to));
  };
  ctx.lineCap = "butt";
  quad(ctx, [{ x: p.x - R * 1.28, y: y + 7 * k }, { x: p.x - R * 1.28, y: y - 2 * k }, { x: p.x + R * 1.28, y: y - 2 * k }, { x: p.x + R * 1.28, y: y + 7 * k }], "#2b2e26", "#080908", 2 * k);
  arc(R * 1.18, 0, 1);
  ctx.closePath();
  ctx.fillStyle = "#1a1c16";
  ctx.strokeStyle = "#7c7864";
  ctx.lineWidth = 2.4 * k;
  ctx.fill();
  ctx.stroke();
  for (const [from, to, color] of [[0.04, 0.4, "#b8c94a"], [0.42, 0.7, "#d4a72c"], [0.72, 0.96, "#c62828"]] as const) {
    const on = at >= from - 0.02 && at < to + 0.02;
    arc(R * 0.86, from, to);
    ctx.globalAlpha = on ? 1 : 0.34;
    ctx.strokeStyle = color;
    ctx.lineWidth = 8 * k;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const a = Math.PI * (1 + Math.max(0.03, Math.min(0.97, at)));
  const tip = { x: p.x + Math.cos(a) * R * 1.02, y: y + Math.sin(a) * R * 1.02 };
  ctx.lineCap = "round";
  seg(ctx, { x: p.x, y }, tip, "#080908", 5 * k);
  seg(ctx, { x: p.x, y }, tip, "#e4e0d3", 2.4 * k);
  ctx.fillStyle = "#8f8b74";
  ctx.beginPath();
  ctx.arc(p.x, y, 4 * k, 0, TAU);
  ctx.fill();
}

