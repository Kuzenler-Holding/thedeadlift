/** Everything drawn on top of the world: names, speech, floating words, arrows, darkness, gas. */

import { reducedMotion } from "./cellPhysics";

type Ctx = CanvasRenderingContext2D;
const BONE = "#e4e0d3";
const STENCIL = "#858479";
const BLOOD = "#c62828";

let families: { mono: string; display: string } | null = null;

/** Canvas ignores CSS variables in `ctx.font`, so resolve the page's families once. */
export function font(weight: number, px: number, kind: "mono" | "display" = "mono"): string {
  if (!families) {
    const css = getComputedStyle(document.body);
    const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    families = {
      mono: `${read("--font-mono", "monospace")}, monospace`,
      display: `${read("--font-display", "Impact")}, Impact, sans-serif`,
    };
  }
  return `${weight} ${px}px ${families[kind]}`;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : v < lo ? lo : v > hi ? hi : v);

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/* ---------------- names ---------------- */

export interface Tag {
  /** Middle of the head's crown on screen. */
  x: number;
  y: number;
  text: string;
  color: string;
  size?: number;
  /** Fingers pointing at this head. */
  count?: number;
  doomed?: boolean;
  /** Their voice is heard right now. */
  voice?: boolean;
  /** An arrow on top: my job could be used on them. HOT = right now. */
  mark?: "COLD" | "HOT";
  /** Written under the feet, so names give way downwards. */
  under?: boolean;
}

/** Names that move over instead of lying on top of each other, and never leave the free area. */
export function drawTags(ctx: Ctx, tags: Tag[], area: Box, time = 0): Box[] {
  const placed: Box[] = [];
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  for (const t of [...tags].sort((a, b) => b.y - a.y)) {
    const size = t.size ?? 13;
    ctx.font = font(700, size);
    const mark = t.voice ? size + 3 : 0;
    const w = ctx.measureText(t.text).width + 8 + mark;
    const h = size + 3;
    const box: Box = {
      x: clamp(t.x - w / 2, area.x + 2, area.x + area.w - w - 2),
      y: clamp(t.y - size, area.y + 2, area.y + area.h - h), w, h,
    };
    for (let guard = 0; guard < 8; guard++) {
      const hit = placed.find((p) => overlap(p, box) > 0);
      if (!hit) break;
      box.y = t.under ? hit.y + hit.h + 0.5 : hit.y - h - 0.5;
    }
    placed.push(box);
    const cx = box.x + (w + mark) / 2;
    const base = box.y + size - 0.5;
    if (mark) voiceMark(ctx, box.x + 4, box.y + h / 2, size, time);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(8,9,8,0.88)";
    ctx.strokeText(t.text, cx, base);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, cx, base);
    if (t.count) {
      const bh = size + 9;
      const txt = String(t.count);
      ctx.font = font(400, size + 6, "display");
      const bw = Math.max(bh, ctx.measureText(txt).width + 12);
      const badge: Box = { x: cx - bw / 2, y: box.y - bh - 1, w: bw, h: bh };
      ctx.fillStyle = t.doomed ? BLOOD : "#161814";
      ctx.fillRect(badge.x, badge.y, bw, bh);
      ctx.strokeStyle = t.doomed ? BONE : STENCIL;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(badge.x, badge.y, bw, bh);
      ctx.fillStyle = BONE;
      ctx.fillText(txt, cx, badge.y + bh - 5);
      placed.push(badge);
    } else if (t.mark) drawJobMark(ctx, cx, box.y - 1, size, t.mark === "HOT", time);
  }
  return placed;
}

/** "This one, if you like": an arrow over a head your job could be used on. Lit once a press would do it. */
export function drawJobMark(ctx: Ctx, x: number, y: number, size: number, lit: boolean, time: number): void {
  const bob = reducedMotion() ? 0 : Math.abs(Math.sin(time * (lit ? 0.0075 : 0.003))) * size * (lit ? 0.55 : 0.25);
  const s = size * (lit ? 1.35 : 0.95);
  const top = y - s * 1.1 - bob;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.8, top);
  ctx.lineTo(x, top + s * 0.24);
  ctx.lineTo(x + s * 0.8, top);
  ctx.lineTo(x, top + s * 1.05);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(8,9,8,0.9)";
  ctx.stroke();
  ctx.fillStyle = lit ? "#d4a72c" : "#a9a698";
  ctx.fill();
}

