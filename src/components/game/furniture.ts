import { worldToScreen, type RoomProjection } from "./cellPhysics";
import { glowAt, quad, seg, stencil, type Ctx, type Pt } from "./paint";

/**
 * What ten years in a cell leave behind. Painted into the cached room, always against a wall:
 * nothing here may stand where people walk, and nothing may outshine food or people.
 */

const TAU = Math.PI * 2;
const HW = 310;
const BACK = -230;
const LINE = "#10120e";
const BLANKETS = ["#5d3b2a", "#474b33", "#63532f", "#45433e", "#54302e"];

type At = (x: number, y: number, z?: number) => Pt;

interface Kit {
  c: Ctx;
  P: At;
  k: number;
  rnd: () => number;
}

export function furnish(
  c: Ctx, proj: RoomProjection, floor: number, day: number, fixed: () => number, rnd: () => number
): void {
  const kit: Kit = { c, P: (x, y, z = 0) => worldToScreen(x, y, proj, z), k: proj.baseScale, rnd: fixed };
  const { P, k } = kit;
  // Every level is put together differently; the days only add dirt and tallies
  const v = Math.max(0, floor);

  pipes(kit, v);
  if (floor > 0) {
    const n = P(0, BACK, 62);
    stencil(c, String(floor).padStart(2, "0"), n.x, n.y, 88 * k, 1, fixed, "#d3cdb4", 0.46);
  }
  vent(kit, v % 2 ? -150 : -122);
  pegs(kit, v % 2 ? 10 : 34, v);
  plaster(kit, v % 2 ? 128 : -58);
  bulb(kit, v % 4 !== 0);
  tallies(kit, v % 2 ? -98 : 98, 3 + v * 2 + day * 3, rnd);
  bed(kit, -272, -114, v % 4, BLANKETS[v % 5], v % 2 === 0);
  bed(kit, 114, 272, (v + 1 + (v >> 1)) % 4, BLANKETS[(v * 2 + 3) % 5], v % 3 === 0);
  const wall = v % 3;
  if (wall !== 1) shelf(kit, wall === 0 ? -196 : 196, v);
  if (wall !== 2) picture(kit, wall === 0 ? 158 : -168, v);
  if (wall === 1) washing(kit, v);
  stool(kit, v % 2 ? 58 : -58, v);
  if (v % 3 !== 1) bucket(kit, v % 2 ? 84 : -88, -206);
  sink(kit, -26, v);
  toilet(kit, 86);
  drain(kit, v % 2 ? 206 : -206, 178);
}

/** A box standing on the floor or hanging on a wall: the three faces you can see. */
function box(
  { c, P, k }: Kit, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number,
  top: string, face: string, flank: string
): void {
  const x = x0 + x1 > 0 ? x0 : x1;
  quad(c, [P(x, y0, z1), P(x, y1, z1), P(x, y1, z0), P(x, y0, z0)], flank, LINE, 1.2 * k);
  quad(c, [P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], face, LINE, 1.2 * k);
  quad(c, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], top, LINE, 1.2 * k);
}

function shade({ c, P }: Kit, x0: number, x1: number, y: number, depth: number): void {
  const g = c.createLinearGradient(0, P(0, y).y, 0, P(0, y + depth).y);
  g.addColorStop(0, "rgba(4,6,4,0.66)");
  g.addColorStop(1, "rgba(4,6,4,0)");
  quad(c, [P(x0 - 2, y), P(x1 + 2, y), P(x1 + 10, y + depth), P(x0 - 10, y + depth)], g);
}

/** Closed soft shape through points given in bed space. */
function cloth(c: Ctx, pts: readonly Pt[], fill: string, line: string, w: number): void {
  const n = pts.length;
  c.beginPath();
  c.moveTo((pts[n - 1].x + pts[0].x) / 2, (pts[n - 1].y + pts[0].y) / 2);
  for (let i = 0; i < n; i++) {
    const q = pts[(i + 1) % n];
    c.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + q.x) / 2, (pts[i].y + q.y) / 2);
  }
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = line;
  c.lineWidth = w;
  c.stroke();
}

