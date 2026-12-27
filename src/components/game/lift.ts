import type { Actor } from "./body";
import { clamp01, ease, lerp, ramp, reducedMotion, seeded, worldToScreen, type RoomProjection } from "./cellPhysics";
import { glowAt, makeCanvas, quad, seg, stencil, trace, weather, type Ctx, type Pt } from "./paint";

/**
 * The lift and the shaft it hangs in. Everything above and below the deck runs toward one point
 * far under it, so whoever goes over the edge gets smaller along the same lines as the walls.
 */

const TAU = Math.PI * 2;
/** Picture units, centre of the deck = (0, 0). */
const VOID = { x: 0, y: 300 };
const EYE = 900;
/** Shaft section at deck height. */
const BL = { x: -332, y: -244 };
const BR = { x: 332, y: -244 };
const FL = { x: -470, y: 480 };
const FR = { x: 470, y: 480 };
/** World units between two painted numbers. */
const LEVEL = 400;
const DECK_RX = 268;
const DECK_RY = 180;
const MAST = { x: 272, y: -8, z: 66 };

/** How big things look at height h (negative: below the deck). */
const nearness = (h: number): number => EYE / Math.max(120, EYE - h);

function pic(proj: RoomProjection, x: number, y: number): Pt {
  return { x: proj.cx + (x - proj.camX) * proj.baseScale, y: proj.cy + (y - proj.camY) * proj.baseScale };
}
function at(proj: RoomProjection, p: Pt, h: number): Pt {
  const s = nearness(h);
  return pic(proj, VOID.x + (p.x - VOID.x) * s, VOID.y + (p.y - VOID.y) * s);
}
export function voidPoint(proj: RoomProjection): Pt {
  return pic(proj, VOID.x, VOID.y);
}
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

/** Draws `paint` as if the whole thing had dropped `depth` units down the shaft. */
export function sunk(ctx: Ctx, proj: RoomProjection, depth: number, paint: () => void): void {
  const v = voidPoint(proj);
  const s = nearness(-depth);
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.scale(s, s);
  ctx.translate(-v.x, -v.y);
  paint();
  ctx.restore();
}

/* ---------------- the shaft ---------------- */

const TILE_W = 664;
const TILE_K = 1.4;
let tile: HTMLCanvasElement | null = null;

/** One level of the back wall: poured boards, two barred openings, water and rust. */
function wallTile(): HTMLCanvasElement {
  if (tile) return tile;
  const { el, c } = makeCanvas(TILE_W * TILE_K, LEVEL * TILE_K);
  c.scale(TILE_K, TILE_K);
  const rnd = seeded(91);
  c.fillStyle = "#4c5650";
  c.fillRect(0, 0, TILE_W, LEVEL);
  for (let y = 0; y < LEVEL; y += 25) {
    c.fillStyle = `rgba(${rnd() > 0.5 ? "200,210,194" : "10,16,12"},${0.03 + rnd() * 0.06})`;
    c.fillRect(0, y, TILE_W, 25);
    c.fillStyle = "rgba(9,12,9,0.34)";
    c.fillRect(0, y, TILE_W, 1.5);
  }
  for (const x of [128, 332, 536]) {
    c.fillStyle = "rgba(9,12,9,0.5)";
    c.fillRect(x, 0, 2.4, LEVEL);
  }
  for (let x = 28; x < TILE_W; x += 101)
    for (let y = 38; y < LEVEL; y += 100) {
      c.fillStyle = "rgba(6,8,6,0.75)";
      c.beginPath();
      c.arc(x, y, 3.4, 0, TAU);
      c.fill();
    }
  // Beam between two levels
  const g = c.createLinearGradient(0, LEVEL - 40, 0, LEVEL);
  g.addColorStop(0, "#6b7469");
  g.addColorStop(0.7, "#3d463f");
  g.addColorStop(1, "#171c18");
  c.fillStyle = g;
  c.fillRect(0, LEVEL - 40, TILE_W, 40);
  c.fillStyle = "rgba(4,6,4,0.55)";
  c.fillRect(0, 0, TILE_W, 12);
  for (let x = 8; x < TILE_W; x += 26) {
    if (rnd() < 0.35) continue;
    const paint = `rgba(196,154,48,${0.1 + rnd() * 0.2})`;
    quad(c, [{ x, y: LEVEL - 30 }, { x: x + 13, y: LEVEL - 30 }, { x: x + 5, y: LEVEL - 14 }, { x: x - 8, y: LEVEL - 14 }], paint);
  }
  for (let i = 0; i < 17; i++) {
    const x = rnd() * TILE_W;
    const y = rnd() * 300;
    const len = 60 + rnd() * 160;
    const s = c.createLinearGradient(0, y, 0, y + len);
    const rgb = rnd() > 0.62 ? "112,56,24" : "6,11,8";
    s.addColorStop(0, `rgba(${rgb},0.5)`);
    s.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = s;
    c.fillRect(x, y, 3 + rnd() * 17, len);
  }
  weather(c, TILE_W, LEVEL, 1.2, rnd, 14);
  tile = el;
  return el;
}

