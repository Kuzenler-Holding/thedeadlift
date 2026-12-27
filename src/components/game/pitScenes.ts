import { ROOM } from "@/game/rules";
import type { Plate } from "@/game/types";
import type { PlayerFacing } from "@/types/game";
import { worldToScreen, type RoomProjection } from "./cellPhysics";
import type { InmateAppearance } from "./inmateAppearance";
import {
  buildHexRingPoints,
  drawBackConcreteBunk,
  drawCentralShaftAbyss,
  drawConcreteRoomShell,
  drawInmate,
  drawPlate,
  drawPolygon,
  drawRightWallFixtures,
  drawSlab,
} from "./pitArt";

/** Composed scenes: the cell, the cell below seen through the hole, and the rising lift. */

type Ctx = CanvasRenderingContext2D;
const BONE = "#e4e0d3";
const SIGNAL = "#b8c94a";
const AMBER = "#d4a72c";
const BLOOD = "#c62828";
const STENCIL = "#858479";
const SLAB_TOP = 24;

let families: { mono: string; display: string } | null = null;

/** Canvas ignores CSS variables in `ctx.font`, so resolve the page's families once. */
export function font(weight: number, px: number, kind: "mono" | "display" = "mono"): string {
  if (!families) {
    const css = getComputedStyle(document.body);
    const read = (name: string, fallback: string) =>
      css.getPropertyValue(name).trim() || fallback;
    families = {
      mono: `${read("--font-mono", "monospace")}, monospace`,
      display: `${read("--font-display", "Impact")}, Impact, sans-serif`,
    };
  }
  return `${weight} ${px}px ${families[kind]}`;
}

export interface Actor {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  facing: PlayerFacing;
  walking: boolean;
  walk: number;
  look: InmateAppearance;
  eating: boolean;
  /** 0..1 while eating. */
  eatProgress: number;
  cranking: boolean;
  riding: boolean;
  stunned: boolean;
  isSelf: boolean;
  tagColor: string;
  spin?: number;
  shrink?: number;
}

export interface CellScene {
  floor: number;
  actors: Actor[];
  plates: readonly Plate[];
  /** Height of the slab relative to this cell; null when it is nowhere near. */
  slabZ: number | null;
  lockColor: string;
  rimColor: string;
  winch: { progress: number; done: boolean; angle: number };
  noise: CanvasPattern | null;
  time: number;
}

function hexPath(ctx: Ctx, ring: readonly { x: number; y: number }[]): void {
  ctx.moveTo(ring[0].x, ring[0].y);
  for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i].x, ring[i].y);
  ctx.closePath();
}

export function holeRing(proj: RoomProjection) {
  return buildHexRingPoints(ROOM.HOLE_RX + 4, ROOM.HOLE_RY + 4, proj, 0);
}

