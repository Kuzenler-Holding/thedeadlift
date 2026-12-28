import { INMATE_ARCHETYPES } from "@/components/game/inmateAppearance";
import { jobTargets } from "@/game/jobs";
import { RULES, ROOM, atEdge, clampWalk, inHole } from "@/game/rules";
import type { Action, PitEvent, PitSession, PitView, Plate, PlayerView } from "@/game/types";
import { layPath } from "@/game/walk";
import { typingIn } from "@/lib/typingIn";
import { formatChatLine, getLocale } from "@/i18n";
import { pitAudio } from "@/lib/audio";
import { extrapolationSec, isLiveMoving } from "@/lib/livePositions";
import { getServerNow, observeServerNow } from "@/lib/serverClock";
import type { LiveRemotePosition } from "@/types/game";
import { drawActor, headHeight, newActor, shadowLook, type Actor } from "./body";
import {
  cellBaseScale, cellProjection, clamp01, ease, facingToward, freeRect, glide, lerp, newCamera, ramp, reducedMotion, screenToWorld,
  stepCamera, stepInsets, stepShake, worldToScreen, type Insets, type RoomProjection,
} from "./cellPhysics";
import { belowProjection, drawCell, drawDive, drawFaller, drawRide, drawSlab, ridingProjection, slabProjection, type BelowFrame, type CellFrame, type Stain } from "./cellScene";
import { alongPath, chase, clampRide, newBody, poseInCell, socialise, starve, trackHold, unstack, type Body, type CellMood } from "./crowd";
import { drawDish } from "./food";
import { gripAt, newHold } from "./hang";
import { drawCone, type Focus } from "./lift";
import { newLiftShow } from "./liftScene";
import { drawBlackout, drawBubbles, drawEdgeVignette, drawGas, drawJobMark, drawTags, type Box, type Bubble, type Tag } from "./overlay";
import { newParticles } from "./particles";
import { BELOW_SCALE, RIM_RX, RIM_RY, SLAB_DROP, drawRoom, markRim, roomFor, type RoomSpec } from "./room";
import { drawCables } from "./rigging";
import { SLAB_TOP, hexRing } from "./tableArt";
import { flick, newTin, stepTin, type Foot, type Tin, type TinNoise } from "./tin";
import { newTable, type Hungry } from "./table";

/** What the player could do this instant. */
export interface PitContext {
  eat: boolean;
  ride: boolean;
  riding: boolean;
  peeking: boolean;
  /** FORGER next to the slab with an empty plate on it. */
  forge: boolean;
  shoveTarget: string | null;
  /** Somebody hangs over the edge, close enough to grab. */
  pullTarget: string | null;
  /** GREASER at an open edge. */
  grease: boolean;
  /** CLIMBER with the way up free. */
  climb: boolean;
  /** SMUGGLER with the stone still in hand: whoever is close enough. */
  plantTarget: string | null;
  /** WEIGHER on the lift: whoever is close enough to weigh. */
  weighTarget: string | null;
  /** The dead: the level on screen right now. */
  watching: number | null;
}

export interface StageProps {
  view: PitView | null;
  act: (action: Action) => void;
  move: PitSession["move"];
  livePositionsRef: { readonly current: Map<string, LiveRemotePosition> | null };
  inputEnabled: boolean;
  onContext?: (context: PitContext) => void;
  onSelectPlayer?: (id: string) => void;
  selectedId?: string | null;
  insets?: Insets;
  speaking?: readonly string[];
  /** The tin on the floor was kicked, hit a wall or went down the hole. Without somebody to hear it there is no tin. */
  onTin?: (noise: TinNoise) => void;
}

export const IDLE_CONTEXT: PitContext = {
  eat: false, ride: false, riding: false, peeking: false, forge: false, grease: false, climb: false, shoveTarget: null, pullTarget: null, plantTarget: null,
  weighTarget: null, watching: null,
};

const BONE = "#e4e0d3";
const SIGNAL = "#b8c94a";
const AMBER = "#d4a72c";
const BLOOD = "#c62828";
const PARTNER = "#ef6a5f";
const RUST_LINE = "#2c3028";
const BUBBLE_MS = 5000;
/** How long the slab stays in sight after it lets go of a level. */
const EXIT_MS = 3300;
const DIVE_MS = 620;
/** Out of sight through the hole in the ceiling. */
const RISE_MS = 700;
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** Where people wake up: two on the beds, the third at the foot of one. */
const BERTHS = [{ x: -226, y: -157 }, { x: 196, y: -157 }, { x: -152, y: -157 }];

const TITLE_PLATES: Plate[] = Array.from({ length: 10 }, (_, i) => ({ id: i, dish: i, state: i === 3 || i === 7 ? "GONE" : "FULL" }));
/** Behind the title: the top cell, so two of them. */
const TITLE_CAST = [
  { id: "title:a", look: 2, x: 26, y: 146 },
  { id: "title:b", look: 3, x: 176, y: -8 },
];
/** Upright the menu covers the front of the cell. */
const TITLE_CAST_TALL = [{ ...TITLE_CAST[0], x: -158, y: -30 }, { ...TITLE_CAST[1], x: 158, y: -44 }];
/** Who takes which plate, and when (ms into the round). One of them does not stop at one. */
const TITLE_BITES = [
  { id: "title:a", from: 4800, plate: 6 },
  { id: "title:b", from: 5700, plate: 2 },
  { id: "title:a", from: 8300, plate: 9 },
];
const FEAST_PLATES: Plate[] = Array.from({ length: 12 }, (_, i) => ({ id: i, dish: i * 3 + 1, state: i % 5 === 4 ? "GONE" : "FULL" }));

function lookOf(p: { look: number }) {
  const n = INMATE_ARCHETYPES.length;
  return INMATE_ARCHETYPES[((p.look % n) + n) % n];
}

function onLift(view: PitView | null): boolean {
  return view?.phase === "LIFT" || view?.phase === "RECKONING" || view?.phase === "ENDED";
}

/** The dead drift along with the slab. */
function shownFloor(view: PitView, watched: number | null): number {
  if (view.phase === "LOBBY") return ROOM.LOBBY_FLOOR;
  if (onLift(view)) return ROOM.LIFT_FLOOR;
  if (view.me.alive) return view.me.floor;
  if (watched && watched <= view.floors) return watched;
  return Math.max(1, Math.min(view.floors, view.slab.floor ?? view.me.floor));
}

/** Is the point inside the (convex) ring? */
function within(ring: { x: number; y: number }[], p: { x: number; y: number }): boolean {
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
  });
}

type Place = { x: number; y: number };

