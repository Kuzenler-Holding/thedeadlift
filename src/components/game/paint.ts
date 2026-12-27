import { seeded } from "./cellPhysics";
import { font } from "./overlay";

/** Brushes shared by everything that is painted in this folder. */

export type Ctx = CanvasRenderingContext2D;
export type Pt = { x: number; y: number };
const TAU = Math.PI * 2;

export function trace(c: Ctx, pts: readonly Pt[]): void {
  c.beginPath();
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
  c.closePath();
}

export function quad(c: Ctx, pts: readonly Pt[], fill?: string | CanvasGradient, stroke?: string, w = 1): void {
  trace(c, pts);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = w;
    c.stroke();
  }
}

export function seg(c: Ctx, a: Pt, b: Pt, color: string, w: number): void {
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke();
}

export function makeCanvas(w: number, h: number): { el: HTMLCanvasElement; c: Ctx } {
  const el = document.createElement("canvas");
  el.width = Math.max(1, Math.ceil(w));
  el.height = Math.max(1, Math.ceil(h));
  return { el, c: el.getContext("2d")! };
}

let grit: HTMLCanvasElement | null = null;
/** Concrete grain: pores, sand and a few pale specks. */
export function grain(): HTMLCanvasElement {
  if (grit) return grit;
  const n = 256;
  const { el, c } = makeCanvas(n, n);
  const rnd = seeded(77);
  const img = c.createImageData(n, n);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (rnd() - 0.5) * 74;
    img.data[i] = v;
    img.data[i + 1] = v + 2;
    img.data[i + 2] = v - 3;
    img.data[i + 3] = 46;
  }
  c.putImageData(img, 0, 0);
  for (let i = 0; i < 190; i++) {
    c.fillStyle = rnd() > 0.42 ? `rgba(8,10,8,${0.12 + rnd() * 0.3})` : "rgba(214,218,200,0.12)";
    const s = 0.8 + rnd() * rnd() * 3.4;
    c.fillRect(rnd() * n, rnd() * n, s, s * (0.6 + rnd() * 0.6));
  }
  grit = el;
  return el;
}

/** Lays grain and slow, blotchy damp over whatever has been painted so far. */
export function weather(c: Ctx, w: number, h: number, scale: number, rnd: () => number, blotches: number): void {
  c.save();
  for (let i = 0; i < blotches; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (40 + rnd() * 130) * scale;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = rnd() > 0.4 ? "8,12,9" : "176,190,168";
    const a = tone[0] === "8" ? 0.05 + rnd() * 0.14 : 0.03 + rnd() * 0.05;
    g.addColorStop(0, `rgba(${tone},${a})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.globalCompositeOperation = "overlay";
  const p = c.createPattern(grain(), "repeat");
  if (p) {
    p.setTransform(new DOMMatrix().scale(Math.max(0.6, scale * 0.8)));
    c.fillStyle = p;
    c.fillRect(0, 0, w, h);
  }
  c.restore();
}

/** Sprayed through a tin plate years ago and walked on ever since. */
export function stencil(
  c: Ctx, text: string, x: number, y: number, size: number, squash: number, rnd: () => number, color: string, alpha: number
): void {
  const t = makeCanvas(size * 1.5, size * 1.4);
  t.c.font = font(400, size, "display");
  t.c.textAlign = "center";
  t.c.fillStyle = color;
  t.c.fillText(text, size * 0.75, size * 1.12);
  t.c.globalCompositeOperation = "destination-out";
  t.c.fillRect(size * 0.75 - size * 0.02, 0, size * 0.045, size * 1.4);
  for (let i = 0; i < 90; i++) {
    t.c.globalAlpha = 0.25 + rnd() * 0.75;
    const s = size * (0.01 + rnd() * rnd() * 0.09);
    t.c.fillRect(rnd() * size * 1.5, rnd() * size * 1.4, s * (0.6 + rnd() * 2), s);
  }
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.scale(1, squash);
  c.drawImage(t.el, -size * 0.75, -size * 0.7);
  c.restore();
}

/* ---------------- light, baked as soft sprites ---------------- */

type Glow = "WARM" | "COLD" | "SIGNAL" | "DAY" | "DARK";
const GLOWS: Record<Glow, string> = {
  WARM: "255,176,84", COLD: "206,222,206", SIGNAL: "184,201,74", DAY: "250,238,206", DARK: "3,4,3",
};
const glows = new Map<Glow, HTMLCanvasElement>();

/** Soft round light. Baked once: a gradient per lamp per frame is what makes phones warm. */
export function glowAt(ctx: Ctx, x: number, y: number, r: number, kind: Glow, alpha: number, squash = 1): void {
  if (alpha <= 0.004) return;
  let s = glows.get(kind);
  if (!s) {
    const m = makeCanvas(128, 128);
    const g = m.c.createRadialGradient(64, 64, 0, 64, 64, 64);
    const rgb = GLOWS[kind];
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.25, `rgba(${rgb},0.62)`);
    g.addColorStop(0.55, `rgba(${rgb},0.2)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    m.c.fillStyle = g;
    m.c.fillRect(0, 0, 128, 128);
    s = m.el;
    glows.set(kind, s);
  }
  const was = ctx.globalAlpha;
  const op = ctx.globalCompositeOperation;
  ctx.globalAlpha = was * Math.min(1, alpha);
  if (kind !== "DARK") ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(s, x - r, y - r * squash, r * 2, r * 2 * squash);
  ctx.globalAlpha = was;
  ctx.globalCompositeOperation = op;
}
