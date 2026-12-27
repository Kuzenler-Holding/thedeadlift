import { ROOM } from "@/game/rules";
import { bolted, clamp01, reducedMotion, worldToScreen, type RoomProjection, type ScreenPoint } from "./cellPhysics";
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

export type Strain = 0 | 1 | 2;

/** Which side goes first: alternating, so the deck ends up hanging by the other one. */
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
  for (let i = 0; i <= n; i++) {
    const u = (i * step) / len;
    const v = 1 - u;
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

/** How it is made fast to the ring at `a`: a loop, and twine around the splice. */
export function tie(ctx: Ctx, a: Pt, b: Pt, w: number, strain: Strain): void {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / l;
  const uy = (b.y - a.y) / l;
  const p = (along: number, across: number): Pt => ({ x: a.x + (ux * along - uy * across) * w, y: a.y + (uy * along + ux * across) * w });
  for (const [col, lw] of [["#0a0b09", 1.05], [HEMP[strain], 0.62]] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * lw;
    ctx.beginPath();
    const [s, c1, c2, e] = [p(1.9, -0.3), p(-1.1, -1.7), p(-1.1, 1.7), p(1.9, 0.3)];
    ctx.moveTo(s.x, s.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
    ctx.stroke();
  }
  seg(ctx, p(1.5, 0), p(3.3, 0), "#0a0b09", w * 1.9);
  for (let i = 0; i < 4; i++) seg(ctx, p(1.75 + i * 0.44, -0.74), p(1.85 + i * 0.44, 0.74), i % 2 ? "#b7a883" : "#9c8d69", w * 0.32);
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

/** Drawn with the deck, before anybody in front of them. */
export function drawMasts(ctx: Ctx, proj: RoomProjection, open = 1): void {
  for (const side of [-1, 1]) {
    const m = mastAt(side, open);
    const b = worldToScreen(m.x, m.y, proj, m.z);
    const s = b.scale * m.size;
    if (open > 0.15) {
      const shoe = clamp01((open - 0.15) / 0.85);
      const x0 = b.x + side * 12 * s;
      const x1 = b.x + side * (12 + 37 * shoe) * s;
      const xc = b.x + side * (12 + 27 * shoe) * s;
      // Back mounting plate
      quad(ctx, [{ x: x0, y: b.y - 20 * s }, { x: x1, y: b.y - 20 * s }, { x: x1, y: b.y + 4 * s }, { x: x0, y: b.y + 4 * s }], "#34382f", "#080908", 2 * s);
      // Diagonal steel gusset brace
      const gx0 = b.x + side * 8 * s;
      const gy0 = b.y - 34 * s;
      const gx1 = x1 - side * 10 * s;
      const gy1 = b.y - 16 * s;
      seg(ctx, { x: gx0, y: gy0 }, { x: gx1, y: gy1 }, "#080908", 6 * s);
      seg(ctx, { x: gx0, y: gy0 }, { x: gx1, y: gy1 }, "#5e6355", 3 * s);
      // Front C-clamp guide shoe wrapping the shaft rail
      quad(ctx, [{ x: xc - 10 * s, y: b.y - 23 * s }, { x: xc + 10 * s, y: b.y - 23 * s }, { x: xc + 10 * s, y: b.y + 6 * s }, { x: xc - 10 * s, y: b.y + 6 * s }], "#5b6052", "#080908", 2 * s);
      seg(ctx, { x: xc - 9 * s, y: b.y - 21 * s }, { x: xc + 9 * s, y: b.y - 21 * s }, "rgba(224,224,200,0.45)", 1.6 * s);
      seg(ctx, { x: xc, y: b.y - 21 * s }, { x: xc, y: b.y + 4 * s }, "#141610", 2.4 * s);
      for (const ry of [-14, -3]) {
        ctx.fillStyle = "#0c0d0b";
        ctx.beginPath();
        ctx.arc(xc - side * 5.2 * s, b.y + ry * s, 2.2 * s, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(214,214,192,0.45)";
        ctx.beginPath();
        ctx.arc(xc - side * 5.8 * s, b.y + (ry - 0.6) * s, 1 * s, 0, TAU);
        ctx.fill();
      }
    }
    const y = b.y - MAST.z * s;
    quad(ctx, [{ x: b.x - 17 * s, y: b.y + 5 * s }, { x: b.x + 17 * s, y: b.y + 5 * s }, { x: b.x + 9 * s, y }, { x: b.x - 9 * s, y }], "#43463b", "#080908", 2 * s);
    quad(ctx, [{ x: b.x - 11 * s, y: b.y }, { x: b.x - 3 * s, y: b.y }, { x: b.x - 2 * s, y }, { x: b.x - 6 * s, y }], "rgba(212,212,190,0.2)");
    for (const z of [18, 38]) seg(ctx, { x: b.x - 13 * s, y: b.y - z * s }, { x: b.x + 13 * s, y: b.y - z * s }, "#14160f", 3 * s);
    ctx.fillStyle = "#1a1c16";
    ctx.strokeStyle = "#7c7864";
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(b.x, y - 4 * s, 9.5 * s, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
}


/** The two ropes the slab hangs on by day, from its corners up into the dark. A snapped one stays snapped. */
export function drawCables(ctx: Ctx, slab: RoomProjection, hum: number, time: number, alpha: number, snapped: number): void {
  if (alpha <= 0.01) return;
  const k = slab.baseScale;
  const mid = worldToScreen(0, 0, slab);
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (let i = 0; i < 2; i++) {
    const side = cableSide(i);
    const m = mastAt(side, 0);
    const a = bolted(m.x, m.y, slab, m.ring);
    if (i < snapped) {
      frayed(ctx, a, -1.57 + side * 0.9, k * 0.7, time);
      continue;
    }
    // The way the corner itself came down
    const rise = Math.max(560 * k, a.y + 20);
    const b = { x: a.x + (a.x - mid.x) * 0.16 * (rise / (330 * k)), y: a.y - rise };
    const w = 5.4 * k;
    rope(ctx, a, b, reducedMotion() ? 0 : Math.sin(time * 0.09 + i) * hum * 2, w, 0);
    tie(ctx, a, b, w, 0);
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