const numbers = new Map<string, HTMLCanvasElement>();
function painted(text: string): HTMLCanvasElement {
  let el = numbers.get(text);
  if (!el) {
    const m = makeCanvas(320, 220);
    stencil(m.c, text, 160, 110, 176, 1, seeded(text.length * 7 + text.charCodeAt(0)), "#dcd5ba", 1);
    el = m.el;
    numbers.set(text, el);
  }
  return el;
}

/** Barred windows nobody looks out of any more. Drawn as lines, not as a stretched picture, so their edges stay straight. */
function openings(ctx: Ctx, proj: RoomProjection, top: number, near: boolean): void {
  const P = (x: number, y: number) => at(proj, { x: lerp(BL.x, BR.x, x / TILE_W), y: BL.y }, Math.min(EYE * 0.8, top - y));
  const pane = (x0: number, y0: number, x1: number, y1: number, fill: string) => quad(ctx, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], fill);
  if (P(0, 280).y < 0) return;
  for (const x of [66, 474]) {
    pane(x - 8, 128, x + 132, 280, "#5d665b");
    pane(x, 136, x + 124, 272, "#080908");
    if (!near) continue;
    for (let b = 14; b < 124; b += 24) pane(x + b, 136, x + b + 4, 272, "#47483c");
    pane(x - 8, 280, x + 132, 284, "#2a2f29");
  }
}

/**
 * Walls sliding past. `height` in levels, may be a fraction; every level carries its number.
 * `day` 0..1: how much of the sky already reaches down here.
 */
export function drawShaft(
  ctx: Ctx, w: number, h: number, proj: RoomProjection, height: number, surface: number, day: number
): void {
  ctx.fillStyle = "#050605";
  ctx.fillRect(-40, -40, w + 80, h + 80);
  const k = proj.baseScale;
  const v = voidPoint(proj);
  const img = wallTile();
  const last = Math.ceil(height) + 2;
  for (let L = Math.floor(height) - 5; L <= last; L++) {
    const top = (L - height) * LEVEL + 190;
    if (top - LEVEL > EYE * 0.72) continue;
    const n = Math.abs(L - height) < 1.6 ? 18 : 4;
    for (let j = 0; j < n; j++) {
      const h1 = Math.min(EYE * 0.8, top - (j * LEVEL) / n);
      const h0 = Math.min(EYE * 0.8, top - ((j + 1) * LEVEL) / n);
      const a = at(proj, BL, h1);
      const b = at(proj, BL, h0);
      if (b.y < 0 || a.y > h || b.y - a.y < 0.3) continue;
      const wide = (BR.x - BL.x) * nearness(h1) * k;
      ctx.drawImage(img, 0, (j * img.height) / n, img.width, img.height / n, a.x, a.y, wide, b.y - a.y + 0.8);
    }
    openings(ctx, proj, top, Math.abs(L - height) < 2.2);
    if (L >= 0 && L <= surface) {
      const z = (L - height) * LEVEL - 34;
      const p = at(proj, { x: 0, y: BL.y }, z);
      const s = nearness(z) * k * 0.62;
      if (p.y > -160 * s && s > 0.05) {
        ctx.globalAlpha = 0.72;
        ctx.drawImage(painted(String(L)), p.x - 160 * s, p.y - 110 * s, 320 * s, 220 * s);
        ctx.globalAlpha = 1;
      }
    }
  }
  // The wall goes under
  const g = ctx.createLinearGradient(0, at(proj, BL, 160).y, 0, v.y);
  g.addColorStop(0, `rgba(5,7,6,${0.62 - day * 0.3})`);
  g.addColorStop(0.18, `rgba(5,7,6,${0.34 - day * 0.16})`);
  g.addColorStop(0.42, "rgba(5,7,6,0.72)");
  g.addColorStop(0.66, "rgba(4,5,4,0.96)");
  g.addColorStop(1, "#030403");
  ctx.fillStyle = g;
  ctx.fillRect(-40, -40, w + 80, Math.max(0, v.y + 41));

  const far = 2.6;
  const R = Math.hypot(BL.x - VOID.x, BL.y - VOID.y) * k;
  const lit = ctx.createRadialGradient(v.x, v.y, R * 0.2, v.x, v.y, R * 1.5);
  lit.addColorStop(0, "#030403");
  lit.addColorStop(0.34, "#0d100e");
  lit.addColorStop(0.62, "#262d28");
  lit.addColorStop(0.8, "#39423b");
  lit.addColorStop(1, "#20261f");
  const out = (p: Pt) => pic(proj, VOID.x + (p.x - VOID.x) * far, VOID.y + (p.y - VOID.y) * far);
  quad(ctx, [v, out(BL), out(FL)], lit);
  quad(ctx, [v, out(BR), out(FR)], lit);
  quad(ctx, [v, out(FL), out(FR)], lit);
  quad(ctx, [v, out(FL), out(FR)], "rgba(4,6,4,0.45)");
  // Joints running down the walls, and ledges going past
  for (const t of [0.34, 0.68])
    for (const [a, b] of [[BL, FL], [BR, FR]] as const) seg(ctx, v, out(mix(a, b, t)), "rgba(8,11,8,0.6)", 2.2 * k);
  for (const t of [0.25, 0.5, 0.75]) seg(ctx, v, out(mix(FL, FR, t)), "rgba(8,11,8,0.6)", 2.2 * k);
  for (let L = Math.floor(height) - 9; L <= last; L++) {
    const top = (L - height) * LEVEL + 190;
    if (top > EYE * 0.8) continue;
    const s = nearness(top);
    const dim = clamp01((s - 0.16) * 1.6);
    if (dim <= 0) continue;
    // Dark mouths of the cells that used to be served from here
    if (s > 0.24)
      for (const [a, b] of [[BL, FL], [BR, FR]] as const) {
        const p = mix(a, b, 0.4);
        const q = mix(a, b, 0.62);
        const h1 = top - 128;
        const h0 = top - 262;
        quad(ctx, [at(proj, p, h1), at(proj, q, h1), at(proj, q, h0), at(proj, p, h0)], `rgba(3,4,3,${0.9 * dim})`, `rgba(120,128,112,${0.34 * dim})`, 2.4 * k * s);
      }
    const line = [at(proj, BL, top), at(proj, FL, top), at(proj, FR, top), at(proj, BR, top)];
    for (const [col, lw, up] of [[`rgba(6,8,6,${0.7 * dim})`, 7, 0], [`rgba(172,182,160,${0.34 * dim})`, 2, 4]] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw * k * s;
      ctx.beginPath();
      line.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y - up * k * s) : ctx.moveTo(p.x, p.y - up * k * s)));
      ctx.stroke();
    }
  }
  for (const p of [BL, BR]) seg(ctx, v, out(p), "rgba(4,6,4,0.75)", 3.4 * k);
}