/** `how`: 0 made up, 1 just crawled out of, 2 bare ticking under an old coat, 3 blanket rolled away. */
function bed(kit: Kit, x0: number, x1: number, how: number, blanket: string, headLeft: boolean): void {
  const { c, P, k, rnd } = kit;
  const y0 = BACK + 3;
  const y1 = -159;
  const w = x1 - x0;
  shade(kit, x0, x1, y1, 24);
  // Darkness under the frame, and what is kept there
  quad(c, [P(x0 + 4, y1 - 6, 24), P(x1 - 4, y1 - 6, 24), P(x1 - 4, y1 - 6), P(x0 + 4, y1 - 6)], "#0b0d0a");
  const bx = x0 + w * (0.3 + rnd() * 0.3);
  if (how % 2 === 0) {
    for (const d of [0, 15]) {
      const b = P(bx + d, y1 - 6);
      c.fillStyle = "#2c241a";
      c.beginPath();
      c.ellipse(b.x + 4 * k, b.y - 3 * k, 7.4 * k, 3.6 * k, 0, 0, TAU);
      c.rect(b.x - 3 * k, b.y - 13 * k, 7 * k, 10 * k);
      c.fill();
    }
  } else box(kit, bx, bx + 36, y1 - 20, y1 - 7, 0, 13, "#4d4632", "#38321f", "#241f14");
  for (const x of [x0 + 4, x1 - 4]) {
    seg(c, P(x, y1), P(x, y1, 34), "#0e100d", 6.5 * k);
    seg(c, P(x, y1), P(x, y1, 34), "#4b4a3e", 3 * k);
  }
  box(kit, x0, x1, y0, y1, 24, 31, "#2d2f28", "#3b3c32", "#22241e");
  seg(c, P(x0 + 2, y1, 29), P(x1 - 2, y1, 29), "rgba(214,210,188,0.2)", 1.2 * k);

  /* mattress, sagging where somebody sleeps */
  const linen = how === 2 ? "#79745f" : how === 3 ? "#6b6753" : "#8f8b78";
  const M = (u: number, v: number, z = 0) => {
    const x = x0 + 4 + (w - 8) * u;
    const y = y0 + 2 + (y1 - y0 - 3) * v;
    return P(x, y, 42 - Math.sin(u * Math.PI) * 3 + z);
  };
  quad(c, [M(0, 1), M(0.5, 1), M(1, 1), P(x1 - 4, y1 - 1, 30), P(x0 + 4, y1 - 1, 30)], "#5b5747", LINE, 1.2 * k);
  quad(c, [M(0, 0), M(0.5, 0), M(1, 0), M(1, 1), M(0.5, 1), M(0, 1)], linen, LINE, 1.2 * k);
  if (how >= 2) for (let i = 1; i < 13; i++) seg(c, M(i / 13, 0), M(i / 13, 1), "rgba(58,40,30,0.36)", 1.6 * k);
  for (let i = 0; i < 3; i++) {
    const s = M(0.2 + rnd() * 0.6, 0.3 + rnd() * 0.5);
    c.fillStyle = "rgba(70,48,22,0.24)";
    c.beginPath();
    c.ellipse(s.x, s.y, (7 + rnd() * 10) * k, (4 + rnd() * 5) * k, 0, 0, TAU);
    c.fill();
  }

  const U = (u: number) => (headLeft ? u : 1 - u);
  const tilt = how === 1 ? 0.13 : 0.03;
  // Pillow with the dent of a head
  cloth(
    c, [M(U(0.03), 0.16, 5), M(U(0.12), 0.08 + tilt, 9), M(U(0.23), 0.14 + tilt, 6), M(U(0.25), 0.62 + tilt, 5), M(U(0.14), 0.78, 6), M(U(0.03), 0.66 - tilt, 4)],
    "#aaa691", LINE, 1.2 * k
  );
  const dent = M(U(0.14), 0.44, 6);
  c.fillStyle = "rgba(60,56,42,0.34)";
  c.beginPath();
  c.ellipse(dent.x, dent.y, 9 * k, 5 * k, 0, 0, TAU);
  c.fill();

  const fold = (a: Pt, b: Pt, bright: boolean) =>
    seg(c, a, b, bright ? "rgba(226,210,172,0.17)" : "rgba(10,8,5,0.42)", (bright ? 2 : 2.6) * k);
  if (how === 0) {
    // Tucked in, top edge turned down once
    quad(c, [M(U(0.36), 0, 3), M(U(1), 0, 3), M(U(1), 1, 3), M(U(0.36), 1, 3)], blanket, LINE, 1.2 * k);
    const hang = (u: number, z: number) => P(x0 + 4 + (w - 8) * U(u), y1, z);
    quad(c, [M(U(0.36), 1, 3), M(U(1), 1, 3), hang(1, 20), hang(0.7, 16), hang(0.36, 21)], blanket, LINE, 1.2 * k);
    quad(c, [M(U(0.36), 0, 4), M(U(0.46), 0, 4), M(U(0.46), 1, 4), M(U(0.36), 1, 4)], "#8a8674", LINE, k);
    for (const u of [0.56, 0.72, 0.88]) {
      fold(M(U(u), 0.1, 3), M(U(u + 0.03), 1, 3), false);
      fold(M(U(u + 0.03), 0.1, 3), M(U(u + 0.05), 1, 3), true);
      fold(M(U(u), 1, 2), hang(u + 0.02, 20), false);
    }
  } else if (how === 1) {
    // Thrown back and half on the floor
    const spill = (u: number, z: number, dy: number) => P(x0 + 4 + (w - 8) * U(u), y1 + dy, z);
    cloth(
      c, [M(U(0.44), 0.2, 8), M(U(0.58), 0.02, 13), M(U(0.8), 0.06, 10), M(U(0.98), 0.12, 6), M(U(1), 0.7, 6), spill(0.96, 22, 1), spill(0.84, 3, 5), spill(0.66, 0, 7), spill(0.56, 14, 2), M(U(0.48), 0.86, 8)],
      blanket, LINE, 1.3 * k
    );
    for (const [a, b] of [[0.52, 0.6], [0.62, 0.68], [0.74, 0.76], [0.86, 0.84]] as const) {
      fold(M(U(a), 0.16, 9), spill(b, 10, 4), false);
      fold(M(U(a + 0.03), 0.2, 9), spill(b + 0.03, 12, 4), true);
    }
    fold(M(U(0.5), 0.4, 10), M(U(0.9), 0.3, 8), true);
  } else if (how === 2) {
    // Somebody sleeps under a coat
    cloth(
      c, [M(U(0.34), 0.12, 6), M(U(0.52), 0.02, 9), M(U(0.8), 0.1, 6), M(U(0.92), 0.3, 5), M(U(0.84), 0.9, 6), M(U(0.62), 0.98, 7), M(U(0.4), 0.86, 7), M(U(0.28), 0.5, 5)],
      blanket, LINE, 1.3 * k
    );
    cloth(c, [M(U(0.42), 0.7, 8), M(U(0.56), 0.76, 9), M(U(0.62), 1.02, 2), M(U(0.54), 1.06, -6), M(U(0.46), 1, 0)], blanket, LINE, 1.2 * k);
    fold(M(U(0.6), 0.08, 9), M(U(0.62), 0.9, 7), false);
    for (const vv of [0.3, 0.5, 0.7]) {
      const b = M(U(0.65), vv, 8);
      c.fillStyle = "#9a9078";
      c.beginPath();
      c.arc(b.x, b.y, 1.6 * k, 0, TAU);
      c.fill();
    }
  } else {
    // Rolled up at the foot end, springs showing through the ticking
    cloth(c, [M(U(0.8), 0.06, 5), M(U(0.88), 0, 15), M(U(0.97), 0.08, 9), M(U(0.98), 0.92, 9), M(U(0.89), 1, 13), M(U(0.8), 0.94, 5)], blanket, LINE, 1.3 * k);
    fold(M(U(0.86), 0.1, 14), M(U(0.87), 0.95, 13), true);
    fold(M(U(0.93), 0.1, 11), M(U(0.94), 0.95, 11), false);
    const knot = M(U(0.88), 0.5, 13);
    seg(c, { x: knot.x - 11 * k, y: knot.y + 2 * k }, { x: knot.x + 10 * k, y: knot.y - k }, "#8d8464", 2 * k);
  }
  // Rails at both ends
  for (const x of [x0 + 2, x1 - 2]) {
    seg(c, P(x, y0 + 3, 30), P(x, y0 + 3, 66), "#0e100d", 6 * k);
    seg(c, P(x, y1, 30), P(x, y1, 56), "#0e100d", 6 * k);
    seg(c, P(x, y0 + 3, 66), P(x, y1, 56), "#0e100d", 6 * k);
    seg(c, P(x, y1, 30), P(x, y1, 56), "#59584a", 2.6 * k);
    seg(c, P(x, y0 + 3, 66), P(x, y1, 56), "#59584a", 2.6 * k);
  }
}

