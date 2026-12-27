/** An empty tin on the floor of a cell. Kick it. It is only yours: nobody else sees where it lies. */
import { ROOM, inHole } from "@/game/rules";
import { worldToScreen, type RoomProjection } from "./cellPhysics";
import type { Ctx } from "./paint";

export interface Tin {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Which way it lies, and how far it has rolled about its own axis. */
  angle: number;
  roll: number;
  /** FALL: over the edge. AWAY: gone, and the next one is on its way. */
  state: "FLOOR" | "FALL" | "AWAY";
  since: number;
  kickedAt: number;
}

export interface Foot {
  x: number;
  y: number;
  /** Which way they walk. */
  dx: number;
  dy: number;
}

export type TinNoise = { kind: "KICK" | "WALL" | "DROP"; force: number; x: number };

const FALL_MS = 420;
const AWAY_MS = 6000;
const TOE = 32;
const { minX, maxX, minY, maxY } = ROOM.WALK;

/** At the front, a few steps from where people come in, and never under the START key. */
export function newTin(seed: number, clock = 0): Tin {
  return { x: -104 - (seed % 5) * 14, y: 146 + (seed % 3) * 14, vx: 0, vy: 0, angle: seed * 1.7, roll: 0, state: "FLOOR", since: clock, kickedAt: -1e9 };
}

function kick(t: Tin, dx: number, dy: number, speed: number, clock: number): void {
  const d = Math.hypot(dx, dy) || 1;
  t.vx = (dx / d) * speed;
  t.vy = (dy / d) * speed * 0.85;
  t.kickedAt = clock;
}

/** A flick of the finger: off it goes, away from the one who did it. */
export function flick(t: Tin, from: { x: number; y: number }, clock: number): TinNoise | null {
  if (t.state !== "FLOOR") return null;
  kick(t, t.x - from.x, t.y - from.y, 430, clock);
  return { kind: "KICK", force: 1, x: t.x };
}

/** Moves the tin along. Returns what can be heard. `blocked`: the table fills the hole. */
export function stepTin(t: Tin, feet: readonly Foot[], blocked: boolean, dt: number, clock: number): TinNoise[] {
  const heard: TinNoise[] = [];
  if (t.state === "FALL") {
    if (clock - t.since > FALL_MS) {
      t.state = "AWAY";
      t.since = clock;
    }
    return heard;
  }
  if (t.state === "AWAY") {
    if (clock - t.since > AWAY_MS) {
      // Another one rolls out from under a bed
      const side = t.x > 0 ? -1 : 1;
      Object.assign(t, { state: "FLOOR", x: side * 190, y: minY + 4, vx: side * 34, vy: 150, since: clock, kickedAt: clock });
    }
    return heard;
  }
  if (clock - t.kickedAt > 260) {
    for (const f of feet) {
      const dx = t.x - f.x;
      const dy = t.y - f.y;
      const d = Math.hypot(dx, dy * 1.2);
      // Only a foot that comes at it
      if (d > TOE || dx * f.dx + dy * f.dy < 0) continue;
      kick(t, dx / (d || 1) + f.dx * 1.2, dy / (d || 1) + f.dy * 1.2, 300 + ((Math.abs(t.x * 7 + t.y * 3) | 0) % 150), clock);
      heard.push({ kind: "KICK", force: 0.8, x: t.x });
      break;
    }
  }
  const speed = Math.hypot(t.vx, t.vy);
  if (speed < 9) {
    t.vx = t.vy = 0;
    return heard;
  }
  t.x += t.vx * dt;
  t.y += t.vy * dt;
  const slow = Math.exp(-1.35 * dt);
  t.vx *= slow;
  t.vy *= slow;
  t.roll += speed * dt * 0.16;
  // It rolls side on, and swings round to it
  const want = Math.atan2(t.vy, t.vx) + Math.PI / 2;
  t.angle += Math.atan2(Math.sin(2 * (want - t.angle)), Math.cos(2 * (want - t.angle))) * 0.5 * (1 - Math.exp(-7 * dt));

  const bounce = (nx: number, ny: number) => {
    const into = t.vx * nx + t.vy * ny;
    if (into >= 0) return;
    t.vx -= 1.62 * into * nx;
    t.vy -= 1.62 * into * ny;
    if (-into > 30) heard.push({ kind: "WALL", force: Math.min(1, -into / 420), x: t.x });
  };
  if (t.x < minX) bounce(1, 0);
  if (t.x > maxX) bounce(-1, 0);
  if (t.y < minY) bounce(0, 1);
  if (t.y > maxY) bounce(0, -1);
  t.x = Math.max(minX, Math.min(maxX, t.x));
  t.y = Math.max(minY, Math.min(maxY, t.y));

  if (inHole(t.x, t.y, blocked ? 16 : -4)) {
    if (blocked) {
      const nx = t.x / ROOM.HOLE_RX ** 2;
      const ny = t.y / ROOM.HOLE_RY ** 2;
      const n = Math.hypot(nx, ny) || 1;
      bounce(nx / n, ny / n);
      const d = Math.hypot(t.x / (ROOM.HOLE_RX + 16), t.y / (ROOM.HOLE_RY + 16)) || 1;
      t.x /= d;
      t.y /= d;
    } else {
      t.state = "FALL";
      t.since = clock;
      heard.push({ kind: "DROP", force: 1, x: t.x });
    }
  }
  return heard;
}