/** Input, simulation and drawing for one canvas. React only hands it fresh props. */
export function createPitScreen(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, getProps: () => StageProps) {
  let width = 1280;
  let height = 720;
  let dpr = 1;
  let raf = 0;
  let last = performance.now();
  /** The picture's own time in ms. It stops for a blink when a shove lands. */
  let clock = 1000;
  let frozenUntil = 0;

  const cam = newCamera();
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 };
  const walkers = new Map<string, Body>();
  const table = newTable();
  const feastTable = newTable();
  const particles = newParticles();
  const show = newLiftShow();
  const self = {
    body: newBody("self", 0, 0, -1),
    vx: 0,
    vy: 0,
    /** Visual offset that decays, so shoves and mounting slide instead of teleporting. */
    ox: 0,
    oy: 0,
    scene: "",
    route: [] as { x: number; y: number }[],
    /** Place on the table to eat from once the walk is over. A place, because ids trade places when others help themselves. */
    goal: null as Place | null,
    stuckFor: 0,
    stepAt: 0,
  };
  /** One press of USE is one mouthful, however long it is held. */
  const press = { down: false, spent: true, fresh: false };
  let bite: { at: Place; until: number; sentAt: number; ate: number } | null = null;

  let seenView: PitView | null = null;
  let roomKey = "";
  let tin: Tin | null = null;
  let tinKey = "";
  let lastEvent = -1;
  let wasAlive = true;
  let peekAmount = 0;
  let peekSent = false;
  let lastContext = "";
  let context = IDLE_CONTEXT;
  /** The level a dead player chose to watch; null follows the slab. */
  let watched: number | null = null;
  let proj: RoomProjection = cellProjection(width, height, cam);
  let actors: Actor[] = [];
  let fallers: { actor: Actor; at: number }[] = [];
  let risers: { actor: Actor; at: number }[] = [];
  let stains: Stain[] = [];
  let stainDay = 0;
  let dive = -1e9;
  let blackFrom = -1e9;
  let startledUntil = 0;
  let crumbleAt = 0;
  let slabKey = "";
  let slabHereNow = false;
  let exitAt = -1e9;
  let farAmount = 0;
  /** Your own death is worth watching to the end before the dark takes over. */
  let lastLook = { floor: 0, until: -1e9 };
  /** Where somebody holds on, and how much the light cares. */
  const drama = { x: 0, y: 0, amount: 0 };
  /** Day on which you found the stone, and when. */
  let stoneDay = -1;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(300, rect.width);
    height = Math.max(240, rect.height);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  const showing = (view: PitView): number => (clock < lastLook.until && !onLift(view) ? lastLook.floor : shownFloor(view, watched));

  const canControl = (view: PitView | null, now: number): view is PitView =>
    !!view && getProps().inputEnabled && view.me.alive && now >= view.me.stunUntil &&
    (view.phase === "LOBBY" || view.phase === "FEED" || view.phase === "LIFT");

  const me = self.body;
  const slideTo = (x: number, y: number) => {
    self.ox += me.x - x;
    self.oy += me.y - y;
    me.x = x;
    me.y = y;
    stopWalking();
  };
  const stopWalking = () => {
    self.route = [];
    self.goal = null;
    self.stuckFor = 0;
  };
  const sendPosition = () => getProps().move(me.x, me.y, me.facing, self.vx, self.vy);
  const sendStandstill = () => {
    self.vx = self.vy = 0;
    sendPosition();
  };

  const bodyOf = (view: PitView, id: string | undefined): Body | undefined => (id === view.me.id ? me : id ? walkers.get(id) : undefined);
  const bodyFor = (a: Actor) => (a.isSelf ? me : walkers.get(a.id));
  const spotOf = (view: PitView, id: string | undefined): { x: number; y: number } | null => {
    const b = bodyOf(view, id);
    if (b) return { x: b.x, y: b.y };
    const p = view.players.find((q) => q.id === id);
    return p ? { x: p.x, y: p.y } : null;
  };

  /* ---------------- what the server says ---------------- */

  const onShove = (view: PitView, e: PitEvent) => {
    const to = spotOf(view, e.targetId);
    const from = spotOf(view, e.actorId);
    const mine = e.targetId === view.me.id;
    cam.shake = Math.max(cam.shake, mine ? 0.75 : 0.4);
    if (!reducedMotion()) frozenUntil = last + 70;
    if (!to) return;
    particles.puff(clock, to.x, to.y, 9, 80);
    if (!from) return;
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    cam.kickX = ((to.x - from.x) / d) * 17;
    cam.kickY = ((to.y - from.y) / d) * 13;
    const shover = bodyOf(view, e.actorId);
    if (shover) {
      shover.tiredUntil = getServerNow() + RULES.SHOVE_COOLDOWN_MS;
      if (shover.play?.act !== "SHOVE" || clock - shover.play.at > 900) {
        shover.play = { act: "SHOVE", at: clock, ms: 440, aim: { x: to.x, y: to.y, z: 46 } };
      }
    }
    // Whoever stands close jumps back
    for (const a of actors) {
      const b = bodyFor(a);
      if (!b || a.id === e.actorId || a.id === e.targetId || Math.hypot(a.x - to.x, a.y - to.y) > 210) continue;
      b.play = { act: "FLINCH", at: clock + 60, ms: 760, aim: { x: to.x, y: to.y, z: 40 } };
    }
  };

  const onFall = (view: PitView, e: PitEvent, floor: number) => {
    const p = view.players.find((q) => q.id === e.targetId);
    if (!p) return;
    const isMe = p.id === view.me.id;
    const b = bodyOf(view, p.id);
    const nowOn = isMe ? view.me.floor : p.floor;
    const was = b && b.floor === floor;
    cam.shake = Math.max(cam.shake, 0.9);
    if (nowOn === floor && was && p.alive && !(isMe && dive === clock)) {
      // Day one: nothing left to hold, and still they come back up
      b.hold ??= newHold(b, b, clock - 1000);
      b.hold.lostAt = clock;
      b.hold.outAt = -1;
      particles.say(clock, b.hold.grip.x, b.hold.grip.y, `-${RULES.LIFE_FALL}`, BLOOD);
    } else if (nowOn === floor && view.me.alive !== undefined && p.alive) {
      // Dropped in from the level above
      if (!isMe) {
        const n = newBody(p.id, p.x, p.y, floor);
        n.landAt = clock;
        walkers.set(p.id, n);
      }
      window.setTimeout(() => particles.puff(clock, p.x, p.y, 24, 120), 420);
      particles.say(clock, p.x, p.y, `-${RULES.LIFE_FALL}`, BLOOD);
    } else {
      const a = actors.find((q) => q.id === p.id);
      if (a) fallers.push({ actor: { ...a, down: 0, z: a.pit ? a.z : 0, tilt: 0 }, at: clock });
      particles.puff(clock, (b?.x ?? 0) * 0.7, (b?.y ?? 0) * 0.7, 16, 90);
    }
  };

  /** Up through the ceiling here, and over the edge up there. */
  const onClimb = (view: PitView, e: PitEvent, floor: number) => {
    const p = view.players.find((q) => q.id === e.actorId);
    if (!p) return;
    const isMe = p.id === view.me.id;
    if ((isMe ? view.me.floor : p.floor) !== floor) {
      const a = actors.find((q) => q.id === p.id);
      if (a) risers.push({ actor: { ...a, act: "CLIMB", k: 0.3, facing: "UP" }, at: clock });
      return;
    }
    const b = isMe ? me : newBody(p.id, p.x, p.y, floor);
    if (!isMe) walkers.set(p.id, b);
    b.hold = newHold(p, p, clock);
    b.hold.outAt = clock;
    particles.puff(clock, b.hold.grip.x, b.hold.grip.y, 10, 60);
  };

  /** Pushed over, and one hand finds the concrete. */
  const onHang = (view: PitView, e: PitEvent) => {
    const b = bodyOf(view, e.targetId);
    const p = view.players.find((q) => q.id === e.targetId);
    if (!b || !p) return;
    const from = b === me ? { x: me.x + self.ox, y: me.y + self.oy } : { x: b.x, y: b.y };
    b.hold = newHold(from, p, clock);
    b.play = null;
    const g = b.hold.grip;
    cam.shake = Math.max(cam.shake, 0.6);
    window.setTimeout(() => {
      cam.kickY = 14;
      particles.puff(clock, g.x, g.y, 10, 60);
      particles.grit(clock, g.x, g.y, 9);
    }, 300);
  };

  const onPull = (view: PitView, e: PitEvent) => {
    const b = bodyOf(view, e.targetId);
    const p = view.players.find((q) => q.id === e.targetId);
    if (b && p && !b.hold && e.actorId) {
      // The CATCHER had an arm out before they were gone
      b.hold = newHold(b, p, clock);
      b.hold.outAt = clock;
      b.play = null;
    }
    const g = b?.hold?.grip;
    if (!b?.hold || !g) return;
    b.hold.helped = !!e.actorId;
    particles.puff(clock, g.x + g.nx * 16, g.y + g.ny * 16, 10, 60);
    const by = bodyOf(view, e.actorId);
    if (by && (by.play?.act !== "HAUL" || clock - by.play.at > 900)) reachDown(by, b);
  };

  /** Both arms over the edge, down to where the fingers are. */
  const reachDown = (by: Body, to: Body) => {
    const g = to.hold?.grip;
    if (!g) return;
    by.play = {
      act: "HAUL", at: clock, ms: 900, grip: g,
      aim: { x: g.x - g.dx * 13, y: g.y - g.dy * 13, z: 4 }, aim2: { x: g.x + g.dx * 13, y: g.y + g.dy * 13, z: 4 },
    };
  };

  /** What hands do one level down. Nameless events are given back to the arms they must belong to. */
  const onEventBelow = (view: PitView, e: PitEvent) => {
    if (e.kind !== "SHOVE" && e.kind !== "PULL") return;
    let done: Body | undefined = walkers.get(e.targetId ?? "");
    let by: Body | undefined = walkers.get(e.actorId ?? "");
    if (!e.targetId) {
      const all = view.shadows.map((s) => ({ s, b: walkers.get(s.key) })).filter((q) => q.b);
      done = all.find(({ s, b }) => (e.kind === "PULL" ? b!.hold && b!.hold.outAt < 0 && s.doing !== "HANG" : s.stunUntil > b!.stunUntil + 50))?.b;
      if (!done) return;
      // Whoever climbs out when their time is up did it alone
      if (e.kind === "SHOVE" || done.stunUntil - e.at > 200) {
        let best = 150;
        for (const { b } of all) {
          const d = b === done ? 1e9 : Math.hypot(b!.x - done.x, b!.y - done.y);
          if (d < best) {
            best = d;
            by = b;
          }
        }
      }
    }
    if (!done || !by) return;
    if (e.kind === "SHOVE") by.play = { act: "SHOVE", at: clock, ms: 440, aim: { x: done.x, y: done.y, z: 46 } };
    else {
      if (done.hold) done.hold.helped = true;
      reachDown(by, done);
    }
  };

  const onEvent = (view: PitView, e: PitEvent) => {
    if (e.kind === "SCREAM" && view.phase === "FEED") {
      cam.shake = Math.max(cam.shake, 0.55);
      cam.kickY = 12;
      startledUntil = clock + 1900;
      particles.crumble(clock, 34, RIM_RX, RIM_RY);
      return;
    }
    if (e.kind === "MERCY" && e.actorId && e.targetId) show.mercy(e.actorId, e.targetId, clock);
    if (e.kind === "BOARD") {
      cam.shake = Math.max(cam.shake, 0.35);
      cam.kickY = 12;
      particles.crumble(clock, 24, 240, 150, 420);
    }
    const floor = showing(view);
    if (e.floor !== floor) {
      if (view.me.alive && e.floor === floor + 1) onEventBelow(view, e);
      return;
    }
    const at = spotOf(view, e.actorId);
    if (e.kind === "SHOVE") onShove(view, e);
    else if (e.kind === "FALL") onFall(view, e, floor);
    else if (e.kind === "CLIMB") onClimb(view, e, floor);
    else if (e.kind === "HANG") onHang(view, e);
    else if (e.kind === "PULL") onPull(view, e);
    else if (e.kind === "ATE" && at) particles.say(clock, at.x, at.y, `+${RULES.LIFE_PER_PLATE}`, SIGNAL);
    else if (e.kind === "VOMIT") {
      const b = bodyOf(view, e.actorId);
      if (!b || !at) return;
      const side = at.x > 0 ? -1 : 1;
      b.play = { act: "VOMIT", at: clock, ms: 1700, aim: { x: at.x + side * 40, y: at.y + 6, z: 0 } };
      stains.push({ floor, x: at.x + side * 25, y: at.y + 7, seed: e.id });
    } else if (e.kind === "SLAB_ARRIVE") {
      cam.shake = Math.max(cam.shake, 0.6);
      cam.kickY = 16;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        particles.puff(clock, Math.cos(a) * ROOM.HOLE_RX, Math.sin(a) * ROOM.HOLE_RY, 2, 70);
      }
    } else if (e.kind === "SLAB_LEAVE") {
      cam.shake = Math.max(cam.shake, 0.28);
      particles.crumble(clock, 10, RIM_RX, RIM_RY);
    }
  };

  /** Everybody whose jaws are moving where the slab stands. */
  const hungry = (view: PitView): Hungry[] => {
    const out: Hungry[] = [];
    const floor = view.slab.where === "HERE" ? view.slab.floor : view.me.floor + 1;
    for (const p of view.players) {
      const isSelf = p.id === view.me.id;
      if ((isSelf ? view.me.doing : p.doing) !== "EAT" || (isSelf ? view.me.floor : p.floor) !== floor) continue;
      const b = bodyOf(view, p.id) ?? p;
      out.push({ id: p.id, x: b.x, y: b.y, isSelf });
    }
    for (const s of view.shadows) if (s.doing === "EAT") {
      const b = walkers.get(s.key) ?? s;
      out.push({ id: s.key, x: b.x, y: b.y, isSelf: false });
    }
    return out;
  };

  const absorb = (view: PitView) => {
    observeServerNow(view.serverNow);
    if (view.roomId !== roomKey) {
      roomKey = view.roomId;
      lastEvent = view.events.reduce((m, e) => Math.max(m, e.id), -1);
      walkers.clear();
      particles.clear();
      table.clear();
      stains = [];
      self.scene = "";
      wasAlive = view.me.alive;
    }
    if (view.day !== stainDay) {
      stainDay = view.day;
      stains = [];
      fallers = [];
      risers = [];
      slabHereNow = false;
      exitAt = -1e9;
      table.clear();
    }
    if (view.slab.plates) table.sync(view.day, view.slab.plates, hungry(view));
    else if (view.slab.where === "COMING" && view.platesToday && !table.served.length) table.blank(view.platesToday);

    const mine = view.players.find((p) => p.id === view.me.id);
    const stood = me.floor;
    const scene = onLift(view) ? `LIFT:${view.day}` : view.phase === "LOBBY" ? "LOBBY" : `${view.day}:${view.me.floor}`;
    const moved = scene !== self.scene;
    if (mine && moved) {
      const sameDay = self.scene.startsWith(`${view.day}:`) && !onLift(view);
      const up = view.events.some((e) => e.id > lastEvent && e.kind === "CLIMB" && e.actorId === view.me.id);
      if (sameDay && view.me.alive && !up) {
        dive = clock;
        me.landAt = view.me.stunUntil > getServerNow() ? clock + 60 : -1e9;
      }
      self.scene = scene;
      me.x = mine.x;
      me.y = mine.y;
      me.floor = shownFloor(view, null);
      me.px = me.py = me.sx = me.sy = 0;
      self.ox = self.oy = 0;
      stopWalking();
      bite = null;
      me.facing = facingToward(mine.x, mine.y, 0, 0);
      me.stillSince = clock;
      peekSent = false;
      if (!sameDay) cam.x = cam.y = 0;
      sendStandstill();
    }
    if (wasAlive && !view.me.alive && !onLift(view)) {
      const fell = view.events.some((e) => e.id > lastEvent && e.kind === "FALL" && e.targetId === view.me.id && e.floor === stood);
      if (fell) lastLook = { floor: stood, until: clock + 1500 };
      blackFrom = clock + (fell ? 1050 : 0);
    }
    wasAlive = view.me.alive;

    let knocked = false;
    for (const e of view.events) {
      if (e.id <= lastEvent) continue;
      if ((e.kind === "SHOVE" || e.kind === "FALL") && e.targetId === view.me.id) knocked = true;
      onEvent(view, e);
      if (e.kind === "PULL" && e.targetId === view.me.id && mine && !moved) {
        // The climb itself is drawn from the edge, so the feet may already be where they end up
        me.x = mine.x;
        me.y = mine.y;
        self.ox = self.oy = 0;
        stopWalking();
        sendStandstill();
      }
    }
    lastEvent = view.events.reduce((m, e) => Math.max(m, e.id), lastEvent);
    if (mine && knocked && !moved) {
      slideTo(mine.x, mine.y);
      sendStandstill();
    }
    seenView = view;
  };

  /* ---------------- intents ---------------- */

  const servedAt = (at: Place) => table.served.find((s) => Math.abs(s.x - at.x) + Math.abs(s.y - at.y) < 2);

  const eatPlate = (view: PitView, at: Place) => {
    stopWalking();
    bite = { at: { x: at.x, y: at.y }, until: last + 2600, sentAt: -1e9, ate: view.me.ateToday };
  };

  const pull = () => {
    const view = getProps().view;
    const targetId = context.pullTarget;
    const to = view && targetId ? bodyOf(view, targetId) : undefined;
    if (!targetId || !to || !canControl(view, getServerNow())) return;
    stopWalking();
    reachDown(me, to);
    getProps().act({ type: "PULL", targetId });
  };

  const plant = () => {
    const view = getProps().view;
    const targetId = context.plantTarget;
    const at = view && targetId ? spotOf(view, targetId) : null;
    if (!targetId || !at || !canControl(view, getServerNow())) return;
    stopWalking();
    me.play = { act: "PLANT", at: clock, ms: 1000, aim: { x: at.x, y: at.y, z: 22 } };
    getProps().act({ type: "STONE", targetId });
  };

  const hold = (down: boolean) => {
    // A hand over the edge goes before any plate
    if (down && context.pullTarget) return pull();
    press.down = down;
    // Impatience with your mouth full is not a second helping
    if (down) press.spent = !!bite || getProps().view?.me.doing === "EAT";
    // However short: it counts, once
    if (down) press.fresh = !press.spent;
  };

  const ride = () => {
    const view = getProps().view;
    if (!canControl(view, getServerNow()) || view.phase !== "FEED") return;
    stopWalking();
    if (context.riding || context.ride) getProps().act({ type: "RIDE", on: !context.riding });
  };

  const shove = () => {
    const view = getProps().view;
    const targetId = context.shoveTarget;
    if (!canControl(view, getServerNow()) || view.phase !== "FEED" || !targetId) return;
    const at = spotOf(view, targetId);
    if (!at) return;
    stopWalking();
    me.facing = facingToward(me.x, me.y, at.x, at.y);
    me.play = { act: "SHOVE", at: clock, ms: 440, aim: { x: at.x, y: at.y, z: 46 } };
    getProps().act({ type: "SHOVE", targetId, x: me.x, y: me.y, tx: at.x, ty: at.y });
  };

  /** The empty plate the FORGER's hands go to. */
  const nearestEmpty = () => {
    let best: (typeof table.served)[number] | null = null;
    for (const s of table.served)
      if (s.state === "GONE" && (!best || Math.hypot(s.x - me.x, s.y - me.y) < Math.hypot(best.x - me.x, best.y - me.y))) best = s;
    return best;
  };

  const forge = () => {
    if (!context.forge) return;
    stopWalking();
    const best = nearestEmpty();
    me.play = { act: "FORGE", at: clock, ms: 1100, aim: best ? { x: best.x, y: best.y, z: SLAB_TOP + 4 } : null };
    getProps().act({ type: "FORGE" });
  };

  const grease = () => {
    if (!context.grease) return;
    stopWalking();
    const g = gripAt(me.x, me.y);
    me.play = { act: "FORGE", at: clock, ms: 1100, aim: { x: g.x, y: g.y, z: 2 } };
    getProps().act({ type: "GREASE" });
  };

  const climb = () => {
    if (!context.climb) return;
    stopWalking();
    getProps().act({ type: "CLIMB" });
  };

  const weigh = () => {
    const view = getProps().view;
    if (!view || !context.weighTarget) return;
    stopWalking();
    const at = spotOf(view, context.weighTarget);
    if (at) me.play = { act: "WEIGH", at: clock, ms: 1500, aim: { x: at.x, y: at.y, z: 44 } };
    getProps().act({ type: "WEIGH", targetId: context.weighTarget });
  };

  /** Whatever this player's job is. Each of these does nothing while it cannot be done. */
  const job = () => {
    const { view, selectedId, act } = getProps();
    if (!view) return;
    if (view.phase === "FEED") return view.me.job === "SMUGGLER" ? plant() : view.me.job === "GREASER" ? grease() : view.me.job === "CLIMBER" ? climb() : forge();
    if (view.me.job === "WEIGHER") return weigh();
    if (view.me.canUseJob && selectedId && jobTargets(view).includes(selectedId)) act({ type: "CHECK", targetId: selectedId });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (typingIn(e.target) || e.ctrlKey || e.metaKey || e.altKey || !getProps().inputEnabled) return;
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k);
      if (k.startsWith("arrow")) e.preventDefault();
      return;
    }
    const phase = getProps().view?.phase;
    if (k === "g" && !e.repeat) job();
    if (phase !== "FEED") return;
    if (k === " ") e.preventDefault();
    if (e.repeat) return;
    if (k === " ") shove();
    else if (k === "e") hold(true);
    else if (k === "f") ride();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === "e") hold(false);
  };
  const release = () => {
    keys.clear();
    stick.x = stick.y = 0;
    hold(false);
  };

  /** The plate under a finger: the nearest centre wins, and small plates get a generous edge. */
  const plateAt = (view: PitView, sx: number, sy: number) => {
    if (view.slab.where !== "HERE" || view.slab.floor !== showing(view)) return null;
    const p = slabProjection(proj, 0, 0);
    let best: { id: number; full: boolean; plain: boolean; x: number; y: number; d: number } | null = null;
    for (const s of table.served) {
      const q = worldToScreen(s.x, s.y, p, SLAB_TOP);
      const d = Math.hypot(sx - q.x, (sy - q.y) * 1.15) / Math.max(24, table.layout.r * q.scale * 1.2);
      if (d < 1 && (!best || d < best.d)) best = { id: s.id, full: s.state === "FULL", plain: !s.secret, x: s.x, y: s.y, d };
    }
    return best;
  };

  const walkToward = (view: PitView, x: number, y: number, goal: Place | null) => {
    const lift = onLift(view);
    const to = view.me.riding ? clampRide(x, y) : clampWalk(x, y, lift);
    stopWalking();
    self.route = view.me.riding || lift ? [to] : layPath({ x: me.x, y: me.y }, to, 0, false).slice(1).map((p) => ({ x: p.x, y: p.y }));
    self.goal = goal;
  };

  const onPointerDown = (e: PointerEvent) => {
    const { view, onSelectPlayer } = getProps();
    if (!view) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const plate = plateAt(view, sx, sy);
    let hit: { id: string; d: number } | null = null;
    for (const a of actors) {
      if (a.isSelf || a.shadow) continue;
      const p = worldToScreen(a.x, a.y, proj, a.z + 36);
      const d = Math.hypot(sx - p.x, (sy - p.y) * 0.6) / Math.max(24, 27 * p.scale);
      if (d < 1 && (!hit || d < hit.d)) hit = { id: a.id, d };
    }
    const hanging = hit && view.players.find((p) => p.id === hit.id && p.doing === "HANG");
    if (hanging && canControl(view, getServerNow())) {
      // First tap: go there. Close enough: grab them.
      if (context.pullTarget === hanging.id) pull();
      else walkToward(view, hanging.x * 1.2, hanging.y * 1.2, null);
      return;
    }
    if (hit && onSelectPlayer && (!plate || hit.d < plate.d * 0.8)) {
      onSelectPlayer(hit.id);
      return;
    }
    if (!view.me.alive) {
      if (plate && plate.full && plate.plain && view.me.canRot) {
        table.mine.add(plate.id);
        getProps().act({ type: "ROT", plateId: plate.id });
      }
      return;
    }
    if (!canControl(view, getServerNow())) return;
    if (plate && !view.me.riding) {
      const wants = plate.full && !view.me.rode && view.me.doing !== "EAT" ? plate : null;
      if (wants !== null && inHole(me.x, me.y, ROOM.SLAB_REACH) && Math.hypot(plate.x - me.x, plate.y - me.y) < 118) {
        eatPlate(view, wants);
        return;
      }
      // Stand at the rim where that plate is; for one in the middle, come from where you are
      const d = Math.hypot(plate.x / ROOM.HOLE_RX, plate.y / ROOM.HOLE_RY);
      const m = Math.hypot(me.x, me.y) || 1;
      const pull = Math.max(0, 0.55 - d);
      const vx = plate.x / ROOM.HOLE_RX + (me.x / m) * pull;
      const vy = plate.y / ROOM.HOLE_RY + (me.y / m) * pull;
      const n = Math.hypot(vx, vy) || 1;
      walkToward(view, (vx / n) * (ROOM.HOLE_RX + 18), (vy / n) * (ROOM.HOLE_RY + 18), wants);
      return;
    }
    const w = screenToWorld(sx, sy, proj);
    if (tin && !onLift(view) && Math.hypot(tin.x - w.x, tin.y - w.y) < 26 && Math.hypot(tin.x - me.x, tin.y - me.y) < 95) {
      const heard = flick(tin, me, clock);
      if (heard) {
        getProps().onTin?.(heard);
        return;
      }
    }
    walkToward(view, w.x, w.y, null);
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", release);
  canvas.addEventListener("pointerdown", onPointerDown);

  /* ---------------- simulation ---------------- */

  const setContext = (next: PitContext) => {
    context = next;
    const key = JSON.stringify(next);
    if (key === lastContext) return;
    lastContext = key;
    getProps().onContext?.(next);
  };

  /** Desired direction from stick, keys or the tapped spot. */
  const steer = (view: PitView): { mx: number; my: number } => {
    let mx = stick.x;
    let my = stick.y;
    if (keys.has("w") || keys.has("arrowup")) my -= 1;
    if (keys.has("s") || keys.has("arrowdown")) my += 1;
    if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
    if (keys.has("d") || keys.has("arrowright")) mx += 1;
    if (Math.hypot(mx, my) > 0.12) {
      stopWalking();
      return { mx, my };
    }
    while (self.route.length) {
      const to = self.route[0];
      const dx = to.x - me.x;
      const dy = to.y - me.y;
      const d = Math.hypot(dx, dy);
      if (d > (self.route.length > 1 ? 12 : 5)) return { mx: dx / d, my: dy / d };
      self.route.shift();
    }
    if (self.goal !== null) {
      const at = self.goal;
      stopWalking();
      if (view.phase === "FEED" && servedAt(at)?.state === "FULL") eatPlate(view, at);
    }
    return { mx: 0, my: 0 };
  };

  const stepBite = (view: PitView) => {
    const pressed = (press.down || press.fresh) && !press.spent;
    press.fresh = false;
    if (pressed && context.eat && view.me.doing !== "EAT") {
      const plate = table.nearestFull(me.x, me.y);
      press.spent = true;
      if (plate) eatPlate(view, plate);
    }
    if (!bite) return;
    if (view.me.doing === "EAT" || view.me.ateToday > bite.ate || last > bite.until || !context.eat) {
      bite = null;
      return;
    }
    if (last - bite.sentAt < 500) return;
    // Somebody was quicker: take the next one along
    const wanted = servedAt(bite.at);
    const plate = wanted?.state === "FULL" ? wanted : table.nearestFull(me.x, me.y);
    if (!plate) {
      bite = null;
      return;
    }
    bite.at = { x: plate.x, y: plate.y };
    bite.sentAt = last;
    getProps().act({ type: "EAT", plateId: plate.id });
  };

  const stepSelf = (view: PitView, now: number, dt: number) => {
    const free = canControl(view, now);
    const riding = view.me.riding;
    const lift = onLift(view);
    const bound = (x: number, y: number) => (riding ? clampRide(x, y) : clampWalk(x, y, lift));
    const settled = bound(me.x, me.y);
    if (Math.hypot(settled.x - me.x, settled.y - me.y) > 0.5) slideTo(settled.x, settled.y);

    const { mx, my } = steer(view);
    const len = Math.hypot(mx, my);
    const wasWalking = me.walking;
    me.walking = free && len > 0.12;
    if (me.walking) {
      if (me.play?.act === "PEBBLE") me.play = null;
      const speed = ROOM.SPEED * Math.min(1, len);
      const next = bound(me.x + (mx / len) * speed * dt, me.y + (my / len) * speed * dt);
      self.vx = (next.x - me.x) / dt;
      self.vy = (next.y - me.y) / dt;
      if (self.route.length) {
        self.stuckFor = Math.hypot(self.vx, self.vy) < 24 ? self.stuckFor + dt : 0;
        if (self.stuckFor > 0.2) stopWalking();
      }
      me.x = next.x;
      me.y = next.y;
      me.facing = facingToward(0, 0, mx, my);
      me.walk += dt * 9.2;
      me.stillSince = clock;
      if (now - self.stepAt > 330) {
        self.stepAt = now;
        pitAudio.playFootstep();
      }
      sendPosition();
    } else {
      me.walk += dt * 1.6;
      if (wasWalking) {
        // Whoever stops at the hole looks at what is in it
        if (!lift && inHole(me.x, me.y, ROOM.SLAB_REACH)) me.facing = facingToward(me.x, me.y, 0, 0);
        sendStandstill();
      }
    }
    const decay = Math.exp(-9 * dt);
    self.ox *= decay;
    self.oy *= decay;
    me.tiredUntil = view.me.shoveReadyAt - now < RULES.SHOVE_COOLDOWN_MS * 1.2 ? view.me.shoveReadyAt : now + RULES.SHOVE_COOLDOWN_MS * 0.5;

    if (view.phase !== "FEED") {
      press.spent = true;
      bite = null;
      let weighTarget: string | null = null;
      if (view.phase === "LIFT" && view.me.job === "WEIGHER" && view.me.canUseJob) {
        let best = 110;
        // Whoever is picked, or else whoever is nearest
        const { selectedId } = getProps();
        const picked = selectedId && selectedId !== view.me.id && jobTargets(view).includes(selectedId) ? selectedId : null;
        for (const a of actors) {
          if (picked && a.id !== picked) continue;
          const d = a.isSelf ? Infinity : Math.hypot(a.x - me.x, a.y - me.y);
          if (d < best) {
            best = d;
            weighTarget = a.id;
          }
        }
      }
      if (weighTarget || context !== IDLE_CONTEXT) setContext(weighTarget ? { ...IDLE_CONTEXT, weighTarget } : IDLE_CONTEXT);
      return;
    }

    const slabHere = view.slab.where === "HERE" && view.slab.floor === view.me.floor;
    const nearSlab = slabHere && (riding || inHole(me.x, me.y, ROOM.SLAB_REACH));
    const plates = view.slab.plates ?? [];
    let shoveTarget: string | null = null;
    let pullTarget: string | null = null;
    let plantTarget: string | null = null;
    if (free) {
      let toShove: number = now >= view.me.shoveReadyAt ? RULES.SHOVE_REACH : 0;
      let toPull: number = RULES.HAND_REACH - 8;
      let toPlant: number = view.me.canPlant ? RULES.HAND_REACH - 8 : 0;
      for (const p of view.players) {
        if (p.id === view.me.id || !p.alive || p.floor !== view.me.floor) continue;
        const at = spotOf(view, p.id);
        const d = at ? Math.hypot(at.x - me.x, at.y - me.y) : Infinity;
        const hangs = p.doing === "HANG";
        if (d < RULES.SHOVE_REACH && d - (hangs ? 60 : 0) < toShove) {
          toShove = d - (hangs ? 60 : 0);
          shoveTarget = p.id;
        }
        if (hangs && d < toPull) {
          toPull = d;
          pullTarget = p.id;
        }
        if (d < toPlant && p.role !== "GLUTTON") {
          toPlant = d;
          plantTarget = p.id;
        }
      }
    }
    const peeking = free && !riding && !slabHere && view.me.floor < view.floors && atEdge(me.x, me.y);
    setContext({
      eat: free && nearSlab && plates.some((p) => p.state === "FULL") && !riding && !view.me.rode,
      ride: free && nearSlab && !riding && !view.me.rode && view.me.floor < view.floors,
      riding,
      peeking,
      forge: free && nearSlab && !riding && view.me.canForge && plates.some((p) => p.state === "GONE"),
      grease: free && !slabHere && !riding && view.me.canGrease && atEdge(me.x, me.y),
      climb: free && !slabHere && !riding && view.me.canClimb,
      shoveTarget,
      pullTarget,
      plantTarget,
      weighTarget: null,
      watching: null,
    });
    if (peeking !== peekSent) {
      peekSent = peeking;
      getProps().act({ type: "PEEK", on: peeking });
    }
    if (free) stepBite(view);
  };

  /** A shove or a fall starts the moment we first hear how long it lasts. */
  const noteStun = (b: Body, until: number, now: number) => {
    if (until > now && until > b.stunUntil + 50) b.stunFrom = now;
    b.stunUntil = until;
  };

  const stepOther = (view: PitView, p: PlayerView, floor: number, now: number, dt: number): Body => {
    let at = { x: p.x, y: p.y, moving: false };
    const live = p.bot || p.away ? undefined : getProps().livePositionsRef.current?.get(p.id);
    const perf = performance.now();
    let b = walkers.get(p.id);
    if (p.bot || p.away) at = alongPath(p, now);
    else if (live && live.floor === floor) {
      const age = extrapolationSec(live, perf);
      const x = live.x + live.vx * age;
      const y = live.y + live.vy * age;
      // A rider stands inside the hole, where clampWalk would push them out
      at = { ...(p.riding ? { x, y } : clampWalk(x, y, onLift(view))), moving: isLiveMoving(live, perf) };
    }
    if (p.riding) at = { ...clampRide(at.x, at.y), moving: at.moving };
    if (!b || b.floor !== floor) {
      b = newBody(p.id, at.x, at.y, floor);
      b.stillSince = clock;
      walkers.set(p.id, b);
    }
    noteStun(b, p.stunUntil, now);
    const stunned = now < p.stunUntil;
    chase(b, at.x, at.y, at.moving && !stunned, stunned ? 9 : 16, dt, clock);
    if (live && live.floor === floor && b.walking) b.facing = live.facing;
    if (p.doing === "EAT") b.eatFrom ||= now;
    else b.eatFrom = 0;
    return b;
  };

  const chatting = (view: PitView, id: string, now: number): boolean => {
    for (let i = view.chat.length - 1; i >= 0 && now - view.chat[i].at < 2600; i--) if (view.chat[i].fromId === id && view.chat[i].floor >= 0) return true;
    return false;
  };

  const lit = (a: Actor, warm: number) => {
    a.light = Math.max(-1, Math.min(1, -a.x / 150));
    a.warm = warm;
  };

  /** Out of bed, and there is something in the pocket. */
  const findStone = (view: PitView): void => {
    if (view.phase !== "FEED" || stoneDay === view.day) return;
    stoneDay = view.day;
    if (view.me.intel.some((n) => n.kind === "STONE" && n.day === view.day)) me.play = { act: "PEBBLE", at: clock, ms: 3400, aim: null };
  };

  /** Everybody to draw on `floor`, already doing what they do. */
  const gather = (view: PitView, floor: number, now: number, dt: number, warm: number): Actor[] => {
    const lift = onLift(view);
    const everywhere = view.phase === "LOBBY" || lift;
    const speaking = getProps().speaking;
    const slabHere = view.slab.where === "HERE" && view.slab.floor === floor;
    const below = !lift && view.me.alive && floor === view.me.floor + 1;
    const out: Actor[] = [];
    const residents = view.phase === "WAKE" ? view.players.filter((p) => p.alive && p.floor === floor).map((p) => p.id).sort() : [];
    for (const p of view.players) {
      const isSelf = p.id === view.me.id;
      // The one who goes over the edge counts as dead before they are pushed
      const falling = view.phase === "RECKONING" && view.report?.thrownId === p.id;
      if ((!p.alive && !falling) || (!everywhere && (isSelf ? view.me.floor : p.floor) !== floor)) continue;
      const b = isSelf ? me : stepOther(view, p, floor, now, dt);
      if (isSelf) noteStun(me, view.me.stunUntil, now);
      const a = newActor(p.id, p.name, lookOf(p), b.x + (isSelf ? self.ox : 0), b.y + (isSelf ? self.oy : 0));
      a.rig = b.rig;
      a.facing = b.facing;
      a.walking = b.walking;
      a.walk = b.walk;
      a.isSelf = isSelf;
      a.loud = !!speaking?.includes(p.id);
      a.tagColor = isSelf ? SIGNAL : view.me.role === "GLUTTON" && p.role === "GLUTTON" ? PARTNER : BONE;
      // Someone eating while aboard still stands on the slab, not in the hole
      a.riding = !everywhere && (p.riding || (isSelf && view.me.riding));
      const doing = isSelf ? (context.peeking ? "PEEK" : view.me.doing) : p.doing;
      if (isSelf) findStone(view);
      a.stone = !isSelf && (me.play?.act !== "PLANT" || clock - me.play.at > 520) && view.me.intel.some((n) => n.kind === "PLANTED" && n.day === view.day && n.targetId === p.id);
      if (!everywhere) trackHold(b, doing, p, now, clock);
      if (lift) {
        starve(a, p.condition);
        const w = b.play && clock >= b.play.at && clock - b.play.at < b.play.ms ? b.play : null;
        if (w) {
          a.act = w.act;
          a.k = (clock - w.at) / w.ms;
          a.aim = w.aim;
          if (w.aim) a.facing = facingToward(a.x, a.y, w.aim.x, w.aim.y);
          else a.facing = "DOWN";
        } else if (!a.walking && (a.loud || chatting(view, p.id, now))) a.act = "TALK";
      } else if (residents.length) wakeUp(view, a, residents.indexOf(p.id), now);
      else {
        const mood: CellMood = {
          now, clock, dt, table: slabHere || below ? table : null, slabHere, doing: a.walking && doing === "PEEK" ? "IDLE" : doing,
          eatEndsAt: isSelf ? view.me.eatEndsAt : 0,
          talking: a.loud || (!a.walking && chatting(view, p.id, now)),
          mayRest: !slabHere && (view.phase === "LOBBY" || view.phase === "FEED") && doing === "IDLE",
        };
        poseInCell(a, b, mood);
      }
      lit(a, warm);
      out.push(a);
    }
    if (!residents.length) {
      socialise(out, bodyFor, clock);
      const held = out.find((a) => a.pit);
      if (held) {
        // Nobody can look anywhere else
        for (const a of out) if (!a.pit && !a.walking && !(a.isSelf && a.act !== "IDLE") && (a.act === "IDLE" || a.act === "WAIT" || a.act === "LEAN" || a.act === "TALK")) {
          a.facing = facingToward(a.x, a.y, held.x, held.y);
          if (a.act === "LEAN" || a.act === "WAIT") a.act = "IDLE";
        }
      }
      if (clock < startledUntil) for (const a of out) if (!a.isSelf && a.act !== "EAT" && !a.walking) a.facing = facingToward(a.x, a.y, 0, 0);
      unstack(out, bodyFor, dt, lift);
    }
    return out;
  };

  /** Coming round after the gas: sit up, rub your eyes, get off the bed. */
  const wakeUp = (view: PitView, a: Actor, i: number, now: number) => {
    const t = now - view.phaseStartedAt;
    const left = view.phaseEndsAt - now;
    const bed = BERTHS[i % BERTHS.length];
    const home = { x: a.x, y: a.y };
    const go = ramp(-left, -1250 + i * 120, -120);
    a.x = lerp(bed.x, home.x, go);
    a.y = lerp(bed.y, home.y, go);
    a.z = 16 * (1 - ramp(go, 0, 0.12));
    a.walking = go > 0.03 && go < 0.97;
    a.walk = t * 0.0092;
    a.facing = a.walking ? facingToward(bed.x, bed.y, home.x, home.y) : go >= 0.97 ? facingToward(home.x, home.y, 0, 0) : "DOWN";
    a.k = clamp01((t - 700 - i * 650) / 2300);
    a.act = go > 0.03 ? "IDLE" : a.k < 0.62 ? "WAKE" : "SIT";
  };

  /** Nameless bodies in the cell below. */
  const gatherShadows = (view: PitView, now: number, dt: number): Actor[] => {
    const floor = view.me.floor + 1;
    return view.shadows.map((s) => {
      const at = alongPath(s, now);
      let b = walkers.get(s.key);
      if (!b || b.floor !== floor) {
        b = newBody(s.key, at.x, at.y, floor);
        walkers.set(s.key, b);
      }
      noteStun(b, s.stunUntil, now);
      const stunned = now < s.stunUntil;
      chase(b, at.x, at.y, at.moving && !stunned, stunned ? 9 : 16, dt, clock);
      if (s.doing === "EAT") b.eatFrom ||= now;
      else b.eatFrom = 0;
      const a = newActor(s.key, "", shadowLook(), b.x, b.y);
      a.rig = b.rig;
      a.shadow = true;
      a.facing = b.facing;
      a.walking = b.walking;
      a.walk = b.walk;
      a.riding = s.doing === "RIDE";
      trackHold(b, s.doing, s, now, clock);
      poseInCell(a, b, { now, clock, dt, table, slabHere: false, doing: s.doing, eatEndsAt: 0, talking: false, mayRest: s.doing === "IDLE" });
      return a;
    });
  };

  /* ---------------- the slab ---------------- */

  /** Height of the slab over `floor`, or null when it is not in sight there. */
  const slabHeight = (view: PitView, floor: number, now: number): number | null => {
    if (view.phase !== "FEED") return null;
    const { slab } = view;
    const up = view.twist === "INVERTED" ? -1 : 1;
    if (slab.floor === floor && slab.where === "HERE") return 0;
    if (slab.floor === floor && slab.where === "COMING") {
      const left = (slab.nextAt ?? Infinity) - now;
      return left > RULES.SLAB_TRAVEL_MS ? null : up * SLAB_DROP * (1 - ease(clamp01(1 - left / RULES.SLAB_TRAVEL_MS)));
    }
    const out = (clock - exitAt) / EXIT_MS;
    return out >= 0 && out < 1 && !view.me.riding ? -up * SLAB_DROP * out ** 1.6 : null;
  };

  const trackSlab = (view: PitView, floor: number, dt: number) => {
    const key = `${view.day}:${floor}`;
    const here = view.phase === "FEED" && view.slab.where === "HERE" && view.slab.floor === floor;
    if (key !== slabKey) {
      slabKey = key;
      exitAt = -1e9;
    } else if (slabHereNow && !here && view.phase === "FEED") exitAt = clock;
    slabHereNow = here;
    const want = view.slab.where === "COMING" && !view.slab.plates ? 1 : 0;
    table.veil = want ? 1 : Math.max(0, table.veil - dt * 4);
  };

  const farSide = (view: PitView, floor: number): "UP" | "DOWN" | "NONE" => {
    if (view.phase !== "FEED" && view.phase !== "WAKE") return "NONE";
    const { slab } = view;
    if (!view.me.alive) {
      if (slab.floor === null || slab.floor === floor) return "NONE";
      return slab.floor < floor ? "UP" : "DOWN";
    }
    const flip = view.twist === "INVERTED";
    if (slab.where === "ABOVE") return flip ? "DOWN" : "UP";
    if (slab.where === "BELOW") return flip ? "UP" : "DOWN";
    return slab.where === "COMING" ? (flip ? "DOWN" : "UP") : "NONE";
  };

  /* ---------------- drawing ---------------- */

  /** Paint for the insets the interface is heading for, so opening a panel never repaints a room. */
  const roomSpecs = (floor: number, day: number): { own: RoomSpec; below: RoomSpec } => {
    const want = getProps().insets ?? NO_INSETS;
    const base = cellBaseScale(width, height, want);
    const p = cellProjection(width, height, { ...cam, inset: want, shakeX: 0, shakeY: 0, kickX: 0, kickY: 0, zoom: 0 });
    const left = p.cx + 150 * base;
    const right = width - p.cx + 150 * base;
    const up = p.cy + 70 * base;
    const down = height - p.cy + 70 * base;
    const area = (left + right) * (up + down);
    const sharp = Math.min(dpr, Math.sqrt(5.2e6 / area));
    const b2 = base * 1.34 * BELOW_SCALE;
    return {
      own: { left, right, up, down, base, dpr: Math.max(0.75, sharp), floor, day, below: false },
      below: {
        left: RIM_RX * 1.5 * base, right: RIM_RX * 1.5 * base, up: RIM_RY * 1.5 * base, down: RIM_RY * 1.6 * base, base: b2, dpr,
        floor: floor + 1, day, below: true,
      },
    };
  };

  /** Names stand over heads. In front of the food they go under the feet instead. */
  const cellTag = (a: Actor): Tag => {
    if (a.pit && a.act !== "CLIMB") {
      // Over the fingers, so the name never swings with the body
      const g = a.pit;
      const at = worldToScreen(g.x, g.y, proj);
      return { x: at.x, y: at.y - (g.near ? 44 : 16) * at.scale, text: a.name, color: a.tagColor, voice: a.loud };
    }
    const b = bodyFor(a);
    if (b) b.low = a.y > (b.low ? 4 : 26);
    if (!b?.low || a.pit || a.act === "SIT") return headTag(proj, a);
    const at = worldToScreen(a.x, a.y, proj);
    return { x: at.x, y: at.y + 13 + 12 * at.scale, text: a.name, color: a.tagColor, voice: a.loud, under: true };
  };

  const headTag = (p: RoomProjection, a: Actor, size = 13): Tag => {
    const at = worldToScreen(a.x, a.y, p, a.z + headHeight(a) + (a.act === "SWEAR" ? 14 : 4));
    return { x: at.x, y: at.y, text: a.name, color: a.tagColor, size, voice: a.loud };
  };

  /** What my job could be used on in here, drawn right on it. */
  const jobMarks = (view: PitView, seen: Actor[]) => {
    const { me: mine } = view;
    if (view.phase !== "FEED" || !mine.alive || mine.stunUntil > getServerNow()) return;
    if (mine.canPlant) {
      const who = jobTargets(view);
      for (const a of seen) {
        if (!who.includes(a.id) || a.pit) continue;
        const at = worldToScreen(a.x, a.y, proj, a.z + headHeight(a) + 6);
        drawJobMark(ctx, at.x, at.y, 13, a.id === context.plantTarget, clock);
      }
    }
    if (mine.canForge && !mine.riding && slabHereNow && table.veil === 0) {
      const p = slabProjection(proj, 0, 0);
      const best = context.forge ? nearestEmpty() : null;
      for (const s of table.served) {
        if (s.state !== "GONE") continue;
        const at = worldToScreen(s.x, s.y, p, SLAB_TOP + 10);
        drawJobMark(ctx, at.x, at.y, 13, s === best, clock);
      }
    }
    if (mine.canGrease && !mine.riding && !slabHereNow) {
      const lit = context.grease;
      markRim(ctx, proj, lit ? AMBER : "rgba(228,224,211,0.42)", (lit ? 3.4 : 2.2) * proj.baseScale, reducedMotion() ? 0 : clock * (lit ? 0.03 : 0.008));
    }
  };

  const speech = (view: PitView, list: Actor[], now: number, taken: Box[]) => {
    const latest = new Map<string, (typeof view.chat)[number]>();
    for (let i = Math.max(0, view.chat.length - 14); i < view.chat.length; i++) {
      const line = view.chat[i];
      if (now - line.at < BUBBLE_MS && line.floor >= 0) latest.set(line.fromId || (line.voice ?? "?"), line);
    }
    const floor = showing(view);
    const out: Bubble[] = [];
    // Where the words about the food end
    const counter = view.phase !== "FEED" ? 0 : (height < 480 ? 58 : width < 640 ? 154 : 92) + (view.slab.where === "HERE" ? 40 : 0);
    const locale = getLocale();
    for (const line of latest.values()) {
      const alpha = (BUBBLE_MS - (now - line.at)) / 700;
      const a = line.voice ? undefined : list.find((p) => p.id === line.fromId);
      const text = formatChatLine(view, line, locale);
      if (a) {
        const at = worldToScreen(a.x, a.y, proj, a.z + headHeight(a) + 20);
        out.push({ key: String(line.id), x: at.x, y: at.y, who: view.phase === "LIFT" ? a.name : undefined, text, alpha });
      } else if (view.phase === "FEED" && line.floor > 0 && line.floor !== floor) {
        // A voice from another cell travels through the shaft
        const above = line.voice ? line.voice === "ABOVE" : line.floor < floor;
        const at = above ? { x: worldToScreen(0, -60, proj).x, y: counter } : worldToScreen(0, 40, proj);
        const who = line.fromId ? `${line.fromName}: ` : "";
        out.push({ key: String(line.id), x: at.x, y: at.y, text: `${above ? "▲" : "▼"} ${who}${text}`, alpha, far: true, top: above ? counter + 12 : undefined });
      }
    }
    // A small screen has room for two voices, beside the column of icons
    const small = width < 640;
    const area = freeRect(width, height, cam.inset);
    const food = { x: width / 2 - 130, y: 0, w: 260, h: counter };
    drawBubbles(ctx, out.slice(small ? -2 : -4), small ? { ...area, w: area.w - 54 } : area, counter ? [...taken, food] : taken);
  };

  /** The tin in this cell: a new one every day, on every level. */
  const rollTin = (view: PitView, floor: number, blocked: boolean, dt: number) => {
    const { onTin } = getProps();
    const key = `${view.roomId}:${view.day}:${floor}`;
    if (!onTin || (view.phase !== "LOBBY" && view.phase !== "FEED")) {
      tin = null;
      tinKey = "";
      return;
    }
    if (!tin || key !== tinKey) {
      tin = newTin(view.day * 5 + floor * 3 + view.roomId.length, clock);
      tinKey = key;
    }
    const feet: Foot[] = [];
    for (const a of actors) {
      const b = bodyFor(a);
      if (!b || !a.walking || a.z > 4 || a.riding || a.pit) continue;
      const way = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }[a.facing];
      const v = a.isSelf ? Math.hypot(self.vx, self.vy) : 0;
      feet.push({ x: a.x, y: a.y, dx: v ? self.vx / v : way[0], dy: v ? self.vy / v : way[1] });
    }
    for (const noise of stepTin(tin, feet, blocked, dt, clock)) onTin(noise);
  };

  const renderCell = (view: PitView, now: number, dt: number) => {
    const floor = showing(view);
    trackSlab(view, floor, dt);
    const dark = view.twist === "BLACKOUT" && view.phase === "FEED";
    const z = slabHeight(view, floor, now);
    const warm = z !== null && z > -30 && z < 60 ? table.full() / Math.max(1, table.served.length) : 0;
    actors = gather(view, floor, now, dt, warm);
    rollTin(view, floor, z !== null && Math.abs(z) < 30, dt);

    if (view.me.riding && view.me.alive && view.phase === "FEED" && view.slab.where !== "HERE") {
      stepCamera(cam, 0, 0, false, 999, dt);
      proj = cellProjection(width, height, cam);
      drawRide(ctx, width, height, proj, table, actors.filter((a) => a.riding), dpr, clock, view.snapped);
      const p = ridingProjection(proj, view.snapped, clock);
      speech(view, actors, now, drawTags(ctx, actors.filter((a) => a.riding).map((a) => headTag(p, a)), freeRect(width, height, cam.inset), clock));
      return;
    }

    const looking = context.peeking && view.me.alive;
    peekAmount += ((looking ? 1 : 0) - peekAmount) * (1 - Math.exp(-7 * dt));
    if (peekAmount < 0.01) peekAmount = 0;
    if (peekAmount > 0.995) peekAmount = 1;
    const half = freeRect(width, height, cam.inset).w / 2 / cellBaseScale(width, height, cam.inset);
    const held = actors.find((a) => a.pit && a.act === "HANG");
    drama.amount += ((held ? 1 : 0) - drama.amount) * (1 - Math.exp(-(held ? 5 : 3) * dt));
    if (held?.pit) {
      drama.x = held.pit.x;
      drama.y = held.pit.y;
      if (Math.random() < dt * (2 + 7 * held.k)) particles.grit(clock, drama.x, drama.y, held.k > 0.6 ? 3 : 1);
      // Closer, but never so close that you cannot find your way to them
      const room = Math.max(0, half / 1.13 - 50);
      const at = view.me.alive ? me.x : 0;
      glide(cam, Math.max(at - room, Math.min(at + room, drama.x * 0.4)), drama.y * 0.22, reducedMotion() ? 0 : 0.38, 4, dt);
    } else stepCamera(cam, view.me.alive ? me.x : 0, view.me.alive ? me.y : 0, looking, half, dt);
    proj = cellProjection(width, height, cam);

    const specs = roomSpecs(floor, view.day);
    let below: BelowFrame | null = null;
    if (peekAmount > 0 && !dark && floor < view.floors) {
      const seen = view.slab.plates !== null && view.slab.where !== "HERE" && view.slab.where !== "COMING";
      const people = view.shadows.length ? gatherShadows(view, now, dt) : gather(view, floor + 1, now, dt, seen ? 0.7 : 0);
      const leaning = actors.filter((a) => a.act === "PEEK").map((a) => ({ x: a.x, y: a.y }));
      below = { room: specs.below, floor: floor + 1, actors: people.sort((a, b) => a.y - b.y), table, slabZ: seen ? 0 : null, leaning };
    }
    const seenBelow = below?.slabZ === 0;
    const here = view.slab.where === "HERE" && view.slab.floor === floor;
    const left = (view.slab.nextAt ?? Infinity) - now;
    const blink = Math.sin(clock * 0.012) > 0 || reducedMotion();
    const coming = view.slab.where === "COMING" && view.slab.floor === floor && left < RULES.SLAB_TRAVEL_MS;
    const far = farSide(view, floor);
    farAmount += ((z !== null || far === "NONE" ? 0 : 1) - farAmount) * (1 - Math.exp(-2.4 * dt));
    if (far === "UP" && view.phase === "FEED" && clock > crumbleAt) {
      // Something heavy hangs up there
      crumbleAt = clock + 1500 + Math.random() * 2600;
      particles.crumble(clock, 5, RIM_RX, RIM_RY);
    }
    const frame: CellFrame = {
      proj, dpr, room: specs.own, floor, actors: [...actors].sort((a, b) => a.y - b.y), table,
      slabZ: seenBelow ? null : z, far: seenBelow ? "DOWN" : far, farAmount, below, stains, tin, snapped: view.snapped, time: clock, lean: peekAmount,
      power: dark ? 0 : 1, ring: "rgba(184,201,74,0.8)",
      lock: here ? (left < 2500 ? (blink ? BLOOD : "#5a1512") : left < 4500 ? AMBER : SIGNAL) : "#5c5d54",
      rim: here ? (left < 2500 && blink ? BLOOD : SIGNAL) : coming ? (blink ? AMBER : "#5e4c18") : RUST_LINE,
    };
    drawCell(ctx, frame);
    fallers = fallers.filter((f) => clock - f.at < 1250);
    for (const f of fallers) drawFaller(ctx, proj, f.actor, clock - f.at, clock);
    risers = risers.filter((r) => clock - r.at < RISE_MS);
    for (const r of risers) {
      const k = (clock - r.at) / RISE_MS;
      drawActor(ctx, proj, { ...r.actor, z: r.actor.z + 420 * k * k, alpha: 1 - ramp(k, 0.55, 1) }, { time: clock, airborne: true });
    }
    particles.draw(ctx, proj, clock);
    if (drama.amount > 0.02 && !dark) {
      const at = worldToScreen(drama.x * 0.9, drama.y * 0.9, proj, -14);
      drawCone(ctx, width, height, at.x, at.y, 172 * proj.baseScale, 0.62 * drama.amount);
    }
    const diving = (clock - dive) / DIVE_MS;
    drawDive(ctx, width, height, proj, diving);

    const area = freeRect(width, height, cam.inset);
    let named = actors;
    if (dark && view.me.alive) {
      const at = worldToScreen(me.x + self.ox, me.y + self.oy, proj, 30);
      drawBlackout(ctx, width, height, at.x, at.y, 175 * at.scale);
      named = named.filter((a) => a.isSelf || Math.hypot(a.x - me.x, a.y - me.y) < 105);
    }
    if (view.phase === "WAKE" || diving < 0.75) return;
    jobMarks(view, named);
    particles.drawWords(ctx, proj, clock);
    if (below && peekAmount > 0.6) {
      const b = belowProjection(proj, 1);
      const mouth = hexRing(RIM_RX * 0.74, RIM_RY * 0.8, proj);
      const seen = below.actors.filter((a) => !a.shadow && within(mouth, worldToScreen(a.x, a.y, b, 52)));
      drawTags(ctx, seen.map((a) => ({ ...headTag(b, a, 12), color: AMBER })), area, clock);
      // Your own back is all you see of yourself up here
      named = named.filter((a) => !a.isSelf);
    }
    speech(view, named, now, drawTags(ctx, named.filter((a) => a.alpha > 0.3).map(cellTag), area, clock));
  };

  /** The winners at their table, with everybody else's plates. */
  const feast = (view: PitView, f: Focus, t: number): RoomProjection => {
    const base = Math.min(f.w / 600, f.h / 470);
    const p: RoomProjection = { cx: f.x + f.w * 0.5, cy: f.y + f.h * 0.58, baseScale: base, camX: 0, camY: 0 };
    const spec: RoomSpec = {
      left: p.cx, right: width - p.cx, up: p.cy, down: height - p.cy, base, dpr: Math.min(dpr, 1.5), floor: 1, day: view.day, below: true,
    };
    drawRoom(ctx, p, roomFor(spec));
    feastTable.sync(view.day, FEAST_PLATES, []);
    const eaters = view.players.filter((q) => q.role === "GLUTTON" && q.alive);
    const list = eaters.map((q, i) => {
      const n = eaters.length;
      const u = n > 1 ? i / (n - 1) : 0.5;
      const ang = Math.PI * (1.16 + 0.68 * u);
      const a = newActor(q.id, q.name, lookOf(q), Math.cos(ang) * 152, Math.sin(ang) * 116);
      const b = bodyOf(view, q.id) ?? newBody(q.id, 0, 0, -2);
      if (!walkers.has(q.id) && q.id !== view.me.id) walkers.set(q.id, b);
      a.rig = b.rig;
      a.act = "FEAST";
      a.dish = i * 3;
      a.girth = 1.3;
      a.warm = 1;
      a.light = -Math.sign(a.x) * 0.6;
      a.tagColor = q.id === view.me.id ? SIGNAL : PARTNER;
      a.isSelf = q.id === view.me.id;
      return a;
    });
    for (const a of list.sort((x, y) => x.y - y.y)) drawActor(ctx, p, a, { time: clock, rim: "rgba(255,206,140,0.5)" });
    drawCables(ctx, slabProjection(p, 0, 0), 0, clock, 1, view.snapped);
    drawSlab(ctx, slabProjection(p, 0, 0), feastTable, [], "#5c5d54", dpr, clock);
    // Everything that was meant for somebody else
    for (const [x, y, n] of [[-182, 96, 9], [-228, 60, 5], [188, 104, 11], [236, 66, 6], [140, 146, 4]] as const) {
      const s = worldToScreen(x, y, p);
      for (let i = 0; i < n; i++) drawDish(ctx, s.x + Math.sin(i * 2.3 + x) * 1.6 * s.scale, s.y - i * 5.4 * s.scale, 27 * s.scale, i + n, "GONE", dpr);
    }
    drawTags(ctx, list.map((a) => headTag(p, a)), f, clock);
    ctx.fillStyle = `rgba(6,7,5,${1 - ramp(t, 0, 1.4)})`;
    ctx.fillRect(0, 0, width, height);
    return p;
  };

  const renderLift = (view: PitView, now: number, dt: number) => {
    show.reset(`${view.roomId}:${view.day}`);
    actors = gather(view, ROOM.LIFT_FLOOR, now, dt, 0);
    const selectedId = getProps().selectedId ?? null;
    const q = {
      ctx, w: width, h: height, dpr, cam, view, now, clock, dt, actors, selectedId, particles,
      targets: jobTargets(view), targetId: view.me.job === "WEIGHER" ? context.weighTarget : selectedId,
    };
    if (view.phase === "ENDED") {
      stepShake(cam, dt);
      if (view.winner === "INMATES") q.actors = actors.filter((a) => view.players.some((p) => p.id === a.id && p.role !== "GLUTTON"));
      const done = show.ending(q, (f, t) => feast(view, f, t));
      proj = done.proj;
      actors = done.actors;
      return;
    }
    const drawn = show.draw(q);
    proj = drawn.proj;
    actors = drawn.actors;
    particles.draw(ctx, proj, clock);
    particles.drawWords(ctx, proj, clock);
    if (drawn.tags) speech(view, actors, now, drawn.tags);
    const left = view.phaseEndsAt - now;
    const over = view.snapped >= view.cables || view.height >= view.surface;
    if (view.phase === "RECKONING" && left < 1500 && !view.winner && !over && !view.report?.hooked) drawGas(ctx, width, height, clamp01(1 - left / 1500), clock);
  };

  const renderTitle = (dt: number) => {
    stepCamera(cam, 0, 0, false, 999, dt);
    proj = cellProjection(width, height, cam);
    const shifted = width > height && !getProps().insets;
    if (shifted) proj.cx = width * 0.6;
    // 16 s loop: the slab sinks in, waits, and drops away
    const t = (clock / 1000) % 16;
    const z = t < 4 ? SLAB_DROP * (1 - ease(t / 4)) : t < 12 ? 0 : t < 15 ? -SLAB_DROP * ((t - 12) / 3) ** 1.6 : null;
    // The table comes back full once it is out of sight
    const round = Math.floor(clock / 1000 / 16 + 1 / 16);
    const since = z === null ? -1 : t * 1000;
    const bite = TITLE_BITES.filter((q) => since >= q.from && since < q.from + RULES.EAT_MS);
    const crew = width < height ? TITLE_CAST_TALL : TITLE_CAST;
    const at = (id: string) => crew.find((q) => q.id === id)!;
    table.sync(
      round,
      TITLE_PLATES.map((p) => {
        const q = TITLE_BITES.find((o) => o.plate === p.id);
        return !q || since < q.from ? p : { ...p, state: bite.includes(q) ? "BEING_EATEN" : "GONE" };
      }),
      bite.map((q) => ({ id: q.id, x: at(q.id).x, y: at(q.id).y, isSelf: false }))
    );
    table.veil = 0;
    actors = crew.map(({ id, look, x, y }) => {
      let b = walkers.get(id);
      if (!b) walkers.set(id, (b = newBody(id, x, y, 0)));
      const a = newActor(id, "", INMATE_ARCHETYPES[look], x, y);
      a.rig = b.rig;
      a.facing = facingToward(x, y, 0, 0);
      const mine = bite.find((q) => q.id === id);
      poseInCell(a, b, {
        now: clock, clock, dt, table, slabHere: z === 0, doing: mine ? "EAT" : "IDLE",
        eatEndsAt: mine ? clock - since + mine.from + RULES.EAT_MS : 0, talking: false, mayRest: false,
      });
      a.warm = z !== null && Math.abs(z) < 40 ? 0.7 : 0;
      a.light = Math.max(-1, Math.min(1, -x / 150));
      return a;
    });
    const specs = roomSpecs(0, 0);
    if (shifted) {
      specs.own.left += width * 0.1;
      specs.own.right += 20;
    }
    drawCell(ctx, {
      proj, dpr, room: specs.own, floor: 0, actors, table, slabZ: z, far: z === null ? "UP" : "NONE", farAmount: z === null ? 0.6 : 0,
      lock: AMBER, rim: RUST_LINE, ring: SIGNAL, lean: 0, below: null, stains: [], snapped: 0, power: 1, time: clock,
    });
  };

  const frame = (perf: number) => {
    raf = requestAnimationFrame(frame);
    const real = Math.min(0.05, Math.max(0.001, (perf - last) / 1000));
    last = perf;
    const dt = perf < frozenUntil ? 0.0005 : real;
    clock += dt * 1000;
    const { view, insets, inputEnabled } = getProps();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#070807";
    ctx.fillRect(0, 0, width, height);
    stepInsets(cam, insets ?? NO_INSETS, dt);

    if (!view) {
      if (seenView) {
        walkers.clear();
        table.clear();
        particles.clear();
        actors = [];
      }
      seenView = null;
      roomKey = "";
      renderTitle(dt);
      drawEdgeVignette(ctx, width, height, 0);
      return;
    }
    if (view !== seenView) absorb(view);
    const now = getServerNow();
    if (!inputEnabled && (keys.size || press.down)) release();
    if (view.me.alive) {
      watched = null;
      stepSelf(view, now, dt);
    } else setContext({ ...IDLE_CONTEXT, watching: view.phase === "FEED" ? showing(view) : null });

    if (onLift(view)) renderLift(view, now, dt);
    else renderCell(view, now, dt);

    if (view.phase === "ENDED") return;
    const low = view.me.alive && view.phase !== "LOBBY" && view.me.life <= 30;
    const slipping = view.me.doing === "HANG" ? 0.16 + 0.32 * clamp01(1 - (view.me.stunUntil - now) / RULES.HANG_MS) : 0;
    drawEdgeVignette(ctx, width, height, slipping ? slipping * (reducedMotion() ? 0.8 : 0.75 + 0.25 * Math.sin(clock * 0.011)) : low ? 0.3 + (reducedMotion() ? 0 : Math.sin(clock * 0.005) * 0.12) : 0);
    // Coming round after the gas, or after your own death
    const veil = Math.max(view.phase === "WAKE" ? 1 - clamp01((now - view.phaseStartedAt) / 1600) : 0, clock < blackFrom ? 0 : 1 - clamp01((clock - blackFrom) / 1400));
    if (veil > 0) {
      ctx.fillStyle = `rgba(6,7,5,${veil})`;
      ctx.fillRect(0, 0, width, height);
    }
  };
  raf = requestAnimationFrame(frame);

  return {
    hold,
    ride,
    shove,
    job,
    pull,
    watch(floor: number | null) {
      watched = floor;
    },
    setStick(x: number, y: number) {
      stick.x = x;
      stick.y = y;
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
      canvas.removeEventListener("pointerdown", onPointerDown);
    },
  };
}
export type PitScreen = ReturnType<typeof createPitScreen>;