function pipes({ c, P, k }: Kit, v: number): void {
  const run = (a: Pt, b: Pt, body: string, w: number) => {
    seg(c, a, b, "#0c0e0b", (w + 3) * k);
    seg(c, a, b, body, w * k);
    const up = Math.abs(a.x - b.x) < Math.abs(a.y - b.y);
    const o = w * 0.24 * k;
    seg(c, { x: a.x - (up ? o : 0), y: a.y - (up ? 0 : o) }, { x: b.x - (up ? o : 0), y: b.y - (up ? 0 : o) }, "rgba(222,218,196,0.16)", w * 0.26 * k);
  };
  run(P(-HW, BACK, 168), P(HW, BACK, 168), "#40423a", 7);
  run(P(-HW, BACK, 184), P(HW, BACK, 184), "#573a27", 6);
  // One of them comes down beside a bed, and it leaks
  const x = v % 2 ? 292 : -292;
  run(P(x, BACK, 0), P(x, BACK, 176), "#573a27", 6.5);
  for (const z of [26, 96]) {
    seg(c, P(x - 8, BACK, z), P(x + 8, BACK, z), "#0c0e0b", 9 * k);
    seg(c, P(x - 7, BACK, z), P(x + 7, BACK, z), "#4c4a3e", 5.4 * k);
  }
  const p = P(x, BACK, 90);
  const g = c.createLinearGradient(0, p.y, 0, p.y + 86 * k);
  g.addColorStop(0, "rgba(116,58,24,0.5)");
  g.addColorStop(1, "rgba(116,58,24,0)");
  c.fillStyle = g;
  c.fillRect(p.x - 12 * k, p.y, 24 * k, 86 * k);
}

