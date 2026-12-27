import { ROOM } from "@/game/rules";

/** What lies on the slab: where every plate goes, and how each dish looks full, taken and eaten. */

type Ctx = CanvasRenderingContext2D;
export type DishState = "FULL" | "TAKEN" | "GONE";

const TAU = Math.PI * 2;
const INK = "#15130e";
/** Half-width of a plate in the units the dishes are painted in. */
const U = 50;

/* ------------------------------------------------------------------ */
/*                               LAYOUT                               */
/* ------------------------------------------------------------------ */

export interface PlateLayout {
  /** World offsets from the slab centre, in slot order. */
  spots: { x: number; y: number }[];
  /** World half-width of a plate. */
  r: number;
}

/** Plates need more room front to back than their rims do, because the food on them stands up. */
const ROOM_X = 2;
const ROOM_Y = 1.52;
const DECK_RX = ROOM.HOLE_RX - 9;
const DECK_RY = ROOM.HOLE_RY - 8;
const layouts = new Map<number, PlateLayout>();

/** A loose heap that always fills the slab: few plates are big, many pack tight, none hides another. */
export function plateLayout(n: number): PlateLayout {
  const hit = layouts.get(n);
  if (hit) return hit;
  let r = Math.min(41, Math.sqrt((2.598 * DECK_RX * DECK_RY * 1) / (Math.max(1, n) * ROOM_X * ROOM_Y * 0.866)));
  let out: PlateLayout | null = null;
  for (let guard = 0; guard < 40 && !out; guard++) {
    for (let turn = 0; turn < 6 && !out; turn++) {
      const spots = settle(n, r, turn);
      if (spots) out = { spots, r };
    }
    r *= 0.975;
  }
  out ??= { spots: Array.from({ length: n }, () => ({ x: 0, y: 0 })), r: 16 };
  // Back row first, so slot order is also a painting order
  out.spots.sort((a, b) => a.y - b.y || a.x - b.x);
  layouts.set(n, out);
  return out;
}

function settle(n: number, r: number, turn: number): { x: number; y: number }[] | null {
  const p = Array.from({ length: n }, (_, i) => {
    const d = n < 6 ? 0.62 : Math.sqrt((i + 0.4) / n) * 0.86;
    const a = n < 6 ? (i / n) * TAU + 0.5 + turn * 0.35 : i * 2.39996 + turn * 0.9;
    return { x: Math.cos(a) * d * DECK_RX, y: Math.sin(a) * d * DECK_RY };
  });
  const lx = DECK_RX - r * 1.04;
  const ly = DECK_RY - r * 0.84;
  for (let step = 0; step < 260; step++) {
    let worst = 1;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = (p[j].x - p[i].x) / (ROOM_X * r);
        const dy = (p[j].y - p[i].y) / (ROOM_Y * r);
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= 1.5) continue;
        worst = Math.min(worst, d);
        // Touching plates part; near ones drift, so the heap spreads over the whole slab
        const push = d < 1 ? ((1.004 - d) / d) * 0.5 : (1.5 - d) * 0.012;
        p[i].x -= dx * push * ROOM_X * r;
        p[j].x += dx * push * ROOM_X * r;
        p[i].y -= dy * push * ROOM_Y * r;
        p[j].y += dy * push * ROOM_Y * r;
      }
    for (const q of p) {
      // Inside the hexagon: flat front and back, slanted sides
      q.y = Math.max(-ly * 0.866, Math.min(ly * 0.866, q.y));
      const maxX = lx * (1 - (0.5 * Math.abs(q.y)) / (ly * 0.866));
      q.x = Math.max(-maxX, Math.min(maxX, q.x));
    }
    if (worst > 0.985 && step > 60) return p;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*                               DISHES                               */
/* ------------------------------------------------------------------ */

const DISHES = 8;
/** Dishes that come up from the kitchen still hot. */
export const HOT = [true, true, true, true, false, true, false, true];

function el(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0, ink = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fillStyle = fill;
  c.fill();
  if (ink) {
    c.strokeStyle = INK;
    c.lineWidth = ink;
    c.stroke();
  }
}

function poly(c: Ctx, pts: readonly number[], fill: string | CanvasGradient, ink = 0): void {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (ink) {
    c.strokeStyle = INK;
    c.lineWidth = ink;
    c.lineJoin = "round";
    c.stroke();
  }
}