/** Three bars moving with a voice. */
function voiceMark(ctx: Ctx, x: number, y: number, size: number, time: number): void {
  const w = Math.max(2, size * 0.2);
  for (const [color, grow] of [["rgba(8,9,8,0.88)", 1.7], [BONE, 0]] as const) {
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      const h = size * (0.42 + 0.5 * Math.abs(Math.sin(time * (0.011 + i * 0.003) + i * 1.9)));
      ctx.fillRect(x + i * w * 1.65 - grow, y - h / 2 - grow, w + grow * 2, h + grow * 2);
    }
  }
}

/* ---------------- speech ---------------- */

export interface Bubble {
  /** Never higher than this. */
  top?: number;
  key: string;
  /** Mouth of the speaker on screen. */
  x: number;
  y: number;
  /** Whoever says it: in a crowd the tail alone does not tell. */
  who?: string;
  text: string;
  alpha: number;
  /** A voice from the shaft: grey, and it belongs to nobody you can see. */
  far?: boolean;
}

interface Setting {
  lines: string[];
  w: number;
  h: number;
  /** Slot the bubble settled in, so it does not hop about while people move. */
  slot: number;
}
const settings = new Map<string, Setting>();

function setText(ctx: Ctx, b: Bubble, maxW: number): Setting {
  const key = `${b.key}|${b.who ?? ""}|${b.text}|${Math.round(maxW)}`;
  const hit = settings.get(key);
  if (hit) return hit;
  if (settings.size > 60) settings.clear();
  const lines: string[] = [];
  let cur = "";
  for (const word of b.text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > 4) {
    lines.length = 4;
    lines[3] = `${lines[3].slice(0, 22)}…`;
  }
  if (b.who) lines.unshift(b.who);
  const out = { lines, w: Math.max(...lines.map((l) => ctx.measureText(l).width)) + 18, h: lines.length * 16 + 11, slot: -1 };
  settings.set(key, out);
  return out;
}

/** Places to try, as (sideways, upward) steps of the bubble's own size. */
const SLOTS: readonly (readonly [number, number])[] = [
  [0, 0], [-0.55, 0], [0.55, 0], [0, 1], [-0.6, 1], [0.6, 1], [0, 2], [-1.05, 0], [1.05, 0], [-0.6, 2], [0.6, 2], [0, 3],
];

/**
 * Speech, newest first in line for the good spots. Nobody's words lie under somebody else's
 * or under the interface.
 */
export function drawBubbles(ctx: Ctx, bubbles: Bubble[], area: Box, taken: Box[]): void {
  if (!bubbles.length) return;
  ctx.font = font(600, 13);
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  const maxW = Math.min(230, area.w * 0.56);
  const used = [...taken];
  const put: { b: Bubble; s: Setting; box: Box }[] = [];
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    const s = setText(ctx, b, maxW);
    let best = Infinity;
    let pick = 0;
    let box: Box | null = null;
    for (let n = 0; n < SLOTS.length; n++) {
      const [dx, up] = SLOTS[n];
      const want: Box = { x: b.x - s.w / 2 + dx * s.w, y: b.y - s.h - 10 - up * (s.h + 6), w: s.w, h: s.h };
      const fit: Box = {
        ...want,
        x: clamp(want.x, area.x + 4, area.x + area.w - s.w - 4),
        y: clamp(want.y, Math.max(area.y + 4, b.top ?? 0), area.y + area.h - s.h - 4),
      };
      let cost = n * 14 + Math.abs(fit.x - want.x) * 0.5 + Math.abs(fit.y - want.y) - (n === s.slot ? 90 : 0);
      for (const u of used) cost += overlap(u, fit) * 0.6;
      if (cost < best) {
        best = cost;
        pick = n;
        box = fit;
      }
    }
    // No room left: the newer words stay readable, the older ones are in the log
    if (!box || put.some((o) => overlap(o.box, box!) > 40)) continue;
    s.slot = pick;
    used.push({ x: box.x - 3, y: box.y - 3, w: box.w + 6, h: box.h + 8 });
    put.push({ b, s, box });
  }
  for (let i = put.length - 1; i >= 0; i--) {
    const { b, s, box } = put[i];
    ctx.save();
    ctx.globalAlpha = clamp(b.alpha, 0, 1);
    const paper = b.far ? "#aaa793" : BONE;
    // Tail toward whoever is talking
    const tx = clamp(b.x, box.x + 12, box.x + box.w - 12);
    const below = b.y > box.y + box.h / 2;
    const edge = below ? box.y + box.h : box.y;
    const reach = clamp(b.y - edge, below ? 6 : -26, below ? 26 : -6);
    const lean = clamp(b.x - tx, -26, 26);
    ctx.fillStyle = paper;
    ctx.strokeStyle = "#0c0d0b";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx - 7, edge);
    ctx.lineTo(tx + lean, edge + reach);
    ctx.lineTo(tx + 7, edge);
    ctx.stroke();
    ctx.fill();
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.font = font(600, 13);
    s.lines.forEach((l, n) => {
      ctx.fillStyle = b.who && n === 0 ? "#8f1515" : b.far ? "#2a281f" : "#0c0d0b";
      ctx.fillText(l, box.x + 9, box.y + 18 + n * 16);
    });
    ctx.restore();
  }
}