function vent({ c, P, k }: Kit, y: number): void {
  quad(c, [P(-HW, y - 26, 118), P(-HW, y + 26, 118), P(-HW, y + 26, 82), P(-HW, y - 26, 82)], "#0b0d0a", "#41443a", 2.4 * k);
  for (let z = 88; z < 117; z += 6.4) seg(c, P(-HW, y - 24, z), P(-HW, y + 24, z), "#3a3d34", 2.6 * k);
  const p = P(-HW, y, 80);
  const g = c.createLinearGradient(0, p.y, 0, p.y + 58 * k);
  g.addColorStop(0, "rgba(6,8,6,0.5)");
  g.addColorStop(1, "rgba(6,8,6,0)");
  quad(c, [P(-HW, y - 24, 80), P(-HW, y + 24, 80), P(-HW, y + 18, 22), P(-HW, y - 16, 22)], g);
}

/** A plank with nails in it, and what people own. */
function pegs({ c, P, k }: Kit, y: number, v: number): void {
  quad(c, [P(-HW, y - 40, 96), P(-HW, y + 40, 96), P(-HW, y + 40, 88), P(-HW, y - 40, 88)], "#3d3424", LINE, 1.3 * k);
  for (const d of [-28, 0, 28]) {
    const n = P(-HW, y + d, 91);
    seg(c, n, { x: n.x + 5 * k, y: n.y - k }, "#17180f", 2.6 * k);
  }
  const coat = ["#3f4030", "#4b3a2a", "#3b3f3c", "#4c3029"][v % 4];
  const d = v % 3 === 1 ? 28 : -28;
  const at = (u: number, z: number, x = -HW + 3) => P(x, y + d + u, z);
  cloth(c, [at(-3, 92), at(4, 92), at(13, 82), at(15, 50), at(14, 22), at(4, 18), at(-7, 20), at(-15, 24), at(-14, 52), at(-12, 80)], coat, LINE, 1.3 * k);
  seg(c, at(1, 86), at(0, 24), "rgba(8,8,5,0.5)", 1.8 * k);
  seg(c, at(-7, 78), at(-9, 30), "rgba(222,214,186,0.13)", 2 * k);
  if (v % 2) {
    const r = (u: number, z: number) => P(-HW + 2, y - d * 0.1 + u, z);
    quad(c, [r(-7, 90), r(8, 90), r(9, 52), r(-6, 56)], "#6f6a58", LINE, 1.2 * k);
    seg(c, r(-6, 64), r(9, 60), "rgba(110,46,30,0.6)", 2.2 * k);
  }
}

/** Render fallen off the wall, brick and wire behind it. */
function plaster({ c, P, k, rnd }: Kit, y: number): void {
  const pts: Pt[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const r = 0.7 + rnd() * 0.5;
    pts.push(P(-HW, y + Math.cos(a) * 34 * r, 60 + Math.sin(a) * 26 * r));
  }
  quad(c, pts, "#2b2520", "rgba(196,200,180,0.2)", 1.6 * k);
  c.save();
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.clip();
  for (let row = 0; row < 7; row++)
    for (let i = -4; i < 5; i++) {
      const u = y + i * 17 + (row % 2) * 8;
      const z = 32 + row * 9;
      quad(c, [P(-HW, u, z + 7), P(-HW, u + 15, z + 7), P(-HW, u + 15, z), P(-HW, u, z)], rnd() > 0.5 ? "#4a3428" : "#3e2f26");
    }
  c.restore();
}

