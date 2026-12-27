import { clamp01, reducedMotion, worldToScreen, type RoomProjection } from "./cellPhysics";
import { drawFloat } from "./overlay";
import type { Ctx } from "./paint";

/** Dust, falling grit and floating words. All in world units, on the picture's own clock. */

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  born: number;
  /** Grit has weight and no cloud. */
  grit: boolean;
}
interface Word {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
}

export function newParticles() {
  let puffs: Puff[] = [];
  let words: Word[] = [];
  return {
    puff(clock: number, x: number, y: number, n: number, power: number, z = 0) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = power * (0.4 + Math.random() * 0.8);
        puffs.push({
          x, y, z: z + 2 + Math.random() * 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: 15 + Math.random() * 40,
          size: 3 + Math.random() * 7, born: clock + Math.random() * 60, grit: false,
        });
      }
    },
    /** Something shook loose above. */
    crumble(clock: number, n: number, rx: number, ry: number, z = 330) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random());
        puffs.push({
          x: Math.cos(a) * rx * d, y: Math.sin(a) * ry * d, z: z * (0.6 + Math.random() * 0.4), vx: 0, vy: 0,
          vz: -60 - Math.random() * 90, size: 0.9 + Math.random() * 1.9, born: clock + Math.random() * 420, grit: true,
        });
      }
    },
    /** Grains of concrete breaking off under somebody's fingers. */
    grit(clock: number, x: number, y: number, n: number) {
      for (let i = 0; i < n; i++)
        puffs.push({
          x: x + (Math.random() - 0.5) * 34, y, z: -4, vx: 0, vy: 0, vz: -10 - Math.random() * 40, size: 1 + Math.random() * 1.7,
          born: clock + Math.random() * 90, grit: true,
        });
    },
    say(clock: number, x: number, y: number, text: string, color: string) {
      // Two people swallowing at once must not print over each other
      while (words.some((w) => clock - w.born < 900 && Math.abs(w.x - x) < 40 && Math.abs(w.y - y) < 30)) x += 42;
      words.push({ x, y, text, color, born: clock });
    },
    draw(ctx: Ctx, proj: RoomProjection, clock: number) {
      puffs = puffs.filter((d) => clock - d.born < (d.grit ? 1500 : 850));
      for (const d of puffs) {
        const t = (clock - d.born) / 1000;
        if (t < 0) continue;
        if (d.grit) {
          const z = d.z + d.vz * t - 420 * t * t;
          if (z < -90) continue;
          const p = worldToScreen(d.x, d.y, proj, z);
          ctx.fillStyle = "rgba(206,204,182,0.55)";
          ctx.fillRect(p.x, p.y, d.size * p.scale, d.size * p.scale * (1.6 + t * 3));
          continue;
        }
        const drag = (1 - Math.exp(-3 * t)) / 3;
        const p = worldToScreen(d.x + d.vx * drag, d.y + d.vy * drag, proj, d.z + d.vz * t);
        ctx.fillStyle = `rgba(172,170,152,${0.34 * (1 - t / 0.85)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, d.size * (1 + t * 2) * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    drawWords(ctx: Ctx, proj: RoomProjection, clock: number) {
      words = words.filter((f) => clock - f.born < 1300);
      for (const f of words) {
        const t = clamp01((clock - f.born) / 1300);
        const p = worldToScreen(f.x, f.y, proj, 122 + t * 46);
        drawFloat(ctx, p.x, p.y, f.text, f.color, t);
      }
    },
    clear() {
      puffs = [];
      words = [];
    },
  };
}
export type Particles = ReturnType<typeof newParticles>;

/** Specks turning over in the light above the hole. Pure arithmetic, nothing to keep. */
export function drawMotes(ctx: Ctx, proj: RoomProjection, time: number, amount: number): void {
  if (amount <= 0.05) return;
  const t = reducedMotion() ? 0 : time * 0.001;
  for (let i = 0; i < 26; i++) {
    const z = 330 - ((i * 47.3 + t * (6 + (i % 5) * 3)) % 340);
    const x = Math.sin(i * 12.9 + t * 0.13) * 118;
    const y = Math.cos(i * 7.7 + t * 0.1) * 80;
    const p = worldToScreen(x, y, proj, z);
    ctx.fillStyle = `rgba(226,230,208,${amount * 0.4 * (0.5 + 0.5 * Math.sin(t * 0.9 + i * 2.1))})`;
    const s = (0.8 + (i % 3) * 0.5) * proj.baseScale;
    ctx.fillRect(p.x, p.y, s, s);
  }
}
