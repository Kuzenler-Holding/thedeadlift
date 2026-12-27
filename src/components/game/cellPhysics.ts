import type { PlayerFacing } from "@/types/game";

/** Pixels of the screen the interface covers. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CameraState {
  x: number;
  y: number;
  /** 0 = room view, 1 = leaning into the hole (or, on the lift, closing in on somebody). */
  zoom: number;
  shake: number;
  shakeX: number;
  shakeY: number;
  /** One-off shove of the whole picture, in pixels; springs back. */
  kickX: number;
  kickY: number;
  /** Eased copy of the interface insets, so the scene glides when a panel opens. */
  inset: Insets;
  insetReady: boolean;
}

export interface RoomProjection {
  cx: number;
  cy: number;
  baseScale: number;
  camX: number;
  camY: number;
  /** Roll of the ground around its middle, in radians, clockwise. Feet go with it; whoever stands on it stays upright. */
  tilt?: number;
}

const HALF_H = 230;
const PERSPECTIVE_MIN_SCALE = 0.72;
const PERSPECTIVE_RANGE = 0.36;
export const FLOOR_HEIGHT_RATIO = 0.86;

export function newCamera(): CameraState {
  return {
    x: 0, y: 0, zoom: 0, shake: 0, shakeX: 0, shakeY: 0, kickX: 0, kickY: 0,
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
    insetReady: false,
  };
}

let calm: MediaQueryList | null = null;
/** True while the system asks for less motion: no shake, no flashes. */
export function reducedMotion(): boolean {
  calm ??= window.matchMedia("(prefers-reduced-motion: reduce)");
  return calm.matches;
}

export function getPerspectiveScale(wy: number): number {
  const t = (wy + HALF_H) / (HALF_H * 2);
  return PERSPECTIVE_MIN_SCALE + PERSPECTIVE_RANGE * Math.max(-0.25, Math.min(1.25, t));
}

export interface ScreenPoint {
  x: number;
  y: number;
  scale: number;
}

/**
 * Floor point (wx, wy) at height wz -> screen, in the high-angle one-point perspective.
 * The camera pans in picture space, so a painted room can be moved as one image.
 */
export function worldToScreen(wx: number, wy: number, proj: RoomProjection, wz = 0): ScreenPoint {
  const p = getPerspectiveScale(wy);
  const v = 0.9 + 0.1 * p;
  let x = wx * p;
  let y = wy * FLOOR_HEIGHT_RATIO * v;
  if (proj.tilt) {
    const c = Math.cos(proj.tilt);
    const s = Math.sin(proj.tilt);
    [x, y] = [x * c - y * s, x * s + y * c];
  }
  return { x: proj.cx + (x - proj.camX) * proj.baseScale, y: proj.cy + (y - wz * v - proj.camY) * proj.baseScale, scale: p * proj.baseScale };
}

/** Paints what is bolted to the ground, so all of it rolls with it. `paint` gets the ground as if it were level. */
export function rolled(ctx: CanvasRenderingContext2D, proj: RoomProjection, paint: (level: RoomProjection) => void): void {
  if (!proj.tilt) return paint(proj);
  const m = worldToScreen(0, 0, proj);
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(proj.tilt);
  ctx.translate(-m.x, -m.y);
  paint({ ...proj, tilt: 0 });
  ctx.restore();
}
/** Where a point of such a thing is on the screen. */
export function bolted(wx: number, wy: number, proj: RoomProjection, wz: number): ScreenPoint {
  const p = worldToScreen(wx, wy, { ...proj, tilt: 0 }, wz);
  if (!proj.tilt) return p;
  const m = worldToScreen(0, 0, proj);
  const c = Math.cos(proj.tilt);
  const s = Math.sin(proj.tilt);
  return { x: m.x + (p.x - m.x) * c - (p.y - m.y) * s, y: m.y + (p.x - m.x) * s + (p.y - m.y) * c, scale: p.scale };
}

/** Screen -> floor point at height wz (iterates because the scale depends on wy). */
export function screenToWorld(sx: number, sy: number, proj: RoomProjection, wz = 0): { x: number; y: number } {
  if (proj.tilt) {
    const m = worldToScreen(0, 0, proj);
    const c = Math.cos(proj.tilt);
    const s = Math.sin(proj.tilt);
    [sx, sy] = [m.x + (sx - m.x) * c + (sy - m.y) * s, m.y - (sx - m.x) * s + (sy - m.y) * c];
  }
  let wy = 0;
  for (let i = 0; i < 5; i++) {
    const p = getPerspectiveScale(wy);
    wy = (((sy - proj.cy) / proj.baseScale + proj.camY) / (0.9 + 0.1 * p) + wz) / FLOOR_HEIGHT_RATIO;
  }
  return { x: ((sx - proj.cx) / proj.baseScale + proj.camX) / getPerspectiveScale(wy), y: wy };
}