/* ---------------- the deck ---------------- */

interface Baked {
  el: HTMLCanvasElement;
  ox: number;
  oy: number;
  w: number;
  h: number;
  base: number;
}
let deck: Baked | null = null;

function deckRing(proj: RoomProjection, grow = 1, z = 0): Pt[] {
  const out: Pt[] = [];
  const r = 1.082 * grow;
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    out.push(worldToScreen(Math.cos(a) * DECK_RX * r, Math.sin(a) * DECK_RY * r, proj, z));
  }
  return out;
}

function paintDeck(base: number, dpr: number): Baked {
  const w = 720 * base;
  const h = 560 * base;
  const { el, c } = makeCanvas(w * dpr, h * dpr);
  c.scale(dpr, dpr);
  c.lineJoin = "round";
  const k = base;
  const proj: RoomProjection = { cx: w / 2, cy: h * 0.5, baseScale: base, camX: 0, camY: 0 };
  const P = (x: number, y: number, z = 0) => worldToScreen(x, y, proj, z);
  const rnd = seeded(1311);
  const ring = deckRing(proj);
  const low = deckRing(proj, 0.985, -34);

  // Girders under it, swallowed by the dark
  for (const x of [-150, 0, 150]) {
    const a = P(x, 176, -30);
    const g = c.createLinearGradient(0, a.y, 0, a.y + 34 * k);
    g.addColorStop(0, "#23261f");
    g.addColorStop(1, "rgba(8,10,8,0)");
    c.fillStyle = g;
    c.fillRect(a.x - 9 * k, a.y, 18 * k, 34 * k);
  }
  for (const i of [7, 3, 0, 2, 1]) {
    const j = (i + 1) % 8;
    const front = i === 1;
    const g = c.createLinearGradient(0, ring[i].y, 0, low[i].y + 4 * k);
    g.addColorStop(0, front ? "#54574a" : "#3b3e35");
    g.addColorStop(0.35, front ? "#34372e" : "#24271f");
    g.addColorStop(1, "#0c0e0b");
    quad(c, [ring[i], ring[j], low[j], low[i]], g, "#080908", 1.8 * k);
    const n = front ? 9 : 5;
    for (let t = 0.5; t < n; t++) {
      const p = mix(ring[i], ring[j], t / n);
      c.fillStyle = "#0a0b09";
      c.beginPath();
      c.arc(p.x, p.y + 17 * k, 3.4 * k, 0, TAU);
      c.fill();
      c.fillStyle = "rgba(206,202,178,0.45)";
      c.beginPath();
      c.arc(p.x - 0.7 * k, p.y + 16 * k, 1.8 * k, 0, TAU);
      c.fill();
      if (rnd() > 0.5) {
        c.fillStyle = "rgba(122,60,26,0.4)";
        c.fillRect(p.x - 1.6 * k, p.y + 19 * k, 3.2 * k, 12 * k);
      }
    }
  }
  const steel = c.createLinearGradient(0, ring[5].y, 0, ring[1].y);
  steel.addColorStop(0, "#333830");
  steel.addColorStop(0.5, "#5a6055");
  steel.addColorStop(1, "#6d7265");
  quad(c, ring, steel, "#080908", 2.2 * k);
  c.save();
  trace(c, ring);
  c.clip();
  // Chequer plates, bolted down in no particular hurry
  const xs = [-300, -196, -66, 66, 196, 300];
  const ys = [-200, -104, 0, 104, 200];
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 4; j++) {
      const t = rnd();
      quad(
        c, [P(xs[i], ys[j]), P(xs[i + 1], ys[j]), P(xs[i + 1], ys[j + 1]), P(xs[i], ys[j + 1])],
        t > 0.5 ? `rgba(206,212,192,${(t - 0.5) * 0.16})` : `rgba(8,12,9,${(0.5 - t) * 0.4})`
      );
    }
  for (let row = 0; row < 35; row++)
    for (let i = 0; i < 33; i++) {
      const p = P(-290 + i * 18 + (row % 2) * 9, -190 + row * 11);
      const s = 3.3 * k;
      const d = (row + i) % 2 ? 0.5 : -0.5;
      seg(c, { x: p.x - s, y: p.y - s * d }, { x: p.x + s, y: p.y + s * d }, "rgba(10,13,10,0.34)", 2 * k);
      seg(c, { x: p.x - s, y: p.y - s * d - 0.9 * k }, { x: p.x + s, y: p.y + s * d - 0.9 * k }, "rgba(214,220,200,0.13)", k);
    }
  for (const x of xs.slice(1, -1)) seg(c, P(x, -200), P(x, 200), "rgba(7,9,7,0.75)", 2.6 * k);
  for (const y of ys.slice(1, -1)) seg(c, P(-300, y), P(300, y), "rgba(7,9,7,0.75)", 2.6 * k);
  c.fillStyle = "#14160f";
  for (const x of xs.slice(1, -1))
    for (const y of ys.slice(1, -1))
      for (const [dx, dy] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
        const p = P(x + dx, y + dy);
        c.beginPath();
        c.arc(p.x, p.y, 2.2 * k, 0, TAU);
        c.fill();
      }
  // Where everybody has stood, night after night
  for (let i = 0; i < 24; i++) {
    const p = P((rnd() - 0.5) * 460, (rnd() - 0.5) * 300);
    const r = (8 + rnd() * 34) * k;
    c.fillStyle = rnd() > 0.5 ? `rgba(98,48,20,${0.07 + rnd() * 0.15})` : `rgba(9,12,9,${0.08 + rnd() * 0.2})`;
    c.beginPath();
    c.ellipse(p.x, p.y, r, r * 0.6, rnd(), 0, TAU);
    c.fill();
  }
  weather(c, w, h, k * 1.2, rnd, 12);
  c.restore();
  // Edge: warning paint, worn through at the front where people went over
  const inner = deckRing(proj, 0.945);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    const n = i === 1 || i === 5 ? 13 : 7;
    for (let t = 0; t < n; t++) {
      const a = (0.08 + rnd() * 0.42) * (i === 1 ? Math.abs(t - 6) / 6 : 1);
      if (a < 0.1) continue;
      quad(
        c, [mix(ring[i], ring[j], (t + 0.1) / n), mix(ring[i], ring[j], (t + 0.6) / n), mix(inner[i], inner[j], (t + 0.72) / n), mix(inner[i], inner[j], (t + 0.22) / n)],
        `rgba(200,156,44,${a})`
      );
    }
    seg(c, ring[i], ring[j], i === 1 || i === 2 ? "rgba(226,224,200,0.5)" : "rgba(214,214,192,0.3)", 2 * k);
  }
  // Rail around the back. The front never had one
  const spots: [number, number][] = [[3, 0.3], [3, 0.9], [4, 0.5], [5, 0.02], [5, 0.34], [5, 0.66], [5, 0.98], [6, 0.5], [7, 0.1], [7, 0.7]];
  const rail = spots.map(([i, t]) => mix(ring[i], ring[(i + 1) % 8], t));
  for (let i = 0; i < rail.length; i++) {
    const p = rail[i];
    seg(c, p, { x: p.x, y: p.y - 44 * k }, "#0a0b09", 7 * k);
    seg(c, p, { x: p.x, y: p.y - 44 * k }, "#59594b", 3.6 * k);
    if (!i) continue;
    const q = rail[i - 1];
    for (const z of [22, 42]) {
      c.beginPath();
      c.moveTo(q.x, q.y - z * k);
      c.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - (z - 7) * k, p.x, p.y - z * k);
      c.strokeStyle = "#0a0b09";
      c.lineWidth = 4 * k;
      c.stroke();
      c.strokeStyle = "#6d6a58";
      c.lineWidth = 1.7 * k;
      c.stroke();
    }
  }
  return { el, ox: proj.cx, oy: proj.cy, w, h, base };
}

