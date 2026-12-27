import { ROOM, clampWalk, inHole } from "./rules";
import type { PathPoint } from "./types";

const BOT_SPEED = ROOM.SPEED * 0.9;

export function posAt(path: PathPoint[], t: number): { x: number; y: number } {
  const last = path[path.length - 1];
  if (t >= last.t) return { x: last.x, y: last.y };
  if (t <= path[0].t) return { x: path[0].x, y: path[0].y };
  for (let i = 1; i < path.length; i++) {
    const b = path[i];
    if (t > b.t) continue;
    const a = path[i - 1];
    const k = (t - a.t) / Math.max(1, b.t - a.t);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }
  return { x: last.x, y: last.y };
}

type Spot = { x: number; y: number };

function crossesHole(a: Spot, b: Spot): boolean {
  for (let k = 0.05; k < 1; k += 0.05) {
    if (inHole(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 8)) return true;
  }
  return false;
}

export function layPath(from: Spot, to: Spot, now: number, onLift: boolean): PathPoint[] {
  const spots: Spot[] = [from];
  if (!onLift && crossesHole(from, to)) {
    const rx = ROOM.HOLE_RX + 24;
    const ry = ROOM.HOLE_RY + 24;
    const a0 = Math.atan2(from.y / ry, from.x / rx);
    let turn = Math.atan2(to.y / ry, to.x / rx) - a0;
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.5));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (turn * i) / steps;
      spots.push(clampWalk(Math.cos(a) * rx, Math.sin(a) * ry, false));
    }
  }
  spots.push(to);
  let t = now;
  return spots.map((p, i) => {
    if (i) t += (Math.hypot(p.x - spots[i - 1].x, p.y - spots[i - 1].y) / BOT_SPEED) * 1000;
    return { x: Math.round(p.x), y: Math.round(p.y), t: Math.round(t) };
  });
}