/** The part of the screen the interface leaves alone. */
export function freeRect(w: number, h: number, i: Insets): { x: number; y: number; w: number; h: number } {
  // A panel that covers nearly everything is a curtain, not a frame
  const fw = Math.max(w * 0.4, w - i.left - i.right);
  const fh = Math.max(h * 0.34, h - i.top - i.bottom);
  return { x: Math.min(i.left, w - fw), y: Math.min(i.top, h - fh), w: fw, h: fh };
}

export function cellBaseScale(w: number, h: number, i: Insets): number {
  const f = freeRect(w, h, i);
  if (w < h) return Math.max(0.78, Math.min(1.12, f.w / 366, f.h / 520));
  return Math.max(0.68, Math.min((f.w * 1.16) / 620, (f.h * 1.0) / 495));
}

export function cellProjection(w: number, h: number, cam: CameraState): RoomProjection {
  const f = freeRect(w, h, cam.inset);
  return {
    cx: f.x + f.w * 0.5 + cam.shakeX + cam.kickX,
    cy: f.y + f.h * (w < h ? 0.52 : 0.59) + cam.shakeY + cam.kickY,
    baseScale: cellBaseScale(w, h, cam.inset) * (1 + 0.34 * cam.zoom),
    camX: cam.x,
    camY: cam.y,
  };
}

/** Keeps the entire platform on screen at any aspect ratio. */
export function liftProjection(w: number, h: number, cam: CameraState): RoomProjection {
  const f = freeRect(w, h, cam.inset);
  return {
    cx: f.x + f.w * 0.5 + cam.shakeX + cam.kickX,
    cy: f.y + f.h * (w < h ? 0.52 : 0.6) + cam.shakeY + cam.kickY,
    baseScale: Math.max(0.42, Math.min(f.w / 640, f.h / 470)) * (1 + cam.zoom),
    camX: cam.x,
    camY: cam.y,
  };
}

export function stepInsets(cam: CameraState, want: Insets, dt: number): void {
  const k = cam.insetReady ? 1 - Math.exp(-6 * dt) : 1;
  cam.insetReady = true;
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const d = want[side] - cam.inset[side];
    cam.inset[side] = Math.abs(d) < 0.4 ? want[side] : cam.inset[side] + d * k;
  }
}

export function stepShake(cam: CameraState, dt: number): void {
  if (reducedMotion()) {
    cam.shake = cam.shakeX = cam.shakeY = cam.kickX = cam.kickY = 0;
    return;
  }
  if (cam.shake > 0.01) {
    const mag = cam.shake * cam.shake * 13;
    cam.shakeX = (Math.random() - 0.5) * 2 * mag;
    cam.shakeY = (Math.random() - 0.5) * 2 * mag;
    cam.shake = Math.max(0, cam.shake - dt * 2.1);
  } else cam.shake = cam.shakeX = cam.shakeY = 0;
  const back = Math.exp(-11 * dt);
  cam.kickX *= back;
  cam.kickY *= back;
}

/**
 * The hole stays in the middle of the picture. On a phone the view follows only as far as it must to
 * keep you in it (`half`: how much of the cell fits beside the middle), so the table is never cut off
 * while you stand at it. On a wide screen it leans along a little, for life.
 */
export function stepCamera(
  cam: CameraState, px: number, py: number, peeking: boolean, half: number, dt: number
): void {
  const tight = half < 260;
  const over = Math.max(0, Math.abs(px) - (tight ? half - 42 : 88)) * (tight ? 1 : 0.38);
  const down = Math.max(0, Math.abs(py) - 88) * 0.4;
  glide(cam, peeking ? px * 0.1 : Math.sign(px) * Math.min(150, over), peeking ? 0 : Math.sign(py) * Math.min(55, down), peeking ? 1 : 0, 7, dt);
}

/** Eases the camera toward a picture-space focus. */
export function glide(cam: CameraState, x: number, y: number, zoom: number, rate: number, dt: number): void {
  const k = 1 - Math.exp(-rate * Math.min(0.05, dt));
  cam.x += (x - cam.x) * k;
  cam.y += (y - cam.y) * k;
  cam.zoom += (zoom - cam.zoom) * k * 0.7;
  stepShake(cam, dt);
}

export function facingToward(fromX: number, fromY: number, toX: number, toY: number): PlayerFacing {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? "RIGHT" : "LEFT";
  return dy >= 0 ? "DOWN" : "UP";
}

export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const ease = (t: number): number => t * t * (3 - 2 * t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, eased between. */
export const ramp = (t: number, from: number, to: number): number => ease(clamp01((t - from) / (to - from)));

/** Small seeded generator: the same cell always has the same scars. */
export function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