export function drawDeck(ctx: Ctx, proj: RoomProjection, dpr: number): void {
  const want = proj.baseScale;
  if (!deck || deck.base < want * 0.7 || deck.base > want * 2.2) deck = paintDeck(want, Math.max(1.2, dpr));
  const z = want / deck.base;
  const m = worldToScreen(0, 0, proj);
  ctx.drawImage(deck.el, m.x - deck.ox * z, m.y - deck.oy * z, deck.w * z, deck.h * z);
}

/** What was left of dinner. A few more bones for every plate that went down. */
export function drawScraps(ctx: Ctx, proj: RoomProjection, n: number): void {
  const rnd = seeded(5);
  for (let i = 0; i < Math.min(14, n); i++) {
    const a = rnd() * TAU;
    const d = 0.25 + rnd() * 0.65;
    const p = worldToScreen(Math.cos(a) * d * 230, Math.sin(a) * d * 146, proj);
    const s = p.scale;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rnd() * 3);
    ctx.lineCap = "round";
    seg(ctx, { x: -6 * s, y: 0 }, { x: 6 * s, y: 0 }, "#12130f", 5 * s);
    seg(ctx, { x: -6 * s, y: 0 }, { x: 6 * s, y: 0 }, "#77725c", 2.8 * s);
    ctx.fillStyle = "#77725c";
    for (const x of [-7, 7])
      for (const y of [-1.7, 1.7]) {
        ctx.beginPath();
        ctx.arc(x * s, y * s, 2.2 * s, 0, TAU);
        ctx.fill();
      }
    ctx.restore();
  }
}

