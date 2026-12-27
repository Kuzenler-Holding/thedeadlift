import type { PlayerFacing } from "@/types/game";
import { clamp01, ease, lerp, ramp, worldToScreen, type RoomProjection } from "./cellPhysics";
import { drawMorsel } from "./food";
import type { Grip } from "./hang";
import type { InmateAppearance, InmateExit } from "./inmateAppearance";

/**
 * People. One skeleton, one arm solver: every pose is "put this hand there", so a hand always
 * lands on the thing it touches, whichever way the body faces.
 * Painted in body units: feet at (0, 0), up is negative, an adult is about 76 tall.
 */

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = "#131210";
const ARM = 15.5;

export type Act =
  | "IDLE" | "EAT" | "PEEK" | "RIDE" | "FORGE" | "WEIGH"
  | "SHOVE" | "FLINCH" | "TEETER" | "VOMIT" | "FALL" | "HANG"
  | "CLIMB" | "HAUL" | "PLANT" | "PEBBLE" | "GLEE" | "BOW"
  | "SWEAR" | "TALK" | "POINT" | "WAIT" | "PLEAD" | "BUCKLE" | "SHIELD" | "FEAST" | "WAKE" | "SIT" | "LEAN"
  /** Over the edge in their own way (`look.exit`). `k` = seconds in the air, 0 = still standing. */
  | "EXIT";

/** Joints, eased from frame to frame so no pose ever pops. */
export interface Rig {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  lean: number;
  crouch: number;
  hunch: number;
  at: number;
}

/** Joints that snap to the first pose they are given. */
export function newRig(): Rig {
  return { x0: 0, y0: 0, x1: 0, y1: 0, lean: 0, crouch: 0, hunch: 0, at: -1 };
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
  act: Act;
  /** 0..1 through the act, where it has an end. */
  k: number;
  /** World point the hands go for. */
  aim: { x: number; y: number; z: number } | null;
  /** Where the right hand goes when both have work to do. */
  aim2: { x: number; y: number; z: number } | null;
  /** Inside the hole, holding on to this stretch of its edge. */
  pit: Grip | null;
  /** A stone only the right eyes see in this pocket. */
  stone: boolean;
  /** What is on the plate being eaten. */
  dish: number;
  isSelf: boolean;
  tagColor: string;
  riding: boolean;
  /** 0..1: lying on the floor. */
  down: number;
  /** 1 = as dealt. Thin people are under it, heavy ones over it. */
  girth: number;
  /** 0..1: bent by hunger. */
  stoop: number;
  /** 0..1: out of breath after a shove. */
  tired: number;
  /** Screen radians added to the whole body. */
  tilt: number;
  spin: number;
  shrink: number;
  alpha: number;
  /** Seen from above in the dark: no face, no colours. */
  shadow: boolean;
  /** -1..1: where the light stands, seen from this body. */
  light: number;
  /** 0..1: how much of that light is candle and food. */
  warm: number;
  /** Their voice is heard right now. */
  loud: boolean;
  rig: Rig | null;
}

const NOBODY: InmateAppearance = {
  id: "", skinColor: "#0a0b09", skinShadow: "#050605", hairColor: "#070807", hairStyle: "BUZZ",
  facialHair: "NONE", jacketColor: "#080907", trimColor: "#050605", pantsColor: "#060706",
  outfitStyle: "HENLEY", accessory: "NONE", build: "AVERAGE", age: "ADULT", heightScale: 1, taperedTorso: false, exit: "FLAIL",
};

export function newActor(id: string, name: string, look: InmateAppearance, x: number, y: number): Actor {
  return {
    id, name, x, y, z: 0, facing: "DOWN", walking: false, walk: 0, look, act: "IDLE", k: 0, aim: null, aim2: null, pit: null,
    stone: false, dish: 0, isSelf: false, tagColor: "#e4e0d3", riding: false, down: 0, girth: 1, stoop: 0, tired: 0, tilt: 0, spin: 0,
    shrink: 1, alpha: 1, shadow: false, light: 0, warm: 0, loud: false, rig: null,
  };
}

/** A body with no name on it, for the view down the hole. */
export function shadowLook(): InmateAppearance {
  return NOBODY;
}

/* ------------------------------------------------------------------ */
/*                               POSES                                */
/* ------------------------------------------------------------------ */

/** Scratch pose, rewritten for every body. Hand 0 belongs left on the screen, hand 1 right. */
const P = {
  x0: 0, y0: 0, x1: 0, y1: 0, lean: 0, crouch: 0, hunch: 0,
  /** How fast the hands get there. */
  snap: 16,
  /** Which hand holds food (-1 none), and how much of it is gone. */
  food: -1, bites: 0,
  /** Open palm, pointing finger, or fist, per hand. */
  h0: 0, h1: 0,
  mouth: 0, eyes: 1, headX: 0, headY: 0, wide: 0, stamp: 0,
  /** Which hand holds the stone (-1 none). */
  stone: -1,
  /** Laughing with the eyes shut. */
  grin: false,
  /** Legs in the air: how far apart, how hard they kick, knees up to the chest. */
  legs: 6, kick: 7, tuck: 0,
};
const FIST = 0;
const PALM = 1;
const FINGER = 2;
/** Fingers hooked over an edge: seen from behind it, and from the front of it. */
const HOOK_UP = 3;
const HOOK_DOWN = 4;

const HALF: Record<InmateAppearance["build"], number> = { BROAD: 17, AVERAGE: 14.6, COMPACT: 14, SLIM: 12.4 };

function put(hand: number, x: number, y: number): void {
  if (hand === 0) {
    P.x0 = x;
    P.y0 = y;
  } else {
    P.x1 = x;
    P.y1 = y;
  }
}
function shape(hand: number, how: number): void {
  if (hand === 0) P.h0 = how;
  else P.h1 = how;
}

/** Side bodies turn while they chew, so the food is never hidden behind a head. */
function facingFor(a: Actor): PlayerFacing {
  if (a.act === "EAT" && a.facing === "UP" && a.k > 0.24 && a.k < 0.94) return a.x > 0 ? "LEFT" : "RIGHT";
  return a.facing;
}