function line(c: Ctx, pts: readonly number[], color: string, w: number): void {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.stroke();
}

function ball(c: Ctx, x: number, y: number, r: number, lit: string, mid: string, dark: string, ry = r): void {
  const g = c.createRadialGradient(x - r * 0.35, y - ry * 0.5, r * 0.1, x, y, r * 1.05);
  g.addColorStop(0, lit);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, dark);
  el(c, x, y, r, ry, g, 0, 2);
}

/** A bone with two knuckles at each end. */
function bone(c: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, color = "#e2dcc8"): void {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const nx = -Math.sin(a) * w * 0.55;
  const ny = Math.cos(a) * w * 0.55;
  for (const [col, grow] of [[INK, 2.4], [color, 0]] as const) {
    line(c, [x0, y0, x1, y1], col, w + grow);
    for (const [x, y] of [[x0, y0], [x1, y1]]) {
      el(c, x + nx, y + ny, w * 0.72 + grow / 2, w * 0.72 + grow / 2, col);
      el(c, x - nx, y - ny, w * 0.72 + grow / 2, w * 0.72 + grow / 2, col);
    }
  }
}

function plate(c: Ctx, full: boolean): void {
  el(c, 3, 6, 50, 32, "rgba(0,0,0,0.5)");
  el(c, 0, 3.5, 49, 30.5, full ? "#7d745f" : "#26251f", 0, 2.4);
  const g = c.createLinearGradient(-40, -30, 36, 30);
  g.addColorStop(0, full ? "#fbf4e0" : "#625e52");
  g.addColorStop(0.55, full ? "#ddd3b8" : "#4a473d");
  g.addColorStop(1, full ? "#a89c80" : "#33312a");
  el(c, 0, 0, 49, 30, g, 0, 1.6);
  const w = c.createLinearGradient(0, -20, 0, 22);
  w.addColorStop(0, full ? "#a2977d" : "#2b2923");
  w.addColorStop(1, full ? "#d9ceb2" : "#48453b");
  el(c, 0, 1, 37, 21, w);
  if (full) {
    c.strokeStyle = "rgba(150,48,34,0.55)";
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(0, 0, 44, 26.4, 0, 0, TAU);
    c.stroke();
  }
}

function crumbs(c: Ctx, n: number, color: string, spread = 1): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + 0.7;
    const d = (12 + ((i * 17) % 24)) * spread;
    el(c, Math.cos(a) * d, Math.sin(a) * d * 0.56 + 1, 1.3 + (i % 3) * 0.7, 1 + (i % 2) * 0.6, color);
  }
}

function smear(c: Ctx, color: string): void {
  c.save();
  c.beginPath();
  c.ellipse(0, 1, 37, 21, 0, 0, TAU);
  c.clip();
  line(c, [-26, 6, -6, 11, 18, 4], color, 9);
  line(c, [-10, -8, 14, -5], color, 5);
  el(c, 16, 9, 8, 4, color);
  c.restore();
}

function leaves(c: Ctx, pts: readonly (readonly [number, number, number])[]): void {
  for (const [x, y, a] of pts) el(c, x, y, 7.5, 3, "#4d5c2b", a, 1.2);
}

