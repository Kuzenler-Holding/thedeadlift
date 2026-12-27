"use client";

import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { INMATE_ARCHETYPES } from "@/components/game/inmateAppearance";
import { RECKON, RULES, ROOM, atEdge, clampWalk, inHole } from "@/game/rules";
import type { Action, PitEvent, PitSession, PitView, Plate, PlayerView } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { extrapolationSec, isLiveMoving } from "@/lib/livePositions";
import { getServerNow, observeServerNow } from "@/lib/serverClock";
import type { LiveRemotePosition, PlayerFacing } from "@/types/game";
import {
  cellProjection,
  facingToward,
  liftProjection,
  screenToWorld,
  stepCamera,
  worldToScreen,
  type CameraState,
  type RoomProjection,
} from "./cellPhysics";
import {
  buildConcreteNoisePattern,
  drawAtmosphericLighting,
  drawSedationGasOverlay,
  type DustMote,
} from "./pitArt";
import {
  drawAccusingArm,
  drawBlackout,
  drawBubble,
  drawCell,
  drawCellBelow,
  drawEdgeVignette,
  drawLift,
  drawTags,
  type Placed,
  font,
  holeRing,
  type Actor,
  type CellScene,
  type Tag,
} from "./pitScenes";

/** What the player could do this instant. */
export interface PitContext {
  eat: boolean;
  /** At a winch that still wants work. For the MECHANIC also a jammed one: see `view.winch.jammed`. */
  crank: boolean;
  jam: boolean;
  ride: boolean;
  riding: boolean;
  peeking: boolean;
  /** FORGER next to the slab with an empty plate on it. */
  forge: boolean;
  shoveTarget: string | null;
  /** Somebody hanging over the edge, close enough to grab. */
  pullTarget: string | null;
  /** SMUGGLER with the stone still in hand: the nearest pocket. */
  plantTarget: string | null;
  /** WEIGHER on the lift: whoever is close enough to weigh. */
  weighTarget: string | null;
  /** The dead: the level on screen right now. */
  watching: number | null;
}

export interface PitCanvasHandle {
  interactDown(): void;
  interactUp(): void;
  jamDown(): void;
  jamUp(): void;
  ride(): void;
  shove(): void;
  forge(): void;
  pull(): void;
  plant(): void;
  weigh(): void;
  /** The dead pick a level to watch; null follows the slab. Tapping a plate there spoils it. */
  watch(floor: number | null): void;
  setStick(x: number, y: number): void;
}

export interface PitCanvasProps {
  view: PitView | null;
  act: (action: Action) => void;
  move: PitSession["move"];
  livePositionsRef: React.RefObject<Map<string, LiveRemotePosition>>;
  inputEnabled: boolean;
  onContext?: (context: PitContext) => void;
  onSelectPlayer?: (id: string) => void;
  selectedId?: string | null;
  /** Pixels of the screen the interface covers right now. The scene centres itself in what is left. */
  insets?: { top: number; right: number; bottom: number; left: number };
}

interface Walker {
  x: number;
  y: number;
  facing: PlayerFacing;
  walk: number;
  walking: boolean;
  floor: number;
  eatSince: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
}

interface Dust {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  born: number;
}

export const IDLE_CONTEXT: PitContext = {
  eat: false,
  crank: false,
  jam: false,
  ride: false,
  riding: false,
  peeking: false,
  forge: false,
  shoveTarget: null,
  pullTarget: null,
  plantTarget: null,
  weighTarget: null,
  watching: null,
};

const BONE = "#e4e0d3";
const SIGNAL = "#b8c94a";
const AMBER = "#d4a72c";
const BLOOD = "#c62828";
const BUBBLE_MS = 5000;
const SLAB_DROP = 330;
const LEVEL_PX = 400;

const TITLE_PLATES: Plate[] = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  dish: i,
  state: i === 3 || i === 7 ? "GONE" : "FULL",
}));

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function lookOf(p: { look: number }) {
  const n = INMATE_ARCHETYPES.length;
  return INMATE_ARCHETYPES[((p.look % n) + n) % n];
}

/** Where a bot is along its walk right now. */
function pointOnPath(p: PlayerView, now: number): { x: number; y: number; moving: boolean } {
  const path = p.path;
  if (!path.length) return { x: p.x, y: p.y, moving: false };
  if (now <= path[0].t) return { x: path[0].x, y: path[0].y, moving: false };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (now < b.t) {
      const t = (now - a.t) / Math.max(1, b.t - a.t);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, moving: true };
    }
  }
  const end = path[path.length - 1];
  return { x: end.x, y: end.y, moving: false };
}

/** Slab height relative to `floor`, or null when it is not passing that cell. */
function slabHeight(view: PitView, floor: number, now: number): number | null {
  if (view.phase !== "FEED") return null;
  const { slab } = view;
  if (slab.floor !== floor) return null;
  if (slab.where === "HERE") return 0;
  const left = (slab.nextAt ?? Infinity) - now;
  if (left > RULES.SLAB_TRAVEL_MS) return null;
  const dir = view.twist === "INVERTED" ? -1 : 1;
  return dir * SLAB_DROP * (1 - ease(clamp01(1 - left / RULES.SLAB_TRAVEL_MS)));
}