function poseFor(a: Actor, facing: PlayerFacing, sw: number, t: number, ax: number, ay: number, bx: number, by: number): void {
  const f = facing === "LEFT" ? -1 : facing === "RIGHT" ? 1 : 0;
  const breath = Math.sin(t * 1.7) * 0.6 * (1 + a.tired * 3.4);
  const shift = Math.sin(t * 0.43) * 0.6;
  P.lean = shift * 0.022;
  P.crouch = a.stoop * 0.2 + a.tired * 0.12;
  P.hunch = a.stoop * 7 + a.tired * 5 + (a.look.age === "ELDER" ? 2 : 0) - breath * 0.5;
  P.snap = 15;
  P.food = -1;
  P.bites = 0;
  P.h0 = P.h1 = FIST;
  P.mouth = 0;
  P.eyes = Math.sin(t * 0.9) > 0.985 ? 0 : 1;
  P.headX = Math.max(0, Math.sin(t * 0.31) - 0.86) * 14 * Math.sign(Math.sin(t * 0.11));
  P.headY = 0;
  P.wide = 0;
  P.stamp = 0;
  P.stone = -1;
  P.grin = false;
  P.legs = 6;
  P.kick = 7;
  P.tuck = 0;

  const hip = -25 + P.crouch * 13;
  if (a.walking && !(a.act === "EAT" && (a.k > 0.3 || a.shadow))) {
    const s = Math.sin(a.walk);
    P.lean += f * 0.09;
    if (f) {
      put(0, (f < 0 ? 0 : 3) + s * 11 * f, hip + 5 - Math.abs(s) * 3);
      put(1, (f < 0 ? -3 : 0) - s * 11 * f, hip + 5 - Math.abs(s) * 3);
    } else {
      put(0, -sw - 1.4, hip + 5 - s * 5);
      put(1, sw + 1.4, hip + 5 + s * 5);
    }
    return;
  }
  const hangY = hip + 8 + breath * 0.4;
  if (f) {
    put(0, f < 0 ? -1.5 : 5, hangY);
    put(1, f < 0 ? -5 : 1.5, hangY);
  } else {
    put(0, -sw - 0.8, hangY);
    put(1, sw + 0.8, hangY);
  }
  if (a.stoop > 0.5 && (a.act === "IDLE" || a.act === "TALK")) put(0, -3 + breath * 0.3, hip - 6);
  else if (a.girth > 1.1 && a.act === "IDLE") put(1, 5, hip - 5 + breath * 0.6);
  if (a.tired > 0.35 && a.act === "IDLE") {
    // Hands on the knees until the breath is back
    put(0, -sw * 0.55, hip + 9);
    put(1, sw * 0.55, hip + 9);
    P.lean += f * 0.16;
    P.hunch += 3;
  }

  // The hand that does the work is the one on that side
  const w = f ? (f < 0 ? 0 : 1) : ax < 0 ? 0 : 1;
  const o = 1 - w;
  const d = f || (ax < 0 ? -1 : 1);
  const k = a.k;

  switch (a.act) {
    case "EAT": {
      const mx = f ? f * 9 : d * 3.5;
      const my = -58 + P.hunch * 0.6;
      const reach = ramp(k, 0, 0.13);
      const lift = ramp(k, 0.16, 0.3);
      const back = ramp(k, 0.92, 1);
      const chew = lift * (1 - back);
      P.snap = 30;
      P.lean += (Math.max(-1, Math.min(1, ax / 46)) * 0.34 + (f ? f * 0.05 : 0)) * (reach * (1 - lift) + back * 0.6);
      P.crouch += (ay > -30 ? 0.28 : 0.1) * (reach * (1 - lift) + back * 0.5);
      if (chew < 0.02) {
        put(w, ax, ay);
        put(o, ax * 0.3 - d * 5, Math.max(-34, ay * 0.4 - 14));
        if (back > 0.3) P.food = -1;
        break;
      }
      const span = clamp01((k - 0.3) / 0.62);
      const bite = span * 3;
      const beat = bite % 1;
      P.bites = Math.min(3, Math.floor(bite + 0.62));
      // Up to the teeth, tear, and down a little to chew
      const up = beat < 0.38 ? Math.sin((beat / 0.38) * Math.PI) : 0;
      P.mouth = beat < 0.38 ? up : 0.35 + 0.35 * Math.sin(t * 21);
      P.headY = -up * 1.6 + (beat >= 0.38 ? Math.sin(t * 21) * 0.7 : 0);
      P.headX = f ? 0 : d * up * 1.5;
      P.hunch += 3 + up * 2.5;
      const hx = mx + (f ? f * 4 : d * 3.5) * (1 - up);
      const hy = my + 10 * (1 - up) + 1;
      put(w, ax + (hx - ax) * lift, ay + (hy - ay) * lift - Math.sin(lift * Math.PI) * 5);
      put(o, hx - d * (f ? 1 : 9), hy + 4.5);
      P.food = w;
      break;
    }
    case "PEEK": {
      const sway = Math.sin(t * 0.8) * 0.8;
      P.crouch = 0.52;
      P.hunch += facing === "UP" ? -1 : 9;
      P.lean = f * 0.42 + sway * 0.01;
      if (f) {
        put(w, f * 13, hip + 17);
        put(o, f * 7, hip + 14);
      } else {
        put(0, -sw * 0.62, hip + 14);
        put(1, sw * 0.62, hip + 14);
      }
      P.wide = 3;
      P.headX = sway;
      break;
    }
    case "RIDE":
      put(w, ax, ay);
      put(o, f ? -f * 3 : -d * (sw + 1), hip + 2);
      P.crouch = 0.12;
      P.lean = Math.max(-0.2, Math.min(0.2, ax * 0.006));
      P.wide = 2;
      break;
    case "FORGE": {
      const fuss = Math.sin(t * 13);
      put(0, ax - 5 + fuss * 2.4, ay - 5 - Math.cos(t * 11) * 1.6);
      put(1, ax + 5 - fuss * 2.4, ay - 4 + Math.cos(t * 9) * 1.6);
      P.lean = Math.max(-1, Math.min(1, ax / 46)) * 0.36;
      P.crouch = 0.24;
      P.hunch += 6;
      P.snap = 30;
      break;
    }
    case "WEIGH": {
      const heft = Math.sin(clamp01(k) * Math.PI * 3) * 3;
      put(w, ax - d * 3, ay - 5 - heft);
      put(o, ax - d * 2, ay + 8 - heft);
      P.lean = d * 0.12;
      P.crouch = 0.14 + heft * 0.02;
      break;
    }
    case "SHOVE": {
      const out = k < 0.2 ? ease(k / 0.2) : 1 - ramp(k, 0.55, 1);
      const len = Math.hypot(ax, ay + 46) || 1;
      const ux = ax / len;
      const uy = (ay + 46) / len;
      const r = 14 + out * 25;
      put(0, ux * r - 3.6, -46 + uy * r);
      put(1, ux * r + 3.6, -46 + uy * r + 2);
      P.h0 = P.h1 = PALM;
      P.lean = ux * out * 0.46;
      P.crouch = 0.12 + out * 0.16;
      P.hunch += uy > 0 ? out * 9 : 0;
      P.wide = out * 6;
      P.snap = 60;
      P.mouth = out * 0.5;
      break;
    }
    case "FLINCH": {
      const g = 1 - ramp(k, 0.55, 1);
      put(0, -7 + d * 5 * g, -52 + (1 - g) * 24);
      put(1, 7 + d * 5 * g, -55 + (1 - g) * 26);
      P.h0 = P.h1 = PALM;
      P.lean = -d * 0.2 * g;
      P.crouch = 0.14 * g;
      P.snap = 26;
      P.mouth = 0.5 * g;
      break;
    }
    case "TEETER": {
      const a0 = t * 15;
      put(0, -sw - 11 + Math.cos(a0) * 5, -50 + Math.sin(a0) * 13);
      put(1, sw + 11 + Math.cos(a0 + 2.2) * 5, -50 + Math.sin(a0 + 2.2) * 13);
      P.h0 = P.h1 = PALM;
      P.crouch = 0.1;
      P.snap = 40;
      P.mouth = 1;
      break;
    }
    case "VOMIT": {
      const heave = Math.max(0, Math.sin(k * Math.PI * 3.2)) * (k < 0.85 ? 1 : 0);
      const deep = ramp(k, 0, 0.12) * (1 - ramp(k, 0.86, 1));
      P.lean = (f || d) * (f ? 0.72 : 0.12) * deep;
      P.crouch = 0.42 * deep;
      P.hunch += (f ? 8 : 24) * deep + heave * 5;
      put(o, (f || d) * 4, hip - 3 + 4 * deep);
      put(w, f ? f * 14 : d * 9, hip + 12);
      P.mouth = heave;
      P.eyes = 0;
      P.wide = 4;
      P.snap = 24;
      break;
    }
    case "FALL":
      leave("FLAIL", t, sw, hangY, breath);
      P.snap = 60;
      break;
    case "EXIT":
      leave(a.look.exit, t, sw, hangY, breath);
      break;
    case "HANG": {
      // One hand slips, then the other. Past 1 nothing holds any more.
      const off = Math.max(0, k - 1);
      const lose = (from: number, to: number) => (k > from && k < to ? Math.sin(((k - from) / (to - from)) * Math.PI) : 0);
      const s1 = off ? ramp(off, 0, 0.45) : lose(0.4, 0.53);
      const s0 = off ? ramp(off, 0.35, 1) : lose(0.72, 0.87);
      const shake = Math.sin(t * 47) * (0.25 + 1.5 * Math.min(1, k) ** 2);
      put(0, ax - s0 * 8, ay + shake * 0.5 + s0 * 26);
      put(1, bx + s1 * 8, by - shake * 0.5 + s1 * 26);
      P.h0 = s0 > 0.25 ? PALM : a.facing === "DOWN" ? HOOK_DOWN : HOOK_UP;
      P.h1 = s1 > 0.25 ? PALM : a.facing === "DOWN" ? HOOK_DOWN : HOOK_UP;
      P.lean = Math.max(-0.3, Math.min(0.3, (ax + bx) * 0.007 + (s0 - s1) * 0.16)) + shake * 0.012;
      P.headX = shake * 0.5;
      P.headY = -2;
      P.mouth = 0.45 + 0.55 * Math.max(s0, s1, Math.abs(Math.sin(t * 3)) * 0.6);
      P.eyes = 1;
      P.stamp = t * 9;
      P.wide = 2 + 7 * Math.max(0, Math.sin(t * 1.9)) + 4 * Math.max(s0, s1);
      P.snap = 60;
      break;
    }
    case "CLIMB": {
      if (a.pit) {
        const up = ramp(k, 0, 0.52);
        put(0, ax, ay);
        put(1, bx, by);
        P.h0 = P.h1 = a.facing === "DOWN" ? HOOK_DOWN : HOOK_UP;
        P.hunch += 8 * up;
        P.headY = -1;
        P.stamp = t * 11;
        P.wide = 5;
        P.snap = 60;
        P.mouth = 0.5;
        break;
      }
      // On all fours, then up
      const e = 1 - ramp(k, 0.6, 1);
      P.crouch = 0.9 * e;
      P.hunch += 13 * e;
      P.lean = f * 0.5 * e;
      put(0, f * 9 - sw * 0.7, hangY + 10 * e);
      put(1, f * 9 + sw * 0.7, hangY + 10 * e);
      P.wide = 5 * e;
      P.snap = 22;
      break;
    }
    case "HAUL": {
      // Down on one knee, both arms over the edge, and lean back with everything there is
      const pull = ramp(k, 0.16, 0.6);
      const done = ramp(k, 0.68, 1);
      const hold = 1 - done;
      put(0, lerp(lerp(ax, -7, pull * 0.55), -sw - 0.8, done), lerp(lerp(ay, -38, pull * 0.7), hangY, done));
      put(1, lerp(lerp(bx, 7, pull * 0.55), sw + 0.8, done), lerp(lerp(by, -36, pull * 0.7), hangY, done));
      const way = Math.max(-1, Math.min(1, (ax + bx) / 70));
      P.crouch = 0.66 * hold;
      P.lean = way * (0.52 - 0.86 * pull) * hold;
      P.hunch += (f ? 4 : 16) * (1 - pull) * hold;
      P.wide = 7 * hold;
      P.mouth = pull * hold * 0.8;
      P.eyes = pull > 0.1 && done < 0.3 ? 0 : 1;
      P.snap = 34;
      break;
    }
    case "PLANT": {
      // A hand that has nothing to do with the rest of the body
      const out = ramp(k, 0.1, 0.36) * (1 - ramp(k, 0.56, 0.8));
      const rest0 = d * (f ? 3 : sw + 0.8);
      put(w, lerp(rest0, ax, out), lerp(hangY, ay, out));
      P.stone = k < 0.5 ? w : -1;
      P.lean = d * 0.07 * out;
      P.headX = -d * 2.6 * out;
      P.snap = 26;
      break;
    }
    case "PEBBLE": {
      // What is this doing in my pocket
      const up = ramp(k, 0.06, 0.2) * (1 - ramp(k, 0.86, 1));
      put(1, lerp(sw * 0.6, 5, up), lerp(hip + 2, -35, up));
      put(0, lerp(-sw - 0.8, -7, up), lerp(hangY, -31, up));
      P.h1 = up > 0.4 ? PALM : FIST;
      P.stone = k > 0.06 && k < 0.93 ? 1 : -1;
      P.hunch += 7 * up;
      P.headX = 1.8 * up;
      P.headY = 2 * up;
      P.snap = 12;
      break;
    }
    case "GLEE": {
      // Arms wide open, and the best laugh of the week
      const ha = Math.abs(Math.sin(t * 8.5));
      put(0, -sw - 19, -58 - ha * 3);
      put(1, sw + 19, -58 - ha * 3);
      P.h0 = P.h1 = PALM;
      P.grin = true;
      P.headY = -1.5 - ha * 1.4;
      P.hunch -= 2 - ha * 1.5;
      P.wide = 2;
      P.snap = 12;
      break;
    }
    case "BOW": {
      const b = ramp(k, 0.12, 0.42) * (1 - ramp(k, 0.74, 1));
      const side = f || 1;
      P.lean = side * 1.02 * b;
      P.hunch += 6 * b;
      put(w, lerp(side * 14, side * 19, b), lerp(-52, hip - 2, b));
      put(o, lerp(-side * 17, -side * 15, b), lerp(-52, -50, b));
      shape(w, PALM);
      shape(o, PALM);
      P.grin = true;
      P.crouch = 0.12 * b;
      P.snap = 16;
      break;
    }
    case "SWEAR":
      put(1, sw + 7, -81 + breath);
      put(0, 3, -44);
      P.h1 = PALM;
      P.hunch -= 2;
      P.snap = 12;
      break;
    case "TALK": {
      const s = Math.sin(t * 5.2);
      put(1, sw + 6 + s * 3, -47 + Math.sin(t * 7.7) * 7);
      if (a.stoop < 0.5) put(0, -sw - 3 - s * 2, -36 + Math.cos(t * 4.6) * 4);
      P.h1 = PALM;
      P.mouth = 0.3 + 0.4 * Math.abs(Math.sin(t * 11));
      P.headY = Math.sin(t * 5.2) * 0.8;
      break;
    }
    case "POINT": {
      const len = Math.hypot(ax, ay + 49) || 1;
      put(w, (ax / len) * 34, -49 + ((ay + 49) / len) * 31);
      shape(w, FINGER);
      P.lean = Math.max(-0.16, Math.min(0.16, ax * 0.003));
      P.wide = 1.5;
      break;
    }
    case "WAIT":
      put(0, 6, -41 + breath * 0.5);
      put(1, -6, -38 + breath * 0.5);
      break;
    case "PLEAD": {
      const shake = Math.sin(t * 19) * 0.7;
      put(0, -sw - 1 + shake, -53 + Math.sin(t * 2.1) * 2);
      put(1, sw + 1 + shake, -55 - Math.sin(t * 2.1) * 2);
      P.h0 = P.h1 = PALM;
      P.crouch = 0.16;
      P.hunch += 3;
      P.headX = Math.sin(t * 1.3) * 2.4;
      P.mouth = 0.35 + 0.3 * Math.abs(Math.sin(t * 8));
      break;
    }
    case "BUCKLE": {
      const shake = Math.sin(t * 23) * (1 - k) * 1.4;
      const g = 1 - ramp(k, 0.75, 1);
      P.crouch = 0.62 * g;
      P.lean = Math.sin(t * 3.1) * 0.12 * g;
      P.hunch += 7 * g;
      P.wide = 6 * g;
      put(0, -sw - 9 * g - 2, hangY - 12 * g + shake);
      put(1, sw + 9 * g + 2, hangY - 10 * g - shake);
      P.h0 = P.h1 = PALM;
      P.snap = 22;
      break;
    }
    case "SIT": {
      // On the edge of a bed: elbows on the knees, or hands on the mattress
      const slump = Math.sin(t * 0.21) > 0 ? 1 : 0;
      // Hips on the mattress, legs over the side
      P.crouch = 0.04;
      P.hunch += 3 + slump * 7;
      P.lean = Math.sin(t * 0.5) * 0.03;
      put(0, slump ? -4 : -sw - 7, slump ? hip + 2 : hip + 11);
      put(1, slump ? 4 : sw + 7, slump ? hip + 2 : hip + 11);
      P.wide = 4;
      P.snap = 6;
      break;
    }
    case "LEAN":
      // Shoulders on the wall, arms folded
      put(0, f * 5 + 3, -40 + breath * 0.5);
      put(1, f * 5 - 3, -37 + breath * 0.5);
      P.lean = -f * 0.15;
      P.wide = 1.5;
      P.snap = 7;
      break;
    case "SHIELD":
      put(w, d * 7, -76 + breath * 0.4);
      shape(w, PALM);
      P.hunch -= 3;
      P.headY = -1;
      P.snap = 7;
      break;
    case "FEAST": {
      // Both fists full, taking turns
      const beat = Math.sin(t * 3.4);
      const up = Math.max(0, beat);
      const up2 = Math.max(0, -beat);
      put(0, -11 + up * 7, -38 - up * 20);
      put(1, 11 - up2 * 7, -38 - up2 * 20);
      P.food = beat > 0 ? 0 : 1;
      P.bites = 1;
      P.mouth = Math.max(up, up2) > 0.75 ? 1 : 0.3 + 0.3 * Math.sin(t * 19);
      P.hunch += 5;
      P.snap = 20;
      break;
    }
    case "WAKE":
      P.crouch = 0.95 * (1 - ramp(k, 0.35, 1));
      P.hunch += 12 * (1 - ramp(k, 0.3, 1));
      put(0, -sw * 0.6, hip + 14);
      put(1, 4, -58 + ramp(k, 0.5, 1) * 26);
      P.eyes = k > 0.5 ? 1 : 0;
      break;
  }
}