const FULL_ART: ((c: Ctx) => void)[] = [
  // 0: whole roast bird
  (c) => {
    leaves(c, [[-33, 6, 0.5], [33, 7, -0.5], [-22, 14, 0.2], [24, 14, -0.2]]);
    const g = c.createRadialGradient(-9, -30, 3, 0, -10, 36);
    g.addColorStop(0, "#f4bd66");
    g.addColorStop(0.35, "#c9772c");
    g.addColorStop(0.75, "#8c4316");
    g.addColorStop(1, "#55260d");
    // Legs up, the way a bird leaves an oven
    bone(c, -24, -30, -37, -40, 5);
    bone(c, 24, -30, 37, -40, 5);
    el(c, 0, -10, 31, 21, g, 0, 2.4);
    el(c, -20, -21, 14, 9.5, "#a9551d", 0.75, 2);
    el(c, 20, -21, 14, 9.5, "#96481a", -0.75, 2);
    el(c, -22, -24, 7, 3.6, "#e39c4a", 0.75);
    el(c, 0, -2, 11, 5, "rgba(70,28,8,0.45)");
    line(c, [-3, -27, -1, -12], "rgba(75,30,8,0.6)", 2);
    el(c, -9, -21, 8, 3.4, "rgba(255,232,178,0.75)", -0.4);
  },
  // 1: standing rib roast
  (c) => {
    for (let i = 0; i < 5; i++) bone(c, -22 + i * 11, -20, -28 + i * 13, -45 + Math.abs(i - 2) * 2.4, 4.4);
    const g = c.createLinearGradient(0, -32, 0, 10);
    g.addColorStop(0, "#7a3a1d");
    g.addColorStop(0.5, "#57200f");
    g.addColorStop(1, "#38120a");
    c.beginPath();
    c.moveTo(-33, 0);
    c.quadraticCurveTo(-37, -28, -12, -29);
    c.lineTo(17, -29);
    c.quadraticCurveTo(37, -26, 34, 1);
    c.quadraticCurveTo(18, 12, -14, 11);
    c.quadraticCurveTo(-30, 10, -33, 0);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();
    // The cut face
    el(c, 14, -7, 19, 14.5, "#e6cda0", -0.1, 1.6);
    el(c, 14, -7, 15, 11, "#a8352a", -0.1);
    el(c, 13, -8, 9, 6, "#cf5f4c", -0.1);
    line(c, [6, -13, 13, -8, 22, -9], "#e6cda0", 1.8);
    line(c, [-26, -16, -14, -24], "rgba(255,206,140,0.7)", 3);
    line(c, [-27, -6, -16, -12], "rgba(20,6,2,0.5)", 2);
    leaves(c, [[-31, 9, 0.4], [34, 10, -0.6]]);
  },
  // 2: bowl of stew
  (c) => {
    c.beginPath();
    c.moveTo(-35, -20);
    c.quadraticCurveTo(-33, 11, -13, 13);
    c.lineTo(13, 13);
    c.quadraticCurveTo(33, 11, 35, -20);
    c.closePath();
    const g = c.createLinearGradient(-35, 0, 35, 0);
    g.addColorStop(0, "#6b6a5e");
    g.addColorStop(0.3, "#3b3b34");
    g.addColorStop(1, "#161611");
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();
    el(c, 0, -20, 36, 16.5, "#4d4c43", 0, 2);
    const s = c.createRadialGradient(-6, -22, 2, 0, -19, 30);
    s.addColorStop(0, "#c97b2f");
    s.addColorStop(1, "#6b3211");
    el(c, 0, -19, 31, 13, s);
    for (const [x, y, r, col] of [
      [-15, -21, 6, "#d8b25c"], [-2, -25, 5.5, "#8a3b1c"], [10, -21, 6.4, "#d8a548"], [-7, -14, 5.4, "#96461f"],
      [5, -13, 4.6, "#6d7a33"], [20, -18, 4.6, "#c25a2a"], [-22, -17, 3.6, "#6d7a33"],
    ] as const) el(c, x, y, r, r * 0.66, col, 0.2, 1.2);
    line(c, [17, -23, 37, -43], INK, 7);
    line(c, [17, -23, 37, -43], "#b7a87f", 4);
  },
  // 3: crusty loaf
  (c) => {
    const g = c.createRadialGradient(-10, -29, 3, 0, -8, 39);
    g.addColorStop(0, "#f3cf8c");
    g.addColorStop(0.4, "#c98a3e");
    g.addColorStop(0.85, "#84501f");
    g.addColorStop(1, "#5a3412");
    el(c, -2, -11, 35, 23, g, -0.06, 2.4);
    for (const x of [-20, -7, 6, 18]) {
      line(c, [x - 5, -26 + Math.abs(x) * 0.2, x + 6, -7], "#6f3f16", 5.4);
      line(c, [x - 4.4, -25 + Math.abs(x) * 0.2, x + 5, -9], "#f6dfad", 3);
    }
    el(c, 25, 7, 13, 8.5, "#e8cf9a", 0.3, 2);
    el(c, 25, 6.4, 9.4, 5.8, "#f8ead0", 0.3);
  },
  // 4: fruit
  (c) => {
    ball(c, -20, -5, 13, "#f07b5c", "#b32d25", "#5e1210");
    ball(c, 21, -5, 13.5, "#f0d66a", "#c39322", "#6d480c");
    ball(c, 1, 0, 12.5, "#d7e07a", "#8f9c33", "#475015");
    ball(c, -8, -22, 13, "#f7b04d", "#cc6c1b", "#75340a");
    ball(c, 13, -22, 11.5, "#e8604b", "#97211d", "#470c0c");
    for (let i = 0; i < 7; i++) {
      const x = -34 + (i % 3) * 6.4 + (i > 4 ? 4 : 0);
      ball(c, x, 3 + Math.floor(i / 3) * 5.4, 4.6, "#a16a74", "#4e2230", "#210c14");
    }
    line(c, [-8, -34, -5, -41], "#4a3014", 3);
    leaves(c, [[1, -41, -0.4]]);
    line(c, [13, -32, 15, -38], "#4a3014", 2.6);
  },
  // 5: whole fried fish, too long for its plate
  (c) => {
    leaves(c, [[-26, 11, 0.3], [-14, 14, 0]]);
    poly(c, [30, -10, 51, -25, 47, -8, 51, 7], "#8f5620", 2.4);
    const g = c.createLinearGradient(0, -26, 0, 8);
    g.addColorStop(0, "#f0bd62");
    g.addColorStop(0.45, "#c07a2c");
    g.addColorStop(1, "#6e3b12");
    c.beginPath();
    c.moveTo(-47, -7);
    c.quadraticCurveTo(-30, -29, 2, -25);
    c.quadraticCurveTo(24, -21, 35, -9);
    c.quadraticCurveTo(20, 7, -6, 8);
    c.quadraticCurveTo(-34, 8, -47, -7);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();
    poly(c, [-8, -25, 6, -36, 16, -22], "#a9682a", 2);
    line(c, [-27, -20, -23, -8, -28, 4], "#6e3b12", 2.6);
    el(c, -36, -9, 4, 4, "#f4ead0", 0, 1.6);
    el(c, -36, -9, 1.8, 1.8, INK);
    for (const x of [-13, 0, 13]) line(c, [x - 3, -18, x + 3, 1], "#5b2d0d", 3);
    line(c, [-20, -20, 6, -20], "rgba(255,236,186,0.6)", 2.6);
    el(c, 23, 9, 10, 6.4, "#f1d25a", -0.2, 2);
    el(c, 23, 9, 7, 4.2, "#fbeba0", -0.2);
    line(c, [17, 9, 29, 9], "#e0b63a", 1.2);
    line(c, [23, 5, 23, 13], "#e0b63a", 1.2);
  },
  // 6: jug and cheese
  (c) => {
    poly(c, [2, 8, 33, 11, 38, -3, 9, -12], "#d9a63a", 2.2);
    poly(c, [2, 8, 9, -12, 9, -3, 3, 14], "#f1cf72", 0);
    poly(c, [2, 8, 33, 11, 32, 18, 3, 15], "#f4d684", 2.2);
    el(c, 13, 12, 3, 1.8, "#b98a28");
    el(c, 24, 14, 2.4, 1.4, "#b98a28");
    c.beginPath();
    c.ellipse(1, -24, 11, 12, 0.3, -1.4, 1.7);
    c.strokeStyle = INK;
    c.lineWidth = 8.4;
    c.stroke();
    c.strokeStyle = "#9b4f2c";
    c.lineWidth = 4.6;
    c.stroke();
    c.beginPath();
    c.moveTo(-23, -47);
    c.lineTo(-7, -47);
    c.quadraticCurveTo(-7, -38, 0, -30);
    c.quadraticCurveTo(7, -10, -4, 7);
    c.lineTo(-26, 7);
    c.quadraticCurveTo(-37, -10, -30, -30);
    c.quadraticCurveTo(-23, -38, -23, -47);
    const g = c.createLinearGradient(-36, 0, 6, 0);
    g.addColorStop(0, "#d98a55");
    g.addColorStop(0.4, "#a85530");
    g.addColorStop(1, "#57230f");
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();
    el(c, -15, -47, 9, 3.8, "#3c0d12", 0, 2);
    line(c, [-30, -18, -1, -18], "rgba(243,222,180,0.75)", 2.6);
    line(c, [-31, -12, 0, -12], "rgba(243,222,180,0.45)", 1.6);
  },
  // 7: sausages on mash
  (c) => {
    el(c, 0, -2, 33, 17, "#d8bf83", 0, 2);
    el(c, -6, -8, 22, 10, "#efdcaa");
    const link = (x0: number, y0: number, mx: number, my: number, x1: number, y1: number) => {
      for (const [col, w, d] of [[INK, 17.4, 0], ["#7c3216", 13.6, 0], ["#b4562a", 8.4, -2], ["#eaa064", 2.6, -4.4]] as const) {
        c.beginPath();
        c.moveTo(x0, y0 + d);
        c.quadraticCurveTo(mx, my + d, x1, y1 + d);
        c.strokeStyle = col;
        c.lineWidth = w;
        c.lineCap = "round";
        c.stroke();
      }
    };
    link(-26, -12, -4, -27, 22, -18);
    link(-24, 3, 2, -13, 27, -4);
    link(-10, 11, 8, 2, 26, 8);
    leaves(c, [[-31, 9, 0.5], [-20, -23, -0.4]]);
  },
];