/** Behind its cage on the right wall. On some levels nobody has paid for it in years. */
function bulb({ c, P, k }: Kit, on: boolean): void {
  const p = P(HW, -112, 116);
  if (on) {
    glowAt(c, p.x - 6 * k, p.y, 118 * k, "WARM", 0.2);
    glowAt(c, p.x - 6 * k, p.y, 30 * k, "WARM", 0.5);
  }
  quad(c, [P(HW, -124, 138), P(HW, -100, 138), P(HW, -100, 132), P(HW, -124, 132)], "#2a2c25", LINE, 1.4 * k);
  c.fillStyle = on ? "#d9b677" : "#3b3a30";
  c.beginPath();
  c.ellipse(p.x - 5 * k, p.y - 3 * k, 5.4 * k, 9 * k, 0, 0, TAU);
  c.fill();
  c.strokeStyle = "#1a1b16";
  c.lineWidth = 1.7 * k;
  for (const rx of [8.4, 3]) {
    c.beginPath();
    c.ellipse(p.x - 5 * k, p.y - 3 * k, rx * k, 13 * k, 0, 0, TAU);
    c.stroke();
  }
  seg(c, { x: p.x - 14 * k, y: p.y - 2 * k }, { x: p.x + 4 * k, y: p.y - 2 * k }, "#1a1b16", 1.7 * k);
}

function tallies({ c, P, k }: Kit, x: number, n: number, rnd: () => number): void {
  for (let i = 0; i < n; i++) {
    const g = Math.floor(i / 5);
    const px = x - 26 + (g % 2) * 30 + (i % 5) * 5;
    const z = 112 - Math.floor(g / 2) * 24;
    if (z < 48) break;
    const col = i >= n - 3 ? "rgba(224,220,202,0.55)" : "rgba(214,210,190,0.28)";
    if (i % 5 === 4) seg(c, P(px - 23, BACK, z - 2), P(px - 2, BACK, z + 17), col, 1.6 * k);
    else seg(c, P(px + rnd() * 2, BACK, z), P(px + rnd() * 2 - 1, BACK, z + 14 + rnd() * 3), col, 1.6 * k);
  }
}

function shelf(kit: Kit, x: number, v: number): void {
  const { c, P, k } = kit;
  shade(kit, x - 34, x + 34, BACK, 0.1);
  quad(c, [P(x - 38, BACK, 84), P(x + 38, BACK, 84), P(x + 36, BACK, 66), P(x - 36, BACK, 66)], "rgba(4,6,4,0.4)");
  for (const d of [-26, 26]) seg(c, P(x + d, BACK, 76), P(x + d, BACK + 14, 86), "#1c1d18", 3 * k);
  box(kit, x - 38, x + 38, BACK, BACK + 17, 86, 90, "#4a3d29", "#33291a", "#211a10");
  // Tin cup
  const cup = P(x - 22, BACK + 9, 90);
  c.fillStyle = "#6d6c60";
  c.fillRect(cup.x - 6 * k, cup.y - 13 * k, 12 * k, 13 * k);
  c.fillStyle = "rgba(226,224,206,0.24)";
  c.fillRect(cup.x - 4.6 * k, cup.y - 12 * k, 2.4 * k, 12 * k);
  c.strokeStyle = "#6d6c60";
  c.lineWidth = 2 * k;
  c.beginPath();
  c.arc(cup.x + 7 * k, cup.y - 7 * k, 3.8 * k, -1.4, 1.4);
  c.stroke();
  c.fillStyle = "#191a16";
  c.beginPath();
  c.ellipse(cup.x, cup.y - 13 * k, 6 * k, 2.2 * k, 0, 0, TAU);
  c.fill();
  // Books read to pieces, leaning on each other
  const cols = ["#5b2f25", "#3f4431", "#5c4c2a"];
  for (let i = 0; i < 1 + (v % 3); i++) {
    const b = P(x + 2 + i * 8.4, BACK + 9, 90);
    c.save();
    c.translate(b.x, b.y);
    c.rotate(i === v % 3 ? 0.14 : 0);
    c.fillStyle = cols[(i + v) % 3];
    c.fillRect(0, -21 * k, 7 * k, 21 * k);
    c.fillStyle = "rgba(216,206,174,0.4)";
    c.fillRect(1.6 * k, -17 * k, 3.8 * k, 2 * k);
    c.restore();
  }
}