/** Knees stretched, for `P.tuck`. */
const STRAIGHT = -0.4;

/** Eight ways to leave a lift. */
function leave(exit: InmateExit, t: number, sw: number, hangY: number, breath: number): void {
  P.snap = 40;
  P.mouth = 1;
  switch (exit) {
    case "SALUTE":
      // At attention, all the way down
      put(0, -sw - 0.8, hangY);
      put(1, 10, -66);
      P.h1 = PALM;
      P.hunch -= 2;
      P.legs = 2.6;
      P.tuck = STRAIGHT;
      P.kick = P.mouth = 0;
      break;
    case "DIVE":
      put(0, -5, -92);
      put(1, 5, -92);
      P.h0 = P.h1 = PALM;
      P.legs = 2.4;
      P.tuck = STRAIGHT;
      P.kick = P.mouth = P.eyes = 0;
      break;
    case "BOMB":
      put(0, -9, -22);
      put(1, 9, -20);
      P.hunch += 9;
      P.legs = 6.5;
      P.kick = P.eyes = 0;
      P.tuck = 1;
      P.mouth = 0.3;
      break;
    case "REACH":
      // Both hands for anybody who changes their mind
      put(0, -15 + Math.sin(t * 13) * 2, -86);
      put(1, 15 + Math.sin(t * 11) * 2, -88);
      P.h0 = P.h1 = PALM;
      P.headY = -2;
      P.kick = 3;
      P.stamp = t * 8;
      break;
    case "FOLDED":
      put(0, 6, -41 + breath * 0.5);
      put(1, -6, -38 + breath * 0.5);
      P.legs = 3;
      P.tuck = STRAIGHT;
      P.kick = P.mouth = P.eyes = 0;
      break;
    case "SWIM": {
      const a0 = t * 9;
      put(0, -9 + Math.cos(a0) * 7, -58 - Math.sin(a0) * 27);
      put(1, 9 + Math.cos(a0) * 7, -58 + Math.sin(a0) * 27);
      P.h0 = P.h1 = PALM;
      P.legs = 4;
      P.kick = 5;
      P.stamp = t * 17;
      break;
    }
    case "RUN": {
      const s = Math.sin(t * 22);
      put(0, -sw - 1, -37 + s * 11);
      put(1, sw + 1, -37 - s * 11);
      P.legs = 3;
      P.kick = 10;
      P.stamp = t * 22;
      break;
    }
    case "FLAIL": {
      const a0 = t * 17;
      put(0, -20 + Math.cos(a0) * 7, -56 + Math.sin(a0) * 17);
      put(1, 20 + Math.cos(a0 * 1.13 + 2) * 7, -56 + Math.sin(a0 * 1.13 + 2) * 17);
      P.h0 = P.h1 = PALM;
      P.stamp = a0;
      break;
    }
  }
}

