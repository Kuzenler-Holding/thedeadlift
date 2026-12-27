import type { PlayerFacing } from "@/types/game";

export interface CameraState {
  x: number;
  y: number;
  /** 0 = room view, 1 = leaning into the hole. */
  zoom: number;
  shake: number;
  shakeX: number;
  shakeY: number;
}

export interface RoomProjection {
  cx: number;
  cy: number;
  baseScale: number;
  camX: number;
  camY: number;
}

const HALF_H = 230;
const PERSPECTIVE_MIN_SCALE = 0.72;
const PERSPECTIVE_RANGE = 0.36;
const FLOOR_HEIGHT_RATIO = 0.86;

export function getPerspectiveScale(wy: number): number {
  const t = (wy + HALF_H) / (HALF_H * 2);
  return PERSPECTIVE_MIN_SCALE + PERSPECTIVE_RANGE * Math.max(-0.25, Math.min(1.25, t));
}

/** Floor point (wx, wy) at height wz -> screen, in the high-angle one-point perspective. */
export function worldToScreen(
  wx: number,
  wy: number,
  proj: RoomProjection,
  wz = 0
): { x: number; y: number; scale: number } {
  const pScale = getPerspectiveScale(wy);
  return {
    x: proj.cx + (wx - proj.camX) * pScale * proj.baseScale,
    y:
      proj.cy +
      (wy * FLOOR_HEIGHT_RATIO - proj.camY - wz) * (0.9 + 0.1 * pScale) * proj.baseScale,
    scale: pScale * proj.baseScale,
  };
}

/** Screen -> floor point at height 0 (iterates because the scale depends on wy). */
export function screenToWorld(
  sx: number,
  sy: number,
  proj: RoomProjection
): { x: number; y: number } {
  let wy = 0;
  for (let i = 0; i < 5; i++) {
    const pScale = getPerspectiveScale(wy);
    wy =
      ((sy - proj.cy) / ((0.9 + 0.1 * pScale) * proj.baseScale) + proj.camY) /
      FLOOR_HEIGHT_RATIO;
  }
  return { x: (sx - proj.cx) / (getPerspectiveScale(wy) * proj.baseScale) + proj.camX, y: wy };
}

export function cellProjection(w: number, h: number, cam: CameraState): RoomProjection {
  const fit = Math.max(0.72, Math.min((w * 1.16) / 620, (h * 1.06) / 495));
  // Portrait phones: fill the height a little more and let the camera follow
  const base = w < h ? Math.max(fit, Math.min(1.05, h * 0.00115)) : fit;
  return {
    cx: w * 0.5 + cam.shakeX,
    cy: h * (w < h ? 0.5 : 0.57) + cam.shakeY,
    baseScale: base * (1 + 0.34 * cam.zoom),
    camX: cam.x,
    camY: cam.y,
  };
}

/** Keeps the entire platform on screen at any aspect ratio. */
export function liftProjection(w: number, h: number, cam: CameraState): RoomProjection {
  return {
    cx: w * 0.5 - (w >= 900 ? 14 : 0) + cam.shakeX,
    cy: h * (w < h ? 0.44 : h < 760 ? 0.64 : 0.61) + cam.shakeY,
    // Desktop panels sit on both sides; nobody may stand behind them
    baseScale: Math.min((w >= 900 ? w - 430 : w) / 610, h / (h < 760 ? 570 : 530)),
    camX: 0,
    camY: 0,
  };
}

function decayShake(cam: CameraState, dt: number): void {
  if (
    cam.shake > 0.01 &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const mag = cam.shake * 11;
    cam.shakeX = (Math.random() - 0.5) * 2 * mag;
    cam.shakeY = (Math.random() - 0.5) * 2 * mag;
    cam.shake = Math.max(0, cam.shake - dt * 2.4);
  } else {
    cam.shake = cam.shakeX = cam.shakeY = 0;
  }
}

/** Dead-zone camera: centred on the hole until you walk off toward a wall. */
export function stepCamera(
  cam: CameraState,
  px: number,
  py: number,
  peeking: boolean,
  portrait: boolean,
  dt: number
): void {
  const dead = portrait ? 40 : 88;
  const gain = portrait ? 0.62 : 0.4;
  const pull = (v: number, max: number) =>
    Math.abs(v) > dead ? Math.max(-max, Math.min(max, (v - Math.sign(v) * dead) * gain)) : 0;
  const k = 1 - Math.exp(-7 * Math.min(0.05, dt));
  const tx = peeking ? px * 0.12 : pull(px, 150);
  const ty = peeking ? 0 : pull(py, 55);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.zoom += ((peeking ? 1 : 0) - cam.zoom) * k * 0.7;
  decayShake(cam, dt);
}

export function facingToward(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): PlayerFacing {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? "RIGHT" : "LEFT";
  return dy >= 0 ? "DOWN" : "UP";
}