/** Somebody's child drew a house. Or it is a photograph, bleached until only two heads are left. */
function picture({ c, P, k }: Kit, x: number, v: number): void {
  const p = P(x, BACK, 86);
  c.save();
  c.translate(p.x, p.y);
  c.rotate(v % 2 ? 0.07 : -0.06);
  c.fillStyle = "rgba(4,6,4,0.4)";
  c.fillRect(-14 * k, -15 * k, 33 * k, 37 * k);
  if (v % 2) {
    c.fillStyle = "#a19a80";
    c.fillRect(-17 * k, -20 * k, 34 * k, 40 * k);
    c.strokeStyle = "rgba(60,44,34,0.75)";
    c.lineWidth = 1.5 * k;
    c.beginPath();
    c.rect(-9 * k, k, 16 * k, 12 * k);
    c.moveTo(-12 * k, k);
    c.lineTo(-k, -8 * k);
    c.lineTo(10 * k, k);
    c.moveTo(-3 * k, 13 * k);
    c.lineTo(-3 * k, 6 * k);
    c.lineTo(2 * k, 6 * k);
    c.lineTo(2 * k, 13 * k);
    c.stroke();
    c.strokeStyle = "rgba(150,96,30,0.8)";
    c.beginPath();
    c.arc(9 * k, -13 * k, 3.4 * k, 0, TAU);
    c.stroke();
  } else {
    c.fillStyle = "#8b8570";
    c.fillRect(-18 * k, -14 * k, 36 * k, 28 * k);
    c.fillStyle = "#4e4a3b";
    c.fillRect(-15 * k, -11 * k, 30 * k, 22 * k);
    c.fillStyle = "#8d866c";
    for (const [dx, r] of [[-5, 4], [5, 3.2]]) {
      c.beginPath();
      c.arc(dx * k, -2 * k, r * k, 0, TAU);
      c.ellipse(dx * k, 9 * k, r * 1.8 * k, 7 * k, 0, Math.PI, TAU);
      c.fill();
    }
  }
  c.fillStyle = "#b0a88e";
  c.beginPath();
  c.arc(0, -17 * k, 1.5 * k, 0, TAU);
  c.fill();
  c.restore();
}

/** A string across the corner with a shirt that never dries. */
function washing({ c, P, k }: Kit, v: number): void {
  const a = P(142, BACK, 116);
  const b = P(HW, -166, 124);
  c.strokeStyle = "#6f6a57";
  c.lineWidth = 1.5 * k;
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.quadraticCurveTo((a.x + b.x) / 2, Math.max(a.y, b.y) + 12 * k, b.x, b.y);
  c.stroke();
  const m = { x: a.x + (b.x - a.x) * 0.42, y: (a.y + b.y) / 2 + 6 * k };
  c.save();
  c.translate(m.x, m.y);
  c.scale(k, k);
  c.fillStyle = v % 2 ? "#6d6956" : "#5b4f3a";
  c.strokeStyle = LINE;
  c.lineWidth = 1.3;
  c.beginPath();
  c.moveTo(-15, 0);
  c.lineTo(-25, 13);
  c.lineTo(-19, 18);
  c.lineTo(-13, 11);
  c.quadraticCurveTo(-14, 28, -13, 38);
  c.quadraticCurveTo(0, 41, 13, 37);
  c.quadraticCurveTo(14, 26, 13, 11);
  c.lineTo(19, 18);
  c.lineTo(25, 12);
  c.lineTo(15, 0);
  c.quadraticCurveTo(0, 7, -15, 0);
  c.fill();
  c.stroke();
  seg(c, { x: -5, y: 12 }, { x: -6, y: 36 }, "rgba(10,8,5,0.4)", 2);
  seg(c, { x: 6, y: 10 }, { x: 5, y: 34 }, "rgba(226,216,186,0.14)", 2);
  c.restore();
  const t = { x: a.x + (b.x - a.x) * 0.8, y: (a.y + b.y) / 2 + 2 * k };
  quad(c, [{ x: t.x - 9 * k, y: t.y }, { x: t.x + 9 * k, y: t.y - k }, { x: t.x + 8 * k, y: t.y + 30 * k }, { x: t.x - 9 * k, y: t.y + 32 * k }], "#7b7663", LINE, 1.2 * k);
}

function stool(kit: Kit, x: number, v: number): void {
  const { c, P, k } = kit;
  const y = -190;
  shade(kit, x - 13, x + 13, y + 12, 12);
  for (const [dx, dy] of [[-12, 8], [12, 8], [0, -10]]) {
    seg(c, P(x + dx * 0.6, y + dy * 0.6, 30), P(x + dx, y + dy), "#0e100c", 5.5 * k);
    seg(c, P(x + dx * 0.6, y + dy * 0.6, 30), P(x + dx, y + dy), "#4a3b26", 3 * k);
  }
  const s = P(x, y, 32);
  c.fillStyle = "#33281a";
  c.beginPath();
  c.ellipse(s.x, s.y + 3 * k, 16 * k, 8.4 * k, 0, 0, TAU);
  c.fill();
  c.fillStyle = "#57462d";
  c.strokeStyle = LINE;
  c.lineWidth = 1.2 * k;
  c.beginPath();
  c.ellipse(s.x, s.y, 16 * k, 8.4 * k, 0, 0, TAU);
  c.fill();
  c.stroke();
  if (v % 2) {
    // Bowl and spoon, licked clean
    c.fillStyle = "#5d5c50";
    c.beginPath();
    c.arc(s.x - 2 * k, s.y - 5 * k, 7 * k, 0, Math.PI);
    c.fill();
    c.fillStyle = "#1a1b16";
    c.beginPath();
    c.ellipse(s.x - 2 * k, s.y - 5 * k, 7 * k, 2.4 * k, 0, 0, TAU);
    c.fill();
    seg(c, { x: s.x + k, y: s.y - 6 * k }, { x: s.x + 9 * k, y: s.y - 13 * k }, "#7a7868", 1.8 * k);
  } else quad(c, [{ x: s.x - 9 * k, y: s.y - 3 * k }, { x: s.x + 7 * k, y: s.y - 5 * k }, { x: s.x + 9 * k, y: s.y + k }, { x: s.x - 7 * k, y: s.y + 3 * k }], "#6e6852", LINE, k);
}