/** Radians the body has turned after `s` seconds in the air, toward `way` (-1 or 1). */
export function exitSpin(exit: InmateExit, s: number, way: number): number {
  switch (exit) {
    case "FLAIL": return way * 4.6 * s;
    case "BOMB": return way * 8.5 * s;
    case "DIVE": return way * Math.PI * ramp(s, 0.05, 0.75);
    case "SWIM": return way * 1.35 * ramp(s, 0, 0.45);
    case "FOLDED": return way * 0.55 * s;
    case "SALUTE": return way * 0.1 * s;
    default: return Math.sin(s * 5) * 0.12;
  }
}

/**
 * Elbow of a two-bone arm (or knee of a leg). Of the two ways a joint can fold it takes the one
 * lying further toward (ox, oy); a hand out of reach stretches the arm a little, then stops.
 */
const J = { ex: 0, ey: 0, hx: 0, hy: 0 };
function solve(sx: number, sy: number, tx: number, ty: number, l: number, stretch: number, ox: number, oy: number): void {
  let dx = tx - sx;
  let dy = ty - sy;
  let d = Math.hypot(dx, dy) || 0.001;
  const max = l * 2 * stretch;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  const bone = Math.max(l, d / 2 + 0.01);
  const h = Math.sqrt(Math.max(0, bone * bone - (d * d) / 4)) * 0.8;
  const nx = -dy / d;
  const ny = dx / d;
  const way = nx * ox + ny * oy >= 0 ? h : -h;
  J.ex = sx + dx / 2 + nx * way;
  J.ey = sy + dy / 2 + ny * way;
  J.hx = sx + dx;
  J.hy = sy + dy;
}

/* ------------------------------------------------------------------ */
/*                              PAINTING                              */
/* ------------------------------------------------------------------ */

/** Every part is painted twice: once fat and pale as an outline, once for real. */
let pass: "RIM" | "PAINT" = "PAINT";
let rimWidth = 1.5;
let dark = false;

function finish(c: Ctx, fill: string, ink = 1.1): void {
  if (pass === "RIM") {
    c.lineWidth = rimWidth * 2 + ink;
    c.stroke();
    return;
  }
  c.fillStyle = fill;
  c.fill();
  if (ink && !dark) {
    c.strokeStyle = INK;
    c.lineWidth = ink;
    c.stroke();
  }
}

function limb(c: Ctx, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w: number, color: string): void {
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.lineTo(x2, y2);
  if (pass === "RIM") {
    c.lineWidth = w + rimWidth * 2 + 1.1;
    c.stroke();
    return;
  }
  // On a shadow the ink turns into a thread of light, or its arms would drown in its own black
  c.strokeStyle = dark ? "rgba(168,184,160,0.42)" : INK;
  c.lineWidth = w + (dark ? 1.5 : 2);
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke();
}

function disc(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, ink = 1.1, rot = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  finish(c, fill, ink);
}

/** Paint-only details: no outline, nothing at all on a shadow. */
function dab(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  if (pass === "RIM" || dark) return;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

function stitch(c: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, w: number): void {
  if (pass === "RIM" || dark) return;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke();
}

function hand(c: Ctx, x: number, y: number, fx: number, fy: number, how: number, skin: string): void {
  if (how === PALM) {
    const a = Math.atan2(fy, fx);
    for (let i = -2; i <= 2; i++) {
      const b = a + i * 0.34;
      const l = i === -2 ? 5.4 : 7.4 - Math.abs(i) * 0.5;
      limb(c, x, y, x + Math.cos(b) * l * 0.6, y + Math.sin(b) * l * 0.6, x + Math.cos(b) * l, y + Math.sin(b) * l, 1.9, skin);
    }
    disc(c, x, y, 3.9, 3.9, skin);
    if (pass === "PAINT" && !dark) dab(c, x, y, 2.9, 2.9, skin);
    return;
  }
  if (how === HOOK_UP || how === HOOK_DOWN) {
    const v = how === HOOK_UP ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      const fx0 = x + (i - 1.5) * 2.5;
      const l = i === 0 || i === 3 ? 4.6 : 5.8;
      limb(c, fx0, y, fx0, y + v * l * 0.6, fx0, y + v * l, 2.3, skin);
    }
    c.beginPath();
    c.roundRect(x - 5.2, y - 2.8, 10.4, 4.8, 2.2);
    finish(c, skin, 1);
    return;
  }
  if (how === FINGER) limb(c, x, y, x + fx * 5, y + fy * 5, x + fx * 9.4, y + fy * 9.4, 2.4, skin);
  disc(c, x, y, 3.7, 3.7, skin);
}

function arm(
  c: Ctx, app: InmateAppearance, sx: number, sy: number, tx: number, ty: number, out: number, how: number,
  food: { dish: number; bites: number; side: number } | null
): void {
  solve(sx, sy, tx, ty, ARM, 1.34, out, 0.8);
  const { ex, ey, hx, hy } = J;
  const bare = app.outfitStyle === "SLEEVELESS_VEST";
  const rolled = app.outfitStyle === "ROLLED_SLEEVES";
  const sleeve = bare ? app.skinColor : app.jacketColor;
  if (app.outfitStyle === "BLANKET") {
    // The cloth hangs over the arm as far as the elbow
    limb(c, sx, sy, ex, ey, hx, hy, 5.2, app.trimColor);
    limb(c, sx, sy, (sx + ex) / 2, (sy + ey) / 2, ex, ey, 9.4, app.jacketColor);
  } else limb(c, sx, sy, ex, ey, hx, hy, bare ? 5.4 : 6.6, sleeve);
  const dx = hx - ex;
  const dy = hy - ey;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  if (!bare && pass === "PAINT" && !dark) {
    if (rolled) limb(c, ex + ux * 3, ey + uy * 3, ex + ux * 5, ey + uy * 5, hx, hy, 4.6, app.skinColor);
    else stitch(c, hx - ux * 4.4, hy - uy * 4.4, hx - ux * 2.6, hy - uy * 2.6, app.trimColor, 6.8);
    if (app.outfitStyle === "STRIPES") {
      for (const k of [0.4, 0.85]) {
        const nx = -(ey - sy) / ARM;
        const ny = (ex - sx) / ARM;
        const px = sx + (ex - sx) * k;
        const py = sy + (ey - sy) * k;
        stitch(c, px - nx * 2.2, py - ny * 2.2, px + nx * 2.2, py + ny * 2.2, app.trimColor, 2.1);
      }
      stitch(c, ex + ux * 7 + uy * 2.2, ey + uy * 7 - ux * 2.2, ex + ux * 7 - uy * 2.2, ey + uy * 7 + ux * 2.2, app.trimColor, 2.1);
    }
    // A crease of light along the sleeve
    stitch(c, sx, sy - 1.6, ex, ey - 1.6, "rgba(228,224,211,0.11)", 1.8);
  }
  if (food && pass === "PAINT") {
    if (dark) {
      // The food is all the evidence there is from up there, so it is held up large
      c.save();
      c.translate(hx + ux * 2, hy + uy * 2 - 3);
      c.scale(1.5, 1.5);
      drawMorsel(c, 0, 0, food.dish, food.bites, food.side);
      c.restore();
    } else drawMorsel(c, hx + ux * 2, hy + uy * 2 - 3, food.dish, food.bites, food.side);
  }
  hand(c, hx, hy, ux, uy, how, app.skinColor);
}

/** It weighs as much as a plate of food. */
function pebble(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.moveTo(x - r, y + r * 0.3);
  c.lineTo(x - r * 0.62, y - r * 0.66);
  c.lineTo(x + r * 0.3, y - r * 0.86);
  c.lineTo(x + r, y - r * 0.1);
  c.lineTo(x + r * 0.62, y + r * 0.74);
  c.lineTo(x - r * 0.5, y + r * 0.8);
  c.closePath();
  finish(c, "#b9b5a4", 1.4);
  if (pass === "RIM" || dark) return;
  c.beginPath();
  c.moveTo(x - r * 0.62, y - r * 0.66);
  c.lineTo(x + r * 0.3, y - r * 0.86);
  c.lineTo(x + r * 0.1, y - r * 0.1);
  c.lineTo(x - r * 0.5, y + r * 0.1);
  c.closePath();
  c.fillStyle = "#e4e0d3";
  c.fill();
}

function torsoPath(c: Ctx, app: InmateAppearance, facing: PlayerFacing, sw: number, top: number, hip: number, girth: number): void {
  const f = facing === "LEFT" ? -1 : facing === "RIGHT" ? 1 : 0;
  const w = f ? sw * 0.8 : sw;
  const robe = app.outfitStyle === "ROBE";
  const coat = app.outfitStyle === "HEAVY_COAT" || robe;
  const waist = w * (app.taperedTorso ? 0.78 : 0.93) * Math.min(1.12, girth);
  const hem = waist + (coat ? 3.4 : 0.6);
  const end = hip + (robe ? 13 : coat ? 9 : 4);
  const belly = Math.max(0, girth - 1) * 30;
  const sunk = Math.max(0, 1 - girth) * 16;
  c.beginPath();
  c.moveTo(-w, top + 8);
  c.quadraticCurveTo(-w, top + 0.4, -w + 7, top - 0.6);
  c.lineTo(w - 7, top - 0.6);
  c.quadraticCurveTo(w, top + 0.4, w, top + 8);
  c.quadraticCurveTo(w * 0.98 + (f < 0 ? 0 : belly) - (f < 0 ? 0 : sunk), (top + hip) / 2 + 5, waist, hip);
  c.lineTo(hem, end);
  c.lineTo(-hem, end);
  c.lineTo(-waist, hip);
  c.quadraticCurveTo(-w * 0.98 - (f > 0 ? 0 : belly) + (f > 0 ? 0 : sunk), (top + hip) / 2 + 5, -w, top + 8);
  c.closePath();
}