/* ---------------- the cables: the lives of the inmates ---------------- */

export type Strain = 0 | 1 | 2;

export interface CableState {
  count: number;
  snapped: number;
  /** 0 = calm, 1 = straining, 2 = about to let go. */
  strain: Strain;
  /** ms since the newest one broke, or null when nobody is watching it break. */
  breaking: number | null;
}

/** Which side goes first: alternating, so the deck ends up hanging by the other one. */
export const cableSide = (i: number): 1 | -1 => (i % 2 ? -1 : 1);

function rope(ctx: Ctx, a: Pt, b: Pt, bend: number, w: number, strain: Strain): void {
  const path = (o = 0) => {
    ctx.beginPath();
    ctx.moveTo(a.x + o, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2 + bend + o, (a.y + b.y) / 2, b.x + o, b.y);
    ctx.stroke();
  };
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#0a0b09";
  ctx.lineWidth = w * 1.5;
  path();
  ctx.strokeStyle = strain === 2 ? "#a3593a" : strain ? "#8a7456" : "#77745f";
  ctx.lineWidth = w;
  path();
  // Strands
  ctx.setLineDash([w * 0.55, w * 0.75]);
  ctx.strokeStyle = "rgba(14,14,10,0.7)";
  ctx.lineWidth = w * 0.8;
  path();
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(232,228,206,0.4)";
  ctx.lineWidth = w * 0.2;
  path(-w * 0.24);
}