function bucket(kit: Kit, x: number, y: number): void {
  const { c, P, k } = kit;
  const b = P(x, y);
  shade(kit, x - 12, x + 12, y + 4, 12);
  quad(c, [{ x: b.x - 14 * k, y: b.y - 25 * k }, { x: b.x + 14 * k, y: b.y - 25 * k }, { x: b.x + 10 * k, y: b.y + 2 * k }, { x: b.x - 10 * k, y: b.y + 2 * k }], "#45473d", LINE, 1.3 * k);
  quad(c, [{ x: b.x - 10 * k, y: b.y - 24 * k }, { x: b.x - 5 * k, y: b.y - 24 * k }, { x: b.x - 4 * k, y: b.y }, { x: b.x - 7 * k, y: b.y }], "rgba(222,220,200,0.14)");
  c.fillStyle = "#10120e";
  c.strokeStyle = "#6c6a5a";
  c.lineWidth = 1.6 * k;
  c.beginPath();
  c.ellipse(b.x, b.y - 25 * k, 14 * k, 5 * k, 0, 0, TAU);
  c.fill();
  c.stroke();
  c.strokeStyle = "#54523f";
  c.beginPath();
  c.arc(b.x, b.y - 23 * k, 14 * k, 0.15, Math.PI - 0.15);
  c.stroke();
}

/** The tap that drips: the drop itself is drawn live, see `drawDrip`. */
export const TAP = { x: 294, y: -26, z: 62 };

function sink(kit: Kit, y: number, v: number): void {
  const { c, P, k } = kit;
  /* mirror, cracked on every level, never the same way */
  const Q = (u: number, w: number) => P(HW, y - 26 + 52 * u, 126 - 44 * w);
  quad(c, [Q(-0.06, -0.08), Q(1.06, -0.08), Q(1.06, 1.08), Q(-0.06, 1.08)], "#24261f", LINE, 1.4 * k);
  quad(c, [Q(0, 0), Q(1, 0), Q(1, 1), Q(0, 1)], "#66736a");
  quad(c, [Q(0.1, 0), Q(0.42, 0), Q(0.86, 1), Q(0.5, 1)], "rgba(214,228,210,0.24)");
  const cu = 0.3 + (v % 3) * 0.2;
  const cv = 0.4 + (v % 2) * 0.2;
  for (const [u, w] of [[0, 0.1], [1, 0.2], [0.8, 1], [0.1, 0.9], [0.6, 0]]) {
    seg(c, Q(cu, cv), Q(u, w), "#0f120f", 1.6 * k);
    seg(c, Q(cu + 0.02, cv + 0.03), Q(u + 0.02, w + 0.03), "rgba(224,232,214,0.24)", 0.8 * k);
  }
  /* basin bolted to the wall */
  const x0 = 280;
  quad(c, [P(HW, y - 28, 30), P(HW, y + 34, 26), P(HW, y + 34, 6), P(HW, y - 22, 6)], "rgba(4,6,4,0.45)");
  seg(c, P(298, y, 40), P(300, y, 6), "#0c0e0b", 8 * k);
  seg(c, P(298, y, 40), P(300, y, 6), "#4a4a3f", 4.4 * k);
  box(kit, x0, HW, y - 27, y + 27, 38, 54, "#7b7e72", "#4c5047", "#3a3e36");
  quad(c, [P(x0 + 5, y - 21, 54), P(HW - 5, y - 21, 54), P(HW - 5, y + 21, 54), P(x0 + 5, y + 21, 54)], "#2b2f2a", "#191c17", 1.3 * k);
  const d = P(x0 + 14, y + 2, 53);
  c.fillStyle = "#0c0e0b";
  c.beginPath();
  c.ellipse(d.x, d.y, 3.4 * k, 2.4 * k, 0, 0, TAU);
  c.fill();
  seg(c, P(x0 + 14, y - 14, 54), P(x0 + 14, y, 53), "rgba(120,62,26,0.55)", 4 * k);
  // Tap
  for (const [col, w] of [["#0c0e0b", 7], ["#77735f", 4]] as const) {
    seg(c, P(HW - 2, y, 72), P(TAP.x, y, 72), col, w * k);
    seg(c, P(TAP.x, y, 72), P(TAP.x, y, 65), col, w * k);
  }
  if (v % 2) {
    // Rag over the front edge
    quad(c, [P(x0 + 6, y + 24, 56), P(x0 + 24, y + 26, 56), P(x0 + 24, y + 28, 24), P(x0 + 8, y + 28, 27)], "#6d5a41", LINE, 1.2 * k);
  }
}