function torso(c: Ctx, app: InmateAppearance, facing: PlayerFacing, sw: number, top: number, hip: number, girth: number): void {
  torsoPath(c, app, facing, sw, top, hip, girth);
  const blanket = app.outfitStyle === "BLANKET";
  finish(c, blanket ? app.trimColor : app.jacketColor, 1.3);
  if (!blanket) return;
  // An old army blanket with a hole for the head
  const w = (facing === "LEFT" || facing === "RIGHT" ? sw * 0.8 : sw) * Math.max(1, girth);
  const hem = top + 24;
  c.beginPath();
  c.moveTo(-6, top - 1.6);
  c.quadraticCurveTo(-w - 2, top + 1, -w - 4.6, hem);
  for (let i = 1; i <= 8; i++) c.lineTo(-w - 4.6 + ((w + 4.6) * i) / 4, hem + (i % 2 ? 3.4 : 0));
  c.quadraticCurveTo(w + 2, top + 1, 6, top - 1.6);
  c.closePath();
  finish(c, app.jacketColor, 1.3);
}

function clothes(c: Ctx, app: InmateAppearance, facing: PlayerFacing, sw: number, top: number, hip: number, a: Actor): void {
  const f = facing === "LEFT" ? -1 : facing === "RIGHT" ? 1 : 0;
  const mid = f * 5;
  const wear = app.outfitStyle;
  if (wear === "STRIPES" || wear === "OVERALLS") {
    c.save();
    torsoPath(c, app, facing, f ? sw / 0.8 : sw, top, hip, a.girth);
    c.clip();
    c.fillStyle = app.trimColor;
    if (wear === "STRIPES") for (let y = top + 4; y < hip + 5; y += 5.4) c.fillRect(-sw * 1.6, y, sw * 3.2, 2.5);
    else {
      const bib = facing === "UP" ? 0.4 : 0.6;
      c.fillRect(mid - sw * bib, top + 11.5, sw * bib * 2, 12);
      c.fillRect(-sw * 1.6, hip - 6.5, sw * 3.2, 12);
    }
    c.restore();
    if (wear === "OVERALLS") {
      const cross = facing === "UP" ? -0.3 : 0.48;
      for (const s of [-1, 1]) {
        stitch(c, mid + s * sw * 0.52, top + 0.8, mid + s * sw * cross, top + 13, app.trimColor, 3.4);
        if (facing !== "UP") dab(c, mid + s * sw * 0.46, top + 13, 1.2, 1.2, "#c8b98a");
      }
      if (facing !== "UP") stitch(c, mid - sw * 0.24, top + 17, mid + sw * 0.24, top + 17, "rgba(12,13,11,0.55)", 1.2);
    }
  } else if (wear === "BLANKET") {
    const at = (y: number, color: string, w: number) => stitch(c, -sw - (y - 10) * 0.2, top + y, sw + (y - 10) * 0.2, top + y, color, w);
    at(15, "#83392a", 2.4);
    at(19.5, "rgba(222,216,196,0.4)", 1.3);
  } else if (wear === "ROBE") {
    if (facing !== "UP") {
      c.beginPath();
      c.moveTo(mid - 6.5, top - 0.4);
      c.lineTo(mid, top + 18);
      c.lineTo(mid + 6.5, top - 0.4);
      c.closePath();
      c.fillStyle = app.trimColor;
      c.fill();
      stitch(c, mid - 7, top, mid, top + 18, "rgba(20,8,6,0.55)", 2.2);
      stitch(c, mid + 7, top, mid, top + 18, "rgba(20,8,6,0.55)", 2.2);
      stitch(c, mid, top + 18, mid + 1, hip + 11, "rgba(12,13,11,0.55)", 1.2);
    }
    stitch(c, -sw * 0.86, hip - 3, sw * 0.86, hip - 3, "#431611", 3);
    if (facing !== "UP") {
      stitch(c, mid + 1, hip - 2, mid + 4, hip + 7, "#431611", 2);
      stitch(c, mid, hip - 2, mid - 2.4, hip + 5, "#431611", 2);
    }
  }
  if (facing !== "UP") {
    if (app.outfitStyle === "HEAVY_COAT") {
      c.beginPath();
      c.moveTo(mid - 7, top);
      c.lineTo(mid, top + 13);
      c.lineTo(mid + 7, top);
      c.closePath();
      c.fillStyle = app.trimColor;
      c.fill();
      stitch(c, mid, top + 12, mid, hip + 8, "rgba(12,13,11,0.6)", 1.2);
      dab(c, mid + 3, top + 18, 1, 1, "rgba(214,208,186,0.6)");
      dab(c, mid + 3, top + 24, 1, 1, "rgba(214,208,186,0.6)");
    } else if (app.outfitStyle === "WORK_JACKET") {
      stitch(c, mid - 6, top + 1.5, mid + 6, top + 1.5, app.trimColor, 4);
      stitch(c, mid, top + 4, mid, hip + 3, "rgba(12,13,11,0.55)", 1.2);
      stitch(c, -sw * 0.62, top + 13, -sw * 0.22, top + 13, "rgba(12,13,11,0.4)", 1.1);
    } else if (app.outfitStyle === "HENLEY") {
      stitch(c, mid, top + 1, mid, top + 11, app.trimColor, 4.2);
      dab(c, mid, top + 5, 0.9, 0.9, "#c8c3b4");
      dab(c, mid, top + 9, 0.9, 0.9, "#c8c3b4");
    } else if (app.outfitStyle === "SLEEVELESS_VEST") {
      stitch(c, mid - 5, top, mid - 3, top + 8, app.trimColor, 2);
      stitch(c, mid + 5, top, mid + 3, top + 8, app.trimColor, 2);
    } else if (wear === "ROLLED_SLEEVES") stitch(c, mid, top, mid, hip + 2, "rgba(12,13,11,0.35)", 1.1);
    if (app.accessory === "CHEST_PATCH") {
      stitch(c, mid + sw * 0.2, top + 13, mid + sw * 0.2 + 7, top + 13, "#d8d4c5", 5);
      stitch(c, mid + sw * 0.2 + 1, top + 13, mid + sw * 0.2 + 6, top + 13, "#161814", 1.3);
    }
  } else if (wear !== "BLANKET" && wear !== "OVERALLS") {
    // Stencilled number, worn off the back
    stitch(c, -5.5, top + 13, 5.5, top + 13, "rgba(222,216,196,0.34)", 7);
    stitch(c, -2.4, top + 11, -2.4, top + 15, app.jacketColor, 1.5);
    stitch(c, 2, top + 11, 2, top + 15, app.jacketColor, 1.5);
  }
  if (app.accessory === "NECK_BANDANA") {
    c.beginPath();
    c.moveTo(mid * 0.6 - 8, top - 1.4);
    c.lineTo(mid * 0.6 + 8, top - 1.4);
    c.lineTo(mid * 0.6, top + (facing === "UP" ? 4 : 9));
    c.closePath();
    c.fillStyle = "#8a3524";
    c.fill();
  }
  if (app.accessory === "TOWEL") {
    if (facing === "UP") stitch(c, -7, top + 1.4, 7, top + 1.4, "#d3ccb6", 5.4);
    else
      for (const s of [-1, 1]) {
        stitch(c, mid + s * 6.2, top + 0.6, mid + s * 7, top + 16, "#d3ccb6", 5);
        stitch(c, mid + s * 7 - 1.4, top + 13.6, mid + s * 7 + 1.4, top + 13.6, "#83392a", 1.4);
      }
  }
  // The side away from the light, and an edge of light on the other
  const s = a.light >= 0 ? -1 : 1;
  const depth = Math.min(1, Math.abs(a.light) + 0.25);
  c.beginPath();
  c.moveTo(s * sw * 0.1, top + 1);
  c.lineTo(s * (sw - 4), top);
  c.quadraticCurveTo(s * sw, top + 2, s * sw, top + 8);
  c.lineTo(s * sw * 0.86, hip + 4);
  c.lineTo(s * sw * 0.3, hip + 4);
  c.closePath();
  c.fillStyle = `rgba(6,8,6,${0.3 * depth})`;
  c.fill();
  c.beginPath();
  c.moveTo(-s * (sw - 1.6), top + 20);
  c.lineTo(-s * (sw - 1.4), top + 8);
  c.quadraticCurveTo(-s * (sw - 1.4), top + 1.2, -s * (sw - 7), top + 0.8);
  c.lineTo(0, top + 0.8);
  c.strokeStyle = a.warm > 0.4 ? `rgba(244,186,104,${0.25 + 0.4 * a.warm})` : "rgba(214,224,206,0.32)";
  c.lineWidth = 1.7;
  c.stroke();
}