/** On the slab you are standing among the plates, not around the hole. */
function clampRide(x: number, y: number) {
  const d = Math.hypot(x / 84, y / 60);
  return d > 1 ? { x: x / d, y: y / d } : { x, y };
}

function isLiftPhase(view: PitView | null): boolean {
  return view?.phase === "LIFT" || view?.phase === "RECKONING" || view?.phase === "ENDED";
}

/** The dead drift along with the slab. */
function shownFloor(view: PitView, watched: number | null): number {
  if (view.phase === "LOBBY") return ROOM.LOBBY_FLOOR;
  if (isLiftPhase(view)) return ROOM.LIFT_FLOOR;
  if (view.me.alive) return view.me.floor;
  if (watched && watched <= view.floors) return watched;
  return Math.max(1, Math.min(view.floors, view.slab.floor ?? view.me.floor));
}

function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}

export const PitCanvas = forwardRef<PitCanvasHandle, PitCanvasProps>(function PitCanvas(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const screenRef = useRef<ReturnType<typeof createPitScreen> | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      interactDown: () => screenRef.current?.hold("USE", true),
      interactUp: () => screenRef.current?.hold("USE", false),
      jamDown: () => screenRef.current?.hold("JAM", true),
      jamUp: () => screenRef.current?.hold("JAM", false),
      ride: () => screenRef.current?.ride(),
      shove: () => screenRef.current?.shove(),
      forge: () => screenRef.current?.forge(),
      pull: () => screenRef.current?.pull(),
      plant: () => screenRef.current?.plant(),
      weigh: () => screenRef.current?.weigh(),
      watch: (floor) => screenRef.current?.watch(floor),
      setStick: (x, y) => screenRef.current?.setStick(x, y),
    }),
    []
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const screen = createPitScreen(canvas, ctx, () => propsRef.current);
    screenRef.current = screen;
    return () => {
      screen.destroy();
      screenRef.current = null;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full touch-none select-none"
      aria-label="The pit"
      onContextMenu={(e) => e.preventDefault()}
    />
  );
});