function toilet(kit: Kit, y: number): void {
  const { c, P, k } = kit;
  // Cistern on the wall, bowl on a foot, seat up
  box(kit, 299, HW, y - 24, y + 22, 40, 74, "#5f6359", "#40443b", "#343830");
  seg(c, P(303, y - 1, 40), P(301, y - 1, 24), "#4a4a3f", 5 * k);
  const f = P(292, y + 2);
  c.fillStyle = "rgba(4,6,4,0.5)";
  c.beginPath();
  c.ellipse(f.x - 2 * k, f.y + 3 * k, 20 * k, 8 * k, 0, 0, TAU);
  c.fill();
  const b = P(290, y, 28);
  c.beginPath();
  c.moveTo(b.x - 19 * k, b.y);
  c.quadraticCurveTo(b.x - 16 * k, b.y + 19 * k, b.x - 9 * k, f.y + 3 * k);
  c.lineTo(b.x + 11 * k, f.y + 3 * k);
  c.quadraticCurveTo(b.x + 16 * k, b.y + 17 * k, b.x + 19 * k, b.y);
  c.closePath();
  const g = c.createLinearGradient(b.x - 19 * k, 0, b.x + 19 * k, 0);
  g.addColorStop(0, "#83867a");
  g.addColorStop(0.5, "#5a5e54");
  g.addColorStop(1, "#33372f");
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = LINE;
  c.lineWidth = 1.3 * k;
  c.stroke();
  c.fillStyle = "#8b8d80";
  c.beginPath();
  c.ellipse(b.x, b.y, 19 * k, 11 * k, 0, 0, TAU);
  c.fill();
  c.stroke();
  c.fillStyle = "#0d0f0c";
  c.beginPath();
  c.ellipse(b.x, b.y + k, 12.5 * k, 6.6 * k, 0, 0, TAU);
  c.fill();
  const r = P(296, y + 40);
  c.fillStyle = "#7d786a";
  c.beginPath();
  c.ellipse(r.x, r.y - 5 * k, 6 * k, 6 * k, 0, 0, TAU);
  c.fill();
  c.fillStyle = "#23241e";
  c.beginPath();
  c.ellipse(r.x, r.y - 5 * k, 2 * k, 2 * k, 0, 0, TAU);
  c.fill();
}

function drain({ c, P, k }: Kit, x: number, y: number): void {
  const p = P(x, y);
  const g = c.createRadialGradient(p.x, p.y, 8 * k, p.x, p.y, 58 * k);
  g.addColorStop(0, "rgba(8,11,8,0.6)");
  g.addColorStop(1, "rgba(8,11,8,0)");
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(p.x, p.y, 58 * k, 42 * k, 0, 0, TAU);
  c.fill();
  c.fillStyle = "#0a0c09";
  c.strokeStyle = "#4c4d42";
  c.lineWidth = 2.6 * k;
  c.beginPath();
  c.ellipse(p.x, p.y, 17 * k, 13 * k, 0, 0, TAU);
  c.fill();
  c.stroke();
  for (let i = -2; i <= 2; i++) {
    const h = Math.sqrt(1 - (i / 2.9) ** 2);
    seg(c, { x: p.x + i * 6 * k, y: p.y - 11 * h * k }, { x: p.x + i * 6 * k, y: p.y + 11 * h * k }, "#3c3e34", 2.2 * k);
  }
}

/** One drop at a time, forever. */
export function drawDrip(ctx: Ctx, proj: RoomProjection, time: number, floor: number): void {
  const t = ((time + floor * 610) % 2300) / 2300;
  const a = worldToScreen(TAP.x, TAP.y, proj, TAP.z);
  const s = a.scale;
  ctx.fillStyle = "rgba(196,214,198,0.75)";
  if (t < 0.72) {
    const r = 1.7 * (t / 0.72) * s;
    ctx.beginPath();
    ctx.ellipse(a.x, a.y + r, r * 0.8, r * 1.2, 0, 0, TAU);
    ctx.fill();
  } else if (t < 0.8) {
    const f = (t - 0.72) / 0.08;
    ctx.fillRect(a.x - 0.7 * s, a.y + f * f * 9 * s, 1.4 * s, 3.4 * s);
  }
}
