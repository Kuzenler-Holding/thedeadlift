import type { Plate } from "@/game/types";
import { ROOM } from "@/game/rules";
import type { PlayerFacing } from "@/types/game";
import { worldToScreen, type RoomProjection } from "./cellPhysics";
import type { InmateAppearance } from "./inmateAppearance";

/** Drawing primitives for the pit. Pure canvas 2D: no game state, no input. */

export const CELL = { HALF_W: 310, HALF_H: 230,
  BUNK: { minX: -112, maxX: 112, minY: -230, maxY: -156 },
  SINK: { minX: 226, maxX: 310, minY: -50, maxY: 135 },
} as const;

const DISHES = [
  "ROAST_FOWL",
  "RIB_ROAST",
  "STEW_POT",
  "BREAD_LOAF",
  "FRUIT_BOWL",
  "CAKE_TIER",
  "WINE_DECANT",
  "CANNED_HASH",
] as const;

export interface DustMote {
  x: number;
  y: number;
  speed: number;
  radius: number;
  alpha: number;
  phase: number;
}

export interface InmateDrawOpts {
  x: number;
  y: number;
  z?: number;
  facing: PlayerFacing;
  pose: "IDLE" | "WALK" | "EAT";
  appearance: InmateAppearance;
  walkCycle: number;
  ring?: string | null;
  spin?: number;
  shrink?: number;
}

/** Plates sit in one ring, or two once the first is full. World offsets from the slab centre. */
export function plateSpot(i: number, total: number): { x: number; y: number } {
  const outer = Math.min(total, 11);
  const inner = i >= outer;
  const n = inner ? total - outer : outer;
  const k = inner ? i - outer : i;
  const a = -Math.PI / 2 + (k / Math.max(1, n)) * Math.PI * 2;
  const r = inner ? 0.28 : 0.7;
  return { x: Math.cos(a) * r * ROOM.HOLE_RX, y: Math.sin(a) * r * ROOM.HOLE_RY };
}

const HEX_SEGMENTS = 6;

export function buildHexRingPoints(
  rx: number,
  ry: number,
  proj: RoomProjection,
  z = 0,
  segments = HEX_SEGMENTS
): { x: number; y: number; wx: number; wy: number; angle: number }[] {
  const pts: { x: number; y: number; wx: number; wy: number; angle: number }[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const wx = Math.cos(angle) * rx;
    const wy = Math.sin(angle) * ry;
    const p = worldToScreen(wx, wy, proj, z);
    pts.push({ x: p.x, y: p.y, wx, wy, angle });
  }
  return pts;
}

export function buildConcreteNoisePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = 160;
  tile.height = 160;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  const img = tctx.createImageData(160, 160);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = Math.floor((Math.random() - 0.5) * 42);
    data[i] = 128 + n;
    data[i + 1] = 132 + n;
    data[i + 2] = 124 + n;
    data[i + 3] = 28 + Math.floor(Math.random() * 20);
  }
  tctx.putImageData(img, 0, 0);

  // Subtle pitting specks & hairline pores
  for (let i = 0; i < 65; i++) {
    tctx.fillStyle = Math.random() > 0.5 ? "rgba(8,10,8,0.22)" : "rgba(210,214,198,0.08)";
    tctx.fillRect(
      Math.random() * 160,
      Math.random() * 160,
      1 + Math.random() * 2,
      1 + Math.random() * 2
    );
  }

  return ctx.createPattern(tile, "repeat");
}