export function drawTin(ctx: Ctx, proj: RoomProjection, t: Tin, clock: number): void {
  if (t.state === "AWAY") return;
  const f = t.state === "FALL" ? Math.min(1, (clock - t.since) / FALL_MS) : 0;
  // Down the hole it goes on the way it was going, and gets small
  const at = worldToScreen(t.x + t.vx * f * 0.28, t.y + t.vy * f * 0.28, proj);
  const k = at.scale * (1 - 0.62 * f * f);
  const hop = f ? 0 : Math.min(3, Math.hypot(t.vx, t.vy) / 120) * Math.abs(Math.sin(t.roll * 0.8));
  ctx.save();
  ctx.globalAlpha *= 1 - f ** 3;
  if (!f) {
    ctx.fillStyle = "rgba(4,5,4,0.5)";
    ctx.beginPath();
    ctx.ellipse(at.x, at.y + 1.5 * k, 11 * k, 5 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(at.x, at.y - (5 + hop) * k + f * f * 60 * k);
  ctx.scale(1, 0.82);
  ctx.rotate(t.angle + f * 5);
  const L = 9.5 * k;
  const R = 6 * k;
  const line = Math.max(1, 1.3 * k);
  ctx.lineWidth = line;
  ctx.strokeStyle = "#0c0d0b";
  // The body, the rest of a label, light along the top
  ctx.fillStyle = "#8e8b7e";
  ctx.beginPath();
  ctx.roundRect(-L, -R, L * 2, R * 2, 1.6 * k);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "#83392a";
  ctx.fillRect(-L * 0.62, -R, L * 1.24, R * 2);
  ctx.fillStyle = "#cfc7ae";
  const turn = ((t.roll % (Math.PI * 2)) / (Math.PI * 2)) * R * 5 - R * 2.5;
  ctx.fillRect(-L * 0.62, turn, L * 1.24, R * 0.75);
  ctx.fillStyle = "rgba(240,238,220,0.32)";
  ctx.fillRect(-L, -R * 0.72, L * 2, R * 0.4);
  ctx.fillStyle = "rgba(8,9,8,0.36)";
  ctx.fillRect(-L, R * 0.35, L * 2, R);
  ctx.restore();
  ctx.stroke();
  // The open end, lid bent back
  ctx.fillStyle = "#1a1b16";
  ctx.beginPath();
  ctx.ellipse(L, 0, 2.4 * k, R * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#b5b1a0";
  ctx.beginPath();
  ctx.ellipse(L + 3.4 * k, -R * 0.75, 3.6 * k, R * 0.62, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