function drawActor(ctx: Ctx, proj: RoomProjection, a: Actor, ring: string | null, time: number) {
  drawInmate(ctx, proj, {
    x: a.x,
    y: a.y,
    z: a.z,
    facing: a.cranking ? "LEFT" : a.eating ? (a.y < 0 ? "DOWN" : "UP") : a.facing,
    pose: a.walking ? "WALK" : a.eating ? "EAT" : "IDLE",
    appearance: a.look,
    walkCycle: a.eating ? time * 0.005 : a.walk,
    ring,
    spin: a.spin,
    shrink: a.shrink,
  });
  if (a.cranking) {
    // Both hands on the wheel, leaning in and out with each turn
    const heave = Math.sin(time * 0.008) * 9;
    const p = worldToScreen(a.x, a.y, proj, a.z);
    const s = p.scale;
    const w = worldToScreen(-268, ROOM.WINCH.y, proj, 52 + heave);
    ctx.strokeStyle = a.look.outfitStyle === "SLEEVELESS_VEST" ? a.look.skinColor : a.look.jacketColor;
    ctx.lineWidth = 6 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x - 10 * s, p.y - 42 * s);
    ctx.lineTo(w.x, w.y);
    ctx.moveTo(p.x + 6 * s, p.y - 40 * s);
    ctx.lineTo(w.x + 4 * s, w.y + 11 * s);
    ctx.stroke();
    ctx.fillStyle = a.look.skinColor;
    for (const dy of [0, 11]) {
      ctx.beginPath();
      ctx.arc(w.x + (dy ? 4 * s : 0), w.y + dy * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const head = worldToScreen(a.x, a.y, proj, a.z + 62 * a.look.heightScale);
  if (a.eating) {
    const r = 11 * head.scale;
    const y = head.y - 36 * head.scale;
    ctx.lineWidth = 4.5 * head.scale;
    ctx.strokeStyle = "rgba(12,13,11,0.85)";
    ctx.beginPath();
    ctx.arc(head.x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3 * head.scale;
    ctx.strokeStyle = AMBER;
    ctx.beginPath();
    ctx.arc(head.x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.eatProgress);
    ctx.stroke();
  }
  if (a.stunned) {
    for (let i = 0; i < 3; i++) {
      const t = time * 0.006 + (i * Math.PI * 2) / 3;
      const x = head.x + Math.cos(t) * 17 * head.scale;
      const y = head.y - 10 * head.scale + Math.sin(t) * 6 * head.scale;
      const r = 4 * head.scale;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.8 * head.scale;
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      ctx.stroke();
    }
  }
}

function drawWinch(ctx: Ctx, proj: RoomProjection, s: CellScene): void {
  const wx = -280;
  const wy = ROOM.WINCH.y;
  const base = worldToScreen(wx, wy, proj, 0);
  const hub = worldToScreen(wx, wy, proj, 58);
  const k = base.scale;
  const top = worldToScreen(-306, wy, proj, 250);

  // Hoist chain into the ceiling, creeping while the wheel turns
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#141611";
  ctx.lineWidth = 7 * k;
  ctx.beginPath();
  ctx.moveTo(hub.x, hub.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([7 * k, 5 * k]);
  ctx.lineDashOffset = -s.winch.angle * 14 * k;
  ctx.strokeStyle = "#7d7764";
  ctx.lineWidth = 3.4 * k;
  ctx.beginPath();
  ctx.moveTo(hub.x, hub.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  ctx.restore();

  // Pedestal
  ctx.fillStyle = "rgba(4,6,4,0.55)";
  ctx.beginPath();
  ctx.ellipse(base.x, base.y + 3 * k, 32 * k, 12 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  drawPolygon(
    ctx,
    [
      { x: base.x - 22 * k, y: base.y },
      { x: base.x + 22 * k, y: base.y },
      { x: base.x + 11 * k, y: hub.y },
      { x: base.x - 11 * k, y: hub.y },
    ],
    "#2b2e27",
    "#121410",
    1.5
  );

  // Rusted wheel, seen three-quarter
  const rx = 25 * k;
  const ry = 34 * k;
  ctx.strokeStyle = "#1a120c";
  ctx.lineWidth = 11 * k;
  ctx.beginPath();
  ctx.ellipse(hub.x, hub.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#7c4a2a";
  ctx.lineWidth = 7 * k;
  ctx.stroke();
  ctx.strokeStyle = "#a8683c";
  ctx.lineWidth = 2 * k;
  ctx.beginPath();
  ctx.ellipse(hub.x - k, hub.y - k, rx, ry, 0, Math.PI * 0.9, Math.PI * 1.7);
  ctx.stroke();
  ctx.strokeStyle = "#5f3a22";
  ctx.lineWidth = 5 * k;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = s.winch.angle + (i * Math.PI * 2) / 5;
    ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(hub.x + Math.cos(a) * rx, hub.y + Math.sin(a) * ry);
  }
  ctx.stroke();
  const ha = s.winch.angle;
  ctx.fillStyle = "#c9c2ae";
  ctx.beginPath();
  ctx.arc(hub.x + Math.cos(ha) * rx, hub.y + Math.sin(ha) * ry, 5 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a2a1c";
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, 7 * k, 0, Math.PI * 2);
  ctx.fill();

  // Work done so far, then a green lamp
  const gy = hub.y - 58 * k;
  if (!s.winch.done && s.winch.progress > 0.001) {
    ctx.lineWidth = 7 * k;
    ctx.strokeStyle = "rgba(12,13,11,0.85)";
    ctx.beginPath();
    ctx.ellipse(hub.x, hub.y, rx + 11 * k, ry + 11 * k, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 4 * k;
    ctx.strokeStyle = SIGNAL;
    ctx.beginPath();
    ctx.ellipse(
      hub.x,
      hub.y,
      rx + 11 * k,
      ry + 11 * k,
      0,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.winch.progress)
    );
    ctx.stroke();
  }
  ctx.fillStyle = "#161814";
  ctx.fillRect(hub.x - 9 * k, gy - 9 * k, 18 * k, 18 * k);
  if (s.winch.done) {
    const g = ctx.createRadialGradient(hub.x, gy, 1, hub.x, gy, 46 * k);
    g.addColorStop(0, "rgba(184,201,74,0.6)");
    g.addColorStop(1, "rgba(184,201,74,0)");
    ctx.fillStyle = g;
    ctx.fillRect(hub.x - 46 * k, gy - 46 * k, 92 * k, 92 * k);
  }
  ctx.fillStyle = s.winch.done ? SIGNAL : "#4a1a16";
  ctx.beginPath();
  ctx.arc(hub.x, gy, 5.5 * k, 0, Math.PI * 2);
  ctx.fill();
}

/** Everything in one cell. `inHole` paints whatever is visible down the shaft (clipped). */
export function drawCell(
  ctx: Ctx,
  proj: RoomProjection,
  s: CellScene,
  selfRing: string,
  inHole?: () => void
): void {
  drawConcreteRoomShell(ctx, proj, s.noise, s.floor, font(400, Math.round(54 * proj.baseScale), "display"));
  drawBackConcreteBunk(ctx, proj);
  drawRightWallFixtures(ctx, proj);
  drawWinch(ctx, proj, s);
  drawCentralShaftAbyss(ctx, proj, s.rimColor);
  if (inHole) {
    ctx.save();
    ctx.beginPath();
    hexPath(ctx, holeRing(proj));
    ctx.clip();
    inHole();
    ctx.restore();
    drawPolygon(ctx, holeRing(proj), undefined, s.rimColor, 2.4);
  }

  const z = s.slabZ;
  const order = [...s.actors].sort((a, b) => a.y - b.y);
  const ring = (a: Actor) => (a.isSelf ? selfRing : null);
  const slab = () => {
    if (z === null) return;
    drawSlab(ctx, proj, z, s.plates, s.lockColor);
    for (const a of order)
      if (a.riding) drawActor(ctx, proj, { ...a, z: z + SLAB_TOP }, ring(a), s.time);
  };

  if (z !== null && z < 0) {
    // Sinking: only what is inside the hole (or still above its rim) stays visible
    const rim = holeRing(proj);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rim[3].x, 0);
    ctx.lineTo(rim[0].x, 0);
    for (const i of [0, 1, 2, 3]) ctx.lineTo(rim[i].x, rim[i].y);
    ctx.closePath();
    ctx.clip();
    slab();
    ctx.restore();
  }
  for (const a of order) if (!a.riding && a.y < 0) drawActor(ctx, proj, a, ring(a), s.time);
  if (z !== null && z >= 0 && z < 50) slab();
  for (const a of order) {
    if (a.riding || a.y < 0) continue;
    // Bodies on the near rim turn to glass while you look past them
    ctx.globalAlpha = inHole && Math.abs(a.x) < 120 ? 0.42 : 1;
    drawActor(ctx, proj, a, ring(a), s.time);
  }
  ctx.globalAlpha = 1;
  if (z !== null && z >= 50) slab();
}

/** The cell below, seen through the hole. Call inside the hole clip. */
export function drawCellBelow(ctx: Ctx, proj: RoomProjection, s: CellScene, amount: number): RoomProjection {
  const c = worldToScreen(0, 0, proj);
  const below: RoomProjection = {
    cx: c.x,
    cy: c.y - 2 * proj.baseScale,
    baseScale: proj.baseScale * 0.5,
    camX: 0,
    camY: 0,
  };
  ctx.fillStyle = "#050605";
  ctx.fillRect(c.x - 400, c.y - 400, 800, 800);
  ctx.globalAlpha = Math.min(1, amount * 1.4);
  drawCell(ctx, below, s, SIGNAL);
  ctx.globalAlpha = 1;
  const R = 150 * proj.baseScale;
  const g = ctx.createRadialGradient(c.x, c.y, R * 0.45, c.x, c.y, R);
  g.addColorStop(0, "rgba(4,5,4,0)");
  g.addColorStop(1, "rgba(4,5,4,0.86)");
  ctx.fillStyle = g;
  ctx.fillRect(c.x - R, c.y - R, R * 2, R * 2);
  return below;
}

/* ------------------------------------------------------------------ */
/*                              THE LIFT                              */
/* ------------------------------------------------------------------ */

export interface LiftScene {
  actors: Actor[];
  /** Thrown body, drawn in front of the platform once it is over the edge. */
  falling: Actor | null;
  scroll: number;
  strain: number;
  time: number;
  noise: CanvasPattern | null;
  selectedId: string | null;
  bones: number;
}

function drawShaftWalls(ctx: Ctx, w: number, h: number, proj: RoomProjection, s: LiftScene): void {
  const k = proj.baseScale;
  const half = 300 * k;
  const L = proj.cx - half;
  const R = proj.cx + half;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#59645d");
  bg.addColorStop(0.32, "#39413b");
  bg.addColorStop(0.7, "#161916");
  bg.addColorStop(1, "#040504");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const H = 400 * k;
  const first = Math.floor(-s.scroll * k / H) - 1;
  for (let i = first; i < first + Math.ceil(h / H) + 3; i++) {
    const y = i * H + s.scroll * k;
    // Seam between two levels, bending away on the side walls
    ctx.strokeStyle = "rgba(6,8,6,0.75)";
    ctx.lineWidth = 9 * k;
    ctx.beginPath();
    ctx.moveTo(L - w, y + w * 0.42);
    ctx.lineTo(L, y);
    ctx.lineTo(R, y);
    ctx.lineTo(R + w, y + w * 0.42);
    ctx.stroke();
    ctx.strokeStyle = "rgba(196,204,190,0.14)";
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.moveTo(L, y + 6 * k);
    ctx.lineTo(R, y + 6 * k);
    ctx.stroke();
    // An abandoned cell slides past
    const ox = proj.cx - 118 * k;
    const oy = y + 70 * k;
    const lit = ((i % 3) + 3) % 3 !== 0;
    const cell = ctx.createLinearGradient(0, oy, 0, oy + 210 * k);
    cell.addColorStop(0, lit ? "#6a5a33" : "#121511");
    cell.addColorStop(1, lit ? "#1c190f" : "#070807");
    ctx.fillStyle = cell;
    ctx.fillRect(ox, oy, 236 * k, 210 * k);
    ctx.strokeStyle = "#0e110e";
    ctx.lineWidth = 7 * k;
    ctx.strokeRect(ox, oy, 236 * k, 210 * k);
    ctx.fillStyle = "rgba(10,12,10,0.6)";
    ctx.fillRect(ox + 60 * k, oy + 158 * k, 116 * k, 52 * k);
    // Guide rail bolts
    ctx.fillStyle = "rgba(14,16,13,0.8)";
    for (const bx of [L + 30 * k, R - 30 * k])
      for (let b = 0; b < 4; b++) ctx.fillRect(bx - 5 * k, y + (50 + b * 95) * k, 10 * k, 10 * k);
  }
  for (const x of [L + 30 * k, R - 30 * k]) {
    ctx.strokeStyle = "rgba(20,23,19,0.75)";
    ctx.lineWidth = 6 * k;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  // Side walls fall into shadow
  for (const [x0, x1] of [
    [L, L - Math.max(200, L)],
    [R, R + Math.max(200, w - R)],
  ]) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, "rgba(5,6,5,0.35)");
    g.addColorStop(1, "rgba(5,6,5,0.88)");
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), h);
  }
  if (s.noise) {
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = s.noise;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  const pit = ctx.createLinearGradient(0, proj.cy - 40 * k, 0, h);
  pit.addColorStop(0, "rgba(2,3,2,0)");
  pit.addColorStop(0.55, "rgba(2,3,2,0.9)");
  pit.addColorStop(1, "#020302");
  ctx.fillStyle = pit;
  ctx.fillRect(0, proj.cy - 40 * k, w, h);
}

const DECK_RX = 282;
const DECK_RY = 186;

function drawPlatform(ctx: Ctx, proj: RoomProjection, s: LiftScene): void {
  const k = proj.baseScale;
  const top = buildHexRingPoints(DECK_RX, DECK_RY, proj, 0);
  const bot = buildHexRingPoints(DECK_RX - 14, DECK_RY - 10, proj, -40);

  // Chains gather far above
  const hookY = -40;
  const chain = (px: number, py: number) => {
    ctx.lineCap = "butt";
    ctx.strokeStyle = "#0e100d";
    ctx.lineWidth = 9 * k;
    const line = () => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(proj.cx + (px - proj.cx) * 0.32, hookY);
      ctx.stroke();
    };
    line();
    ctx.save();
    ctx.setLineDash([11 * k, 7 * k]);
    ctx.strokeStyle = s.strain > 0.5 ? "#a77b3f" : "#8b8672";
    ctx.lineWidth = 4.5 * k;
    line();
    ctx.restore();
  };
  const back = worldToScreen(0, -DECK_RY * 0.84, proj, 0);
  chain(top[3].x + 8 * k, top[3].y);
  chain(top[0].x - 8 * k, top[0].y);
  chain(back.x, back.y);

  for (const [i, j, shade] of [
    [0, 1, "#23261f"],
    [1, 2, "#33372e"],
    [2, 3, "#1b1e19"],
  ] as const)
    drawPolygon(ctx, [top[i], top[j], bot[j], bot[i]], shade, "#0c0d0b", 1.5);
  // Hazard teeth along the front edge
  const a = top[1];
  const b = top[2];
  for (let i = 0; i < 12; i++) {
    const t0 = i / 12;
    const t1 = (i + 0.5) / 12;
    drawPolygon(
      ctx,
      [
        { x: a.x + (b.x - a.x) * t0, y: a.y + 5 * k },
        { x: a.x + (b.x - a.x) * t1, y: a.y + 5 * k },
        { x: a.x + (b.x - a.x) * (t1 - 0.03), y: a.y + 13 * k },
        { x: a.x + (b.x - a.x) * (t0 - 0.03), y: a.y + 13 * k },
      ],
      s.strain > 0.5 ? "#7d1d1a" : "#75601f"
    );
  }
  const g = ctx.createLinearGradient(0, top[4].y, 0, top[1].y);
  g.addColorStop(0, "#5c6057");
  g.addColorStop(1, "#33362f");
  drawPolygon(ctx, top, g, "#14160f", 2.5);
  const deck = buildHexRingPoints(DECK_RX - 16, DECK_RY - 12, proj, 0);
  const c = worldToScreen(0, -10, proj);
  const dg = ctx.createRadialGradient(c.x, c.y, 10 * k, c.x, c.y, DECK_RX * k);
  dg.addColorStop(0, "#5d5648");
  dg.addColorStop(0.6, "#40392e");
  dg.addColorStop(1, "#27241d");
  drawPolygon(ctx, deck, dg, "#16160f", 1.5);
  // Planks, old stains, tonight's bones
  ctx.save();
  ctx.beginPath();
  hexPath(ctx, deck);
  ctx.clip();
  ctx.strokeStyle = "rgba(14,13,9,0.45)";
  ctx.lineWidth = 1.5;
  for (let y = -150; y <= 160; y += 44) {
    const p0 = worldToScreen(-300, y, proj);
    const p1 = worldToScreen(300, y, proj);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  for (const [x, y, r, al] of [
    [-90, 70, 34, 0.32],
    [120, -40, 26, 0.26],
    [30, 110, 22, 0.35],
  ]) {
    const p = worldToScreen(x, y, proj);
    ctx.fillStyle = `rgba(78,20,14,${al})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * p.scale, r * 0.45 * p.scale, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < Math.min(6, s.bones); i++) {
    const t = i * 2.4 + 0.6;
    const p = worldToScreen(Math.cos(t) * 74, Math.sin(t) * 44, proj);
    drawPlate(ctx, p.x, p.y, p.scale * 0.8, 0, "GONE");
  }
  ctx.restore();
}

export function drawLift(ctx: Ctx, w: number, h: number, proj: RoomProjection, s: LiftScene): void {
  drawShaftWalls(ctx, w, h, proj, s);
  const cone = ctx.createLinearGradient(0, 0, 0, h * 0.8);
  cone.addColorStop(0, "rgba(222,226,206,0.26)");
  cone.addColorStop(1, "rgba(222,226,206,0)");
  const k = proj.baseScale;
  drawPlatform(ctx, proj, s);
  for (const a of [...s.actors].sort((p, q) => p.y - q.y))
    drawActor(
      ctx,
      proj,
      a,
      a.id === s.selectedId ? AMBER : a.isSelf ? "rgba(184,201,74,0.75)" : null,
      s.time
    );
  if (s.falling) drawActor(ctx, proj, s.falling, null, s.time);
  drawPolygon(
    ctx,
    [
      { x: proj.cx - 90 * k, y: 0 },
      { x: proj.cx + 90 * k, y: 0 },
      { x: proj.cx + 300 * k, y: h * 0.8 },
      { x: proj.cx - 300 * k, y: h * 0.8 },
    ],
    cone
  );
}

/** A long accusing arm from one chest to another. */
export function drawAccusingArm(
  ctx: Ctx,
  proj: RoomProjection,
  from: Actor,
  to: { x: number; y: number },
  style: "MINE" | "DOOMED" | "NORMAL"
): void {
  const a = worldToScreen(from.x, from.y, proj, 42);
  const b = worldToScreen(to.x, to.y, proj, 40);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const s = a.scale;
  const color = style === "DOOMED" ? BLOOD : style === "MINE" ? SIGNAL : BONE;
  const end = Math.max(len * 0.4, len - 24 * s);

  // Line of accusation
  ctx.save();
  ctx.setLineDash([9 * s, 5 * s]);
  ctx.strokeStyle = "rgba(8,9,8,0.7)";
  ctx.lineWidth = 5.5 * s;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(a.x + ux * end, a.y + uy * end);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6 * s;
  ctx.stroke();
  ctx.restore();
  const tipX = a.x + ux * (end + 9 * s);
  const tipY = a.y + uy * (end + 9 * s);
  drawPolygon(
    ctx,
    [
      { x: tipX, y: tipY },
      { x: tipX - ux * 15 * s - uy * 7 * s, y: tipY - uy * 15 * s + ux * 7 * s },
      { x: tipX - ux * 15 * s + uy * 7 * s, y: tipY - uy * 15 * s - ux * 7 * s },
    ],
    color,
    "rgba(8,9,8,0.8)",
    1.2
  );

  // The arm itself, outstretched
  const reach = Math.min(34 * s, len * 0.45);
  const hx = a.x + ux * reach;
  const hy = a.y + uy * reach;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#121410";
  ctx.lineWidth = 9.5 * s;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.strokeStyle = from.look.outfitStyle === "SLEEVELESS_VEST" ? from.look.skinColor : from.look.jacketColor;
  ctx.lineWidth = 7 * s;
  ctx.stroke();
  ctx.fillStyle = from.look.skinColor;
  ctx.strokeStyle = "#121410";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(hx, hy, 4.8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = from.look.skinColor;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx + ux * 9 * s, hy + uy * 9 * s);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/*                        TAGS, BUBBLES, OVERLAYS                      */
/* ------------------------------------------------------------------ */

export interface Tag {
  x: number;
  y: number;
  text: string;
  color: string;
  size?: number;
  /** Fingers pointing at this head. */
  count?: number;
  doomed?: boolean;
}

/** Text already on screen: centre x, baseline y, size. */
export interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Name tags that shuffle upward instead of overlapping. */
export function drawTags(ctx: Ctx, tags: Tag[]): Placed[] {
  const placed: Placed[] = [];
  ctx.textAlign = "center";
  for (const t of [...tags].sort((a, b) => b.y - a.y)) {
    const size = t.size ?? 13;
    ctx.font = font(700, size);
    const tw = ctx.measureText(t.text).width + 8;
    let y = t.y;
    for (let guard = 0; guard < 8; guard++) {
      const hit = placed.find(
        (p) => Math.abs(p.x - t.x) < (p.w + tw) / 2 && Math.abs(p.y - y) < (p.h + size + 2) / 2
      );
      if (!hit) break;
      y = hit.y - (hit.h + size + 2) / 2 - 0.5;
    }
    placed.push({ x: t.x, y, w: tw, h: size + 3 });
    ctx.lineWidth = 3.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(8,9,8,0.88)";
    ctx.strokeText(t.text, t.x, y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, y);
    if (t.count) {
      const bs = size + 9;
      const by = y - size - bs - 1;
      const txt = String(t.count);
      ctx.font = font(400, size + 6, "display");
      const bw = Math.max(bs, ctx.measureText(txt).width + 12);
      ctx.fillStyle = t.doomed ? BLOOD : "#161814";
      ctx.fillRect(t.x - bw / 2, by, bw, bs);
      ctx.strokeStyle = t.doomed ? BONE : STENCIL;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(t.x - bw / 2, by, bw, bs);
      ctx.fillStyle = BONE;
      ctx.fillText(txt, t.x, by + bs - 5);
      placed.push({ x: t.x, y: by + bs / 2 + 5, w: bw, h: bs });
    }
  }
  return placed;
}

export function drawBubble(
  ctx: Ctx,
  x: number,
  y: number,
  text: string,
  alpha: number,
  viewW: number,
  accent: string = BONE,
  placed: Placed[] = [],
  minY = 6
): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = font(600, 13);
  const maxW = Math.min(230, viewW * 0.55);
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = `${lines[2].slice(0, 24)}…`;
  }
  const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 18;
  const bh = lines.length * 16 + 10;
  const bx = Math.max(6, Math.min(viewW - bw - 6, x - bw / 2));
  // Climb over names and other bubbles, but never up behind the HUD
  let by = y - bh - 8;
  for (let guard = 0; guard < 8; guard++) {
    const hit = placed.find(
      (p) => bx < p.x + p.w / 2 && bx + bw > p.x - p.w / 2 && by < p.y + 4 && by + bh + 8 > p.y - p.h
    );
    if (!hit) break;
    by = hit.y - hit.h - bh - 9;
  }
  by = Math.max(minY, by);
  placed.push({ x: bx + bw / 2, y: by + bh, w: bw, h: bh });
  ctx.fillStyle = "#e4e0d3";
  ctx.strokeStyle = "#0c0d0b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 6, by + bh - 1);
  ctx.lineTo(x, by + bh + 8);
  ctx.lineTo(x + 6, by + bh - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent === BONE ? "#0c0d0b" : accent;
  ctx.textAlign = "left";
  lines.forEach((l, i) => ctx.fillText(l, bx + 9, by + 18 + i * 16));
  ctx.restore();
}

/** Near-black everywhere except a small pool of light around you. */
export function drawBlackout(ctx: Ctx, w: number, h: number, x: number, y: number, r: number): void {
  const g = ctx.createRadialGradient(x, y, r * 0.35, x, y, r);
  g.addColorStop(0, "rgba(4,5,4,0.1)");
  g.addColorStop(0.7, "rgba(4,5,4,0.72)");
  g.addColorStop(1, "rgba(4,5,4,0.985)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawEdgeVignette(ctx: Ctx, w: number, h: number, red: number): void {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  g.addColorStop(0, "rgba(6,7,6,0)");
  g.addColorStop(1, "rgba(6,7,6,0.72)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (red > 0) {
    const b = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.hypot(w, h) * 0.54);
    b.addColorStop(0, "rgba(140,20,20,0)");
    b.addColorStop(1, `rgba(140,20,20,${red})`);
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, w, h);
  }
}