export function drawPolygon(
  ctx: CanvasRenderingContext2D,
  pts: readonly { x: number; y: number }[],
  fill?: string | CanvasGradient,
  stroke?: string,
  lineWidth = 1
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawConcreteRoomShell(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  noise: CanvasPattern | null,
  floorNum: number,
  stencilFont: string
): void {
  const hw = CELL.HALF_W;
  const hh = CELL.HALF_H;
  const wallH = 260;

  // Floor corners
  const bL = worldToScreen(-hw, -hh, proj, 0);
  const bR = worldToScreen(hw, -hh, proj, 0);
  const fR = worldToScreen(hw, hh + 320, proj, 0);
  const fL = worldToScreen(-hw, hh + 320, proj, 0);

  // Ceiling / top wall corners
  const tbL = worldToScreen(-hw, -hh, proj, wallH);
  const tbR = worldToScreen(hw, -hh, proj, wallH);
  const tfR = worldToScreen(hw, hh + 320, proj, wallH);
  const tfL = worldToScreen(-hw, hh + 320, proj, wallH);

  // 1. Concrete Floor (hazy desaturated olive-gray slab matching Screenshot 2)
  const floorGrad = ctx.createRadialGradient(
    proj.cx,
    proj.cy - 20 * proj.baseScale,
    25 * proj.baseScale,
    proj.cx,
    proj.cy + 15 * proj.baseScale,
    460 * proj.baseScale
  );
  floorGrad.addColorStop(0, "#666e65");
  floorGrad.addColorStop(0.55, "#454c45");
  floorGrad.addColorStop(1, "#1e221e");
  drawPolygon(ctx, [bL, bR, fR, fL], floorGrad);

  // Concrete expansion seams on the floor
  ctx.strokeStyle = "rgba(18, 22, 18, 0.36)";
  ctx.lineWidth = 1;
  for (const fx of [-hw * 0.45, hw * 0.45]) {
    const p0 = worldToScreen(fx, -hh, proj, 0);
    const p1 = worldToScreen(fx, hh + 320, proj, 0);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  for (const fy of [-hh * 0.45, hh * 0.45]) {
    const p0 = worldToScreen(-hw, fy, proj, 0);
    const p1 = worldToScreen(hw, fy, proj, 0);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }


  // 2. Back Concrete Wall (cool pale hazy glow right above bunk bed like Screenshot 2)
  const backGrad = ctx.createLinearGradient(0, tbL.y, 0, bL.y);
  backGrad.addColorStop(0, "#1c2422");
  backGrad.addColorStop(0.42, "#3a4946");
  backGrad.addColorStop(0.82, "#5b6d67");
  backGrad.addColorStop(1, "#444d47");
  drawPolygon(ctx, [tbL, tbR, bR, bL], backGrad, "#121512", 1.5);

  // 3. Left Concrete Wall (converging wet concrete with stains)
  const leftGrad = ctx.createLinearGradient(tfL.x, 0, bL.x, 0);
  leftGrad.addColorStop(0, "#1d221e");
  leftGrad.addColorStop(0.55, "#424a42");
  leftGrad.addColorStop(1, "#556058");
  drawPolygon(ctx, [tfL, tbL, bL, fL], leftGrad, "#121512", 1.5);

  // Left wall vertical panel joints & damp stains
  ctx.strokeStyle = "rgba(15, 18, 15, 0.35)";
  for (const fy of [-120, 0, 120]) {
    const top = worldToScreen(-hw, fy, proj, wallH);
    const bot = worldToScreen(-hw, fy, proj, 0);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bot.x, bot.y);
    ctx.stroke();
  }

  // Distressed stenciled floor number on left wall (e.g. "03")
  if (floorNum > 0) {
    const st = worldToScreen(-hw, -25, proj, 96);
    ctx.save();
    ctx.translate(st.x + 14 * proj.baseScale, st.y);
    ctx.transform(0.8, -0.26, 0, 1.0, 0, 0);
    ctx.font = stencilFont;
    ctx.fillStyle = "rgba(18, 22, 18, 0.56)";
    ctx.fillText(String(floorNum).padStart(2, "0"), 0, 0);
    ctx.restore();
  }

  // 4. Right Concrete Wall (warmer amber wash near upper-right wall light like Screenshot 2)
  const rightGrad = ctx.createLinearGradient(bR.x, 0, tfR.x, 0);
  rightGrad.addColorStop(0, "#505951");
  rightGrad.addColorStop(0.55, "#44473c");
  rightGrad.addColorStop(1, "#21211b");
  drawPolygon(ctx, [tbR, tfR, fR, bR], rightGrad, "#121512", 1.5);

  // Right wall warm recessed lamp fixture (high right corner in Screenshot 2)
  const lampTL = worldToScreen(hw, 25, proj, 178);
  const lampTR = worldToScreen(hw, 68, proj, 178);
  const lampBR = worldToScreen(hw, 68, proj, 128);
  const lampBL = worldToScreen(hw, 25, proj, 128);
  const lampGlow = ctx.createRadialGradient(
    (lampTL.x + lampBR.x) * 0.5,
    (lampTL.y + lampBR.y) * 0.5,
    4,
    (lampTL.x + lampBR.x) * 0.5,
    (lampTL.y + lampBR.y) * 0.5,
    190 * proj.baseScale
  );
  lampGlow.addColorStop(0, "rgba(255, 214, 150, 0.55)");
  lampGlow.addColorStop(0.35, "rgba(212, 167, 44, 0.2)");
  lampGlow.addColorStop(1, "rgba(212, 167, 44, 0)");
  ctx.fillStyle = lampGlow;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  drawPolygon(ctx, [lampTL, lampTR, lampBR, lampBL], "#fff0cf", "#3b2f1c", 2);

  // Wall vent slats
  const ventRects = [
    [
      worldToScreen(-hw, -90, proj, 198),
      worldToScreen(-hw, -18, proj, 198),
      worldToScreen(-hw, -18, proj, 174),
      worldToScreen(-hw, -90, proj, 174),
    ],
    [
      worldToScreen(hw, -92, proj, 198),
      worldToScreen(hw, -20, proj, 198),
      worldToScreen(hw, -20, proj, 174),
      worldToScreen(hw, -92, proj, 174),
    ],
  ];
  for (const vr of ventRects) drawPolygon(ctx, vr, "#161814", "#2c3028", 1);

  // Concrete noise texture overlay across whole shell
  if (noise) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  // Floor-wall ambient occlusion dark seam
  ctx.strokeStyle = "rgba(6, 8, 6, 0.52)";
  ctx.lineWidth = Math.max(4, 10 * proj.baseScale);
  ctx.beginPath();
  ctx.moveTo(fL.x, fL.y);
  ctx.lineTo(bL.x, bL.y);
  ctx.lineTo(bR.x, bR.y);
  ctx.lineTo(fR.x, fR.y);
  ctx.stroke();
}

export function drawBackConcreteBunk(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection
): void {
  const { minX, maxX, minY, maxY } = CELL.BUNK;
  const h = 34;

  const tBL = worldToScreen(minX, minY, proj, h);
  const tBR = worldToScreen(maxX, minY, proj, h);
  const tFR = worldToScreen(maxX, maxY, proj, h);
  const tFL = worldToScreen(minX, maxY, proj, h);

  const bFL = worldToScreen(minX, maxY, proj, 0);
  const bFR = worldToScreen(maxX, maxY, proj, 0);

  // Soft contact shadow
  const shL = worldToScreen(minX - 6, maxY + 12, proj, 0);
  const shR = worldToScreen(maxX + 6, maxY + 12, proj, 0);
  drawPolygon(ctx, [bFL, bFR, shR, shL], "rgba(6,8,6,0.45)");

  // Concrete legs & front pedestal
  drawPolygon(ctx, [tFL, tFR, bFR, bFL], "#3d4743", "#1e2421", 1);
  ctx.fillStyle = "#181d1a";
  ctx.fillRect(
    bFL.x + 22 * proj.baseScale,
    tFL.y + 10 * proj.baseScale,
    bFR.x - bFL.x - 44 * proj.baseScale,
    bFL.y - tFL.y - 10 * proj.baseScale
  );

  // Concrete top frame
  drawPolygon(ctx, [tBL, tBR, tFR, tFL], "#58635e", "#2b322e", 1);

  // Rumpled pale linen mattress & tangled blanket (Screenshot 2 back focal prop)
  const mBL = worldToScreen(minX + 10, minY + 4, proj, h + 10);
  const mBR = worldToScreen(maxX - 10, minY + 4, proj, h + 10);
  const mFR = worldToScreen(maxX - 10, maxY - 6, proj, h + 10);
  const mFL = worldToScreen(minX + 10, maxY - 6, proj, h + 10);
  const matGrad = ctx.createLinearGradient(mBL.x, mBL.y, mFR.x, mFR.y);
  matGrad.addColorStop(0, "#cfd4cc");
  matGrad.addColorStop(0.5, "#a6aca3");
  matGrad.addColorStop(1, "#7c847d");
  drawPolygon(
    ctx,
    [mBL, mBR, mFR, mFL],
    matGrad,
    "#4a524c",
    1
  );

  // Crumpled blanket mound folds
  const f1 = worldToScreen(minX + 20, minY + 18, proj, h + 16);
  const f2 = worldToScreen(maxX - 42, minY + 12, proj, h + 20);
  const f3 = worldToScreen(maxX - 24, maxY - 16, proj, h + 12);
  const f4 = worldToScreen(minX + 18, maxY - 14, proj, h + 13);
  drawPolygon(ctx, [f1, f2, f3, f4], "#b7bdb4", "rgba(56,62,56,0.4)", 1);

}

export function drawRightWallFixtures(ctx: CanvasRenderingContext2D, proj: RoomProjection): void {
  const hw = CELL.HALF_W;

  // Tarnished steel mirror mounted above sink
  const mTL = worldToScreen(hw, -34, proj, 122);
  const mTR = worldToScreen(hw, 28, proj, 122);
  const mBR = worldToScreen(hw, 28, proj, 64);
  const mBL = worldToScreen(hw, -34, proj, 64);
  const mirGrad = ctx.createLinearGradient(mTL.x, mTL.y, mBR.x, mBR.y);
  mirGrad.addColorStop(0, "#7c8276");
  mirGrad.addColorStop(0.5, "#42463d");
  mirGrad.addColorStop(1, "#696e62");
  drawPolygon(ctx, [mTL, mTR, mBR, mBL], mirGrad, "#23261f", 2);

  // Concrete sink block
  const sx0 = CELL.SINK.minX + 14;
  const sx1 = hw;
  const sy0 = -36;
  const sy1 = 36;
  const sh = 50;
  const sTL = worldToScreen(sx0, sy0, proj, sh);
  const sTR = worldToScreen(sx1, sy0, proj, sh);
  const sBR = worldToScreen(sx1, sy1, proj, sh);
  const sBL = worldToScreen(sx0, sy1, proj, sh);
  const sbBL = worldToScreen(sx0, sy1, proj, 0);
  const sbBR = worldToScreen(sx1, sy1, proj, 0);
  const sbTL = worldToScreen(sx0, sy0, proj, 0);

  drawPolygon(ctx, [sTL, sBL, sbBL, sbTL], "#393d35", "#1c1f1a", 1);
  drawPolygon(ctx, [sBL, sBR, sbBR, sbBL], "#292d27", "#141612", 1);
  drawPolygon(ctx, [sTL, sTR, sBR, sBL], "#5a5e52", "#262a23", 1);

  // Recessed sink basin
  const bTL = worldToScreen(sx0 + 12, sy0 + 12, proj, sh - 1);
  const bTR = worldToScreen(sx1 - 12, sy0 + 12, proj, sh - 1);
  const bBR = worldToScreen(sx1 - 12, sy1 - 12, proj, sh - 1);
  const bBL = worldToScreen(sx0 + 12, sy1 - 12, proj, sh - 1);
  drawPolygon(ctx, [bTL, bTR, bBR, bBL], "#1a1d19", "#0f110e", 1);

  // Low concrete toilet block beside sink
  const ty0 = 58;
  const ty1 = 122;
  const th = 30;
  const tTL = worldToScreen(sx0 + 8, ty0, proj, th);
  const tTR = worldToScreen(sx1, ty0, proj, th);
  const tBR = worldToScreen(sx1, ty1, proj, th);
  const tBL = worldToScreen(sx0 + 8, ty1, proj, th);
  const tbBL = worldToScreen(sx0 + 8, ty1, proj, 0);
  const tbBR = worldToScreen(sx1, ty1, proj, 0);
  const tbTL = worldToScreen(sx0 + 8, ty0, proj, 0);

  drawPolygon(ctx, [tTL, tBL, tbBL, tbTL], "#343730", "#171915", 1);
  drawPolygon(ctx, [tBL, tBR, tbBR, tbBL], "#242721", "#121310", 1);
  drawPolygon(ctx, [tTL, tTR, tBR, tBL], "#4f5349", "#21241f", 1);
  const hole = worldToScreen((sx0 + sx1) * 0.5 + 4, (ty0 + ty1) * 0.5, proj, th);
  ctx.fillStyle = "#121411";
  ctx.beginPath();
  ctx.ellipse(hole.x, hole.y, 12 * hole.scale, 8 * hole.scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCentralShaftAbyss(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  rimStroke: string
): void {
  const shaftRx = ROOM.HOLE_RX + 4;
  const shaftRy = ROOM.HOLE_RY + 4;
  const rimRing = buildHexRingPoints(shaftRx, shaftRy, proj, 0, HEX_SEGMENTS);
  const outerRing = buildHexRingPoints(shaftRx + 11, shaftRy + 9, proj, 0, HEX_SEGMENTS);

  // Outer beveled weathered concrete collar ring around the hexagonal shaft hole
  const collarTop = outerRing.reduce((m, p) => (p.y < m ? p.y : m), Infinity);
  const collarBot = outerRing.reduce((m, p) => (p.y > m ? p.y : m), -Infinity);
  const collarGrad = ctx.createLinearGradient(0, collarTop, 0, collarBot);
  collarGrad.addColorStop(0, "#41473f");
  collarGrad.addColorStop(0.5, "#31362f");
  collarGrad.addColorStop(1, "#222620");

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outerRing[0].x, outerRing[0].y);
  for (let i = 1; i < outerRing.length; i++) ctx.lineTo(outerRing[i].x, outerRing[i].y);
  ctx.closePath();
  ctx.moveTo(rimRing[0].x, rimRing[0].y);
  for (let i = rimRing.length - 1; i >= 0; i--) ctx.lineTo(rimRing[i].x, rimRing[i].y);
  ctx.closePath();
  ctx.fillStyle = collarGrad;
  ctx.fill("evenodd");

  // Outer collar hairline seam & corner concrete expansion ticks
  drawPolygon(ctx, outerRing, undefined, "#151814", 1.2);
  ctx.strokeStyle = "rgba(18, 20, 17, 0.6)";
  ctx.lineWidth = 1;
  for (let i = 0; i < HEX_SEGMENTS; i++) {
    ctx.beginPath();
    ctx.moveTo(rimRing[i].x, rimRing[i].y);
    ctx.lineTo(outerRing[i].x, outerRing[i].y);
    ctx.stroke();
  }
  ctx.restore();

  // Dark pit abyss interior clipped strictly inside the hexagonal floor hole rim
  const pitGrad = ctx.createLinearGradient(0, collarTop, 0, collarBot);
  pitGrad.addColorStop(0, "#050706");
  pitGrad.addColorStop(0.55, "#0c0f0c");
  pitGrad.addColorStop(1, "#020302");
  drawPolygon(ctx, rimRing, pitGrad);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(rimRing[0].x, rimRing[0].y);
  for (let i = 1; i < rimRing.length; i++) ctx.lineTo(rimRing[i].x, rimRing[i].y);
  ctx.closePath();
  ctx.clip();

  // Receding hexagonal inner concrete wall quads shaded by normal facing camera
  const deepRing = buildHexRingPoints(shaftRx, shaftRy, proj, -124, HEX_SEGMENTS);
  for (let i = 0; i < HEX_SEGMENTS; i++) {
    const j = (i + 1) % HEX_SEGMENTS;
    const ny = ((rimRing[i].wy + rimRing[j].wy) * 0.5) / Math.max(1, shaftRy);
    const shade = Math.max(0, -ny); // back wall catches cool overhead pit haze
    const rr = Math.round(8 + shade * 24);
    const gg = Math.round(10 + shade * 28);
    const bb = Math.round(9 + shade * 23);
    drawPolygon(
      ctx,
      [rimRing[i], rimRing[j], deepRing[j], deepRing[i]],
      `rgb(${rr}, ${gg}, ${bb})`
    );
  }

  // Horizontal concrete slab seam rings descending into the dark hexagonal shaft
  ctx.lineWidth = 1;
  for (const rz of [-30, -64, -98]) {
    const seam = buildHexRingPoints(shaftRx - 0.5, shaftRy - 0.5, proj, rz, HEX_SEGMENTS);
    ctx.strokeStyle =
      rz === -30
        ? "rgba(85, 92, 82, 0.42)"
        : rz === -64
          ? "rgba(58, 64, 56, 0.34)"
          : "rgba(38, 42, 36, 0.28)";
    drawPolygon(ctx, seam, undefined, ctx.strokeStyle, 1);
  }

  // 4 vertical steel lift cables / guide rails at hexagonal corners
  const railAngles = [(-2 * Math.PI) / 3, -Math.PI / 3, Math.PI / 3, (2 * Math.PI) / 3];
  for (const ang of railAngles) {
    const rx = Math.cos(ang) * (shaftRx - 2);
    const ry = Math.sin(ang) * (shaftRy - 2);
    const top = worldToScreen(rx, ry, proj, 0);
    const bot = worldToScreen(rx, ry, proj, -165);
    ctx.strokeStyle = "#3a4138";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bot.x, bot.y);
    ctx.stroke();

    // Small steel guide bracket collar at rim lip
    ctx.fillStyle = "#555950";
    ctx.fillRect(top.x - 2.5 * top.scale, top.y - 2 * top.scale, 5 * top.scale, 4 * top.scale);
  }

  ctx.restore();

  // Subtle floor steel rim bevel highlight around circular opening
  drawPolygon(ctx, rimRing, undefined, rimStroke, 2);
}

export function drawSlab(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  offsetZ: number,
  plates: readonly Plate[],
  lockColor: string
): void {
  const slabRx = ROOM.HOLE_RX;
  const slabRy = ROOM.HOLE_RY;
  const slabThick = 24;
  const topZ = offsetZ + slabThick;
  const botZ = offsetZ;

  // Soft hexagonal drop shadow on concrete floor while descending overhead
  if (offsetZ > 6) {
    const shAlpha = Math.max(0.08, 0.44 - offsetZ / 1200);
    const shRing = buildHexRingPoints(slabRx + 2, slabRy + 2, proj, 0, HEX_SEGMENTS);
    drawPolygon(ctx, shRing, `rgba(0,0,0,${shAlpha})`);
  }

  const topRing = buildHexRingPoints(slabRx, slabRy, proj, topZ, HEX_SEGMENTS);
  const botRing = buildHexRingPoints(slabRx, slabRy, proj, botZ, HEX_SEGMENTS);
  const deckRing = buildHexRingPoints(slabRx - 8, slabRy - 6, proj, topZ + 0.5, HEX_SEGMENTS);

  // Heavy hexagonal concrete/steel slab skirt (3 front camera-facing faces: 0->1, 1->2, 2->3)
  for (let i = 0; i < HEX_SEGMENTS; i++) {
    const j = (i + 1) % HEX_SEGMENTS;
    if (topRing[i].wy + topRing[j].wy <= 1) continue;
    const midAngle = Math.atan2(
      topRing[i].wy + topRing[j].wy,
      topRing[i].wx + topRing[j].wx
    );
    const light = 0.5 + 0.5 * Math.cos(midAngle - Math.PI * 0.68);
    const rCol = Math.round(18 + light * 28);
    const gCol = Math.round(20 + light * 28);
    const bCol = Math.round(17 + light * 23);
    drawPolygon(
      ctx,
      [topRing[i], topRing[j], botRing[j], botRing[i]],
      `rgb(${rCol}, ${gCol}, ${bCol})`,
      "#121410",
      1
    );
  }
  const frontBot = botRing.filter((p) => p.wy >= -2);
  if (frontBot.length > 1) {
    ctx.beginPath();
    ctx.moveTo(frontBot[0].x, frontBot[0].y);
    for (let i = 1; i < frontBot.length; i++) {
      ctx.lineTo(frontBot[i].x, frontBot[i].y);
    }
    ctx.strokeStyle = "#0c0d0b";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Outer beveled weathered steel flange rim
  const topMinY = topRing.reduce((m, p) => (p.y < m ? p.y : m), Infinity);
  const topMaxY = topRing.reduce((m, p) => (p.y > m ? p.y : m), -Infinity);
  const rimGrad = ctx.createLinearGradient(0, topMinY, 0, topMaxY);
  rimGrad.addColorStop(0, "#50544a");
  rimGrad.addColorStop(0.5, "#33362f");
  rimGrad.addColorStop(1, "#22251f");
  drawPolygon(ctx, topRing, rimGrad, "#161814", 2);

  // Recessed hexagonal dark banquet surface
  const centerPt = worldToScreen(0, 0, proj, topZ + 0.5);
  const deckGrad = ctx.createRadialGradient(
    centerPt.x,
    centerPt.y - 8 * centerPt.scale,
    8 * centerPt.scale,
    centerPt.x,
    centerPt.y,
    slabRx * 1.05 * centerPt.scale
  );
  deckGrad.addColorStop(0, "#4b453b");
  deckGrad.addColorStop(0.62, "#342f27");
  deckGrad.addColorStop(1, "#1f1d18");
  drawPolygon(ctx, deckRing, deckGrad, "#181915", 1.4);

  // Concentric brushed-steel inlay ring dividing outer personal plates & inner drinks centerpiece
  const dividerRing = buildHexRingPoints(slabRx * 0.45, slabRy * 0.45, proj, topZ + 0.7, HEX_SEGMENTS);
  ctx.save();
  ctx.setLineDash([5, 4]);
  drawPolygon(ctx, dividerRing, undefined, "rgba(133, 132, 121, 0.34)", 1.1);
  ctx.restore();

  // Subtle grime smears, spilled stains & scattered crumbs/cutlery kept strictly inside hexagonal deck
  for (let i = 0; i < 8; i++) {
    const ang = i * 0.83 + 0.25;
    const rad = 26 + ((i * 23) % 58);
    const sp = worldToScreen(
      Math.cos(ang) * rad * 1.05,
      Math.sin(ang) * rad * 0.78,
      proj,
      topZ + 0.8
    );
    ctx.fillStyle = i % 2 === 0 ? "rgba(44,18,14,0.26)" : "rgba(20,17,13,0.3)";
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 16 * sp.scale, 8.5 * sp.scale, i * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(216, 208, 186, 0.34)";
  for (let i = 0; i < 16; i++) {
    const ang = i * 2.399;
    const rad = 18 + ((i * 31) % 72);
    const cp = worldToScreen(
      Math.cos(ang) * rad * 1.05,
      Math.sin(ang) * rad * 0.78,
      proj,
      topZ + 0.8
    );
    ctx.fillRect(cp.x, cp.y, 2.2 * cp.scale, 1.5 * cp.scale);
  }
  ctx.strokeStyle = "rgba(195, 198, 186, 0.42)";
  ctx.lineWidth = 1.1;
  for (const [fx, fy, ang] of [
    [-58, 28, 0.5],
    [54, -26, -0.8],
    [16, 62, 0.15],
  ]) {
    const fp = worldToScreen(fx, fy, proj, topZ + 0.8);
    ctx.beginPath();
    ctx.moveTo(fp.x - Math.cos(ang) * 7 * fp.scale, fp.y - Math.sin(ang) * 4 * fp.scale);
    ctx.lineTo(fp.x + Math.cos(ang) * 7 * fp.scale, fp.y + Math.sin(ang) * 4 * fp.scale);
    ctx.stroke();
  }

  // 4 hydraulic lock clamps & taut vertical steel lift cables at hexagonal corners
  const clampAngles = [(-2 * Math.PI) / 3, -Math.PI / 3, Math.PI / 3, (2 * Math.PI) / 3];
  for (const ang of clampAngles) {
    const cx = Math.cos(ang) * (slabRx - 3);
    const cy = Math.sin(ang) * (slabRy - 3);
    const lp = worldToScreen(cx, cy, proj, topZ + 1);
    if (offsetZ > -10) {
      const cableTop = worldToScreen(cx, cy, proj, topZ + 290);
      ctx.strokeStyle = "rgba(133, 132, 121, 0.28)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(lp.x, lp.y);
      ctx.lineTo(cableTop.x, cableTop.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#161814";
    ctx.fillRect(lp.x - 4.5 * lp.scale, lp.y - 3 * lp.scale, 9 * lp.scale, 6 * lp.scale);
    ctx.fillStyle = lockColor;
    ctx.fillRect(lp.x - 2.6 * lp.scale, lp.y - 1.6 * lp.scale, 5.2 * lp.scale, 3.2 * lp.scale);
  }

  const spots = plates.map((p, i) => ({ p, ...plateSpot(i, plates.length) }));
  spots.sort((a, b) => a.y - b.y);
  for (const { p, x, y } of spots) {
    const pt = worldToScreen(x, y, proj, topZ + 1.5);
    drawPlate(ctx, pt.x, pt.y, pt.scale, p.dish, p.state);
  }
}

export function drawPlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  dish: number,
  state: Plate["state"]
): void {
  ctx.save();
  ctx.translate(x, y);

  // Outer-ring 1.35x scaled hero FOOD personal platter
  const ps = 1.35;



  // Base plate shadow & crisp dual-bevel porcelain/steel hero platter
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(2 * s, 2.5 * s, 18.2 * ps * s, 10.1 * ps * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = state === "GONE" ? "#5a574f" : "#d8d3c3";
  ctx.strokeStyle = "#1c1d18";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17 * ps * s, 9.5 * ps * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner plate well bevel
  ctx.fillStyle = state === "GONE" ? "#4a4740" : "#b8b2a2";
  ctx.beginPath();
  ctx.ellipse(0, 0.4 * s, 13.4 * ps * s, 7.2 * ps * s, 0, 0, Math.PI * 2);
  ctx.fill();


  if (state === "GONE") {
    ctx.save();
    ctx.scale(ps * 0.92, ps * 0.92);
    // Ravaged dirty plate: spilled grease/sauce stains, gnawed bone & stray cutlery
    ctx.fillStyle = "rgba(74, 42, 26, 0.55)";
    ctx.beginPath();
    ctx.ellipse(-2 * s, 1 * s, 9 * s, 4.5 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d9d4c4";
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(-8 * s, -2 * s);
    ctx.lineTo(7 * s, 3 * s);
    ctx.stroke();
    ctx.fillStyle = "#d9d4c4";
    ctx.beginPath();
    ctx.arc(-8 * s, -2 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.arc(7 * s, 3 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
    return;
  }

  // Distinct 2D food art per DishKind scaled proportionally for the big hero platter
  ctx.save();
  ctx.scale(1.28, 1.28);
  switch (DISHES[dish % DISHES.length]) {
    case "ROAST_FOWL":
      ctx.fillStyle = "#8a4d22";
      ctx.beginPath();
      ctx.ellipse(-1 * s, -3 * s, 11 * s, 6.5 * s, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b97236";
      ctx.beginPath();
      ctx.ellipse(-2 * s, -5 * s, 7 * s, 3.2 * s, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e4e0d3";
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(8 * s, -2 * s);
      ctx.lineTo(13 * s, -4 * s);
      ctx.stroke();
      break;
    case "RIB_ROAST":
      ctx.fillStyle = "#62221c";
      ctx.fillRect(-10 * s, -7 * s, 20 * s, 8 * s);
      ctx.fillStyle = "#8d3428";
      ctx.fillRect(-8 * s, -8 * s, 16 * s, 3 * s);
      ctx.fillStyle = "#e4e0d3";
      for (const bx of [-7, -2, 3, 7]) {
        ctx.fillRect(bx * s, -1 * s, 1.8 * s, 3.5 * s);
      }
      break;
    case "STEW_POT":
      ctx.fillStyle = "#2b2c2a";
      ctx.beginPath();
      ctx.ellipse(0, -4 * s, 10 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7d4b23";
      ctx.beginPath();
      ctx.ellipse(0, -5 * s, 7.5 * s, 4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d4a72c";
      ctx.fillRect(-3 * s, -6 * s, 2.2 * s, 2 * s);
      ctx.fillRect(2 * s, -4.5 * s, 2 * s, 2 * s);
      break;
    case "BREAD_LOAF":
      ctx.fillStyle = "#9b6b34";
      ctx.beginPath();
      ctx.ellipse(0, -4 * s, 11 * s, 6.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#5c3b19";
      ctx.lineWidth = 1.2 * s;
      for (const sx of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.moveTo((sx - 2) * s, -7 * s);
        ctx.lineTo((sx + 2) * s, -2 * s);
        ctx.stroke();
      }
      break;
    case "FRUIT_BOWL":
      ctx.fillStyle = "#7b2626";
      ctx.beginPath();
      ctx.arc(-5 * s, -4 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b8c94a";
      ctx.beginPath();
      ctx.arc(3 * s, -3 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d4a72c";
      ctx.beginPath();
      ctx.arc(-1 * s, -8 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "CAKE_TIER":
      ctx.fillStyle = "#d8d1bf";
      ctx.fillRect(-9 * s, -8 * s, 18 * s, 9 * s);
      ctx.fillStyle = "#8e2d2d";
      ctx.fillRect(-9 * s, -4 * s, 18 * s, 2 * s);
      ctx.fillStyle = "#ece6d6";
      ctx.beginPath();
      ctx.ellipse(0, -8 * s, 9 * s, 4.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c62828";
      ctx.beginPath();
      ctx.arc(0, -10 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "WINE_DECANT":
      ctx.fillStyle = "#1c241b";
      ctx.fillRect(-6 * s, -21 * s, 6 * s, 19 * s);
      ctx.fillRect(-4.5 * s, -26 * s, 3 * s, 6 * s);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(-5 * s, -14 * s, 4 * s, 5 * s);
      ctx.fillStyle = "#7a1919";
      ctx.fillRect(3 * s, -9 * s, 5 * s, 7 * s);
      break;
    case "CANNED_HASH":
    default:
      ctx.fillStyle = "#6e7368";
      ctx.fillRect(-8 * s, -9 * s, 16 * s, 9 * s);
      ctx.fillStyle = "#b8b4a4";
      ctx.beginPath();
      ctx.ellipse(0, -9 * s, 8 * s, 3.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#8c4a2e";
      ctx.beginPath();
      ctx.ellipse(0, -9 * s, 6 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();

  ctx.restore();
}

export function drawInmate(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  opts: InmateDrawOpts
): void {
  const app = opts.appearance;
  const base = worldToScreen(opts.x, opts.y, proj, opts.z ?? 0);
  const s = base.scale * app.heightScale;
  const bob =
    opts.pose === "WALK"
      ? Math.abs(Math.sin(opts.walkCycle)) * 4.5 * s
      : Math.sin(opts.walkCycle) * 1.1 * s;
  const swing = opts.pose === "WALK" ? Math.sin(opts.walkCycle) * 7 * s : 0;

  const shoulderW =
    app.build === "BROAD"
      ? 17.5 * s
      : app.build === "SLIM"
        ? 13.5 * s
        : app.build === "COMPACT"
          ? 14.5 * s
          : 15.5 * s;
  const waistW = app.taperedTorso ? shoulderW * 0.78 : shoulderW * 0.96;
  const elderStoop = app.age === "ELDER" ? 2.5 * s : 0;

  ctx.save();
  ctx.translate(base.x, base.y);
  if (opts.spin) {
    ctx.translate(0, -32 * s);
    ctx.rotate(opts.spin);
    ctx.scale(opts.shrink ?? 1, opts.shrink ?? 1);
    ctx.translate(0, 32 * s);
  }

  // Soft floor contact shadow
  ctx.fillStyle = "rgba(4, 6, 4, 0.56)";
  ctx.beginPath();
  ctx.ellipse(0, 2 * s, shoulderW * 1.12, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();


  if (opts.ring) {
    ctx.strokeStyle = opts.ring;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 21 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Legs / dark weathered boots
  const legSpread = waistW * 0.42;
  ctx.fillStyle = app.pantsColor;
  ctx.fillRect(-legSpread - 3.5 * s + swing * 0.4, -18 * s, 7 * s, 20 * s);
  ctx.fillRect(legSpread - 3.5 * s - swing * 0.4, -18 * s, 7 * s, 20 * s);

  const hunch = (opts.pose === "EAT" ? 10 * s : 0) + elderStoop;
  const torsoTop = -52 * s - bob + hunch;
  const torsoBot = -16 * s - bob + hunch * 0.65;

  // Back-draping long hair / braids behind torso when facing DOWN/LEFT/RIGHT
  const headY = -61 * s - bob + hunch * 1.15;
  if (app.hairStyle === "LONG" && opts.facing !== "UP") {
    ctx.fillStyle = app.hairColor;
    ctx.beginPath();
    ctx.roundRect(-11.5 * s, headY - 1 * s, 23 * s, 20 * s, 5 * s);
    ctx.fill();
  }

  // Torso (distinct silhouette per build & gender)
  ctx.fillStyle = app.jacketColor;
  ctx.strokeStyle = "#181713";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-shoulderW, torsoTop + 6 * s);
  ctx.quadraticCurveTo(-shoulderW, torsoTop, -shoulderW + 6 * s, torsoTop);
  ctx.lineTo(shoulderW - 6 * s, torsoTop);
  ctx.quadraticCurveTo(shoulderW, torsoTop, shoulderW, torsoTop + 6 * s);
  ctx.lineTo(waistW, torsoBot);
  ctx.lineTo(-waistW, torsoBot);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Outfit style details (collars, lapels, rolled sleeves / sleeveless arms)
  if (app.outfitStyle === "HEAVY_COAT") {
    ctx.fillStyle = app.trimColor;
    ctx.beginPath();
    ctx.moveTo(-6 * s, torsoTop);
    ctx.lineTo(0, torsoTop + 12 * s);
    ctx.lineTo(6 * s, torsoTop);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(12,13,11,0.55)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, torsoTop + 11 * s);
    ctx.lineTo(0, torsoBot);
    ctx.stroke();
  } else if (app.outfitStyle === "WORK_JACKET") {
    ctx.fillStyle = app.trimColor;
    ctx.fillRect(-shoulderW * 0.45, torsoTop, shoulderW * 0.9, 4 * s);
    ctx.strokeStyle = "rgba(12,13,11,0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, torsoTop + 4 * s);
    ctx.lineTo(0, torsoBot);
    ctx.stroke();
  } else if (app.outfitStyle === "HENLEY") {
    ctx.fillStyle = app.trimColor;
    ctx.fillRect(-2 * s, torsoTop + 2 * s, 4 * s, 9 * s);
    ctx.fillStyle = "#c8c3b4";
    ctx.fillRect(-0.8 * s, torsoTop + 4 * s, 1.6 * s, 1.6 * s);
    ctx.fillRect(-0.8 * s, torsoTop + 8 * s, 1.6 * s, 1.6 * s);
  }

  // Sleeveless vest / rolled-sleeves exposed forearms in character's skin tone
  if (
    opts.pose !== "EAT" &&
    (app.outfitStyle === "SLEEVELESS_VEST" || app.outfitStyle === "ROLLED_SLEEVES")
  ) {
    const armTop =
      app.outfitStyle === "SLEEVELESS_VEST" ? torsoTop + 6 * s : torsoTop + 16 * s;
    const armLen = app.outfitStyle === "SLEEVELESS_VEST" ? 21 * s : 12 * s;
    ctx.fillStyle = app.skinColor;
    ctx.strokeStyle = "#181713";
    ctx.lineWidth = 1;
    ctx.fillRect(-shoulderW - 2.2 * s, armTop, 4.5 * s, armLen);
    ctx.strokeRect(-shoulderW - 2.2 * s, armTop, 4.5 * s, armLen);
    ctx.fillRect(shoulderW - 2.3 * s, armTop, 4.5 * s, armLen);
    ctx.strokeRect(shoulderW - 2.3 * s, armTop, 4.5 * s, armLen);
  }

  // Chest inmate stencil patch or weathered neck bandana
  if (app.accessory === "CHEST_PATCH" && opts.facing !== "UP") {
    ctx.fillStyle = "#d8d4c5";
    ctx.fillRect(shoulderW * 0.22, torsoTop + 9 * s, 7 * s, 4.5 * s);
    ctx.fillStyle = "#161814";
    ctx.fillRect(shoulderW * 0.26, torsoTop + 10.6 * s, 5 * s, 1.4 * s);
  } else if (app.accessory === "NECK_BANDANA") {
    ctx.fillStyle = "#6e382b";
    ctx.beginPath();
    ctx.moveTo(-7.5 * s, torsoTop - 1 * s);
    ctx.lineTo(7.5 * s, torsoTop - 1 * s);
    ctx.lineTo(0, torsoTop + 8.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#261612";
    ctx.lineWidth = 1;
    ctx.stroke();
  }




  // Subtle fabric shoulder highlight
  ctx.fillStyle = "rgba(228, 224, 211, 0.08)";
  ctx.beginPath();
  ctx.ellipse(0, torsoTop + 3 * s, shoulderW * 0.85, 4.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arms / Pose variation
  if (opts.pose === "EAT") {
    const chew = Math.sin(opts.walkCycle * 3.5) * 2.5 * s;
    ctx.strokeStyle =
      app.outfitStyle === "SLEEVELESS_VEST" ? app.skinColor : app.jacketColor;
    ctx.lineWidth = 6.5 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-shoulderW * 0.9, torsoTop + 10 * s);
    ctx.lineTo(-9 * s, torsoTop + 20 * s + chew);
    ctx.moveTo(shoulderW * 0.9, torsoTop + 10 * s);
    ctx.lineTo(9 * s, torsoTop + 20 * s - chew);
    ctx.stroke();
  }

  // Head (diverse skin tone + jaw shadow)
  const headR = app.build === "SLIM" ? 10 * s : 10.6 * s;
  ctx.fillStyle = app.skinColor;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  // Subtle lower-face shading for depth
  ctx.fillStyle = app.skinShadow;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.arc(0, headY + 1.4 * s, headR * 0.92, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "#1d1b16";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.stroke();

  // Face details when not turned away (facing DOWN / LEFT / RIGHT)
  const faceShiftX =
    opts.facing === "LEFT" ? -2.8 * s : opts.facing === "RIGHT" ? 2.8 * s : 0;
  if (opts.facing !== "UP") {
    // Eyes
    ctx.fillStyle = "#141310";
    const eyeY = headY + 0.4 * s;
    ctx.beginPath();
    ctx.arc(faceShiftX - 3.3 * s, eyeY, 1.35 * s, 0, Math.PI * 2);
    ctx.arc(faceShiftX + 3.3 * s, eyeY, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();

    // Elder / veteran brow crease
    if (app.age === "ELDER" || app.age === "VETERAN") {
      ctx.strokeStyle = app.skinShadow;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 5 * s, eyeY - 2.6 * s);
      ctx.lineTo(faceShiftX - 1.5 * s, eyeY - 2.3 * s);
      ctx.moveTo(faceShiftX + 1.5 * s, eyeY - 2.3 * s);
      ctx.lineTo(faceShiftX + 5 * s, eyeY - 2.6 * s);
      ctx.stroke();
    }

    // Facial hair
    if (app.facialHair === "FULL_BEARD") {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.6, headY + 2.2 * s, headR * 0.88, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fill();
    } else if (app.facialHair === "MUSTACHE") {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.roundRect(faceShiftX - 4.5 * s, headY + 3.4 * s, 9 * s, 2.6 * s, 1.2 * s);
      ctx.fill();
    } else if (app.facialHair === "GOATEE") {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.ellipse(faceShiftX, headY + 6.4 * s, 3.2 * s, 2.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (app.facialHair === "STUBBLE") {
      ctx.fillStyle = "rgba(22, 20, 18, 0.28)";
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.5, headY + 2.5 * s, headR * 0.82, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.fill();
    }

    // Facial accessories: Glasses, Eye Patch, Cheek Scar
    if (app.accessory === "GLASSES") {
      ctx.strokeStyle = "#d8d4c5";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(faceShiftX - 6.2 * s, eyeY - 2 * s, 5 * s, 3.8 * s);
      ctx.strokeRect(faceShiftX + 1.2 * s, eyeY - 2 * s, 5 * s, 3.8 * s);
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 1.2 * s, eyeY - 0.2 * s);
      ctx.lineTo(faceShiftX + 1.2 * s, eyeY - 0.2 * s);
      ctx.stroke();
    } else if (app.accessory === "EYE_PATCH") {
      ctx.strokeStyle = "#161614";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 8 * s, eyeY - 4 * s);
      ctx.lineTo(faceShiftX + 8 * s, eyeY + 2 * s);
      ctx.stroke();
      ctx.fillStyle = "#161614";
      ctx.beginPath();
      ctx.ellipse(faceShiftX + 3.3 * s, eyeY, 2.6 * s, 2.1 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (app.accessory === "CHEEK_SCAR") {
      ctx.strokeStyle = "#7a2c24";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(faceShiftX + 2 * s, eyeY + 1.5 * s);
      ctx.lineTo(faceShiftX + 5.6 * s, eyeY + 5.2 * s);
      ctx.stroke();
    }
  }

  // Hairstyles (10 distinct silhouettes, facing-aware)
  ctx.fillStyle = app.hairColor;
  if (app.hairStyle === "AFRO") {
    ctx.beginPath();
    ctx.arc(0, headY - 3.5 * s, headR * 1.22, opts.facing === "UP" ? 0 : Math.PI * 0.85, opts.facing === "UP" ? Math.PI * 2 : Math.PI * 2.15);
    ctx.fill();
  } else if (app.hairStyle === "HIGH_BUN") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.03, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.04, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, headY - headR - 2.6 * s, 4.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#858479";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-4 * s, headY - headR - 0.3 * s);
    ctx.lineTo(4 * s, headY - headR - 0.3 * s);
    ctx.stroke();
  } else if (app.hairStyle === "BRAIDS") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.04, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.05, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    }
    // Twin hanging braids
    for (const side of [-1, 1]) {
      ctx.fillRect(side * (headR - 2.5 * s) - 2 * s, headY - 2 * s, 4 * s, 17 * s);
      ctx.fillStyle = "#858479";
      ctx.fillRect(side * (headR - 2.5 * s) - 2 * s, headY + 12.5 * s, 4 * s, 1.5 * s);
      ctx.fillStyle = app.hairColor;
    }
  } else if (app.hairStyle === "LONG") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-11.5 * s, headY - 1 * s, 23 * s, 22 * s, 5 * s);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.06, Math.PI * 0.95, Math.PI * 2.05, false);
      ctx.closePath();
      ctx.fill();
    }
  } else if (app.hairStyle === "BOB") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-11 * s, headY, 22 * s, 11 * s);
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.08, Math.PI * 0.9, Math.PI * 2.1, false);
      ctx.fill();
      ctx.fillRect(-11 * s, headY - 2 * s, 3.2 * s, 11 * s);
      ctx.fillRect(7.8 * s, headY - 2 * s, 3.2 * s, 11 * s);
    }
  } else if (app.hairStyle === "MOHAWK") {
    ctx.beginPath();
    ctx.roundRect(-3.2 * s, headY - headR - 4.5 * s, 6.4 * s, 11 * s, 2 * s);
    ctx.fill();
  } else if (app.hairStyle === "BEANIE") {
    ctx.fillStyle = "#33362f";
    ctx.beginPath();
    ctx.arc(0, headY - 2.5 * s, headR * 1.08, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#484d42";
    ctx.fillRect(-headR * 1.08, headY - 4.5 * s, headR * 2.16, 4 * s);
    ctx.strokeStyle = "#181a16";
    ctx.lineWidth = 1;
    ctx.strokeRect(-headR * 1.08, headY - 4.5 * s, headR * 2.16, 4 * s);
  } else if (app.hairStyle === "BALD") {
    // Subtle specular sheen on shaved crown + side fringe
    ctx.fillStyle = "rgba(228, 224, 211, 0.18)";
    ctx.beginPath();
    ctx.ellipse(-2.5 * s, headY - 5 * s, 3.5 * s, 2 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (app.hairStyle === "BUZZ") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 0.98, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 3 * s, headR * 0.98, Math.PI * 1.05, Math.PI * 1.95, false);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // SWEPT
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.06, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2.5 * s, headR * 1.1, Math.PI * 0.95, Math.PI * 2.05, false);
      ctx.closePath();
      ctx.fill();
    }
  }




  ctx.restore();
}

export function drawAtmosphericLighting(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  proj: RoomProjection,
  dustMotes: DustMote[],
  perfNow: number,
  isPreDrop: boolean
): void {
  // Cold pale overhead shaft light cone (amber-warm pulse during PRE_DROP)
  const coneGrad = ctx.createLinearGradient(proj.cx, 0, proj.cx, height * 0.76);
  if (isPreDrop) {
    const p = 0.14 + Math.sin(perfNow * 0.008) * 0.06;
    coneGrad.addColorStop(0, `rgba(212, 167, 44, ${p})`);
    coneGrad.addColorStop(0.55, "rgba(212, 167, 44, 0.05)");
    coneGrad.addColorStop(1, "rgba(212, 167, 44, 0)");
  } else {
    coneGrad.addColorStop(0, "rgba(205, 224, 214, 0.22)");
    coneGrad.addColorStop(0.55, "rgba(180, 200, 190, 0.08)");
    coneGrad.addColorStop(1, "rgba(180, 200, 190, 0)");
  }
  drawPolygon(
    ctx,
    [
      { x: proj.cx - 120 * proj.baseScale, y: 0 },
      { x: proj.cx + 120 * proj.baseScale, y: 0 },
      { x: proj.cx + 300 * proj.baseScale, y: height * 0.78 },
      { x: proj.cx - 300 * proj.baseScale, y: height * 0.78 },
    ],
    coneGrad
  );

  // Drifting concrete dust motes
  for (const mote of dustMotes) {
    const mx = ((mote.x + Math.sin(perfNow * 0.0005 + mote.phase) * 0.02 + 1) % 1) * width;
    const my = ((mote.y + (perfNow * 0.000018 * (mote.speed * 100))) % 1) * height;
    ctx.fillStyle = isPreDrop
        ? `rgba(212, 167, 44, ${mote.alpha * 0.95})`
        : `rgba(228, 224, 211, ${mote.alpha})`;
    ctx.beginPath();
    ctx.arc(mx, my, mote.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawSedationGasOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  perfNow: number
): void {
  const gasAlpha = Math.min(0.78, progress * 1.15);
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * (0.35 - progress * 0.25),
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.65
  );
  grad.addColorStop(0, `rgba(148, 166, 128, ${gasAlpha * 0.28})`);
  grad.addColorStop(1, `rgba(92, 110, 74, ${gasAlpha * 0.88})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Rolling fog plumes entering from sides
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const cx =
      width * 0.5 +
      side * width * (0.58 - progress * 0.42) +
      Math.sin(perfNow * 0.001 + i) * 35;
    const cy = height * (0.18 + i * 0.14);
    const rad = Math.max(width, height) * (0.28 + progress * 0.18);
    const pg = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
    pg.addColorStop(0, `rgba(176, 192, 152, ${0.26 * Math.min(1, progress * 1.4)})`);
    pg.addColorStop(1, "rgba(176, 192, 152, 0)");
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth blackout fade during final 0.8s
  if (progress > 0.82) {
    const blackAlpha = (progress - 0.82) / 0.18;
    ctx.fillStyle = `rgba(6, 7, 5, ${Math.min(1, blackAlpha)})`;
    ctx.fillRect(0, 0, width, height);
  }
}
