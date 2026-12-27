import {
  CELL_WORLD,
  clampToCellWalkable,
  dishNormToWorld,
} from "@/config/game";
import type { ClientSlabDishView, PlayerFacing } from "@/types/game";

export interface SmartCameraState {
  x: number;
  y: number;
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

const PERSPECTIVE_MIN_SCALE = 0.72;
const PERSPECTIVE_RANGE = 0.36;
const FLOOR_HEIGHT_RATIO = 0.86;

export function getPerspectiveScale(wy: number): number {
  const t =
    (wy + CELL_WORLD.HALF_H) / (CELL_WORLD.HALF_H * 2);
  const clamped = Math.max(-0.25, Math.min(1.25, t));
  return PERSPECTIVE_MIN_SCALE + PERSPECTIVE_RANGE * clamped;
}

/**
 * Projects a floor world coordinate (wx, wy) in [-HALF_W..HALF_W, -HALF_H..HALF_H]
 * into screen coordinates using high-angle symmetrical 1-point 3/4 perspective
 * matching the concrete cell camera framing.
 */
export function worldToScreen(
  wx: number,
  wy: number,
  proj: RoomProjection,
  wz = 0
): { x: number; y: number; scale: number } {
  const pScale = getPerspectiveScale(wy);
  const sx = proj.cx + (wx - proj.camX * 0.52) * pScale * proj.baseScale;
  const sy =
    proj.cy +
    (wy * FLOOR_HEIGHT_RATIO - proj.camY * 0.48 - wz) *
      (0.9 + 0.1 * pScale) *
      proj.baseScale;
  return { x: sx, y: sy, scale: pScale * proj.baseScale };
}

/**
 * Inverse projection from screen pixel coordinates back to floor world (wx, wy)
 * at z = 0 (iterative refinement for exact click-to-walk and dish hit-testing).
 */
export function screenToWorld(
  sx: number,
  sy: number,
  proj: RoomProjection
): { x: number; y: number } {
  let wy = (sy - proj.cy) / (proj.baseScale * FLOOR_HEIGHT_RATIO) + proj.camY * 0.48;
  for (let i = 0; i < 4; i++) {
    const pScale = getPerspectiveScale(wy);
    wy =
      ((sy - proj.cy) / ((0.9 + 0.1 * pScale) * proj.baseScale) +
        proj.camY * 0.48) /
      FLOOR_HEIGHT_RATIO;
  }
  const pScale = getPerspectiveScale(wy);
  const wx = (sx - proj.cx) / (pScale * proj.baseScale) + proj.camX * 0.52;
  return { x: wx, y: wy };
}

export function computeRoomProjection(
  viewportW: number,
  viewportH: number,
  cam: SmartCameraState
): RoomProjection {
  // Slight zoom-in (~1.24x) so room margins extend gently beyond the default viewport
  // and reveal corners smoothly when the player walks near the edges.
  const fitX = (viewportW * 1.16) / (CELL_WORLD.HALF_W * 2);
  const fitY = (viewportH * 1.06) / (CELL_WORLD.HALF_H * 2.15);
  const baseScale = Math.max(0.75, Math.min(fitX, fitY));
  return {
    cx: viewportW * 0.5 + cam.shakeX,
    cy: viewportH * 0.57 + cam.shakeY,
    baseScale,
    camX: cam.x,
    camY: cam.y,
  };
}

/**
 * Smart room-anchored dead-zone camera.
 * Keeps the central table anchored when inside the dead-zone, and smoothly pans
 * only when the player approaches non-visible corners, back bunk, or side walls.
 */
export function computeSmartRoomCamera(
  cam: SmartCameraState,
  playerX: number,
  playerY: number,
  dt: number
): void {
  const deadX = 88;
  const deadY = 68;
  const maxPanX = 135;
  const maxPanY = 105;

  let targetX = 0;
  let targetY = 0;
  if (Math.abs(playerX) > deadX) {
    targetX = (playerX - Math.sign(playerX) * deadX) * 0.72;
  }
  if (Math.abs(playerY) > deadY) {
    targetY = (playerY - Math.sign(playerY) * deadY) * 0.72;
  }

  targetX = Math.max(-maxPanX, Math.min(maxPanX, targetX));
  targetY = Math.max(-maxPanY, Math.min(maxPanY, targetY));

  const alpha = 1 - Math.exp(-7.2 * Math.min(0.05, dt));
  cam.x += (targetX - cam.x) * alpha;
  cam.y += (targetY - cam.y) * alpha;

  if (
    cam.shake > 0.01 &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const mag = cam.shake * 11;
    cam.shakeX = (Math.random() - 0.5) * 2 * mag;
    cam.shakeY = (Math.random() - 0.5) * 2 * mag;
    cam.shake = Math.max(0, cam.shake - dt * 2.6);
  } else {
    cam.shake = 0;
    cam.shakeX = 0;
    cam.shakeY = 0;
  }
}

export function moveWithCellCollisions(
  x: number,
  y: number,
  dx: number,
  dy: number
): { x: number; y: number } {
  const stepX = clampToCellWalkable(x + dx, y);
  const stepY = clampToCellWalkable(stepX.x, y + dy);
  return stepY;
}

export function isNearTable(x: number, y: number): boolean {
  const rx = CELL_WORLD.SHAFT_RADIUS_X + CELL_WORLD.TABLE_INTERACT_MARGIN;
  const ry = CELL_WORLD.SHAFT_RADIUS_Y + CELL_WORLD.TABLE_INTERACT_MARGIN;
  return Math.hypot(x / rx, y / ry) <= 1;
}

export function isDishReachable(
  x: number,
  y: number,
  dish: ClientSlabDishView
): boolean {
  if (dish.eaten || !isNearTable(x, y)) return false;
  const pos = dishNormToWorld(dish.normX, dish.normY);
  return Math.hypot(pos.x - x, pos.y - y) <= CELL_WORLD.DISH_INTERACT_REACH;
}

export function getNearestReachableDish(
  x: number,
  y: number,
  dishes: readonly ClientSlabDishView[]
): ClientSlabDishView | null {
  if (!isNearTable(x, y)) return null;
  let best: ClientSlabDishView | null = null;
  let bestDist: number = CELL_WORLD.DISH_INTERACT_REACH;
  for (const dish of dishes) {
    if (dish.eaten) continue;
    const pos = dishNormToWorld(dish.normX, dish.normY);
    const dist = Math.hypot(pos.x - x, pos.y - y);
    if (dist <= bestDist) {
      bestDist = dist;
      best = dish;
    }
  }
  return best;
}

export function facingToward(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): PlayerFacing {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0 ? "RIGHT" : "LEFT";
  }
  return dy >= 0 ? "DOWN" : "UP";
}
