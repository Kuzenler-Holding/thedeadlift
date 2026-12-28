import { ROOM } from "@/game/rules";
import { ease, lerp, ramp, reducedMotion, roll, rolled, worldToScreen, type RoomProjection } from "./cellPhysics";
import { quad, seg, trace, type Ctx, type Pt } from "./paint";
import { COS, DECK_RX, DECK_RY, DECK_Z, SIN } from "./tableArt";

/**
 * The two ropes, and the iron that joins them to the table.
 *
 * Each rope comes down on one side, runs around a sheave under the corner, under the table, and up again on
 * the other side, so each of them holds both sides. That is why one is enough: when the other goes, the table
 * slides along the one that is left until a knot in it jams in its collar, and hangs there, crooked.
 */

const TAU = Math.PI * 2;
const INK = "#080908";

export type Strain = 0 | 1 | 2;

/** Where rope `i` breaks, and so which side of the table drops. */
export const cableSide = (i: number): 1 | -1 => (i % 2 ? -1 : 1);

/** How far it hangs down on one side once that rope is gone. */
export const HANG = 0.125;
export function hanging(snapped: number, count: number): number {
  let t = 0;
  for (let i = 0; i < Math.min(snapped, count); i++) t += cableSide(i) * HANG;
  return t;
}

/* ---------------- hemp ---------------- */

const HEMP = ["#8d7d5c", "#99794a", "#a85f3c"] as const;
/** More turns than this never fit on a screen; past them a plain line does. */
const MAX_TURNS = 230;

/** A point on a rope, and which way the rope is going there. */
type Turn = Pt & { ux: number; uy: number };

/** Laid hemp along whatever `line` traces, with one turn of its strands at each of `turns`. */
function lay(ctx: Ctx, line: () => void, turns: Turn[], w: number, strain: Strain): void {
  ctx.lineCap = "butt";
  for (const [col, lw] of [["#0a0b09", 1.42], [HEMP[strain], 0.94]] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * lw;
    ctx.beginPath();
    line();
    ctx.stroke();
  }
  // Along the rope, then across it, in rope widths
  const at = (p: Turn, along: number, across: number): [number, number] => [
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

const TURN = 0.7;

/** Rope from `a` to `b`. The turns are counted from `a`, so they travel with whatever hangs there. */
export function rope(ctx: Ctx, a: Pt, b: Pt, bend: number, w: number, strain: Strain): void {
  const mx = (a.x + b.x) / 2 + bend;
  const my = (a.y + b.y) / 2;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const step = w * TURN;
  const n = Math.min(MAX_TURNS, Math.floor(len / step));
  const turns: Turn[] = [];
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
  lay(ctx, () => {
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
  }, turns, w, strain);
}

/** Rope that comes out from under the table, goes round a sheave and leaves it straight for `to`. */
function wound(ctx: Ctx, c: Pt, r: number, from: number, till: number, to: Pt, w: number, strain: Strain): void {
  const turns: Turn[] = [];
  const step = w * TURN;
  const way = Math.sign(till - from);
  const arc = Math.abs(till - from) * r;
  const off = { x: c.x + Math.cos(till) * r, y: c.y + Math.sin(till) * r };
  const len = Math.hypot(to.x - off.x, to.y - off.y) || 1;
  const u = { ux: (to.x - off.x) / len, uy: (to.y - off.y) / len };
  for (let d = 0; d < arc; d += step) {
    const a = from + (way * d) / r;
    turns.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, ux: -Math.sin(a) * way, uy: Math.cos(a) * way });
  }
  for (let d = turns.length * step - arc; d < len; d += step) turns.push({ x: off.x + u.ux * d, y: off.y + u.uy * d, ...u });
  lay(ctx, () => {
    ctx.arc(c.x, c.y, r, from, till, way < 0);
    ctx.lineTo(to.x, to.y);
  }, turns, w, strain);
}