function frayed(ctx: Ctx, p: Pt, dir: number, k: number, time: number, n = 7): void {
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

/** Masts on the deck. Drawn with the deck, before anybody in front of them. */
export function drawMasts(ctx: Ctx, proj: RoomProjection): void {
  for (const side of [-1, 1]) {
    const b = worldToScreen(side * MAST.x, MAST.y, proj);
    const s = b.scale;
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

/** The scale bolted to the front of the deck. Three colours, no numbers. `at` 0..1 is the needle. */
export function drawScale(ctx: Ctx, proj: RoomProjection, at: number): void {
  const p = worldToScreen(0, 172, proj, -14);
  const k = proj.baseScale;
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

/** `part`: when the deck has let go, its stubs fall with it and the rest stays above. */
export function drawLiftCables(
  ctx: Ctx, proj: RoomProjection, c: CableState, time: number, part: "ALL" | "STUBS" | "ABOVE" = "ALL"
): void {
  const still = reducedMotion();
  const k = proj.baseScale;
  const v = voidPoint(proj);
  for (let i = 0; i < c.count; i++) {
    const side = cableSide(i);
    const b = worldToScreen(side * MAST.x, MAST.y, proj, MAST.z + 5);
    // Up along the shaft: away from the point everything falls to
    const up = { x: v.x + (b.x - v.x) * 2.4, y: v.y + (b.y - v.y) * 2.4 };
    const w = 8.6 * k;
    if (i >= c.snapped) {
      const hum = still ? 0 : c.strain ? Math.sin(time * (c.strain === 2 ? 0.19 : 0.1) + i) * (c.strain === 2 ? 5.6 : 2.6) * k : Math.sin(time * 0.0016 + i) * 0.8 * k;
      rope(ctx, b, up, hum, w * (c.strain === 2 ? 0.86 : 1), c.strain);
      // One strand has already had enough
      if (c.strain) frayed(ctx, mix(b, up, 0.16), side > 0 ? -0.5 : -2.6, k * 0.62, time, 3);
      if (c.strain === 2) {
        // Then a few more, and they do not hold still
        const j = still ? 0 : Math.sin(time * 0.05 + i * 2) * 0.25;
        frayed(ctx, mix(b, up, 0.3), (side > 0 ? -2.5 : -0.6) + j, k * 0.9, time * 6, 5);
        frayed(ctx, mix(b, up, 0.09), (side > 0 ? -0.3 : -2.8) - j, k * 0.8, time * 6, 4);
        const beat = (time * 0.0017 + i * 0.5) % 1;
        if (!still && beat < 0.4) {
          const q = mix(b, up, 0.3);
          for (let n = 0; n < 6; n++) {
            const f = beat / 0.4;
            ctx.fillStyle = `rgba(255,${190 - f * 80},${96 - f * 50},${0.9 * (1 - f)})`;
            ctx.fillRect(q.x + Math.cos(n * 1.3 + i) * 34 * f * k, q.y + (Math.sin(n * 1.3) * 16 * f + 70 * f * f) * k, 2.8 * k, 2.8 * k);
          }
        }
      }
      continue;
    }
    const fresh = i === c.snapped - 1 ? c.breaking : null;
    if (fresh !== null && fresh < 900) {
      const t = fresh / 900;
      // Lower end whips over the deck, upper end is snatched into the dark
      const a = lerp(-1.57 + side * 0.36, -1.57 + side * 2.5, 1 - (1 - t) ** 3) + Math.sin(t * 22) * 0.3 * (1 - t);
      const len = (150 - t * 86) * k;
      const tip = { x: b.x + Math.cos(a) * len, y: b.y + Math.sin(a) * len };
      rope(ctx, b, tip, Math.sin(t * 17) * 78 * k * (1 - t), w, 0);
      frayed(ctx, tip, a, k, time * 9);
      const p = mix(b, up, 0.2 + t * 1.1);
      rope(ctx, p, up, Math.sin(t * 26) * 90 * k * (1 - t), w, 0);
      frayed(ctx, p, 1.57, k, time * 7);
      if (!still && t < 0.5) {
        const f = t * 2;
        const q = mix(b, up, 0.2);
        for (let n = 0; n < 16; n++) {
          const ang = n * 0.41 + 0.2;
          ctx.fillStyle = `rgba(255,${220 - f * 110},${120 - f * 60},${1 - f})`;
          ctx.fillRect(q.x + Math.cos(ang) * (70 + (n % 4) * 40) * f * k, q.y + (Math.sin(ang) * 60 * f + 130 * f * f) * k, 3.4 * k, 3.4 * k);
        }
      }
      continue;
    }
    // Gone for good: a stub on the mast and the rest of it swinging above
    if (part !== "ABOVE") frayed(ctx, b, -1.57 + side * 0.9, k * 1.05, time);
    if (part === "STUBS") continue;
    const sw = still ? 0 : Math.sin(time * 0.0012 + i);
    const p = mix(b, up, 0.3);
    p.x += sw * 13 * k;
    rope(ctx, p, up, sw * -8 * k, w, 0);
    frayed(ctx, p, 1.57 + sw * 0.1, k, time);
  }
}

/* ---------------- accusations ---------------- */

const BONE = "#e4e0d3";
const SIGNAL = "#b8c94a";
const BLOOD = "#c62828";

/** From the tip of the finger to the chest it is meant for. `fade` 0..1: the arm is coming down. */
export function drawAccusation(
  ctx: Ctx, proj: RoomProjection, from: Actor, to: Actor, style: "MINE" | "DOOMED" | "NORMAL", time: number, fade = 0
): void {
  const base = worldToScreen(from.x, from.y, proj, from.z);
  const s = base.scale * from.look.heightScale;
  const b = worldToScreen(to.x, to.y, proj, 42);
  const ax = (b.x - base.x) / s;
  const ay = (b.y - base.y) / s + 49;
  const l = Math.hypot(ax, ay) || 1;
  const a = { x: base.x + (ax / l) * 41 * s, y: base.y + (-49 + (ay / l) * 38) * s };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 26 * s) return;
  const ux = dx / len;
  const uy = dy / len;
  const color = style === "DOOMED" ? BLOOD : style === "MINE" ? SIGNAL : BONE;
  const drop = fade * fade * 60 * s;
  const end = len - 20 * s;
  const w = (style === "DOOMED" ? 5.4 : 4) * s;
  ctx.save();
  ctx.globalAlpha *= 1 - fade;
  // Dashes crawl toward the accused
  ctx.lineCap = "butt";
  ctx.setLineDash([12 * s, 6 * s]);
  ctx.lineDashOffset = reducedMotion() ? 0 : -time * 0.03 * s;
  for (const [col, lw] of [["rgba(8,9,8,0.78)", w + 3.4 * s], [color, w]] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + drop * 0.3);
    ctx.lineTo(a.x + ux * (end - 12 * s), a.y + uy * (end - 12 * s) + drop);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const x = a.x + ux * (end + 5 * s);
  const y = a.y + uy * (end + 5 * s) + drop;
  const h = (style === "DOOMED" ? 21 : 17) * s;
  ctx.lineJoin = "round";
  quad(
    ctx, [{ x, y }, { x: x - ux * h - uy * h * 0.56, y: y - uy * h + ux * h * 0.56 }, { x: x - ux * h * 0.72, y: y - uy * h * 0.72 }, { x: x - ux * h + uy * h * 0.56, y: y - uy * h - ux * h * 0.56 }],
    color, "rgba(8,9,8,0.85)", 2 * s
  );
  ctx.restore();
}

/* ---------------- light ---------------- */

/** Everything outside one narrow cone goes dark. */
export function drawCone(ctx: Ctx, w: number, h: number, x: number, y: number, r: number, amount: number): void {
  if (amount <= 0) return;
  const g = ctx.createRadialGradient(x, y - r * 0.2, r * 0.45, x, y - r * 0.2, r * 2.6);
  g.addColorStop(0, "rgba(4,5,4,0)");
  g.addColorStop(0.3, `rgba(4,5,4,${0.5 * amount})`);
  g.addColorStop(1, `rgba(4,5,4,${0.9 * amount})`);
  ctx.fillStyle = g;
  ctx.fillRect(-40, -40, w + 80, h + 80);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    const n = 0.55 + i * 0.16;
    quad(ctx, [{ x: x - r * 0.16 * n, y: -10 }, { x: x + r * 0.16 * n, y: -10 }, { x: x + r * 0.72 * n, y: y + r * 0.1 }, { x: x - r * 0.72 * n, y: y + r * 0.1 }], `rgba(190,200,176,${0.026 * amount})`);
  }
  ctx.restore();
  glowAt(ctx, x, y, r, "COLD", 0.3 * amount, 0.5);
}

/* ---------------- how it ends ---------------- */

export interface Focus {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Sky, for the first time. The deck goes on top of this. `t` seconds since the end. */
export function drawDawn(ctx: Ctx, w: number, h: number, f: Focus, proj: RoomProjection): void {
  const k = proj.baseScale;
  const horizon = proj.cy - 208 * k;
  const sun = { x: f.x + f.w * 0.62, y: horizon - 34 * k };
  const g = ctx.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, "#5f5f4e");
  g.addColorStop(0.55, "#a69c78");
  g.addColorStop(1, "#eedfae");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  glowAt(ctx, sun.x, sun.y, 520 * k, "DAY", 0.75);
  ctx.fillStyle = "#fff6d8";
  ctx.beginPath();
  ctx.arc(sun.x, sun.y, 34 * k, 0, TAU);
  ctx.fill();
  // Hills, then the yard nobody has crossed in years
  const rnd = seeded(12);
  for (const [col, up, step] of [["#a3966f", 40, 90], ["#766e55", 20, 60]] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 4);
    for (let x = 0; x <= w + step * k; x += step * k) ctx.lineTo(x, horizon - rnd() * up * k);
    ctx.lineTo(w, horizon + 6);
    ctx.closePath();
    ctx.fill();
  }
  const yard = ctx.createLinearGradient(0, horizon, 0, h);
  yard.addColorStop(0, "#b8ab83");
  yard.addColorStop(0.35, "#7c7560");
  yard.addColorStop(1, "#33322a");
  ctx.fillStyle = yard;
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = "rgba(30,28,20,0.2)";
    ctx.fillRect(0, horizon + (h - horizon) * ((i + 1) / 7) ** 2, w, 1 + i * 0.4);
  }
  for (let i = -9; i <= 9; i++) seg(ctx, { x: sun.x + i * 34 * k, y: horizon }, { x: sun.x + i * 260 * k, y: h }, "rgba(30,28,20,0.16)", 1.4);
  // Headframe against the light
  const top = proj.cy - 470 * k;
  for (const s of [-1, 1]) {
    const a = worldToScreen(s * 330, -60, proj);
    seg(ctx, a, { x: proj.cx + s * 250 * k, y: top }, "#26241c", 17 * k);
    seg(ctx, { x: a.x - s * 3 * k, y: a.y }, { x: proj.cx + s * 247 * k, y: top }, "rgba(238,222,174,0.35)", 3 * k);
  }
  seg(ctx, { x: proj.cx - 275 * k, y: top + 26 * k }, { x: proj.cx + 275 * k, y: top + 26 * k }, "#26241c", 24 * k);
  // Mouth of the shaft around the deck, still black
  quad(ctx, deckRing(proj, 1.22), "#5a5646", "#2b2a21", 3 * k);
  quad(ctx, deckRing(proj, 1.13), "#080908");
}