const GONE_ART: ((c: Ctx) => void)[] = [
  (c) => {
    smear(c, "rgba(96,52,20,0.8)");
    bone(c, -24, 6, 1, 10, 4.6);
    // A picked ribcage
    line(c, [-12, -7, 20, -9], INK, 6);
    line(c, [-12, -7, 20, -9], "#d8d0b8", 3.4);
    for (let i = 0; i < 4; i++) {
      const x = -8 + i * 8;
      line(c, [x, -8, x + 4, -17, x + 1, -20], INK, 5);
      line(c, [x, -8, x + 4, -17, x + 1, -20], "#d8d0b8", 2.6);
    }
  },
  (c) => {
    smear(c, "rgba(82,28,16,0.85)");
    bone(c, -25, -5, 16, 7, 4.8);
    bone(c, -14, 11, 21, -8, 4.8);
    bone(c, -4, -13, 25, 2, 4.4, "#cfc6ab");
  },
  (c) => {
    c.beginPath();
    c.moveTo(-31, -11);
    c.quadraticCurveTo(-29, 12, -12, 13);
    c.lineTo(12, 13);
    c.quadraticCurveTo(29, 12, 31, -11);
    c.closePath();
    c.fillStyle = "#262620";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();
    el(c, 0, -11, 32, 14, "#3b3a33", 0, 2);
    el(c, 0, -9.6, 27, 11, "#15140f");
    line(c, [-19, -7, -4, -3, 14, -6], "rgba(128,72,28,0.85)", 4);
    line(c, [4, -7, 29, -21], INK, 6);
    line(c, [4, -7, 29, -21], "#8f8566", 3.4);
  },
  (c) => {
    crumbs(c, 22, "#b98d4c");
    el(c, 14, -3, 13, 7.5, "#6f4a1e", 0.3, 2);
    el(c, 13, -4, 8, 4.2, "#c9a767", 0.3);
  },
  (c) => {
    smear(c, "rgba(92,60,34,0.55)");
    for (const [x, y, a] of [[-13, 0, 0.4], [15, 4, -0.7]] as const) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      el(c, 0, -9, 8, 4, "#8b3a24", 0, 1.8);
      el(c, 0, 9, 8, 4, "#7d2f20", 0, 1.8);
      poly(c, [-6, -8, -2.4, 0, -6, 8, 6, 8, 2.4, 0, 6, -8], "#d9cfae", 1.8);
      el(c, 0, 0, 1.4, 2.4, "#3a2410");
      line(c, [0, -12, 3, -18], "#3a2410", 2);
      c.restore();
    }
    el(c, -2, 13, 1.8, 1.2, "#2a1a0c");
    el(c, 5, -11, 1.8, 1.2, "#2a1a0c");
  },
  (c) => {
    // Head, spine, tail
    line(c, [-24, -1, 28, -3], INK, 5.6);
    for (let i = 0; i < 6; i++) {
      const x = -10 + i * 6.4;
      const s = 11 - i * 1.3;
      line(c, [x + 3, -2 - s, x, -2, x + 3, -2 + s], INK, 4.6);
      line(c, [x + 3, -2 - s, x, -2, x + 3, -2 + s], "#d8d0b8", 2.4);
    }
    line(c, [-24, -1, 28, -3], "#d8d0b8", 3);
    poly(c, [28, -3, 41, -14, 38, -3, 41, 8], "#a8926a", 2);
    poly(c, [-15, -12, -40, 0, -16, 11, -11, -1], "#b39a6c", 2.2);
    el(c, -27, -1.5, 3.2, 3.2, INK);
  },
  (c) => {
    smear(c, "rgba(72,14,20,0.85)");
    c.save();
    c.translate(-5, -1);
    c.rotate(1.35);
    c.beginPath();
    c.moveTo(-6, -25);
    c.lineTo(6, -25);
    c.quadraticCurveTo(6, -17, 12, -10);
    c.quadraticCurveTo(17, 6, 9, 18);
    c.lineTo(-9, 18);
    c.quadraticCurveTo(-17, 6, -12, -10);
    c.quadraticCurveTo(-6, -17, -6, -25);
    c.fillStyle = "#6b3620";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2.4;
    c.stroke();
    el(c, 0, -25, 6.4, 3, "#1d0709", 0, 1.8);
    c.restore();
    poly(c, [-28, 9, -14, 13, -15, 16, -29, 12], "#a37c2c", 1.6);
  },
  (c) => {
    smear(c, "rgba(150,122,70,0.7)");
    el(c, -12, 3, 6.4, 5, "#7c3216", 0.4, 2);
    el(c, -14, 2, 3, 3.4, "#c9785a", 0.4);
    line(c, [2, 9, 29, -9], INK, 5);
    line(c, [2, 9, 29, -9], "#aaa690", 2.8);
    for (const d of [-3, 0, 3]) line(c, [2 - d * 0.4, 9 - d, -7 - d * 0.4, 14 - d], "#aaa690", 1.6);
  },
];

