import { ROOM } from "@/game/rules";
import { worldToScreen, type RoomProjection, type ScreenPoint } from "./cellPhysics";
import { drawDish, plateLayout } from "./food";
import { glowAt, quad, seg, trace, type Ctx, type Pt } from "./paint";

/**
 * What the slab by day and the lift by night have in common, because they are one thing: the same
 * six-cornered table, the same scale, the same two ropes (`rigging.ts`). By night its steel leaves are out.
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
/** Corners of the table with its leaves out. The front edge lies at y = 180. */
export const DECK_RX = 300;
export const DECK_RY = 208;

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