function face(c: Ctx, app: InmateAppearance, fx: number, y: number, r: number): void {
  const eyeY = y + 0.6;
  if (P.grin) {
    if (pass === "RIM") return;
    const ink = dark ? "#e4e0d3" : "#0e0d0b";
    c.strokeStyle = ink;
    c.lineWidth = 1.5;
    for (const s of [-3.7, 3.7]) {
      c.beginPath();
      c.arc(fx + s, eyeY + 1.2, 2.1, 1.08 * Math.PI, 1.92 * Math.PI);
      c.stroke();
    }
    c.beginPath();
    c.arc(fx, y + 3, 5.2, 0.04 * Math.PI, 0.96 * Math.PI);
    c.closePath();
    c.fillStyle = "#e4e0d3";
    c.fill();
    if (!dark) {
      c.lineWidth = 1.1;
      c.stroke();
    }
    return;
  }
  // Sockets first: at any size a face is two hollows
  dab(c, fx - 3.6, eyeY - 0.2, 2.8, 2.2, app.skinShadow);
  dab(c, fx + 3.6, eyeY - 0.2, 2.8, 2.2, app.skinShadow);
  if (P.eyes) {
    dab(c, fx - 3.5, eyeY, 1.5, 1.6, "#0e0d0b");
    dab(c, fx + 3.5, eyeY, 1.5, 1.6, "#0e0d0b");
    dab(c, fx - 3, eyeY - 0.6, 0.5, 0.5, "#e4e0d3");
    dab(c, fx + 4, eyeY - 0.6, 0.5, 0.5, "#e4e0d3");
  } else {
    stitch(c, fx - 5, eyeY + 0.4, fx - 2, eyeY + 0.4, "#0e0d0b", 1);
    stitch(c, fx + 2, eyeY + 0.4, fx + 5, eyeY + 0.4, "#0e0d0b", 1);
  }
  stitch(c, fx - 5.4, eyeY - 2.7, fx - 1.8, eyeY - 2.2, app.hairStyle === "BALD" ? app.skinShadow : app.hairColor, 1.3);
  stitch(c, fx + 1.8, eyeY - 2.2, fx + 5.4, eyeY - 2.7, app.hairStyle === "BALD" ? app.skinShadow : app.hairColor, 1.3);
  stitch(c, fx + 0.3, eyeY + 0.6, fx + 0.9, eyeY + 3, app.skinShadow, 1.3);

  if (app.facialHair === "FULL_BEARD") {
    c.beginPath();
    c.arc(fx * 0.5, y + 1.6, r * 0.97, 0.06 * Math.PI, 0.94 * Math.PI);
    c.quadraticCurveTo(fx - 3, y + 2.6, fx, y + 3.4);
    c.quadraticCurveTo(fx + 3, y + 2.6, fx * 0.5 + r * 0.95, y + 3);
    c.fillStyle = app.hairColor;
    c.fill();
  } else if (app.facialHair === "MUSTACHE") {
    dab(c, fx - 2.2, y + 4.3, 3, 1.5, app.hairColor, 0.25);
    dab(c, fx + 2.2, y + 4.3, 3, 1.5, app.hairColor, -0.25);
  } else if (app.facialHair === "GOATEE") {
    // Lip and chin, with a mouth between them
    stitch(c, fx - 3, y + 4.2, fx + 3.2, y + 4.2, app.hairColor, 1.3);
    dab(c, fx, y + 8.8, 2.7, 1.8, app.hairColor);
  }
  else if (app.facialHair === "STUBBLE") {
    c.beginPath();
    c.arc(fx * 0.5, y + 1.4, r * 0.9, 0.12 * Math.PI, 0.88 * Math.PI);
    c.fillStyle = "rgba(22,20,18,0.26)";
    c.fill();
  }
  if (P.mouth > 0.12) dab(c, fx + 0.2, y + 5.6, 1.6 + P.mouth * 1.4, 0.7 + P.mouth * 2.4, "#1a0b08");
  else if (app.facialHair !== "MUSTACHE") stitch(c, fx - 1.8, y + 5.5, fx + 2, y + 5.4, "rgba(20,10,8,0.65)", 1.1);

  if (app.accessory === "GLASSES") {
    c.strokeStyle = "#d8d4c5";
    c.lineWidth = 1.1;
    c.strokeRect(fx - 6.6, eyeY - 2.3, 5.6, 4.4);
    c.strokeRect(fx + 1, eyeY - 2.3, 5.6, 4.4);
    stitch(c, fx - 1, eyeY - 0.6, fx + 1, eyeY - 0.6, "#d8d4c5", 1.1);
  } else if (app.accessory === "EYE_PATCH") {
    stitch(c, fx - 8.6, eyeY - 4.6, fx + 8.6, eyeY + 1.6, "#12120f", 1.3);
    dab(c, fx + 3.5, eyeY, 3, 2.7, "#12120f");
  } else if (app.accessory === "CHEEK_SCAR") {
    stitch(c, fx + 2.4, eyeY + 2, fx + 5.8, eyeY + 6, "#7a2c24", 1.3);
  } else if (app.accessory === "PLASTER") {
    stitch(c, fx - 2.6, eyeY + 2.2, fx + 3.2, eyeY + 1.6, "#dccfae", 2.6);
    stitch(c, fx + 0.3, eyeY + 1.6, fx + 0.4, eyeY + 2.2, "#8d7f60", 1.2);
  }
}

const COVERS_EARS = new Set<InmateAppearance["hairStyle"]>(["BOB", "AFRO", "CURLS", "DREADS", "HOOD", "HEADSCARF"]);