/** Input, simulation and drawing for one canvas. React only hands it fresh props. */
function createPitScreen(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  getProps: () => PitCanvasProps
) {
  let width = 1280;
  let height = 720;
  let dpr = 1;
  let raf = 0;
  let last = performance.now();

  const noise = buildConcreteNoisePattern(ctx);
  const motes: DustMote[] = Array.from({ length: 34 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: 0.008 + Math.random() * 0.014,
    radius: 0.8 + Math.random() * 1.9,
    alpha: 0.08 + Math.random() * 0.2,
    phase: Math.random() * Math.PI * 2,
  }));

  const cam: CameraState = { x: 0, y: 0, zoom: 0, shake: 0, shakeX: 0, shakeY: 0 };
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 };
  const held = { USE: false, JAM: false };
  const walkers = new Map<string, Walker>();
  const self = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    /** Visual offset that decays, so shoves and mounting slide instead of teleporting. */
    ox: 0,
    oy: 0,
    facing: "UP" as PlayerFacing,
    walk: 0,
    walking: false,
    scene: "",
    target: null as { x: number; y: number } | null,
    stuckFor: 0,
    stepAt: 0,
  };

  let seenView: PitView | null = null;
  let roomKey = "";
  let lastEvent = -1;
  let plates: Plate[] = [];
  let floats: FloatText[] = [];
  let dust: Dust[] = [];
  let winchAngle = 0;
  let scroll = 0;
  let peekAmount = 0;
  let peekSent = false;
  let wantUntil = 0;
  let sentCrank = false;
  let lastContext = "";
  let context = IDLE_CONTEXT;
  /** The level a dead player chose to watch; null follows the slab. */
  let watched: number | null = null;
  let proj: RoomProjection = cellProjection(width, height, cam);
  let actors: Actor[] = [];
  let thrownFrom: { id: string; x: number; y: number } | null = null;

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

  const canControl = (view: PitView | null, now: number): view is PitView =>
    !!view &&
    getProps().inputEnabled &&
    view.me.alive &&
    now >= view.me.stunUntil &&
    (view.phase === "LOBBY" || view.phase === "FEED" || view.phase === "LIFT");

  const puff = (x: number, y: number, n: number, power: number) => {
    const born = performance.now();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = power * (0.4 + Math.random() * 0.8);
      dust.push({
        x,
        y,
        z: 2 + Math.random() * 8,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 0.7,
        vz: 15 + Math.random() * 40,
        size: 3 + Math.random() * 7,
        born: born + Math.random() * 60,
      });
    }
  };

  const say = (x: number, y: number, text: string, color: string) =>
    floats.push({ x, y, text, color, born: performance.now() });

  const slideTo = (x: number, y: number) => {
    self.ox += self.x - x;
    self.oy += self.y - y;
    self.x = x;
    self.y = y;
    self.target = null;
  };

  const sendPosition = () => getProps().move(self.x, self.y, self.facing, self.vx, self.vy);
  const sendStandstill = () => {
    self.vx = self.vy = 0;
    sendPosition();
  };

  const spotOf = (view: PitView, id: string | undefined) => {
    if (!id) return null;
    if (id === view.me.id) return { x: self.x, y: self.y };
    const w = walkers.get(id);
    if (w) return { x: w.x, y: w.y };
    const p = view.players.find((q) => q.id === id);
    return p ? { x: p.x, y: p.y } : null;
  };

  const onEvent = (view: PitView, e: PitEvent) => {
    if (e.floor !== shownFloor(view, watched)) return;
    const actor = spotOf(view, e.actorId);
    const target = spotOf(view, e.targetId);
    if (e.kind === "SHOVE") {
      cam.shake = Math.max(cam.shake, e.targetId === view.me.id ? 0.75 : 0.35);
      if (target) {
        puff(target.x, target.y, 14, 90);
        say(target.x, target.y, "SHOVED", BLOOD);
      }
    } else if (e.kind === "FALL") {
      cam.shake = Math.max(cam.shake, 0.9);
      const at = target ?? actor;
      if (at) {
        puff(at.x, at.y, 24, 120);
        say(at.x, at.y, `-${RULES.LIFE_FALL}`, BLOOD);
      }
    } else if (e.kind === "ATE" && actor) {
      say(actor.x, actor.y, `+${RULES.LIFE_PER_PLATE}`, SIGNAL);
    } else if (e.kind === "SLAB_ARRIVE") {
      cam.shake = Math.max(cam.shake, 0.55);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        puff(Math.cos(a) * ROOM.HOLE_RX, Math.sin(a) * ROOM.HOLE_RY, 2, 60);
      }
    } else if (e.kind === "SLAB_LEAVE") {
      cam.shake = Math.max(cam.shake, 0.25);
    }
  };

  const absorb = (view: PitView) => {
    observeServerNow(view.serverNow);
    if (view.roomId !== roomKey) {
      roomKey = view.roomId;
      lastEvent = view.events.reduce((m, e) => Math.max(m, e.id), -1);
      walkers.clear();
      floats = [];
      self.scene = "";
    }
    if (view.slab.plates) plates = view.slab.plates;

    const me = view.players.find((p) => p.id === view.me.id);
    const scene = isLiftPhase(view)
      ? `LIFT:${view.day}`
      : view.phase === "LOBBY"
        ? "LOBBY"
        : `${view.day}:${view.me.floor}`;
    const moved = scene !== self.scene;
    if (me && moved) {
      const sameDay = self.scene.startsWith(`${view.day}:`);
      self.scene = scene;
      self.x = me.x;
      self.y = me.y;
      self.ox = self.oy = 0;
      self.target = null;
      self.facing = facingToward(me.x, me.y, 0, 0);
      peekSent = false;
      sentCrank = false;
      if (!sameDay) cam.x = cam.y = 0;
      sendStandstill();
    }
    let knocked = false;
    for (const e of view.events) {
      if (e.id <= lastEvent) continue;
      if (e.kind === "SHOVE" && e.targetId === view.me.id) knocked = true;
      onEvent(view, e);
    }
    lastEvent = view.events.reduce((m, e) => Math.max(m, e.id), lastEvent);
    if (me && knocked && !moved) {
      slideTo(me.x, me.y);
      sendStandstill();
    }
    if (view.phase !== "RECKONING") thrownFrom = null;
    seenView = view;
  };

  /* ---------------- intents ---------------- */

  const hold = (what: "USE" | "JAM", down: boolean) => {
    if (held[what] === down) return;
    held[what] = down;
    wantUntil = 0;
    const view = getProps().view;
    // Letting go drops the crank handle; a mouthful already taken gets swallowed
  };

  const ride = () => {
    const view = getProps().view;
    if (!canControl(view, getServerNow()) || view.phase !== "FEED") return;
    if (context.riding || context.ride) getProps().act({ type: "RIDE", on: !context.riding });
  };

  const shove = () => {
    const view = getProps().view;
    const targetId = context.shoveTarget;
    if (!canControl(view, getServerNow()) || view.phase !== "FEED" || !targetId) return;
    const at = spotOf(view, targetId);
    if (!at) return;
    self.facing = facingToward(self.x, self.y, at.x, at.y);
    getProps().act({ type: "SHOVE", targetId, x: self.x, y: self.y, tx: at.x, ty: at.y });
  };

  const pull = () => {
    if (context.pullTarget) getProps().act({ type: "PULL", targetId: context.pullTarget });
  };

  const plant = () => {
    if (context.plantTarget) getProps().act({ type: "STONE", targetId: context.plantTarget });
  };

  const forge = () => {
    if (context.forge) getProps().act({ type: "FORGE" });
  };

  const weigh = () => {
    if (context.weighTarget) getProps().act({ type: "WEIGH", targetId: context.weighTarget });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (typingIn(e.target) || e.ctrlKey || e.metaKey || e.altKey || !getProps().inputEnabled) return;
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k);
      if (k.startsWith("arrow")) e.preventDefault();
      return;
    }
    if (k === "e" && !e.repeat && getProps().view?.phase === "LIFT") weigh();
    if (getProps().view?.phase !== "FEED") return;
    if (k === " ") e.preventDefault();
    if (e.repeat) return;
    if (k === " ") shove();
    else if (k === "e" && context.pullTarget) pull();
    else if (k === "e") hold("USE", true);
    else if (k === "q") hold("JAM", true);
    else if (k === "f") ride();
    else if (k === "g") (context.plantTarget ? plant : forge)();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === "e") hold("USE", false);
    if (k === "q") hold("JAM", false);
  };
  const release = () => {
    keys.clear();
    stick.x = stick.y = 0;
    hold("USE", false);
    hold("JAM", false);
  };
  const onPointerDown = (e: PointerEvent) => {
    const { view, onSelectPlayer } = getProps();
    if (!view) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    let hit: { id: string; d: number } | null = null;
    for (const a of actors) {
      if (a.isSelf) continue;
      const p = worldToScreen(a.x, a.y, proj, 34);
      const d = Math.hypot(sx - p.x, (sy - p.y) * 0.6);
      if (d < Math.max(24, 27 * p.scale) && (!hit || d < hit.d)) hit = { id: a.id, d };
    }
    if (hit && onSelectPlayer) {
      onSelectPlayer(hit.id);
      return;
    }
    if (view.me.canRot && view.slab.where === "HERE" && view.slab.floor === shownFloor(view, watched)) {
      const w = screenToWorld(sx, sy, proj);
      // Whatever full plate lies nearest to the tap; the slab is small enough for that to be the one meant
      const full = (view.slab.plates ?? []).filter((x) => x.state === "FULL" && !x.fake && !x.rotten);
      if (inHole(w.x, w.y, 12) && full.length) {
        getProps().act({ type: "ROT", plateId: full[Math.floor(Math.random() * full.length)].id });
      }
      return;
    }
    if (!canControl(view, getServerNow())) return;
    const w = screenToWorld(sx, sy, proj);
    self.target =
      view.me.riding ? clampRide(w.x, w.y) : clampWalk(w.x, w.y, isLiftPhase(view));
    self.stuckFor = 0;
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
  const steer = (riding: boolean, onLift: boolean): { mx: number; my: number } => {
    let mx = stick.x;
    let my = stick.y;
    if (keys.has("w") || keys.has("arrowup")) my -= 1;
    if (keys.has("s") || keys.has("arrowdown")) my += 1;
    if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
    if (keys.has("d") || keys.has("arrowright")) mx += 1;
    if (Math.hypot(mx, my) > 0.12) {
      self.target = null;
      return { mx, my };
    }
    if (!self.target) return { mx: 0, my: 0 };
    const dx = self.target.x - self.x;
    const dy = self.target.y - self.y;
    const d = Math.hypot(dx, dy);
    if (d < 5) {
      self.target = null;
      return { mx: 0, my: 0 };
    }
    mx = dx / d;
    my = dy / d;
    // Go around the hole rather than into its rim
    if (!riding && !onLift && inHole(self.x + mx * 14, self.y + my * 14, 12)) {
      const side = Math.sign(self.x * dy - self.y * dx) || 1;
      const nx = self.x / ROOM.HOLE_RX;
      const ny = self.y / ROOM.HOLE_RY;
      const n = Math.hypot(nx, ny) || 1;
      mx = (-ny / n) * side;
      my = (nx / n) * side;
    }
    return { mx, my };
  };

  const stepSelf = (view: PitView, now: number, dt: number) => {
    const free = canControl(view, now);
    const riding = view.me.riding;
    const onLift = isLiftPhase(view);
    const bound = (x: number, y: number) => (riding ? clampRide(x, y) : clampWalk(x, y, onLift));

    const settled = bound(self.x, self.y);
    if (Math.hypot(settled.x - self.x, settled.y - self.y) > 0.5) slideTo(settled.x, settled.y);

    const { mx, my } = steer(riding, onLift);
    const len = Math.hypot(mx, my);
    const wasWalking = self.walking;
    self.walking = free && len > 0.12;
    if (self.walking) {
      const speed = ROOM.SPEED * Math.min(1, len);
      const next = bound(self.x + (mx / len) * speed * dt, self.y + (my / len) * speed * dt);
      self.vx = (next.x - self.x) / dt;
      self.vy = (next.y - self.y) / dt;
      if (self.target) {
        self.stuckFor = Math.hypot(self.vx, self.vy) < 20 ? self.stuckFor + dt : 0;
        if (self.stuckFor > 0.35) self.target = null;
      }
      self.x = next.x;
      self.y = next.y;
      self.facing = facingToward(0, 0, mx, my);
      self.walk += dt * 9.2;
      if (now - self.stepAt > 330) {
        self.stepAt = now;
        pitAudio.playFootstep();
      }
      sendPosition();
    } else {
      self.walk += dt * 1.6;
      if (wasWalking) sendStandstill();
    }
    const decay = Math.exp(-9 * dt);
    self.ox *= decay;
    self.oy *= decay;

    if (view.phase !== "FEED") {
      held.USE = held.JAM = false;
      let weighTarget: string | null = null;
      if (view.phase === "LIFT" && view.me.job === "WEIGHER" && view.me.canUseJob) {
        let best = 110;
        for (const a of actors) {
          const d = a.isSelf ? Infinity : Math.hypot(a.x - self.x, a.y - self.y);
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
    const nearSlab = slabHere && (riding || inHole(self.x, self.y, ROOM.SLAB_REACH));
    const foodLeft = (view.slab.plates ?? plates).some((p) => p.state === "FULL");
    const nearWinch = false;
    let shoveTarget: string | null = null;
    if (free && now >= view.me.shoveReadyAt) {
      let best: number = RULES.SHOVE_REACH;
      for (const p of view.players) {
        if (p.id === view.me.id || !p.alive || p.floor !== view.me.floor) continue;
        const at = spotOf(view, p.id);
        const d = at ? Math.hypot(at.x - self.x, at.y - self.y) : Infinity;
        if (d < best) {
          best = d;
          shoveTarget = p.id;
        }
      }
    }
    let pullTarget: string | null = null;
    let plantTarget: string | null = null;
    if (free) {
      let hand: number = RULES.HAND_REACH;
      let pocket: number = RULES.HAND_REACH;
      for (const p of view.players) {
        if (p.id === view.me.id || !p.alive || p.floor !== view.me.floor) continue;
        const at = spotOf(view, p.id);
        const d = at ? Math.hypot(at.x - self.x, at.y - self.y) : Infinity;
        if (p.doing === "HANG" && d < hand) {
          hand = d;
          pullTarget = p.id;
        }
        if (view.me.canPlant && d < pocket) {
          pocket = d;
          plantTarget = p.id;
        }
      }
      // Whoever hangs there is the one a shove is about
      if (pullTarget && now >= view.me.shoveReadyAt) shoveTarget = pullTarget;
    }
    const peeking =
      free && !riding && !slabHere && view.me.floor < view.floors && atEdge(self.x, self.y);
    setContext({
      eat: free && nearSlab && foodLeft && !riding && !view.me.rode,
      crank: free && nearWinch,
      jam: free && nearWinch && view.me.role === "GLUTTON",
      ride: free && nearSlab && !riding && !view.me.rode && view.me.floor < view.floors,
      riding,
      peeking,
      forge:
        free && nearSlab && !riding && view.me.canForge && (view.slab.plates ?? []).some((p) => p.state === "GONE"),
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

    // Holding E or Q keeps asking until the server says we are at it
    const busy = view.me.doing === "EAT";
    if (free && !busy && !self.walking && performance.now() > wantUntil) {
      if (held.USE && context.eat) {
        getProps().act({ type: "EAT" });
        wantUntil = performance.now() + 450;
      }
    }
  };

  const stepOther = (view: PitView, p: PlayerView, floor: number, now: number, dt: number): Walker => {
    let tx = p.x;
    let ty = p.y;
    let facing: PlayerFacing | null = null;
    let moving = false;
    const live = p.bot || p.away ? undefined : getProps().livePositionsRef.current?.get(p.id);
    const perf = performance.now();
    if (p.bot || p.away) {
      const at = pointOnPath(p, now);
      tx = at.x;
      ty = at.y;
      moving = at.moving;
    } else if (live && live.floor === floor) {
      const age = extrapolationSec(live, perf);
      tx = live.x + live.vx * age;
      ty = live.y + live.vy * age;
      // A rider stands inside the hole, where clampWalk would push them out
      if (!p.riding) ({ x: tx, y: ty } = clampWalk(tx, ty, isLiftPhase(view)));
      facing = live.facing;
      moving = isLiveMoving(live, perf);
    }
    if (p.riding) ({ x: tx, y: ty } = clampRide(tx, ty));

    let w = walkers.get(p.id);
    if (!w || w.floor !== floor) {
      w = {
        x: tx,
        y: ty,
        facing: facingToward(tx, ty, 0, 0),
        walk: Math.random() * 6,
        walking: false,
        floor,
        eatSince: 0,
      };
      walkers.set(p.id, w);
    }
    const dx = tx - w.x;
    const dy = ty - w.y;
    const d = Math.hypot(dx, dy);
    const stunned = now < p.stunUntil;
    w.walking = !stunned && (moving || d > 3);
    if (d > 260) {
      w.x = tx;
      w.y = ty;
    } else if (d > 0.01) {
      const k = 1 - Math.exp(-(stunned ? 9 : 16) * dt);
      w.x += dx * k;
      w.y += dy * k;
    }
    if (facing) w.facing = facing;
    else if (d > 1.2) w.facing = facingToward(0, 0, dx, dy);
    else if (!moving && isLiftPhase(view)) w.facing = facingToward(w.x, w.y, 0, 0);
    w.walk += dt * (w.walking ? 9.2 : 1.6);
    if (p.doing === "EAT") w.eatSince ||= now;
    else w.eatSince = 0;
    return w;
  };

  const gather = (view: PitView, floor: number, now: number, dt: number): Actor[] => {
    const everywhere = view.phase === "LOBBY" || isLiftPhase(view);
    const out: Actor[] = [];
    for (const p of view.players) {
      const isSelf = p.id === view.me.id;
      if (!p.alive) continue;
      if (!everywhere && (isSelf ? view.me.floor : p.floor) !== floor) continue;
      const w = isSelf ? null : stepOther(view, p, floor, now, dt);
      const doing = isSelf ? view.me.doing : p.doing;
      const partner = !isSelf && view.me.role === "GLUTTON" && p.role === "GLUTTON";
      const walking = w ? w.walking : self.walking;
      out.push({
        id: p.id,
        name: p.name,
        x: w ? w.x : self.x + self.ox,
        y: w ? w.y : self.y + self.oy,
        z: 0,
        facing: w ? w.facing : self.facing,
        walking,
        walk: w ? w.walk : self.walk,
        look: lookOf(p),
        eating: doing === "EAT",
        eatProgress: clamp01(
          isSelf
            ? 1 - (view.me.eatEndsAt - now) / RULES.EAT_MS
            : w && w.eatSince
              ? (now - w.eatSince) / RULES.EAT_MS
              : 0
        ),
        cranking: false,
        // Someone eating while aboard still stands on the slab, not in the hole
        riding:
          !everywhere && (doing === "RIDE" || inHole(w ? w.x : self.x, w ? w.y : self.y, -12)),
        stunned: now < (isSelf ? view.me.stunUntil : p.stunUntil),
        isSelf,
        tagColor: isSelf ? SIGNAL : partner ? "#ef6a5f" : BONE,
      });
    }
    return out;
  };

  /* ---------------- drawing ---------------- */

  const headTag = (p: RoomProjection, a: Actor, size = 13): Tag => {
    const at = worldToScreen(a.x, a.y, p, a.z + (82 + (a.eating ? 32 : 0)) * a.look.heightScale);
    return { x: at.x, y: at.y, text: a.name, color: a.tagColor, size };
  };

  const cellScene = (view: PitView, floor: number, list: Actor[], now: number, time: number): CellScene => {
    const z = slabHeight(view, floor, now);
    const here = view.slab.where === "HERE" && view.slab.floor === floor;
    const left = (view.slab.nextAt ?? Infinity) - now;
    const blink = Math.sin(time * 0.012) > 0;
    const coming = !here && view.phase === "FEED" && view.slab.floor === floor && left < 3500;
    return {
      floor,
      actors: z === null ? list : list.map((a) => (a.riding ? { ...a, z: z + 24 } : a)),
      plates,
      slabZ: z,
      lockColor: here
        ? left < 2500
          ? blink
            ? BLOOD
            : "#5a1512"
          : left < 4500
            ? AMBER
            : SIGNAL
        : "#5c5d54",
      rimColor: here
        ? left < 2500 && blink
          ? BLOOD
          : SIGNAL
        : coming
          ? blink
            ? AMBER
            : "#5e4c18"
          : "#2c3028",
      winch:
        { progress: 0, done: false, angle: winchAngle },
      noise,
      time,
    };
  };

  const drawBubbles = (view: PitView, list: Actor[], now: number, placed: Placed[]) => {
    const minY = view.phase === "LIFT" ? (width < 640 && !view.me.alive ? 244 : 180) : view.phase === "FEED" ? 130 : 60;
    const latest = new Map<string, (typeof view.chat)[number]>();
    for (const line of view.chat)
      if (now - line.at < BUBBLE_MS && line.floor >= 0) latest.set(line.fromId, line);
    const myFloor = shownFloor(view, watched);
    for (const line of latest.values()) {
      const alpha = (BUBBLE_MS - (now - line.at)) / 700;
      const a = list.find((p) => p.id === line.fromId);
      if (a) {
        const at = worldToScreen(a.x, a.y, proj, a.z + 100 * a.look.heightScale);
        drawBubble(ctx, at.x, at.y, line.text, alpha, width, undefined, placed, minY);
      } else if (view.phase === "FEED" && line.floor > 0 && line.floor !== myFloor) {
        // A voice from another cell travels through the shaft
        const above = line.floor < myFloor;
        const at = worldToScreen(0, above ? -120 : 30, proj, above ? 170 : 0);
        const text = `${above ? "▲" : "▼"} ${line.fromName}: ${line.text}`;
        drawBubble(ctx, at.x, at.y, text, alpha, width, "#4d4a3f", placed, minY);
      }
    }
  };

  const drawParticles = (perf: number) => {
    dust = dust.filter((d) => perf - d.born < 850);
    for (const d of dust) {
      const t = Math.max(0, (perf - d.born) / 1000);
      const drag = (1 - Math.exp(-3 * t)) / 3;
      const p = worldToScreen(d.x + d.vx * drag, d.y + d.vy * drag, proj, d.z + d.vz * t);
      ctx.fillStyle = `rgba(172,170,152,${0.34 * (1 - t / 0.85)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, d.size * (1 + t * 2) * p.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    floats = floats.filter((f) => perf - f.born < 1300);
    ctx.textAlign = "center";
    for (const f of floats) {
      const t = clamp01((perf - f.born) / 1300);
      const p = worldToScreen(f.x, f.y, proj, 122 + t * 46);
      ctx.globalAlpha = 1 - t * t;
      ctx.font = font(400, 25, "display");
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(8,9,8,0.9)";
      ctx.strokeText(f.text, p.x, p.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  };

  const renderCell = (view: PitView, now: number, perf: number, dt: number) => {
    const floor = shownFloor(view, watched);
    actors = gather(view, floor, now, dt);
    if (view.phase === "FEED" && actors.some((a) => a.cranking)) winchAngle += dt * 4.2;

    peekAmount += ((context.peeking ? 1 : 0) - peekAmount) * (1 - Math.exp(-8 * dt));
    if (peekAmount < 0.01) peekAmount = 0;
    stepCamera(cam, self.x, self.y, context.peeking, width < height, dt);
    proj = cellProjection(width, height, cam);

    const scene = cellScene(view, floor, actors, now, perf);
    const belowTags: Tag[] = [];
    const slabBlocks = scene.slabZ !== null && scene.slabZ > -120 && scene.slabZ < 270;
    let inside: (() => void) | undefined;
    if (peekAmount > 0 && !slabBlocks && floor < view.floors) {
      const below = gather(view, floor + 1, now, dt);
      const bScene = cellScene(view, floor + 1, below, now, perf);
      // A slab still high above them is what we are looking past, not at
      if (bScene.slabZ !== null && bScene.slabZ > 120) bScene.slabZ = null;
      inside = () => {
        const bp = drawCellBelow(ctx, proj, bScene, peekAmount);
        for (const a of bScene.actors) belowTags.push({ ...headTag(bp, a, 12), color: AMBER });
      };
    }
    drawCell(ctx, proj, scene, "rgba(184,201,74,0.8)", inside);

    if (inside) {
      // Everything but the hole drops back
      const ring = holeRing(proj);
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.moveTo(ring[0].x, ring[0].y);
      for (const p of ring) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = `rgba(4,5,4,${0.42 * peekAmount})`;
      ctx.fill("evenodd");
    }
    const warning = view.slab.where !== "HERE" && scene.rimColor !== "#2c3028";
    drawAtmosphericLighting(ctx, width, height, proj, motes, perf, warning);
    drawParticles(perf);

    let named = scene.actors;
    if (view.twist === "BLACKOUT" && view.phase === "FEED" && view.me.alive) {
      const at = worldToScreen(self.x + self.ox, self.y + self.oy, proj, 30);
      drawBlackout(ctx, width, height, at.x, at.y, 175 * at.scale);
      named = named.filter((a) => a.isSelf || Math.hypot(a.x - self.x, a.y - self.y) < 105);
    } else drawTags(ctx, belowTags);
    if (view.phase === "WAKE") return;
    drawBubbles(view, named, now, drawTags(ctx, named.map((a) => headTag(proj, a))));
  };

  /** Thrown inmate: shoved to the edge, over it, and down. */
  const thrownBody = (view: PitView, thrown: PlayerView, since: number): { body: Actor; airborne: boolean } => {
    if (thrownFrom?.id !== thrown.id) {
      thrownFrom = { id: thrown.id, ...(spotOf(view, thrown.id) ?? { x: 0, y: 40 }) };
    }
    const from = thrownFrom;
    const side = from.x >= 0 ? 1 : -1;
    const edge = { x: side * 60 + from.x * 0.35, y: 188 };
    const push = ease(clamp01((since - RECKON.THROW.PUSH_AT) / (RECKON.THROW.FALL_AT - RECKON.THROW.PUSH_AT)));
    const f = Math.max(0, (since - RECKON.THROW.FALL_AT) / 1000);
    return {
      airborne: f > 0,
      body: {
        id: thrown.id,
        name: thrown.name,
        x: from.x + (edge.x - from.x) * push + side * f * 26,
        y: from.y + (edge.y - from.y) * push + Math.min(f, 0.2) * 90,
        z: f > 0 ? 34 * Math.min(f * 5, 1) - 270 * f * f : 0,
        facing: "DOWN",
        walking: false,
        walk: 0,
        look: lookOf(thrown),
        eating: false,
        eatProgress: 0,
        cranking: false,
        riding: false,
        stunned: false,
        isSelf: thrown.id === view.me.id,
        tagColor: "#ef6a5f",
        spin: f * 5.2 * side,
        shrink: Math.max(0.12, 1 - f * 0.5),
      },
    };
  };

  const renderLift = (view: PitView, now: number, perf: number, dt: number) => {
    const report = view.report;
    const reckoning = view.phase === "RECKONING";
    const since = now - view.phaseStartedAt;
    let strained = !!report && report.load !== "HOLDS" && view.phase !== "ENDED";
    const { PUSH_AT, FALL_AT, CLIMB_AT, CLIMB_MS } = report?.thrownId ? RECKON.THROW : RECKON.CALM;
    actors = gather(view, ROOM.LIFT_FLOOR, now, dt);

    let speed = strained ? 7 : 26;
    if (reckoning && report) {
      const t = since - CLIMB_AT;
      speed = 6;
      if (t > 0 && report.outcome === "WRONG") {
        speed = t < 700 ? -150 * (1 - t / 700) : 0;
        if (t < 700) cam.shake = Math.max(cam.shake, 0.8);
      } else if (t > 0) {
        strained = false;
        const total = LEVEL_PX * Math.max(1, report.climbed);
        // sin() integrates to 2/pi, so this covers exactly the climbed levels
        speed = t < CLIMB_MS ? (total / (CLIMB_MS / 1000)) * (Math.PI / 2) * Math.sin((t / CLIMB_MS) * Math.PI) : 6;
        if (t < 400) cam.shake = Math.max(cam.shake, 0.6);
      }
    }
    scroll += speed * dt;
    if (strained && Math.random() < dt * 0.9) cam.shake = Math.max(cam.shake, 0.22);
    stepCamera(cam, 0, 0, false, false, dt);
    proj = liftProjection(width, height, cam);

    let falling: Actor | null = null;
    const thrown = reckoning ? view.players.find((p) => p.id === report?.thrownId) : undefined;
    if (thrown) {
      actors = actors.filter((a) => a.id !== thrown.id);
      const { body, airborne } = thrownBody(view, thrown, since);
      if (!airborne) actors = [...actors, body];
      else if (since < FALL_AT + 1900) falling = body;
      if (since > PUSH_AT && since < PUSH_AT + 60) cam.shake = Math.max(cam.shake, 0.7);
    }

    ctx.save();
    const tilt = strained ? 0.022 + Math.sin(perf * 0.0043) * 0.007 : 0;
    ctx.translate(proj.cx, 0);
    ctx.rotate(Math.sin(perf * 0.0011) * 0.006 + tilt);
    ctx.translate(-proj.cx, 0);
    drawLift(ctx, width, height, proj, {
      actors,
      falling,
      scroll,
      strain: strained ? 1 : 0,
      time: perf,
      noise,
      selectedId: getProps().selectedId ?? null,
      bones: report ? Math.min(12, report.plates) : 3,
    });

    const size = width < 500 ? 12 : 13;
    // Once the verdict card is up, names behind it are only noise
    const placed = view.phase === "LIFT" || (reckoning && since < PUSH_AT) ? drawPointing(view, size) : [];
    drawParticles(perf);
    if (view.phase === "LIFT") drawBubbles(view, actors, now, placed);
    ctx.restore();

    const left = view.phaseEndsAt - now;
    if (reckoning && left < 1500 && !view.winner) {
      drawSedationGasOverlay(ctx, width, height, clamp01(1 - left / 1500), perf);
    }
  };

  const drawPointing = (view: PitView, size: number) => {
    const counts = new Map<string, number>();
    const pointers = view.players.filter((p) => p.point && p.point !== "NOBODY");
    for (const p of pointers) counts.set(p.point!, (counts.get(p.point!) ?? 0) + 1);
    const top = Math.max(0, ...counts.values());
    const leaders = [...counts].filter(([, n]) => n === top);
    const doomed = leaders.length === 1 && top >= view.fingersNeeded ? leaders[0][0] : null;
    for (const p of pointers) {
      const from = actors.find((a) => a.id === p.id);
      const to = actors.find((a) => a.id === p.point);
      if (from && to)
        drawAccusingArm(ctx, proj, from, to, from.isSelf ? "MINE" : to.id === doomed ? "DOOMED" : "NORMAL");
    }
    const selected = getProps().selectedId;
    return drawTags(
      ctx,
      actors.map((a) => ({
        ...headTag(proj, a, size),
        color: a.id === selected ? AMBER : a.tagColor,
        count: counts.get(a.id),
        doomed: a.id === doomed,
      }))
    );
  };

  const renderTitle = (perf: number, dt: number) => {
    stepCamera(cam, 0, 0, false, false, dt);
    proj = cellProjection(width, height, cam);
    if (width > height) proj.cx = width * 0.6;
    // 16 s loop: the slab sinks in, waits, and drops away
    const t = (perf / 1000) % 16;
    const z =
      t < 4 ? SLAB_DROP * (1 - ease(t / 4)) : t < 12 ? 0 : t < 15 ? -SLAB_DROP * ease((t - 12) / 3) : null;
    const inmate = (look: number, x: number, y: number, facing: PlayerFacing): Actor => ({
      id: String(look),
      name: "",
      x,
      y,
      z: 0,
      facing,
      walking: false,
      walk: perf * 0.0017 + look,
      look: INMATE_ARCHETYPES[look],
      eating: false,
      eatProgress: 0,
      cranking: false,
      riding: false,
      stunned: false,
      isSelf: false,
      tagColor: BONE,
    });
    actors = [inmate(3, -40, -122, "DOWN"), inmate(2, 34, 142, "UP")];
    drawCell(
      ctx,
      proj,
      {
        floor: 0,
        actors,
        plates: TITLE_PLATES,
        slabZ: z,
        lockColor: AMBER,
        rimColor: "#2c3028",
        winch: { progress: 0, done: false, angle: 0.5 },
        noise,
        time: perf,
      },
      SIGNAL
    );
    drawAtmosphericLighting(ctx, width, height, proj, motes, perf, false);
  };

  const frame = (perf: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (perf - last) / 1000));
    last = perf;
    const view = getProps().view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0c0d0b";
    ctx.fillRect(0, 0, width, height);

    if (!view) {
      seenView = null;
      roomKey = "";
      renderTitle(perf, dt);
      drawEdgeVignette(ctx, width, height, 0);
      return;
    }
    if (view !== seenView) absorb(view);
    const now = getServerNow();
    if (!getProps().inputEnabled && (keys.size || held.USE || held.JAM)) release();
    if (view.me.alive) {
      watched = null;
      stepSelf(view, now, dt);
    } else setContext({ ...IDLE_CONTEXT, watching: view.phase === "FEED" ? shownFloor(view, watched) : null });

    if (isLiftPhase(view)) renderLift(view, now, perf, dt);
    else renderCell(view, now, perf, dt);

    const low = view.me.alive && view.phase !== "LOBBY" && view.me.life <= 30;
    drawEdgeVignette(ctx, width, height, low ? 0.42 + Math.sin(perf * 0.005) * 0.16 : 0);
    if (view.phase === "WAKE") {
      // Coming round after the gas
      const t = clamp01((now - view.phaseStartedAt) / 1600);
      ctx.fillStyle = `rgba(6,7,5,${1 - t})`;
      ctx.fillRect(0, 0, width, height);
    }
  };
  raf = requestAnimationFrame(frame);

  return {
    hold,
    ride,
    shove,
    forge,
    pull,
    plant,
    weigh,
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