/* ---------------- floating words ---------------- */

export function drawFloat(ctx: Ctx, x: number, y: number, text: string, color: string, t: number, size = 25): void {
  ctx.globalAlpha = 1 - t * t;
  ctx.textAlign = "center";
  ctx.font = font(400, size, "display");
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(8,9,8,0.9)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}

/* ---------------- darkness and gas ---------------- */

let vignette: { el: HTMLCanvasElement; key: string } | null = null;
let reds: { el: HTMLCanvasElement; key: string } | null = null;

function halo(w: number, h: number, from: number, to: number, rgb: string, max: number): HTMLCanvasElement {
  const el = document.createElement("canvas");
  // A smooth ramp needs no resolution
  const s = 160 / Math.max(w, h);
  el.width = Math.max(8, Math.round(w * s));
  el.height = Math.max(8, Math.round(h * s));
  const c = el.getContext("2d")!;
  c.scale(el.width / w, el.height / h);
  const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * from, w / 2, h / 2, Math.hypot(w, h) * to);
  g.addColorStop(0, `rgba(${rgb},0)`);
  g.addColorStop(0.55, `rgba(${rgb},${max * 0.42})`);
  g.addColorStop(1, `rgba(${rgb},${max})`);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  return el;
}

export function drawEdgeVignette(ctx: Ctx, w: number, h: number, red: number): void {
  const key = `${Math.round(w)}x${Math.round(h)}`;
  if (vignette?.key !== key) vignette = { el: halo(w, h, 0.36, 0.56, "5,6,5", 0.8), key };
  ctx.drawImage(vignette.el, 0, 0, w, h);
  if (red <= 0) return;
  if (reds?.key !== key) reds = { el: halo(w, h, 0.34, 0.54, "140,20,20", 1), key };
  ctx.globalAlpha = red;
  ctx.drawImage(reds.el, 0, 0, w, h);
  ctx.globalAlpha = 1;
}

/** Near-black everywhere except a small pool of light around you. */
export function drawBlackout(ctx: Ctx, w: number, h: number, x: number, y: number, r: number): void {
  const g = ctx.createRadialGradient(x, y, r * 0.3, x, y, r);
  g.addColorStop(0, "rgba(4,5,4,0.06)");
  g.addColorStop(0.7, "rgba(4,5,4,0.74)");
  g.addColorStop(1, "rgba(4,5,4,0.985)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawGas(ctx: Ctx, w: number, h: number, progress: number, time: number): void {
  const a = Math.min(0.78, progress * 1.15);
  ctx.fillStyle = `rgba(104,122,86,${a * 0.6})`;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const cx = w * 0.5 + side * w * (0.58 - progress * 0.42) + Math.sin(time * 0.001 + i) * 35;
    const cy = h * (0.18 + i * 0.14);
    const r = Math.max(w, h) * (0.28 + progress * 0.18);
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
    g.addColorStop(0, `rgba(176,192,152,${0.26 * Math.min(1, progress * 1.4)})`);
    g.addColorStop(1, "rgba(176,192,152,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  if (progress > 0.82) {
    ctx.fillStyle = `rgba(6,7,5,${Math.min(1, (progress - 0.82) / 0.18)})`;
    ctx.fillRect(0, 0, w, h);
  }
}