export function drawRays(ctx: Ctx, f: Focus, proj: RoomProjection, t: number): void {
  const k = proj.baseScale;
  const sun = { x: f.x + f.w * 0.62, y: proj.cy - 242 * k };
  const sway = reducedMotion() ? 0 : t;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 9; i++) {
    const a = 0.35 + i * 0.3 + Math.sin(sway * 0.2 + i) * 0.03;
    const l = 900 * k;
    quad(ctx, [sun, { x: sun.x + Math.cos(a) * l, y: sun.y + Math.sin(a) * l }, { x: sun.x + Math.cos(a + 0.1) * l, y: sun.y + Math.sin(a + 0.1) * l }], "rgba(255,238,188,0.05)");
  }
  ctx.restore();
}

/** Long morning shadows pointing at the viewer. */
export function drawLongShadow(ctx: Ctx, proj: RoomProjection, a: Actor): void {
  const p = worldToScreen(a.x, a.y, proj);
  const s = p.scale;
  quad(ctx, [{ x: p.x - 13 * s, y: p.y }, { x: p.x + 13 * s, y: p.y }, { x: p.x - 18 * s, y: p.y + 118 * s }, { x: p.x - 56 * s, y: p.y + 118 * s }], "rgba(16,14,8,0.34)");
}

/** The same moment for everybody who did not get out: a square of day, far up, getting smaller. */
export function drawLeftBelow(ctx: Ctx, w: number, h: number, f: Focus, t: number, survivors: number): void {
  ctx.fillStyle = "#060706";
  ctx.fillRect(0, 0, w, h);
  const c = { x: f.x + f.w * 0.5, y: f.y + f.h * 0.4 };
  const unit = Math.min(f.w, f.h);
  const r0 = unit * 0.105;
  const box = (r: number): Pt[] => [{ x: c.x - r, y: c.y - r * 0.8 }, { x: c.x + r, y: c.y - r * 0.8 }, { x: c.x + r, y: c.y + r * 0.8 }, { x: c.x - r, y: c.y + r * 0.8 }];
  const g = ctx.createRadialGradient(c.x, c.y, r0, c.x, c.y, unit * 0.95);
  g.addColorStop(0, "#8f8a70");
  g.addColorStop(0.16, "#4d4f43");
  g.addColorStop(0.45, "#1d201b");
  g.addColorStop(1, "#070807");
  const o = box(Math.max(w, h) * 1.1);
  const q = box(r0);
  quad(ctx, o, g);
  quad(ctx, [o[3], o[2], q[2], q[3]], "rgba(3,4,3,0.4)");
  quad(ctx, [o[0], o[3], q[3], q[0]], "rgba(3,4,3,0.2)");
  for (let i = 1; i < 9; i++) {
    const r = r0 * 1.42 ** i;
    quad(ctx, box(r), undefined, `rgba(6,8,6,${0.75 - i * 0.05})`, 1.4 + i * 0.9);
    quad(ctx, box(r * 1.02), undefined, `rgba(222,214,180,${0.3 / i})`, 1 + i * 0.3);
    if (i > 1)
      for (const s of [-1, 1]) {
        const x0 = c.x + s * r;
        const x1 = c.x + s * r * 1.26;
        quad(ctx, [{ x: x0, y: c.y - r * 0.24 }, { x: x1, y: c.y - r * 0.3 }, { x: x1, y: c.y + r * 0.3 }, { x: x0, y: c.y + r * 0.24 }], "rgba(3,4,3,0.8)");
      }
  }
  for (let i = 0; i < 4; i++) seg(ctx, q[i], o[i], "rgba(4,5,4,0.8)", 3);
  glowAt(ctx, c.x, c.y, unit * 0.62, "DAY", 0.62);
  quad(ctx, q, "#fbf0cd");
  // The deck that left without you
  const s = r0 / 62;
  const up = Math.min(1, t / 6);
  ctx.save();
  ctx.translate(c.x, c.y + (1 - up) * 10 * s);
  ctx.scale(s * (1.1 - up * 0.3), s * (1.1 - up * 0.3));
  ctx.fillStyle = "#1b1a14";
  ctx.beginPath();
  ctx.ellipse(0, 8, 40, 22, 0, 0, TAU);
  ctx.fill();
  for (const x of [-38, 38]) seg(ctx, { x, y: 6 }, { x: x * 1.1, y: -50 }, "#1b1a14", 3);
  for (let i = 0; i < survivors; i++) {
    const x = (i - (survivors - 1) / 2) * Math.min(14, 60 / survivors);
    ctx.beginPath();
    ctx.arc(x, -21 - (i % 2) * 2, 4.4, 0, TAU);
    ctx.ellipse(x, -6, 5.6, 13, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  // Dust sinking through the light
  if (!reducedMotion())
    for (let i = 0; i < 26; i++) {
      const life = (t * 0.07 + i * 0.137) % 1;
      const r = unit * (0.1 + life * 0.62);
      const d = 1 + life * 2.6;
      ctx.fillStyle = `rgba(238,228,190,${0.32 * Math.sin(life * Math.PI)})`;
      ctx.fillRect(c.x + Math.cos(i * 2.4) * r, c.y + Math.sin(i * 2.4) * r * 0.8, d, d);
    }
}

/** Nothing on the end of it any more. */
export function drawBrokenCables(ctx: Ctx, f: Focus, k: number, t: number): void {
  const still = reducedMotion();
  const swing = still ? 0.06 : Math.sin(t * 0.9) * (0.06 + 0.14 * Math.exp(-t * 0.1));
  const x = f.x + f.w * 0.5;
  glowAt(ctx, x, f.y + f.h * 0.1, f.h * 0.75, "COLD", 0.24);
  for (const [dx, len, ph] of [[-88, 0.62, 0], [104, 0.4, 1.4]] as const) {
    const a = swing * (ph ? -0.7 : 1);
    const L = f.y + f.h * len + 20;
    const top = { x: x + dx * k, y: -20 };
    const p = { x: top.x + Math.sin(a) * L, y: top.y + Math.cos(a) * L };
    rope(ctx, top, p, -a * 90 * k, 11 * k, 0);
    frayed(ctx, p, 1.57 - a, k * 1.6, t * 1000, 9);
    const n = ((t + ph) % 3.1) / 0.35;
    if (still || n > 1) continue;
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(255,${206 - n * 90},110,${1 - n})`;
      ctx.fillRect(p.x + Math.cos(i * 0.9) * 34 * n * k, p.y + (Math.sin(i * 0.9) * 16 * n + 70 * n * n) * k, 2.4 * k, 2.4 * k);
    }
  }
}

/** The lift comes down with nothing holding it: 0 = still, then faster than anybody can jump. */
export const dropDepth = (ms: number): number => (ms <= 0 ? 0 : 0.0021 * ms * ms);
/** A body over the edge. */
export const fallDepth = (ms: number): number => (ms <= 0 ? 0 : 0.0016 * ms * ms);

/** Levels climbed so far, 0..1, through the whole climb. */
export function climbCurve(ms: number, total: number, strained: boolean): number {
  const t = clamp01(ms / total);
  if (!strained) return ease(t);
  // Five heaves, and it slips back a little after each
  const n = 5;
  const i = Math.min(n - 1, Math.floor(t * n));
  const f = t * n - i;
  return (i + ramp(f, 0.05, 0.6) * 1.1 - ramp(f, 0.68, 1) * 0.1) / n;
}