/** Silhouettes that must still differ at 13 pixels. */
function hair(c: Ctx, app: InmateAppearance, facing: PlayerFacing, y: number, r: number, front: boolean): void {
  const back = facing === "UP";
  const f = facing === "LEFT" ? -1 : facing === "RIGHT" ? 1 : 0;
  const col = app.hairColor;
  const cap = (k: number, lift: number, from = 1, to = 2, ink = 1) => {
    c.beginPath();
    if (back) c.arc(0, y - 1, r * k, 0, TAU);
    else {
      // A hairline, not a helmet: it climbs over the brow
      c.arc(-f * 1.4, y - lift, r * k, from * Math.PI, to * Math.PI);
      c.quadraticCurveTo(r * 0.5 + f * 2, y - lift - 4.6, f * 3, y - lift - 4);
      c.quadraticCurveTo(-r * 0.5 + f * 2, y - lift - 4.6, -f * 1.4 - r * k * 0.98, y - lift + 0.4);
    }
    finish(c, col, ink);
  };
  /** Cloth around the face, open at the chin. */
  const frame = (out: number, open: number, from: number, cloth: string) => {
    c.beginPath();
    c.arc(-f * 1.2, y - 0.6, r * out, from * Math.PI, (3 - from) * Math.PI);
    c.arc(f * 2.2, y + 0.9, r * open, (3 - from) * Math.PI, from * Math.PI, true);
    c.closePath();
    finish(c, cloth, 1);
  };
  if (!front) {
    if (app.hairStyle === "HOOD" && !back) disc(c, -f * 1.4, y + 1.4, r * 1.3, r * 1.3, app.trimColor, 1);
    // Behind the shoulders
    if (app.hairStyle === "LONG" && !back) {
      c.beginPath();
      c.roundRect(-r - 1.5 - f * 2, y - 2, r * 2 + 3, 21, 6);
      finish(c, col, 1);
    }
    return;
  }
  switch (app.hairStyle) {
    case "AFRO":
      c.beginPath();
      c.arc(-f, y - 4, r * 1.32, back ? 0 : Math.PI * 0.9, back ? TAU : Math.PI * 2.1);
      finish(c, col, 1);
      break;
    case "HIGH_BUN":
      disc(c, -f * 2, y - r - 3.4, 5.2, 4.8, col, 1);
      cap(1.06, 2);
      stitch(c, -4 - f * 2, y - r + 0.4, 4 - f * 2, y - r + 0.4, "#a5512f", 1.6);
      break;
    case "BRAIDS":
      cap(1.07, 2);
      for (const s of [-1, 1]) {
        const x = s * (r - 0.6);
        limb(c, x, y + 1, x + s * 0.6, y + 8, x + s * 0.4, y + 16, 3.4, col);
        stitch(c, x - 1.6 + s * 0.4, y + 14, x + 1.6 + s * 0.4, y + 14, "#b8794a", 1.8);
      }
      break;
    case "LONG":
      if (back) {
        c.beginPath();
        c.roundRect(-r - 1.5, y - 4, r * 2 + 3, 25, 6);
        finish(c, col, 1);
      }
      cap(1.08, 2, 0.94, 2.06);
      break;
    case "BOB":
      if (back) {
        c.beginPath();
        c.roundRect(-r - 1.4, y - 4, r * 2 + 2.8, 15, 4);
        finish(c, col, 1);
      } else
        for (const s of [-1, 1]) {
          c.beginPath();
          c.roundRect(s > 0 ? r - 2.4 : -r - 1.4, y - 3, 3.8, 12, 1.8);
          finish(c, col, 1);
        }
      cap(1.1, 2, 0.92, 2.08);
      break;
    case "MOHAWK":
      c.beginPath();
      if (f) c.roundRect(-r * 0.8, y - r - 5.4, r * 1.6, 9, 3);
      else c.roundRect(-3.4, y - r - 6, 6.8, back ? 17 : 11.5, 2.6);
      finish(c, col, 1);
      break;
    case "BEANIE":
      c.beginPath();
      c.moveTo(-r * 1.1, y - 2);
      c.quadraticCurveTo(-r * 1.1, y - r * 1.55, 0, y - r * 1.6);
      c.quadraticCurveTo(r * 1.1, y - r * 1.55, r * 1.1, y - 2);
      c.closePath();
      finish(c, "#7d3522", 1);
      stitch(c, -r * 1.06, y - 3.2, r * 1.06, y - 3.2, "#9a4a30", 4.4);
      stitch(c, -r * 1.02, y - 1.2, r * 1.02, y - 1.2, "rgba(15,10,8,0.6)", 1);
      break;
    case "BALD":
      dab(c, -2.8, y - 5.4, 3.6, 2, "rgba(240,234,214,0.32)", -0.35);
      break;
    case "BUZZ":
      cap(1.0, 3, 1.04, 1.96);
      break;
    case "DREADS":
      if (back) for (let i = -2; i <= 2; i++) limb(c, i * 3.9, y, i * 4.2, y + 9, i * 4, y + 19 - Math.abs(i) * 2, 3.4, col);
      else if (f) for (let i = 2; i >= 0; i--) limb(c, -f * (0.5 + i * 3.8), y - 3, -f * (1.6 + i * 4), y + 6, -f * (1.2 + i * 4), y + 16 - i, 3.4, col);
      else
        for (const s of [-1, 1])
          for (let i = 1; i >= 0; i--) limb(c, s * (r - 1.6 + i * 2), y - 3, s * (r + i * 3), y + 6, s * (r - 0.8 + i * 3), y + 17 - i * 5, 3.3, col);
      cap(1.1, 2.4, 0.94, 2.06);
      break;
    case "CURLS": {
      const n = back ? 9 : 8;
      for (const ink of [1.8, 0])
        for (let i = 0; i < n; i++) {
          const a = back ? (i / n) * TAU : (0.8 + (i / (n - 1)) * 1.4) * Math.PI;
          const x = -f * 1.6 + Math.cos(a) * r * 1.1;
          const v = y - 1.4 + Math.sin(a) * r * 1.12;
          if (ink) disc(c, x, v, 4.9, 4.7, col, ink);
          else dab(c, x, v, 4.7, 4.5, col);
        }
      if (back) disc(c, 0, y - 1, r * 1.1, r * 1.1, col, 0);
      else cap(1.06, 2.2, 1, 2, 0);
      break;
    }
    case "HOOD":
      if (back) {
        disc(c, 0, y, r * 1.3, r * 1.34, app.jacketColor, 1);
        stitch(c, 0, y - r * 1.2, 0, y + r * 0.9, "rgba(12,13,11,0.4)", 1.1);
        break;
      }
      cap(1.0, 3, 1.04, 1.96);
      frame(1.34, 0.96, 0.7, app.jacketColor);
      stitch(c, -4 + f * 2, y + r * 1.16, -4.6 + f * 2, y + r * 1.16 + 8, "#c8c3b4", 1.1);
      stitch(c, 4 + f * 2, y + r * 1.16, 4.6 + f * 2, y + r * 1.16 + 6, "#c8c3b4", 1.1);
      break;
    case "HEADSCARF": {
      const cloth = app.hatColor ?? app.trimColor;
      if (back) {
        c.beginPath();
        c.arc(0, y - 0.6, r * 1.16, 0.9 * Math.PI, 2.1 * Math.PI);
        c.lineTo(0, y + 20);
        c.closePath();
        finish(c, cloth, 1);
      } else {
        cap(1.0, 3, 1.04, 1.96);
        frame(1.17, 0.9, 0.62, cloth);
        limb(c, f * 2, y + r * 1.04, f * 2 - 2, y + r + 3.4, f * 2 - 3.4, y + r + 6.4, 2.6, cloth);
        limb(c, f * 2, y + r * 1.04, f * 2 + 2, y + r + 3, f * 2 + 3.8, y + r + 5.4, 2.6, cloth);
        disc(c, f * 2, y + r * 1.04, 2.5, 2.2, cloth, 1);
      }
      for (const [x, v] of [[-6.2, -7], [0, -10.2], [6.2, -7]]) dab(c, x - f, y + v, 0.9, 0.9, "rgba(228,224,211,0.7)");
      break;
    }
    case "PONYTAIL":
      if (back) {
        cap(1.07, 2);
        limb(c, 0, y - 6, 2, y + 5, 0.6, y + 17, 5, col);
      } else {
        const s = f ? -f : 1;
        limb(c, s * (r - 3), y - 7.5, s * (r + 5), y - 3.4, s * (r + 4.2), y + 10, 4.6, col);
        stitch(c, s * (r - 0.8), y - 9, s * (r + 1.6), y - 5, "#a5512f", 2);
        cap(1.07, 2);
      }
      if (back) stitch(c, -2.4, y - 5, 2.6, y - 5, "#a5512f", 2);
      break;
    case "HORSESHOE":
      if (back) {
        c.beginPath();
        c.arc(0, y, r * 1.07, -0.02 * Math.PI, 1.02 * Math.PI);
        c.quadraticCurveTo(0, y - 3, r * 1.07, y);
        c.closePath();
        finish(c, col, 1);
      } else if (f) disc(c, -f * r * 0.62, y + 0.4, 4.4, 5.2, col, 1);
      else for (const s of [-1, 1]) disc(c, s * (r + 0.4), y - 1.4, 3, 4.4, col, 1);
      dab(c, -2.8, y - 6, 3.6, 2, "rgba(240,234,214,0.34)", -0.35);
      break;
    case "CAP": {
      const cloth = app.hatColor ?? app.trimColor;
      if (!back && !f) for (const s of [-1, 1]) dab(c, s * (r - 0.9), y - 1.4, 1.5, 3, col);
      c.beginPath();
      c.moveTo(-r * 1.08, y - 2.8);
      c.quadraticCurveTo(-r * 1.08, y - r * 1.38, 0, y - r * 1.42);
      c.quadraticCurveTo(r * 1.08, y - r * 1.38, r * 1.08, y - 2.8);
      c.closePath();
      finish(c, cloth, 1);
      stitch(c, 0, y - r * 1.36, f * 3, y - 4.6, "rgba(12,13,11,0.35)", 1);
      if (back) {
        dab(c, 0, y - 3.8, 3.8, 2.6, col);
        stitch(c, -4, y - 2.6, 4, y - 2.6, "#c8b98a", 1.3);
      } else disc(c, f * (r + 1.2), y - 3, f ? 8 : r * 1.02, f ? 2 : 2.9, "#454b33", 1, f * 0.1);
      break;
    }
    case "BANDAGE": {
      cap(1.0, 3, 1.04, 1.96);
      const s = f || 1;
      limb(c, -s * (r - 0.6), y - 3.4, -s * (r + 3), y, -s * (r + 2.4), y + 5, 2.4, "#c3baa0");
      c.beginPath();
      c.moveTo(-r * 1.05, y - 2);
      c.quadraticCurveTo(0, y - 5.6, r * 1.05, y - 4.4);
      c.lineTo(r * 0.92, y - 9.2);
      c.quadraticCurveTo(0, y - 10.6, -r * 1.0, y - 7);
      c.closePath();
      finish(c, "#d0c8b0", 1);
      stitch(c, -r * 0.94, y - 4.6, r * 0.92, y - 6.8, "rgba(70,60,44,0.4)", 0.9);
      if (!back) dab(c, 4.4 - f * 2, y - 7, 2.7, 1.8, "#7a2c24", -0.1);
      break;
    }
    default:
      cap(1.09, 2.4, 0.95, 2.05);
      if (!back) {
        c.beginPath();
        c.moveTo(-r * 1.02, y - 3);
        c.quadraticCurveTo(-r * 0.2, y - 5, r * 0.9, y - 7.6);
        c.lineTo(r * 0.7, y - r);
        c.lineTo(-r * 0.8, y - r * 0.9);
        c.closePath();
        finish(c, col, 0);
      }
  }
}