/* ---------------- baked sprites ---------------- */

const SPRITE_W = 2.36;
const SPRITE_TOP = 1.14;
const SPRITE_H = 1.98;
const sprites = new Map<string, HTMLCanvasElement>();

function dishSprite(dish: number, state: DishState, px: number): HTMLCanvasElement {
  // Steps of 8 device pixels: a gliding camera must not paint new plates every frame
  const size = Math.max(16, Math.ceil(px / 8) * 8);
  const kind = ((dish % DISHES) + DISHES) % DISHES;
  const key = `${kind}${state}${size}`;
  const hit = sprites.get(key);
  if (hit) return hit;
  if (sprites.size > 90) sprites.clear();
  const tile = document.createElement("canvas");
  tile.width = Math.ceil(size * SPRITE_W);
  tile.height = Math.ceil(size * SPRITE_H);
  const c = tile.getContext("2d");
  if (c) {
    c.translate(tile.width / 2, size * SPRITE_TOP);
    c.scale(size / U, size / U);
    plate(c, state === "FULL");
    if (state === "FULL") FULL_ART[kind](c);
    else if (state === "GONE") GONE_ART[kind](c);
    else {
      smear(c, "rgba(110,62,26,0.75)");
      crumbs(c, 12, "#a98350");
    }
  }
  sprites.set(key, tile);
  return tile;
}