const COILS = [-1.05, -0.35, 0.35, 1.05];
/** The rope wound round itself, too thick for its collar. `u`: which way the rope runs. */
function knot(ctx: Ctx, p: Pt, u: Pt, w: number, strain: Strain): void {
  const coil = (at: number, half: number, slant: number, col: string, lw: number, shift = 0) => {
    const c = { x: p.x + u.x * (at * 0.92 + shift) * w, y: p.y + u.y * (at * 0.92 + shift) * w };
    const d = { x: (-u.y * half + u.x * slant) * w, y: (u.x * half + u.y * slant) * w };
    seg(ctx, { x: c.x - d.x, y: c.y - d.y }, { x: c.x + d.x, y: c.y + d.y }, col, lw * w);
  };
  ctx.lineCap = "round";
  for (const at of COILS) coil(at, 0.56, 0.12, "#0a0b09", 1.06);
  for (const at of COILS) {
    coil(at, 0.56, 0.12, "#1f1810", 0.72);
    coil(at, 0.56, 0.12, HEMP[strain], 0.54);
    coil(at, 0.4, 0.09, "rgba(240,226,184,0.34)", 0.12, 0.12);
  }
  ctx.lineCap = "butt";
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

/* ---------------- the corner iron ---------------- */

/** Where a rider finds the ropes: straight above the left and the right corner of the table. */
export const ROPES = [{ x: -(ROOM.HOLE_RX + 8), y: 0 }, { x: ROOM.HOLE_RX + 8, y: 0 }];

/** Everything about the iron is in its own units: x away from the table, y down, (0, 0) = top of the corner. */
const ROPE = 7.8;
const WHEEL = 12;
const GROOVE = WHEEL + ROPE * 0.24;
/** Rope 0 runs over the outer sheave, rope 1 over the inner one. */
const APART = { x: 12, y: -5 };

interface Iron {
  /** Corner of the table on the screen, and pixels per unit. */
  at: Pt;
  s: number;
  /** Which way the ropes run up it, and square to that, away from the table. */
  d: Pt;
  out: Pt;
  /** The corners next to this one, behind and in front, and how thick the edge is. */
  back: Pt;
  front: Pt;
  edge: number;
  /** How far the web of the back plate reaches in over the table. */
  web: number;
  /** For each rope the middle of its sheave, and where it comes out of the collar. */
  hubs: [Pt, Pt];
  eyes: [Pt, Pt];
}

/** `flat`: the table as if it hung level. `open`: 0 = table, 1 = lift. */
function ironAt(flat: RoomProjection, side: number, open: number): Iron {
  const far = ease(open);
  // The leaves start folded down, and take the irons along once they are on their way
  const z = DECK_Z * (1 - open) - 29 * (1 - open) ** 2 * ramp(open, 0, 0.3);
  const corner = (i: number) =>
    worldToScreen(-side * COS[i] * lerp(ROOM.HOLE_RX, DECK_RX, far), SIN[i] * lerp(ROOM.HOLE_RY, DECK_RY, far), flat, z);
  const at = corner(3);
  const s = at.scale * (0.62 + 0.38 * open);
  const [back, front] = [4, 2].map((i) => {
    const p = corner(i);
    return { x: (side * (p.x - at.x)) / s, y: (p.y - at.y) / s };
  });
  const lean = 0.05;
  const d = { x: Math.sin(lean), y: -Math.cos(lean) };
  const out = { x: -d.y, y: d.x };
  const edge = (29.5 * at.scale) / s;
  const hub = { x: 4 - GROOVE, y: edge - 5 };
  const hubs: [Pt, Pt] = [{ x: hub.x + APART.x, y: hub.y + APART.y }, hub];
  // Higher once there are people to hold on to it
  const collar = 24 + 40 * open;
  const eyes = hubs.map((h) => {
    const off = { x: h.x + out.x * GROOVE, y: h.y + out.y * GROOVE };
    const t = collar - (off.x * d.x + off.y * d.y);
    return { x: off.x + d.x * t, y: off.y + d.y * t };
  }) as [Pt, Pt];
  return { at, s, d, out, back, front, edge, web: 12 + 24 * open, hubs, eyes };
}

const STEEL = ["#7d7c69", "#4a4d41", "#2a2d25"] as const;

/** A forged part: dark outline, one light from above. */
function forged(ctx: Ctx, pts: readonly Pt[], top = 0): void {
  const ys = pts.map((p) => p.y);
  const g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  g.addColorStop(0, STEEL[top]);
  g.addColorStop(1, STEEL[top + 1]);
  quad(ctx, pts, g, INK, 2.2);
}

function bolt(ctx: Ctx, p: Pt, r: number): void {
  for (const [dx, dy, k, col] of [[0, 0, 1.5, INK], [0, 0, 1, "#8f8b74"], [-0.25, -0.3, 0.42, "#d8d4bc"]] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(p.x + dx * r, p.y + dy * r, r * k, 0, TAU);
    ctx.fill();
  }
}

function sheave(ctx: Ctx, c: Pt, spin: number): void {
  ctx.fillStyle = "#4a4d41";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(c.x, c.y, WHEEL, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#8f8b74";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(c.x, c.y, WHEEL - 2.4, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = "#14160f";
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * TAU;
    ctx.beginPath();
    ctx.arc(c.x + Math.cos(a) * WHEEL * 0.52, c.y + Math.sin(a) * WHEEL * 0.52, 1.9, 0, TAU);
    ctx.fill();
  }
}

/**
 * The irons on the left and right corner, with the ropes on their way through them and under the table.
 * Painted over the ends of the ropes above and over the edge of the table, so nothing shows where they meet.
 */
export function drawIrons(ctx: Ctx, proj: RoomProjection, open = 0, strain: (i: number) => Strain = () => 0): void {
  rolled(ctx, proj, (flat) => {
    for (const side of [-1, 1]) {
      const iron = ironAt(flat, side, open);
      ctx.save();
      ctx.translate(iron.at.x, iron.at.y);
      ctx.scale(iron.s, iron.s);
      ctx.lineJoin = "round";
      // The table slides along its ropes, and the sheaves turn with it
      paintIron(ctx, iron, side, side + ((proj.tilt ?? 0) * ROOM.HOLE_RX) / WHEEL, strain);
      ctx.restore();
    }
  });
}

function paintIron(ctx: Ctx, iron: Iron, side: number, spin: number, strain: (i: number) => Strain): void {
  const { d, out, back, front, edge, web, hubs, eyes } = iron;
  const P = (x: number, y: number): Pt => ({ x: side * x, y });
  const M = (p: Pt): Pt => P(p.x, p.y);
  const mid = { x: (eyes[0].x + eyes[1].x) / 2, y: (eyes[0].y + eyes[1].y) / 2 };
  const half = Math.hypot(eyes[0].x - eyes[1].x, eyes[0].y - eyes[1].y) / 2 + ROPE * 0.95;
  // From the middle of the collar, along the ropes and across them
  const collar = (along: number, across: number): Pt => P(mid.x + d.x * along + out.x * across, mid.y + d.y * along + out.y * across);
  const arm = (p: Pt, reach: number): Pt => {
    const l = Math.hypot(p.x, p.y) || 1;
    return { x: (p.x / l) * reach, y: (p.y / l) * reach };
  };
  const b = arm(back, 36);
  const f = arm(front, 30);

  // Back plate: the ropes run down its face, and its web stands on the table
  forged(ctx, [collar(0, -half), P(-web, 0), P(-3, 0), M(hubs[1]), P(hubs[0].x, hubs[0].y + WHEEL), P(hubs[0].x + WHEEL, hubs[0].y), collar(0, half)], 1);

  const lean = Math.atan2(out.y, out.x);
  seg(ctx, collar(-6, -half - 1), P(-web + 3, -1.5), "rgba(214,214,192,0.3)", 1.4);
  for (const i of [0, 1]) {
    ctx.save();
    // Nothing of a rope shows once it is behind the front edge of the table
    trace(ctx, [P(-5, -200), P(-5, edge), P(-5 + front.x, edge + front.y), P(-5 + front.x, 400), P(200, 400), P(200, -200)]);
    ctx.clip();
    wound(ctx, M(hubs[i]), GROOVE, Math.PI * (0.5 + side * 0.22), side > 0 ? lean : Math.PI - lean, M(eyes[i]), ROPE, strain(i));
    // and it is dark down there
    ctx.strokeStyle = "rgba(5,6,5,0.5)";
    ctx.lineWidth = ROPE * 1.5;
    ctx.beginPath();
    ctx.arc(hubs[i].x * side, hubs[i].y, GROOVE, Math.PI * (0.5 - 0.06 * side), Math.PI * (0.5 + 0.3 * side), side < 0);
    ctx.stroke();
    ctx.restore();
    sheave(ctx, M(hubs[i]), spin);
  }

  // The shoe around the corner, and the strap that carries the axle
  const w = 9;
  forged(ctx, [P(-5, -2), P(4, 0), P(hubs[1].x + 5, hubs[1].y + 1), P(hubs[1].x - 5, hubs[1].y + 1)]);
  forged(ctx, [M(b), P(3, 0), M(f), P(f.x - w, f.y), P(-w, 0), P(b.x - w, b.y)]);
  for (const p of [b, f]) bolt(ctx, P(p.x * 0.84 - w / 2, p.y * 0.84), 2);
  bolt(ctx, M(hubs[1]), 3.4);

  // The collar the knots jam in
  forged(ctx, [collar(4.5, -half - 2), collar(4.5, half + 2), collar(-4.5, half + 2), collar(-4.5, -half - 2)]);
  seg(ctx, collar(2.6, -half), collar(2.6, half), "rgba(226,222,198,0.5)", 1.2);
  for (const x of [-half + 1, 0, half - 1]) bolt(ctx, collar(-0.6, x), 1.5);
}

/* ---------------- the ropes above the table ---------------- */

/** One side of one rope, from its collar (`a`) up into the dark (`b`). */
export interface Strand {
  a: Pt;
  b: Pt;
  knot: Pt;
  w: number;
}

/** Where a rope that leaves the table at a point is going. */
export type Lead = (p: Pt) => Pt;

export function strandAt(proj: RoomProjection, i: number, side: number, open: number, up: Lead): Strand {
  const iron = ironAt({ ...proj, tilt: 0 }, side, open);
  const level = { x: iron.at.x + side * iron.eyes[i].x * iron.s, y: iron.at.y + iron.eyes[i].y * iron.s };
  const a = roll(level, proj);
  const b = up(a);
  const w = ROPE * iron.s;
  // The rope stays where it is and the table slides along it: level, there is slack on both sides of the knots
  const m = worldToScreen(0, 0, proj);
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  const slid = Math.sin(HANG) * Math.abs(level.x - m.x) + (level.x - a.x) * u.x + (level.y - a.y) * u.y;
  // The rope that goes first has its knots further up, so that they never sit side by side
  const d = Math.max(0, slid) + w * (i ? 2 : 5.4);
  return { a, b, w, knot: { x: a.x + u.x * d, y: a.y + u.y * d } };
}

export function drawStrand(ctx: Ctx, s: Strand, bend: number, strain: Strain): void {
  const w = s.w * (strain === 2 ? 0.88 : 1);
  rope(ctx, s.a, s.b, bend, w, strain);
  // On the bow of the rope, not beside it
  const l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1;
  const t = Math.hypot(s.knot.x - s.a.x, s.knot.y - s.a.y) / l;
  const u = { x: (s.b.x - s.a.x + 2 * (1 - 2 * t) * bend) / l, y: (s.b.y - s.a.y) / l };
  const n = Math.hypot(u.x, u.y);
  knot(ctx, { x: s.knot.x + 2 * t * (1 - t) * bend, y: s.knot.y }, { x: u.x / n, y: u.y / n }, w, strain);
}

/** By day they go nearly straight up, the way the corner itself came down. */
function dayLead(slab: RoomProjection): Lead {
  const k = slab.baseScale;
  const mid = worldToScreen(0, 0, slab);
  return (a) => {
    const rise = Math.max(560 * k, a.y + 20);
    return { x: a.x + (a.x - mid.x) * 0.16 * (rise / (330 * k)), y: a.y - rise };
  };
}

/** The ropes of the day, from the corners of the table up into the dark. A snapped one stays snapped. */
export function drawCables(ctx: Ctx, slab: RoomProjection, hum: number, time: number, alpha: number, snapped: number): void {
  if (alpha <= 0.01) return;
  const k = slab.baseScale;
  const up = dayLead(slab);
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