function paintBody(c: Ctx, a: Actor, app: InmateAppearance, facing: PlayerFacing, rig: Rig, sw: number): void {
  const f = facing === "LEFT" ? -1 : facing === "RIGHT" ? 1 : 0;
  const side = f !== 0;
  const hip = -25 + rig.crouch * 13;
  const air = a.act === "FALL" || (a.act === "EXIT" && a.k > 0) || a.pit !== null;

  /* legs */
  const swing = a.walking ? Math.sin(a.walk) : 0;
  const spread = (side ? 3.4 : sw * 0.44) + P.wide;
  for (const s of [-1, 1]) {
    let fx = s * spread;
    let fy = 0;
    if (a.walking) {
      if (side) fx = s * swing * 9.5;
      fy = -Math.max(0, s * (side ? Math.cos(a.walk) : swing)) * (side ? 4 : 5);
    } else if (air) {
      const kick = a.pit ? 3 + P.wide * 0.7 : P.kick;
      fx = s * P.legs + Math.cos(P.stamp + s * 1.4) * kick;
      fy = -3 - P.tuck * 13 + Math.sin(P.stamp * 1.2 + s) * kick * 0.85;
    }
    solve(s * (side ? 2 : sw * 0.36), hip + 1, fx, fy - 3, 11.2, 1.2, side ? f : s, 0);
    limb(c, s * (side ? 2 : sw * 0.36), hip + 1, J.ex, J.ey, J.hx, J.hy, 7, app.pantsColor);
    c.beginPath();
    c.roundRect(J.hx - 4 + (side ? f * 1.6 : 0), J.hy - 1.4, 8, 5, 1.8);
    finish(c, "#1b1916", 1);
  }

  /* where the shoulders are once the spine has leaned */
  const top = hip - 26.5 + rig.hunch * 0.42;
  const sin = Math.sin(rig.lean);
  const cos = Math.cos(rig.lean);
  const sx = (x: number, y: number) => x * cos - (y - hip) * sin;
  const sy = (x: number, y: number) => x * sin + (y - hip) * cos + hip;
  const yS = top + 5;
  const s0 = side ? (f < 0 ? -1 : 4.4) : -sw + 2.4;
  const s1 = side ? (f < 0 ? -4.4 : 1) : sw - 2.4;
  const food = { dish: a.dish, bites: P.bites, side: side ? f : 1 };
  const armOf = (i: number) => {
    const x = i ? s1 : s0;
    const tx = i ? rig.x1 : rig.x0;
    const ty = i ? rig.y1 : rig.y0;
    // Elbows fall outward (or behind the back) and down
    arm(c, app, sx(x, yS), sy(x, yS), tx, ty, side ? -f : i ? 1 : -1, i ? P.h1 : P.h0, P.food === i ? food : null);
    if (P.stone === i) pebble(c, J.hx, J.hy - 3.4, 4.8);
  };
  const near = f < 0 ? 0 : 1;

  if (side) armOf(1 - near);
  else if (facing === "UP") {
    armOf(0);
    armOf(1);
  }

  c.save();
  c.translate(0, hip);
  c.rotate(rig.lean);
  c.translate(0, -hip);
  const headY = top - 10.6 + rig.hunch * 0.5 + P.headY;
  const headX = f * (3 + rig.hunch * 0.35) + P.headX;
  const r = app.build === "SLIM" ? 9.6 : 10.2;
  c.save();
  c.translate(headX, 0);
  hair(c, app, facing, headY, r, false);
  c.restore();
  limb(c, headX * 0.4, top + 2, headX * 0.6, top - 2, headX * 0.8, headY + 5, 6.5, app.skinShadow);
  torso(c, app, facing, sw, top, hip, a.girth);
  if (pass === "PAINT" && !dark) clothes(c, app, facing, side ? sw * 0.8 : sw, top, hip, a);
  c.translate(headX, 0);
  // Ears, skull, jaw
  if (!side && !COVERS_EARS.has(app.hairStyle)) {
    disc(c, -r + 0.2, headY + 1, 2.2, 2.8, app.skinColor, 1);
    disc(c, r - 0.2, headY + 1, 2.2, 2.8, app.skinColor, 1);
  }
  c.beginPath();
  c.ellipse(0, headY, r, r * 1.02, 0, 0, TAU);
  c.ellipse(f * 1.6, headY + 3.4, r * 0.8, r * 0.8, 0, 0, TAU);
  finish(c, app.skinColor, 1.2);
  if (pass === "PAINT" && !dark) {
    c.beginPath();
    c.ellipse(f * 1.6, headY + 3.4, r * 0.78, r * 0.78, 0, 0, TAU);
    c.ellipse(0, headY, r * 0.98, r, 0, 0, TAU);
    c.fillStyle = app.skinColor;
    c.fill();
    const s = a.light >= 0 ? -1 : 1;
    c.beginPath();
    c.arc(0, headY, r * 0.97, s > 0 ? -1.2 : Math.PI - 1.4, s > 0 ? 1.4 : Math.PI + 1.2);
    c.quadraticCurveTo(s * r * 0.4, headY, s > 0 ? r * 0.36 : -r * 0.16, headY + (s > 0 ? -r * 0.9 : r * 0.96));
    c.fillStyle = app.skinShadow;
    c.globalAlpha *= 0.42;
    c.fill();
    c.globalAlpha /= 0.42;
    if (facing !== "UP") face(c, app, f * 3.4, headY, r);
  } else if (dark && P.grin) face(c, app, f * 3.4, headY, r);
  hair(c, app, facing, headY, r, true);
  c.restore();

  if (side) armOf(near);
  else if (facing === "DOWN") {
    armOf(0);
    armOf(1);
  } else if (P.food >= 0) armOf(P.food);
  if (a.stone && P.stone < 0) pebble(c, side ? -f * 1.5 : sw * 0.66, hip + 1.5, 4);
}

/* ------------------------------------------------------------------ */
/*                               ACTORS                               */
/* ------------------------------------------------------------------ */

export interface ActorPaint {
  /** Ground ring under the feet (yourself, whoever is selected). */
  ring?: string | null;
  /** Colour of the edge that keeps dark hats off dark walls. */
  rim?: string;
  time: number;
  /** No contact shadow in mid-air. */
  airborne?: boolean;
}

export function drawActor(ctx: Ctx, proj: RoomProjection, a: Actor, how: ActorPaint): void {
  const app = a.shadow ? NOBODY : a.look;
  const base = worldToScreen(a.x, a.y, proj, a.z);
  const s = base.scale * app.heightScale;
  const facing = facingFor(a);
  // Everybody keeps their own time
  const t = how.time / 1000 + (a.id.charCodeAt(a.id.length - 1) % 13) * 0.71 + a.id.length;
  const sw = HALF[app.build] * (0.72 + 0.28 * a.girth) + Math.max(0, a.girth - 1) * 6;

  let ax = 0;
  let ay = -40;
  if (a.aim) {
    const p = worldToScreen(a.aim.x, a.aim.y, proj, a.aim.z);
    ax = (p.x - base.x) / s;
    ay = (p.y - base.y) / s;
  }
  let bx = ax;
  let by = ay;
  if (a.aim2) {
    const p = worldToScreen(a.aim2.x, a.aim2.y, proj, a.aim2.z);
    bx = (p.x - base.x) / s;
    by = (p.y - base.y) / s;
  }
  poseFor(a, facing, sw, t, ax, ay, bx, by);
  if (a.loud) P.mouth = Math.max(P.mouth, 0.25 + 0.55 * Math.abs(Math.sin(t * 9.3) * Math.sin(t * 4.1)));
  const rig = a.rig ?? newRig();
  if (rig.at < 0) {
    Object.assign(rig, { x0: P.x0, y0: P.y0, x1: P.x1, y1: P.y1, lean: P.lean, crouch: P.crouch, hunch: P.hunch, at: how.time });
  } else {
    const dt = Math.min(0.1, Math.max(0, (how.time - rig.at) / 1000));
    const k = 1 - Math.exp(-P.snap * dt);
    const b = 1 - Math.exp(-Math.min(24, P.snap) * 0.8 * dt);
    rig.x0 += (P.x0 - rig.x0) * k;
    rig.y0 += (P.y0 - rig.y0) * k;
    rig.x1 += (P.x1 - rig.x1) * k;
    rig.y1 += (P.y1 - rig.y1) * k;
    rig.lean += (P.lean - rig.lean) * b;
    rig.crouch += (P.crouch - rig.crouch) * b;
    rig.hunch += (P.hunch - rig.hunch) * b;
    rig.at = how.time;
  }

  ctx.save();
  if (a.alpha < 1) ctx.globalAlpha *= a.alpha;
  ctx.translate(base.x, base.y);
  if (!how.airborne) {
    ctx.fillStyle = "rgba(4,6,4,0.5)";
    ctx.beginPath();
    ctx.ellipse(-a.light * 5 * s, 1.5 * s, sw * (1.2 + a.down * 1.1) * s, 7.4 * s, 0, 0, TAU);
    ctx.fill();
    if (how.ring) {
      ctx.strokeStyle = how.ring;
      ctx.lineWidth = Math.max(1.6, 1.7 * s);
      ctx.beginPath();
      ctx.ellipse(0, 1.5 * s, 21 * s, 9.6 * s, 0, 0, TAU);
      ctx.stroke();
    }
  }
  ctx.scale(s, s);
  if (a.spin || a.shrink !== 1) {
    ctx.translate(0, -34);
    ctx.rotate(a.spin);
    ctx.scale(a.shrink, a.shrink);
    ctx.translate(0, 34);
  }
  if (a.tilt) ctx.rotate(a.tilt);
  if (a.down > 0) {
    // Flat out: tipped over sideways and pressed against the floor
    const side = a.tagColor && a.x < 0 ? -1 : 1;
    ctx.translate(-side * 26 * a.down, -7 * a.down);
    ctx.rotate(side * 1.36 * a.down);
  }
  if (a.walking) ctx.translate(0, -Math.abs(Math.sin(a.walk)) * 2.4);

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  dark = a.shadow;
  // Never thinner than a hair on a small screen
  rimWidth = Math.max(1.15, 0.9 / Math.max(0.2, s)) * (a.shadow ? 1.25 : 1);
  pass = "RIM";
  ctx.strokeStyle = how.rim ?? "rgba(206,210,190,0.36)";
  if (a.shadow) ctx.translate(0, -0.7);
  paintBody(ctx, a, app, facing, rig, sw);
  if (a.shadow) ctx.translate(0, 1.3);
  pass = "PAINT";
  paintBody(ctx, a, app, facing, rig, sw);
  ctx.restore();
}

/** Height of the top of the head above the floor, in world units. */
export function headHeight(a: Actor): number {
  return (a.down > 0.5 ? 34 : 80 - a.stoop * 9) * a.look.heightScale;
}