/** One plate, centred on (x, y); `r` is half its width in screen pixels. */
export function drawDish(ctx: Ctx, x: number, y: number, r: number, dish: number, state: DishState, dpr: number): void {
  const s = dishSprite(dish, state, r * dpr);
  ctx.drawImage(s, x - (r * SPRITE_W) / 2, y - r * SPRITE_TOP, r * SPRITE_W, r * SPRITE_H);
}

/** Only for eyes that may know: the forger's trick is hollow, the dead's plate has company. */
export function drawPlateSecret(ctx: Ctx, x: number, y: number, r: number, kind: "FAKE" | "ROTTEN", time: number, seed: number): void {
  if (kind === "FAKE") {
    // Straw sticking out of the crust, and a chalk ring under it
    ctx.strokeStyle = "rgba(239,106,95,0.85)";
    ctx.lineWidth = Math.max(1.4, r * 0.05);
    ctx.setLineDash([r * 0.16, r * 0.13]);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.02, r * 0.64, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#dcc98d";
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.beginPath();
    for (const [dx, a] of [[-0.3, -0.5], [-0.12, -0.1], [0.14, 0.3], [0.34, 0.7]] as const) {
      ctx.moveTo(x + dx * r, y - r * 0.5);
      ctx.lineTo(x + (dx + Math.sin(a) * 0.3) * r, y - r * (0.5 + Math.cos(a) * 0.3));
    }
    ctx.stroke();
    return;
  }
  ctx.fillStyle = "rgba(92,112,38,0.4)";
  ctx.beginPath();
  ctx.ellipse(x, y - r * 0.2, r * 0.72, r * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#12140c";
  for (let i = 0; i < 4; i++) {
    const t = time * 0.0042 * (1 + i * 0.13) + i * 1.9 + seed;
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(t) * r * (0.5 + 0.2 * Math.sin(t * 2.3)), y - r * 0.55 + Math.sin(t * 1.7) * r * 0.32,
      Math.max(1.1, r * 0.055), 0, TAU
    );
    ctx.fill();
  }
}

/** The plate a dead player has spoiled themselves, in the colour that means "you" everywhere. It stays when the plate is empty. */
export function drawPlateMine(ctx: Ctx, x: number, y: number, r: number, eaten: boolean, time: number): void {
  const beat = eaten ? 0 : 0.5 + 0.5 * Math.sin(time * 0.005);
  for (const [color, w] of [["#0a0b09", 0.17], [eaten ? "#7f8a3c" : "#b8c94a", 0.09]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, r * w);
    ctx.beginPath();
    ctx.ellipse(x, y, r * (1.08 + beat * 0.05), r * (0.86 + beat * 0.04), 0, 0, TAU);
    ctx.stroke();
  }
}

/**
 * The bite somebody is holding, in body units. `bites` 0..3 is how much of it is gone.
 * The bowl and the jug tip up instead of shrinking.
 */
export function drawMorsel(ctx: Ctx, x: number, y: number, dish: number, bites: number, side: number): void {
  const kind = ((dish % DISHES) + DISHES) % DISHES;
  const left = 1 - bites * 0.24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  if (kind === 2 || kind === 6) {
    ctx.rotate(-0.35 - bites * 0.24);
    if (kind === 2) {
      ctx.beginPath();
      ctx.arc(0, -1, 8.6, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = "#57554a";
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      el(ctx, 0, -1, 8.6, 2.6, "#a5602a", 0, 1);
    } else {
      poly(ctx, [-3, -10, 3, -10, 6, -2, 5, 6, -5, 6, -6, -2], "#a85530", 1.2);
      el(ctx, 0, -10, 3.2, 1.4, "#3c0d12");
    }
  } else if (kind === 0 || kind === 1) {
    bone(ctx, 2, 3, 9, 9, 2.6);
    ctx.rotate(0.75);
    if (kind === 0) ball(ctx, -2.4, -1, 8.4 * left, "#f4bd66", "#b8631f", "#6d3010", 6.6 * left);
    else ball(ctx, -2.4, -1, 8 * left, "#c9684c", "#7c2a18", "#3f120a", 6 * left);
  } else if (kind === 3) ball(ctx, 0, 0, 8.8 * left, "#f6dfad", "#c98a3e", "#7a4818", 6.8 * left);
  else if (kind === 4) {
    ball(ctx, 0, 0, 7 * (0.75 + left * 0.25), "#f07b5c", "#b32d25", "#5e1210");
    if (bites >= 1) el(ctx, -5, -1, 3 + bites, 4 + bites * 0.6, "#f1e3bd");
  } else if (kind === 5) {
    poly(ctx, [6, 0, 13, -5, 12, 5], "#8f5620", 1.1);
    ball(ctx, 1, 0, 9 * left, "#f0bd62", "#c07a2c", "#6e3b12", 5.2);
  } else {
    line(ctx, [-7 * left, -1, 8, 2], INK, 8.4);
    line(ctx, [-7 * left, -1, 8, 2], "#a84d25", 6.2);
    line(ctx, [-6 * left, -2.4, 6, 0.4], "#eaa064", 1.4);
  }
  ctx.restore();
}
