"use client";

import React, { useEffect, useRef } from "react";
import { extrapolationSec, isLiveMoving } from "@/lib/livePositions";
import {
  BOT_CALLSIGNS,
  CELL_WORLD,
  GAME_CONFIG,
  SLAB_DISH_CATALOG,
  clampToCellWalkable,
  dishNormToWorld,
  formatFloorCode,
  generateCircularBanquet,
  getTablePerimeterSpot,
} from "@/config/game";
import type {
  ClientMessageView,
  ClientPlayerView,
  ClientRoomState,
  ClientSlabDishView,
  GameActions,
  LiveRemotePosition,
  PlayerFacing,
} from "@/types/game";
import {
  computeRoomProjection,
  computeSmartRoomCamera,
  facingToward,
  getNearestReachableDish,
  isDishReachable,
  isNearTable,
  moveWithCellCollisions,
  screenToWorld,
  worldToScreen,
  type RoomProjection,
  type SmartCameraState,
} from "@/components/game/cellPhysics";
import { pitAudio } from "@/lib/audio";
import {
  INMATE_ARCHETYPES,
  resolveInmateAppearance,
  type InmateAppearance,
} from "@/components/game/inmateAppearance";

export type ConcreteCellMode = "TITLE" | "LOBBY" | "MATCH";

export interface ConcreteCellCanvasProps {
  mode: ConcreteCellMode;
  room: ClientRoomState | null;
  actions?: GameActions;
  now: number;
  projectedLobbyBots?: readonly { id: string; nickname: string; slotIndex: number }[];
  onNearestDishChange?: (dishId: string | null) => void;
  livePositionsRef?: React.RefObject<Map<string, LiveRemotePosition>>;
  className?: string;
}

interface FloatingText {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  bornAt: number;
  lifeMs: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  bornAt: number;
  lifeMs: number;
}

interface DustMote {
  x: number;
  y: number;
  speed: number;
  radius: number;
  alpha: number;
  phase: number;
}

interface PendingTableAction {
  kind: "EAT" | "HOARD" | "CLOCHE" | "SHOVE" | "BRAWL" | "SCRAPE" | "PASS_DOWN" | "REST";
  dishId?: string;
  targetX: number;
  targetY: number;
}

interface LocalAvatarState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: PlayerFacing;
  walking: boolean;
  wasWalking: boolean;
  lastSentFacing: PlayerFacing;
  lastShovedUntil: number;
  walkCycle: number;
  lastFloor: number;
  lastPhase: string;
  target: { x: number; y: number } | null;
  pendingAction: PendingTableAction | null;
}

interface RemoteAvatarSmoothState {
  x: number;
  y: number;
  facing: PlayerFacing;
  walkCycle: number;
}

function stepRemoteAvatar(
  otherMap: Map<string, RemoteAvatarSmoothState>,
  playerId: string,
  isBot: boolean,
  fallbackX: number,
  fallbackY: number,
  fallbackFacing: PlayerFacing,
  liveMap: Map<string, LiveRemotePosition> | null | undefined,
  expectedFloor: number,
  perfNow: number,
  dt: number
): { x: number; y: number; facing: PlayerFacing; walkCycle: number; isWalking: boolean } {
  const live = !isBot && liveMap ? liveMap.get(playerId) : undefined;
  const hasLive = live !== undefined && live.floor === expectedFloor;

  let targetX = fallbackX;
  let targetY = fallbackY;
  let targetFacing: PlayerFacing = fallbackFacing;
  let liveMoving = false;

  if (hasLive && live) {
    targetFacing = live.facing;
    liveMoving = isLiveMoving(live, perfNow);
    if (Math.hypot(live.vx, live.vy) > 6) {
      // Short dead-reckoning so avatars glide between packets without overshooting walls
      const ageSec = extrapolationSec(live, perfNow);
      const predicted = moveWithCellCollisions(
        live.x,
        live.y,
        live.vx * ageSec,
        live.vy * ageSec
      );
      targetX = predicted.x;
      targetY = predicted.y;
    } else {
      targetX = live.x;
      targetY = live.y;
    }
  }

  let other = otherMap.get(playerId);
  if (!other) {
    other = {
      x: targetX,
      y: targetY,
      facing: targetFacing,
      walkCycle: 0,
    };
    otherMap.set(playerId, other);
  }

  const dx = targetX - other.x;
  const dy = targetY - other.y;
  const dist = Math.hypot(dx, dy);

  let isWalking = false;
  if (dist > 220) {
    // Teleport/spawn snap so avatars never streak across the concrete room
    other.x = targetX;
    other.y = targetY;
    other.facing = targetFacing;
  } else if (dist > 2) {
    const alpha = 1 - Math.exp(-16 * dt);
    other.x += dx * alpha;
    other.y += dy * alpha;
    other.walkCycle += dt * 9.2;
    other.facing = liveMoving ? targetFacing : facingToward(other.x, other.y, targetX, targetY);
    isWalking = true;
  } else {
    other.x = targetX;
    other.y = targetY;
    other.facing = targetFacing;
    isWalking = liveMoving;
    if (liveMoving) {
      other.walkCycle += dt * 9.2;
    }
  }

  return {
    x: other.x,
    y: other.y,
    facing: other.facing,
    walkCycle: other.walkCycle,
    isWalking,
  };
}

function isDrinkItem(dish: ClientSlabDishView): boolean {
  return (
    dish.itemCategory === "DRINK" ||
    dish.kind === "BLACK_COFFEE" ||
    dish.kind === "BONE_TONIC" ||
    dish.kind === "BITTER_TEA"
  );
}

const TITLE_SHOWCASE_DISHES: ClientSlabDishView[] = generateCircularBanquet(
  1,
  Array.from({ length: 8 }, (_, idx) => ({
    id: `title-${idx}`,
    label: BOT_CALLSIGNS[idx % BOT_CALLSIGNS.length] ?? `UNIT-${idx + 1}`,
    dishKind: SLAB_DISH_CATALOG[idx % SLAB_DISH_CATALOG.length].kind,
  })),
  3
).map((d, idx) => ({
  id: d.id,
  kind: d.kind,
  label: d.label,
  normX: d.normX,
  normY: d.normY,
  hungerGain: d.hungerGain,
  hpGain: d.hpGain,
  panicDelta: d.panicDelta,
  eaten: idx === 2 || idx === 5,
  ownerLabel: d.ownerLabel,
  isOwnDish: idx === 0,
  itemCategory: d.itemCategory,
  energyGain: d.energyGain,
  trustDelta: d.trustDelta,
}));

const HEX_SEGMENTS = 6; // regular flat-top hexagonal shaft + slab

function buildHexRingPoints(
  rx: number,
  ry: number,
  proj: RoomProjection,
  z = 0,
  segments = HEX_SEGMENTS
): { x: number; y: number; wx: number; wy: number; angle: number }[] {
  const pts: { x: number; y: number; wx: number; wy: number; angle: number }[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const wx = Math.cos(angle) * rx;
    const wy = Math.sin(angle) * ry;
    const p = worldToScreen(wx, wy, proj, z);
    pts.push({ x: p.x, y: p.y, wx, wy, angle });
  }
  return pts;
}

function buildConcreteNoisePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = 160;
  tile.height = 160;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  const img = tctx.createImageData(160, 160);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = Math.floor((Math.random() - 0.5) * 42);
    data[i] = 128 + n;
    data[i + 1] = 132 + n;
    data[i + 2] = 124 + n;
    data[i + 3] = 28 + Math.floor(Math.random() * 20);
  }
  tctx.putImageData(img, 0, 0);

  // Subtle pitting specks & hairline pores
  for (let i = 0; i < 65; i++) {
    tctx.fillStyle = Math.random() > 0.5 ? "rgba(8,10,8,0.22)" : "rgba(210,214,198,0.08)";
    tctx.fillRect(
      Math.random() * 160,
      Math.random() * 160,
      1 + Math.random() * 2,
      1 + Math.random() * 2
    );
  }

  return ctx.createPattern(tile, "repeat");
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  pts: readonly { x: number; y: number }[],
  fill?: string | CanvasGradient,
  stroke?: string,
  lineWidth = 1
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function ConcreteCellCanvas({
  mode,
  room,
  actions,
  now,
  projectedLobbyBots = [],
  onNearestDishChange,
  livePositionsRef,
  className = "",
}: ConcreteCellCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roomRef = useRef<ClientRoomState | null>(room);
  const actionsRef = useRef<GameActions | undefined>(actions);
  const nowRef = useRef<number>(now);
  const modeRef = useRef<ConcreteCellMode>(mode);
  const projectedBotsRef = useRef(projectedLobbyBots);
  const onNearestDishChangeRef = useRef(onNearestDishChange);
  const livePositionsRefObj = useRef(livePositionsRef);

  roomRef.current = room;
  actionsRef.current = actions;
  nowRef.current = now;
  modeRef.current = mode;
  projectedBotsRef.current = projectedLobbyBots;
  onNearestDishChangeRef.current = onNearestDishChange;
  livePositionsRefObj.current = livePositionsRef;

  const keysRef = useRef<Set<string>>(new Set());
  const hoverDishIdRef = useRef<string | null>(null);
  const hoverClocheRef = useRef<boolean>(false);
  const hoverCellmateIdRef = useRef<string | null>(null);
  const hoverHoleRef = useRef<boolean>(false);
  const hoverBunkRef = useRef<boolean>(false);
  const lastNearestDishIdRef = useRef<string | null>(null);
  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const camRef = useRef<SmartCameraState>({
    x: 0,
    y: 0,
    shake: 0,
    shakeX: 0,
    shakeY: 0,
  });
  const localAvatarRef = useRef<LocalAvatarState>({
    x: CELL_WORLD.SPAWN_SLOTS[0].x,
    y: CELL_WORLD.SPAWN_SLOTS[0].y,
    vx: 0,
    vy: 0,
    facing: "UP",
    walking: false,
    wasWalking: false,
    lastSentFacing: "UP",
    lastShovedUntil: 0,
    walkCycle: 0,
    lastFloor: 0,
    lastPhase: "",
    target: null,
    pendingAction: null,
  });
  const otherAvatarsRef = useRef<Map<string, RemoteAvatarSmoothState>>(new Map());
  const prevRenderScopeRef = useRef<string>("");
  const lastProjRef = useRef<RoomProjection | null>(null);
  const floatingTextsRef = useRef<FloatingText[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const nextFxIdRef = useRef<number>(1);
  const slabArrivalStampRef = useRef<{ key: string; enteredAt: number }>({
    key: "",
    enteredAt: 0,
  });
  const prevAlarmRef = useRef<number | null>(null);
  const prevStrikeStampRef = useRef<number>(0);
  const prevCellmateSnapRef = useRef<{ id: string; hp: number; shovedUntil: number } | null>(null);

  const spawnFloatingText = (
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    lifeMs = 1500
  ) => {
    floatingTextsRef.current.push({
      id: nextFxIdRef.current++,
      x,
      y,
      z,
      text,
      color,
      bornAt: performance.now(),
      lifeMs,
    });
  };

  const spawnBurst = (
    x: number,
    y: number,
    z: number,
    color: string,
    count: number,
    spread = 60
  ) => {
    const bornAt = performance.now();
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * spread;
      particlesRef.current.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.75,
        vz: 24 + Math.random() * 48,
        size: 1.5 + Math.random() * 2.8,
        color,
        bornAt,
        lifeMs: 420 + Math.random() * 380,
      });
    }
  };

  const triggerScrapeFeedback = (av: LocalAvatarState, r: ClientRoomState) => {
    const crowbarBonus =
      r.self.item === "CROWBAR" && r.self.itemChargesLeft > 0
        ? GAME_CONFIG.SCRAPE_CROWBAR_BONUS
        : 0;
    const gain = GAME_CONFIG.SCRAPE_HUNGER_GAIN + crowbarBonus;
    pitAudio.playScrapeGrate();
    camRef.current.shake = Math.max(camRef.current.shake, 0.32);
    spawnBurst(0, 0, 24, "#858479", 10, 50);
    spawnFloatingText(av.x, av.y, 76, `+${gain} HGR SCRAP`, "#D4A72C");
  };

  const formatConsumeFloat = (dish: ClientSlabDishView): { text: string; color: string } => {
    if (isDrinkItem(dish)) {
      const pot = (dish.effectivePotencyPct ?? 100) / 100;
      const parts: string[] = [];
      if ((dish.energyGain ?? 0) > 0) parts.push(`+${Math.round((dish.energyGain ?? 0) * pot)} ENR`);
      if (dish.hpGain > 0) parts.push(`+${Math.round(dish.hpGain * pot)} HP`);
      if ((dish.trustDelta ?? 0) > 0) parts.push(`+${Math.round((dish.trustDelta ?? 0) * pot)} TRST`);
      return {
        text: parts.join(" · ") || dish.label,
        color: dish.kind === "BITTER_TEA" ? "#B8C94A" : "#D4A72C",
      };
    }
    const enr = dish.energyGain ?? 0;
    return {
      text: enr > 0 ? `+${dish.hungerGain} HGR · +${enr} ENR` : `+${dish.hungerGain} HGR`,
      color: "#B8C94A",
    };
  };

  const triggerRestFeedback = (av: LocalAvatarState) => {
    pitAudio.playClick();
    spawnBurst(av.x, av.y, 18, "#D4A72C", 8, 36);
    spawnFloatingText(av.x, av.y, 76, `+${GAME_CONFIG.BUNK_REST_ENERGY} ENR REST`, "#D4A72C");
  };

  const triggerPassDownFeedback = (av: LocalAvatarState) => {
    pitAudio.playClick();
    spawnBurst(0, 0, 4, "#D4A72C", 10, 42);
    spawnFloatingText(av.x, av.y, 76, `PASSED (+${GAME_CONFIG.TRUST_PASS_DOWN} TRST)`, "#B8C94A");
  };

  const triggerShoveFeedback = (targetX: number, targetY: number) => {
    pitAudio.playShoveThud();
    camRef.current.shake = Math.max(camRef.current.shake, 0.65);
    spawnBurst(targetX, targetY, 30, "#858479", 12, 65);
    spawnFloatingText(
      targetX,
      targetY,
      82,
      `SHOVE -${GAME_CONFIG.SHOVE_DROP_DMG} HP`,
      "#D4A72C"
    );
  };

  const triggerBrawlFeedback = (targetX: number, targetY: number) => {
    pitAudio.playBrawlImpact();
    camRef.current.shake = Math.max(camRef.current.shake, 0.85);
    spawnBurst(targetX, targetY, 32, "#C62828", 16, 78);
    spawnBurst(targetX, targetY, 26, "#7A1919", 10, 52);
    spawnFloatingText(
      targetX,
      targetY,
      84,
      `BRAWL -${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP`,
      "#C62828"
    );
  };

  // Trigger camera shake & crumbs when slab locks onto player's floor or alarm trips
  useEffect(() => {
    if (!room) return;
    if (
      room.slab.weightAlarmAt !== null &&
      room.slab.weightAlarmAt !== prevAlarmRef.current
    ) {
      camRef.current.shake = Math.max(camRef.current.shake, 0.7);
      prevAlarmRef.current = room.slab.weightAlarmAt;
    }
  }, [room?.slab.weightAlarmAt]);

  // Trigger blood particles & shake when cellmate takes melee hit from hotkey [X] or strike
  useEffect(() => {
    if (!room || mode !== "MATCH" || !room.cellmate) {
      prevCellmateSnapRef.current = null;
      return;
    }
    const cm = room.cellmate;
    const prev = prevCellmateSnapRef.current;
    if (prev && prev.id === cm.id && cm.hp < prev.hp) {
      const other = otherAvatarsRef.current.get(cm.id);
      const tx = other?.x ?? cm.posX;
      const ty = other?.y ?? cm.posY;
      camRef.current.shake = Math.max(camRef.current.shake, 0.65);
      spawnBurst(tx, ty, 30, "#C62828", 12, 68);
    }
    prevCellmateSnapRef.current = {
      id: cm.id,
      hp: cm.hp,
      shovedUntil: cm.shovedUntil ?? 0,
    };
  }, [room?.cellmate?.id, room?.cellmate?.hp, room?.cellmate?.shovedUntil, mode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (
        key === "w" ||
        key === "a" ||
        key === "s" ||
        key === "d" ||
        key === "arrowup" ||
        key === "arrowdown" ||
        key === "arrowleft" ||
        key === "arrowright"
      ) {
        e.preventDefault();
        keysRef.current.add(key);
        localAvatarRef.current.target = null;
        localAvatarRef.current.pendingAction = null;
        return;
      }

      const r = roomRef.current;
      const acts = actionsRef.current;
      if (!r || !acts || modeRef.current !== "MATCH" || !r.self.alive) return;

      const av = localAvatarRef.current;

      // LOCKDOWN central hole free PASS RATION DOWN
      if (r.phase === "LOCKDOWN") {
        if (
          key === "g" &&
          r.self.pocketRations > 0 &&
          r.self.floor < r.totalFloors
        ) {
          e.preventDefault();
          triggerPassDownFeedback(av);
          void acts.passRationDown?.();
        }
        return;
      }

      if (r.phase !== "DROP" || r.slab.currentFloor !== r.self.floor) {
        return;
      }

      if (key === "e") {
        if (r.slab.rationsRemaining > 0) {
          const hovered = r.slab.tableDishes.find(
            (d) => d.id === hoverDishIdRef.current && isDishReachable(av.x, av.y, d)
          );
          const dish =
            hovered ?? getNearestReachableDish(av.x, av.y, r.slab.tableDishes);
          if (dish) {
            e.preventDefault();
            pitAudio.playEat();
            spawnBurst(
              dishNormToWorld(dish.normX, dish.normY).x,
              dishNormToWorld(dish.normX, dish.normY).y,
              26,
              "#D4A72C",
              10,
              45
            );
            const ft = formatConsumeFloat(dish);
            spawnFloatingText(av.x, av.y, 76, ft.text, ft.color);
            void acts.takeRation(dish.id);
          }
        } else if (!r.slab.scrapedThisDrop) {
          e.preventDefault();
          triggerScrapeFeedback(av, r);
          void acts.scrapeTray?.();
        }
      } else if (key === "r") {
        const hovered = r.slab.tableDishes.find(
          (d) => d.id === hoverDishIdRef.current && isDishReachable(av.x, av.y, d)
        );
        const dish =
          hovered ?? getNearestReachableDish(av.x, av.y, r.slab.tableDishes);
        if (dish) {
          e.preventDefault();
          pitAudio.playClick();
          spawnFloatingText(av.x, av.y, 78, "POCKETED (ALARM!)", "#E4E0D3");
          void acts.hoardRation(dish.id);
        }
      } else if (key === "g") {
        if (r.smugglerEnabled && r.slab.contrabandIntact && isNearTable(av.x, av.y)) {
          e.preventDefault();
          pitAudio.playContrabandBreach();
          camRef.current.shake = Math.max(camRef.current.shake, 0.55);
          spawnBurst(0, 0, 32, "#D4A72C", 16, 70);
          spawnFloatingText(0, 0, 82, "CLOCHE BREACHED!", "#D4A72C");
          void acts.crackContrabandTray();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const handleBlur = () => {
      keysRef.current.clear();
    };

    // A hidden tab stops rendering, so the frame loop cannot send the stop packet
    const handleVisibility = () => {
      if (!document.hidden) return;
      keysRef.current.clear();
      const av = localAvatarRef.current;
      if (!av.wasWalking) return;
      av.walking = false;
      av.wasWalking = false;
      av.vx = 0;
      av.vy = 0;
      actionsRef.current?.moveSelf(av.x, av.y, av.facing, 0, 0);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const concretePattern = buildConcreteNoisePattern(ctx);
    const dustMotes: DustMote[] = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.008 + Math.random() * 0.014,
      radius: 0.8 + Math.random() * 1.9,
      alpha: 0.08 + Math.random() * 0.2,
      phase: Math.random() * Math.PI * 2,
    }));

    let width = 1280;
    let height = 720;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(320, rect.width);
      height = Math.max(240, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (perfNow: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (perfNow - lastTime) / 1000));
      lastTime = perfNow;

      const curMode = modeRef.current;
      const r = roomRef.current;
      const wallNow = nowRef.current;
      const av = localAvatarRef.current;

      // Sync spawn when floor changes, match starts, or player gets shoved back
      if (curMode === "TITLE") {
        av.lastPhase = "";
        av.lastFloor = 0;
        av.target = null;
        av.pendingAction = null;
        av.wasWalking = false;
      } else if (r) {
        const floorKey = `${r.phase}:${r.self.floor}:${r.day}`;
        const prevKey = `${av.lastPhase}:${av.lastFloor}`;
        if (av.lastFloor !== r.self.floor && r.self.floor > 0) {
          av.x = r.self.posX;
          av.y = r.self.posY;
          av.vx = 0;
          av.vy = 0;
          av.facing = r.self.facing;
          av.target = null;
          av.pendingAction = null;
          av.lastFloor = r.self.floor;
        } else if (prevKey === ":0" && r.self.posX !== undefined) {
          av.x = r.self.posX;
          av.y = r.self.posY;
          av.vx = 0;
          av.vy = 0;
          av.facing = r.self.facing;
          av.lastFloor = r.self.floor;
        }
        const shovedUntil = r.self.shovedUntil ?? 0;
        // Grace window: the knockback still applies when it reaches us late
        if (shovedUntil > av.lastShovedUntil && wallNow < shovedUntil + 3000) {
          av.x = r.self.posX;
          av.y = r.self.posY;
          av.vx = 0;
          av.vy = 0;
          av.target = null;
          av.pendingAction = null;
          av.lastShovedUntil = shovedUntil;
          actionsRef.current?.moveSelf(av.x, av.y, av.facing, 0, 0);
        }
        // The server drops position rows on reshuffles, so restate where we stand
        if (av.lastPhase !== floorKey && r.self.alive) {
          actionsRef.current?.moveSelf(av.x, av.y, av.facing, 0, 0, true);
          av.lastSentFacing = av.facing;
        }
        av.lastPhase = floorKey;
      }

      // 1. Update Local Player Movement (60 FPS, zero busy lockout)
      const canWalk =
        curMode === "LOBBY" ||
        (curMode === "MATCH" &&
          r !== null &&
          r.self.alive &&
          r.phase !== "ENDED" &&
          wallNow >= r.self.restrainedUntil);

      let moveX = 0;
      let moveY = 0;
      if (canWalk) {
        const keys = keysRef.current;
        if (keys.has("w") || keys.has("arrowup")) moveY -= 1;
        if (keys.has("s") || keys.has("arrowdown")) moveY += 1;
        if (keys.has("a") || keys.has("arrowleft")) moveX -= 1;
        if (keys.has("d") || keys.has("arrowright")) moveX += 1;

        if (moveX === 0 && moveY === 0 && av.target) {
          const dx = av.target.x - av.x;
          const dy = av.target.y - av.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6) {
            moveX = dx / dist;
            moveY = dy / dist;
          } else {
            av.target = null;
            // Execute queued direct-in-room action on arrival
            if (av.pendingAction && r && actionsRef.current) {
              const pa = av.pendingAction;
              av.pendingAction = null;
              av.facing = facingToward(av.x, av.y, 0, 0);
              if (
                pa.kind === "REST" &&
                r.phase === "DROP" &&
                r.slab.currentFloor !== r.self.floor &&
                !r.self.restedToday
              ) {
                av.facing = "UP";
                triggerRestFeedback(av);
                void actionsRef.current.restAtBunk?.();
              } else if (
                pa.kind === "SHOVE" &&
                r.phase === "DROP" &&
                r.self.canAttackCellmate !== false &&
                !r.self.shoveUsedThisDrop
              ) {
                const cm = r.cellmate;
                const tx = cm ? otherAvatarsRef.current.get(cm.id)?.x ?? cm.posX : av.x;
                const ty = cm ? otherAvatarsRef.current.get(cm.id)?.y ?? cm.posY : av.y;
                av.facing = facingToward(av.x, av.y, tx, ty);
                triggerShoveFeedback(tx, ty);
                void actionsRef.current.shoveCellmate?.();
              } else if (
                pa.kind === "BRAWL" &&
                r.phase === "LOCKDOWN" &&
                r.self.canAttackCellmate !== false &&
                !r.self.brawlUsedThisLockdown
              ) {
                const cm = r.cellmate;
                const tx = cm ? otherAvatarsRef.current.get(cm.id)?.x ?? cm.posX : av.x;
                const ty = cm ? otherAvatarsRef.current.get(cm.id)?.y ?? cm.posY : av.y;
                av.facing = facingToward(av.x, av.y, tx, ty);
                triggerBrawlFeedback(tx, ty);
                void actionsRef.current.brawlCellmate?.();
              } else if (
                pa.kind === "PASS_DOWN" &&
                r.phase === "LOCKDOWN" &&
                r.self.pocketRations > 0 &&
                r.self.floor < r.totalFloors
              ) {
                triggerPassDownFeedback(av);
                void actionsRef.current.passRationDown?.();
              } else if (r.phase === "DROP" && r.slab.currentFloor === r.self.floor) {
                if (pa.kind === "EAT" && pa.dishId) {
                  pitAudio.playEat();
                  const d = r.slab.tableDishes.find((it) => it.id === pa.dishId);
                  if (d) {
                    const dw = dishNormToWorld(d.normX, d.normY);
                    spawnBurst(dw.x, dw.y, 26, "#D4A72C", 10, 45);
                    const ft = formatConsumeFloat(d);
                    spawnFloatingText(av.x, av.y, 76, ft.text, ft.color);
                  }
                  void actionsRef.current.takeRation(pa.dishId);
                } else if (pa.kind === "HOARD" && pa.dishId) {
                  pitAudio.playClick();
                  spawnFloatingText(av.x, av.y, 78, "POCKETED (ALARM!)", "#E4E0D3");
                  void actionsRef.current.hoardRation(pa.dishId);
                } else if (pa.kind === "CLOCHE" && r.smugglerEnabled) {
                  pitAudio.playContrabandBreach();
                  camRef.current.shake = Math.max(camRef.current.shake, 0.55);
                  spawnBurst(0, 0, 32, "#D4A72C", 16, 70);
                  spawnFloatingText(0, 0, 82, "CLOCHE BREACHED!", "#D4A72C");
                  void actionsRef.current.crackContrabandTray();
                } else if (
                  pa.kind === "SCRAPE" &&
                  r.slab.rationsRemaining === 0 &&
                  !r.slab.scrapedThisDrop
                ) {
                  triggerScrapeFeedback(av, r);
                  void actionsRef.current.scrapeTray?.();
                }
              }
            }
          }
        }
      }

      const len = Math.hypot(moveX, moveY);
      if (len > 0.01) {
        const nx = moveX / len;
        const ny = moveY / len;
        const speed = CELL_WORLD.MOVE_SPEED;
        const prevX = av.x;
        const prevY = av.y;
        const moved = moveWithCellCollisions(av.x, av.y, nx * speed * dt, ny * speed * dt);
        const actuallyMoved = Math.hypot(moved.x - av.x, moved.y - av.y);
        av.x = moved.x;
        av.y = moved.y;
        av.walking = actuallyMoved > 0.25;
        if (av.walking) {
          av.vx = (av.x - prevX) / dt;
          av.vy = (av.y - prevY) / dt;
          av.walkCycle += dt * 9.5;
          if (Math.abs(nx) > Math.abs(ny)) {
            av.facing = nx >= 0 ? "RIGHT" : "LEFT";
          } else {
            av.facing = ny >= 0 ? "DOWN" : "UP";
          }
          pitAudio.playFootstep();
          actionsRef.current?.moveSelf(av.x, av.y, av.facing, av.vx, av.vy);
          av.lastSentFacing = av.facing;
        } else {
          av.vx = 0;
          av.vy = 0;
          // Pushing against a wall: tell peers we stopped
          if (av.wasWalking) {
            actionsRef.current?.moveSelf(av.x, av.y, av.facing, 0, 0);
          }
        }
      } else {
        av.walking = false;
        av.vx = 0;
        av.vy = 0;
        // Automatically focus on the locked table when standing right next to it
        if (
          curMode === "MATCH" &&
          r &&
          r.phase === "DROP" &&
          r.slab.currentFloor === r.self.floor &&
          isNearTable(av.x, av.y)
        ) {
          av.facing = facingToward(av.x, av.y, 0, 0);
        }
        // Flush stop packet immediately so remote players stop right where we did
        if (av.wasWalking || av.facing !== av.lastSentFacing) {
          actionsRef.current?.moveSelf(av.x, av.y, av.facing, 0, 0);
          av.lastSentFacing = av.facing;
        }
      }
      av.wasWalking = av.walking;

      // Emit nearest reachable / hovered dishId so TacticalCockpit can target TAINTED_CAN (LACE_SLAB)
      let nextNearestDishId: string | null = null;
      if (
        curMode === "MATCH" &&
        r &&
        r.self.alive &&
        r.phase === "DROP" &&
        r.slab.currentFloor === r.self.floor
      ) {
        const hoveredReachable = r.slab.tableDishes.find(
          (d) =>
            !d.eaten &&
            d.id === hoverDishIdRef.current &&
            isDishReachable(av.x, av.y, d)
        );
        const nearest =
          hoveredReachable ?? getNearestReachableDish(av.x, av.y, r.slab.tableDishes);
        nextNearestDishId = nearest?.id ?? null;
      }
      if (nextNearestDishId !== lastNearestDishIdRef.current) {
        lastNearestDishIdRef.current = nextNearestDishId;
        onNearestDishChangeRef.current?.(nextNearestDishId);
      }

      // 2. Smart Dead-Zone Room Camera
      if (curMode === "TITLE") {
        // Gentle slow breathing sway for the Title backdrop
        camRef.current.x = Math.sin(perfNow * 0.00028) * 18;
        camRef.current.y = Math.cos(perfNow * 0.00022) * 10;
      } else {
        computeSmartRoomCamera(camRef.current, av.x, av.y, dt);
      }

      const proj = computeRoomProjection(width, height, camRef.current);
      lastProjRef.current = proj;

      // 3. Determine Slab Vertical Position Animation
      let slabOffsetZ = 0; // 0 = flush at floor level; +Z = overhead; -Z = down shaft abyss
      let slabVisible = false;
      const isMyFloorActive =
        curMode === "MATCH" &&
        r !== null &&
        r.phase === "DROP" &&
        r.self.alive &&
        r.slab.currentFloor === r.self.floor;

      if (curMode === "TITLE") {
        // Start with the banquet Slab resting flush in the center hole (Screenshot 2 hero composition)
        const cycle = (perfNow % 18000) / 18000;
        slabVisible = true;
        if (cycle < 0.72) {
          slabOffsetZ = 0;
        } else if (cycle < 0.86) {
          const p = (cycle - 0.72) / 0.14;
          slabOffsetZ = -(p * p) * 440;
        } else {
          const p = (cycle - 0.86) / 0.14;
          slabOffsetZ = (1 - p * p * (3 - 2 * p)) * 520;
        }
      } else if (curMode === "LOBBY") {
        slabVisible = false;
      } else if (r && r.self.alive) {
        if (r.phase === "DROP" && r.slab.currentFloor === r.self.floor) {
          slabVisible = true;
          const slabKey = `${r.day}:${r.slab.currentFloor}`;
          if (slabArrivalStampRef.current.key !== slabKey) {
            slabArrivalStampRef.current = { key: slabKey, enteredAt: perfNow };
            camRef.current.shake = Math.max(camRef.current.shake, 0.52);
            spawnBurst(0, 0, 6, "#858479", 18, 95);
          }
          const elapsedInFloor = perfNow - slabArrivalStampRef.current.enteredAt;
          const remainingMs = Math.max(0, r.phaseEndsAt - wallNow);
          if (elapsedInFloor < 750) {
            // Physically descend from above the camera into the central shaft hole
            const p = elapsedInFloor / 750;
            const eased = 1 - Math.pow(1 - p, 3);
            slabOffsetZ = (1 - eased) * 580;
          } else if (remainingMs < 550) {
            // Unlock & physically drop downward into the pitch-black abyss
            const p = 1 - remainingMs / 550;
            slabOffsetZ = -Math.pow(p, 2.2) * 420;
          } else {
            slabOffsetZ = 0;
          }
        } else if (r.phase === "PURGE") {
          // Slab rockets back upward through the shaft during Gas Blackout reset
          const p = 1 - Math.max(0, r.phaseEndsAt - wallNow) / GAME_CONFIG.PURGE_MS;
          if (p > 0.25 && p < 0.85) {
            slabVisible = true;
            const up = (p - 0.25) / 0.6;
            slabOffsetZ = -480 + up * 1160;
          }
        } else {
          // PRE_DROP / LOCKDOWN / slab elsewhere: keep abyss open
          slabVisible = false;
        }
      }

      // Check strike effect for camera shake
      if (
        r &&
        r.self.lastAction.includes("STRUCK") &&
        wallNow - prevStrikeStampRef.current > 2500
      ) {
        prevStrikeStampRef.current = wallNow;
        camRef.current.shake = Math.max(camRef.current.shake, 0.8);
      }

      // 4. BEGIN DRAWING
      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep desaturated background void
      ctx.fillStyle = "#080a09";
      ctx.fillRect(0, 0, width, height);

      const floorToRender =
        curMode === "MATCH" && r
          ? r.self.alive
            ? r.self.floor
            : r.activeCctv?.targetFloor ??
              (r.slab.currentFloor > 0 ? r.slab.currentFloor : 1)
          : curMode === "TITLE"
            ? 3
            : 0;

      const renderedFloorView =
        curMode === "MATCH" && r
          ? r.floors.find((f) => f.floor === floorToRender) ?? null
          : null;

      const isAlarmFlashing =
        curMode === "MATCH" &&
        r !== null &&
        r.slab.weightAlarmAt !== null &&
        wallNow - r.slab.weightAlarmAt < 4500 &&
        Math.sin(perfNow * 0.016) > 0;

      const isCctvWatched = Boolean(renderedFloorView?.isCctvWatched);
      const hasBloodDecal = Boolean(renderedFloorView?.hasBloodDecal);
      const isHoistLocked = Boolean(renderedFloorView?.isHoistLocked);
      const isPreDrop = curMode === "MATCH" && r?.phase === "PRE_DROP";
      const activeThermalMode: "SCORCH" | "CRYO_FREEZE" | null =
        curMode === "MATCH" &&
        r !== null &&
        r.self.alive &&
        r.self.pendingThermal &&
        r.phase === "LOCKDOWN"
          ? r.thermalMode === "CRYO_FREEZE"
            ? "CRYO_FREEZE"
            : "SCORCH"
          : null;

      // Draw concrete room architecture (matching Screenshot 2)
      drawConcreteRoomShell(
        ctx,
        proj,
        concretePattern,
        floorToRender,
        isAlarmFlashing,
        isCctvWatched,
        perfNow,
        curMode,
        hasBloodDecal,
        activeThermalMode,
        isPreDrop
      );

      // Draw central rectangular shaft cutout (abyss + steel guide cables)
      const showPassDownPrompt = Boolean(
        curMode === "MATCH" &&
          r &&
          r.phase === "LOCKDOWN" &&
          r.self.alive &&
          r.self.pocketRations > 0 &&
          r.self.floor < r.totalFloors &&
          (hoverHoleRef.current || isNearTable(av.x, av.y))
      );
      drawCentralShaftAbyss(ctx, proj, r, curMode, perfNow, {
        isPreDrop,
        isHoistLocked,
        showPassDownPrompt,
        passDownHovered: hoverHoleRef.current,
      });

      // Back wall concrete bunk bed with interactive V3 REST AT BUNK prompt while waiting
      const canRestAtBunk = Boolean(
        curMode === "MATCH" &&
          r &&
          r.phase === "DROP" &&
          r.slab.currentFloor !== r.self.floor &&
          r.self.alive &&
          !r.self.restedToday
      );
      drawBackConcreteBunk(ctx, proj, {
        canRest: canRestAtBunk,
        hovered: canRestAtBunk && hoverBunkRef.current,
        perfNow,
      });

      // Right wall concrete washbasin sink, mirror, and toilet block
      drawRightWallFixtures(ctx, proj);

      // Collect characters to Y-sort around the table
      const drawEntities: { sortY: number; draw: () => void }[] = [];
      const labelSpots: { x: number; y: number }[] = [];
      const selfIsGlutton = r?.self.subRole === "GLUTTON" || r?.self.role === "GLUTTON";

      // Collect active dishes for table
      const dishesToDraw: ClientSlabDishView[] =
        curMode === "TITLE"
          ? TITLE_SHOWCASE_DISHES
          : r?.slab.tableDishes ?? [];
      const showCloche = Boolean(r?.smugglerEnabled);
      const clocheIntact = showCloche ? r?.slab.contrabandIntact ?? false : false;
      const rationsRemaining =
        curMode === "TITLE"
          ? TITLE_SHOWCASE_DISHES.filter((d) => !d.eaten).length
          : r?.slab.rationsRemaining ?? 0;

      // Draw Slab clipped properly inside the circular hole when dropping below floor level
      const slabDrawEntry = () => {
        if (!slabVisible) return;
        const remainingMs = r ? Math.max(0, r.phaseEndsAt - wallNow) : 12000;
        drawBanquetSlab(
          ctx,
          proj,
          slabOffsetZ,
          dishesToDraw,
          clocheIntact,
          showCloche,
          curMode === "MATCH" && isMyFloorActive,
          remainingMs,
          av,
          hoverDishIdRef.current,
          showCloche && hoverClocheRef.current,
          perfNow,
          r?.self.role === "SMUGGLER" || r?.self.subRole === "SMUGGLER",
          Boolean(r?.slab.scrapedThisDrop),
          rationsRemaining,
          {
            energyGain:
              (r?.self.alignment === "RAVAGERS"
                ? GAME_CONFIG.OVEREAT_RAVAGER_ENERGY
                : GAME_CONFIG.OVEREAT_ORDER_ENERGY) + (selfIsGlutton ? 15 : 0),
            trustLoss: selfIsGlutton
              ? GAME_CONFIG.TRUST_GLUTTON_STEAL_PENALTY
              : GAME_CONFIG.TRUST_STEAL_PENALTY,
          }
        );
      };

      if (slabVisible && slabOffsetZ < 0) {
        // Descending down into (or rising out of) the hexagonal shaft abyss:
        // Clip strictly above the front/lower concrete rim of the floor hole so the slab
        // disappears *into* the hole behind the floor rather than sliding over foreground tiles.
        const isFullyBelowFloor = slabOffsetZ <= -28;
        drawEntities.push({
          sortY: isFullyBelowFloor ? -1000 : -2,
          draw: () => {
            if (slabOffsetZ < -290) return;
            const shaftRx = CELL_WORLD.SHAFT_RADIUS_X + 4;
            const shaftRy = CELL_WORLD.SHAFT_RADIUS_Y + 4;
            const rim = buildHexRingPoints(shaftRx, shaftRy, proj, 0, HEX_SEGMENTS);

            let minXIdx = 0;
            let maxXIdx = 0;
            for (let i = 1; i < rim.length; i++) {
              if (rim[i].x < rim[minXIdx].x) minXIdx = i;
              if (rim[i].x > rim[maxXIdx].x) maxXIdx = i;
            }
            const walkArc = (start: number, end: number, step: 1 | -1) => {
              const out: { x: number; y: number }[] = [];
              let idx = start;
              for (let guard = 0; guard <= rim.length; guard++) {
                out.push(rim[idx]);
                if (idx === end) break;
                idx = (idx + step + rim.length) % rim.length;
              }
              return out;
            };
            const arcA = walkArc(minXIdx, maxXIdx, 1);
            const arcB = walkArc(minXIdx, maxXIdx, -1);
            const avgY = (pts: { y: number }[]) =>
              pts.reduce((sum, p) => sum + p.y, 0) / Math.max(1, pts.length);
            // Pick LOWER (front) arc — the arc with LARGER screen Y!
            const lowerArc = avgY(arcA) >= avgY(arcB) ? arcA : arcB;

            ctx.save();
            ctx.beginPath();
            if (slabOffsetZ <= -65) {
              // Slab + dishes are completely below floor level: clip strictly inside closed hex hole
              ctx.moveTo(rim[0].x, rim[0].y);
              for (let i = 1; i < rim.length; i++) ctx.lineTo(rim[i].x, rim[i].y);
            } else {
              // Top deck/dishes still passing back lip: clip strictly at front/lower rim lip
              // and extend UPWARD so protruding dishes don't pop while front sinks behind floor
              ctx.moveTo(lowerArc[0].x, lowerArc[0].y);
              for (let i = 1; i < lowerArc.length; i++) {
                ctx.lineTo(lowerArc[i].x, lowerArc[i].y);
              }
              const rightPt = lowerArc[lowerArc.length - 1];
              const leftPt = lowerArc[0];
              ctx.lineTo(rightPt.x, rightPt.y - 520);
              ctx.lineTo(leftPt.x, leftPt.y - 520);
            }
            ctx.closePath();
            ctx.clip();

            slabDrawEntry();

            // Smooth abyss darkness veil as slab plunges into the dark shaft
            if (slabOffsetZ < -16) {
              const depthAlpha = Math.min(0.94, (-slabOffsetZ - 16) / 220);
              drawPolygon(ctx, rim, `rgba(4, 6, 5, ${depthAlpha})`);
            }
            ctx.restore();

            // Redraw crisp front steel/concrete rim lip on top of the clipped descending slab
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(lowerArc[0].x, lowerArc[0].y);
            for (let i = 1; i < lowerArc.length; i++) {
              ctx.lineTo(lowerArc[i].x, lowerArc[i].y);
            }
            ctx.strokeStyle = "#3c4239";
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          },
        });
      } else if (slabVisible) {
        // Resting flush at floor level OR descending overhead
        drawEntities.push({ sortY: 0, draw: slabDrawEntry });
      }

      // Reset remote avatar interpolation caches on floor/day/phase transitions
      const renderScopeKey = r ? `${r.phase}:${r.day}:${floorToRender}` : curMode;
      if (prevRenderScopeRef.current !== renderScopeKey) {
        otherAvatarsRef.current.clear();
        prevRenderScopeRef.current = renderScopeKey;
      }
      const liveMap = livePositionsRefObj.current?.current ?? null;

      // Build inmate avatars to draw
      if (curMode === "TITLE") {
        // Exact Screenshot 2 silhouette composition: inmate bent over far side eating + inmate standing foreground
        drawEntities.push({
          sortY: -124,
          draw: () =>
            drawInmateCharacter(ctx, proj, {
              x: 0,
              y: -124,
              facing: "DOWN",
              pose: "EAT",
              nickname: "",
              appearance: INMATE_ARCHETYPES[3], // KOWALSKI (elder coat/mustache)
              walkCycle: perfNow * 0.004,
              isSelf: false,
              showLabel: false,
              restrained: false,
              intimidated: false,
            }),
        });
        drawEntities.push({
          sortY: 146,
          draw: () =>
            drawInmateCharacter(ctx, proj, {
              x: 0,
              y: 146,
              facing: "UP",
              pose: "IDLE",
              nickname: "",
              appearance: INMATE_ARCHETYPES[2], // VARGAS (braids & bandana)
              walkCycle: perfNow * 0.0016,
              isSelf: true,
              showLabel: false,
              restrained: false,
              intimidated: false,
            }),
        });
      } else if (curMode === "LOBBY" && r) {
        // Walkable holding cell showing all humans (60 FPS smooth sync!) + projected bots
        const allLobby: {
          id: string;
          nickname: string;
          isSelf: boolean;
          isBot: boolean;
          x: number;
          y: number;
          facing: PlayerFacing;
          walkCycle: number;
          isWalking: boolean;
        }[] = [];

        r.players.forEach((p, idx) => {
          const fallback =
            CELL_WORLD.LOBBY_SLOTS[idx % CELL_WORLD.LOBBY_SLOTS.length];
          if (p.isSelf) {
            allLobby.push({
              id: p.id,
              nickname: p.nickname,
              isSelf: true,
              isBot: false,
              x: av.x,
              y: av.y,
              facing: av.facing,
              walkCycle: av.walkCycle,
              isWalking: av.walking,
            });
          } else {
            const stepped = stepRemoteAvatar(
              otherAvatarsRef.current,
              p.id,
              p.isBot,
              p.posX ?? fallback.x,
              p.posY ?? fallback.y,
              p.facing ?? fallback.facing,
              liveMap,
              0,
              perfNow,
              dt
            );
            allLobby.push({
              id: p.id,
              nickname: p.nickname,
              isSelf: false,
              isBot: p.isBot,
              x: stepped.x,
              y: stepped.y,
              facing: stepped.facing,
              walkCycle: stepped.walkCycle,
              isWalking: stepped.isWalking,
            });
          }
        });
        projectedBotsRef.current.forEach((pb) => {
          const slot =
            CELL_WORLD.LOBBY_SLOTS[pb.slotIndex % CELL_WORLD.LOBBY_SLOTS.length];
          allLobby.push({
            id: pb.id,
            nickname: pb.nickname,
            isSelf: false,
            isBot: true,
            x: slot.x,
            y: slot.y,
            facing: slot.facing,
            walkCycle: perfNow * 0.0018,
            isWalking: false,
          });
        });

        for (const p of allLobby) {
          drawEntities.push({
            sortY: p.y,
            draw: () =>
              drawInmateCharacter(ctx, proj, {
                x: p.x,
                y: p.y,
                facing: p.facing,
                pose: p.isWalking ? "WALK" : "IDLE",
                nickname: p.nickname,
                appearance: resolveInmateAppearance(p.nickname, p.isSelf),
                walkCycle: p.walkCycle,
                isSelf: p.isSelf,
                showLabel: true,
                restrained: false,
                intimidated: false,
              }),
          });
        }
      } else if (curMode === "MATCH" && r) {
        // Show self + cellmate on player's floor (or spectated CCTV floor if dead)
        const roomInmates: ClientPlayerView[] = r.players.filter(
          (p) => p.floor === floorToRender
        );

        for (const p of roomInmates) {
          let drawX = p.posX;
          let drawY = p.posY;
          let drawFacing = p.facing;
          let drawWalkCycle = perfNow * 0.0018;
          let isWalking = false;

          if (p.isSelf && r.self.alive) {
            drawX = av.x;
            drawY = av.y;
            drawFacing = av.facing;
            drawWalkCycle = av.walkCycle;
            isWalking = av.walking;
          } else {
            const stepped = stepRemoteAvatar(
              otherAvatarsRef.current,
              p.id,
              p.isBot,
              p.posX,
              p.posY,
              p.facing,
              liveMap,
              floorToRender,
              perfNow,
              dt
            );
            drawX = stepped.x;
            drawY = stepped.y;
            drawFacing = stepped.facing;
            drawWalkCycle = stepped.walkCycle;
            isWalking = stepped.isWalking;
          }

          const effectivePose = !p.alive
            ? "DEAD"
            : wallNow < p.restrainedUntil
              ? "RESTRAINED"
              : wallNow < p.poseUntil && (p.pose === "EAT" || p.pose === "STRIKE")
                ? p.pose
                : isWalking
                  ? "WALK"
                  : "IDLE";

          // Restrained violence tactical hover prompt for living cellmate
          let engagePrompt: string | null = null;
          let engageLocked = false;
          if (
            !p.isSelf &&
            p.alive &&
            r.self.alive &&
            p.floor === r.self.floor &&
            hoverCellmateIdRef.current === p.id &&
            (r.phase === "DROP" || r.phase === "LOCKDOWN")
          ) {
            if (r.self.canAttackCellmate === false) {
              engageLocked = true;
              engagePrompt = "FORCE LOCKED";
            } else if (r.self.attackGateReason) {
              engagePrompt = r.self.attackGateReason;
            } else if (r.phase === "DROP" && !r.self.shoveUsedThisDrop) {
              engagePrompt = "[CLICK/X] SHOVE";
            } else if (r.phase === "LOCKDOWN" && !r.self.brawlUsedThisLockdown) {
              engagePrompt = "[CLICK/X] BRAWL";
            }
          }

          // Inmates standing on the same spot get stacked name tags
          const labelLift = labelSpots.filter(
            (spot) => Math.abs(spot.x - drawX) < 44 && Math.abs(spot.y - drawY) < 16
          ).length;
          labelSpots.push({ x: drawX, y: drawY });

          drawEntities.push({
            sortY: drawY,
            draw: () =>
              drawInmateCharacter(ctx, proj, {
                x: drawX,
                y: drawY,
                labelLift,
                facing: drawFacing,
                pose: effectivePose,
                nickname: p.nickname,
                appearance: resolveInmateAppearance(p.nickname, p.isSelf),
                walkCycle: drawWalkCycle,
                isSelf: p.isSelf,
                showLabel: true,
                restrained: wallNow < p.restrainedUntil,
                intimidated: wallNow < p.intimidatedUntil,
                bloodStained: Boolean(p.bloodStained),
                scar: p.scar ?? null,
                engagePrompt,
                engageLocked,
                repTier: p.repTier,
                shorted: p.alive && Boolean(p.shortedToday),
                perfNow,
              }),
          });
        }
      }

      // Y-sort entities around the central table for realistic depth occlusion
      drawEntities.sort((a, b) => a.sortY - b.sortY);
      for (const item of drawEntities) {
        item.draw();
      }

      // Overhead warm/cold volumetric light shafts & drifting dust motes
      drawAtmosphericLighting(
        ctx,
        width,
        height,
        proj,
        dustMotes,
        perfNow,
        isAlarmFlashing,
        isPreDrop
      );

      // Update & render crumbs / impact particles
      const aliveParticles: Particle[] = [];
      for (const pt of particlesRef.current) {
        const age = perfNow - pt.bornAt;
        if (age >= pt.lifeMs) continue;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z = Math.max(0, pt.z + pt.vz * dt);
        pt.vz -= 180 * dt;
        const scr = worldToScreen(pt.x, pt.y, proj, pt.z);
        ctx.globalAlpha = 1 - age / pt.lifeMs;
        ctx.fillStyle = pt.color;
        ctx.fillRect(scr.x - pt.size * 0.5, scr.y - pt.size * 0.5, pt.size, pt.size);
        aliveParticles.push(pt);
      }
      ctx.globalAlpha = 1;
      particlesRef.current = aliveParticles;

      // Floating action feedback (+45 HGR, etc.)
      const aliveFloats: FloatingText[] = [];
      ctx.textAlign = "center";
      for (const ft of floatingTextsRef.current) {
        const age = perfNow - ft.bornAt;
        if (age >= ft.lifeMs) continue;
        const rise = (age / ft.lifeMs) * 42;
        const scr = worldToScreen(ft.x, ft.y, proj, ft.z + rise);
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(age / ft.lifeMs, 1.5));
        ctx.font = "700 13px var(--font-mono), monospace";
        ctx.fillStyle = "#080a09";
        ctx.fillText(ft.text, scr.x + 1, scr.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, scr.x, scr.y);
        aliveFloats.push(ft);
      }
      ctx.globalAlpha = 1;
      floatingTextsRef.current = aliveFloats;

      // Diegetic world speech bubbles (CELL above speakers, ABOVE shaft top, BELOW abyss)
      if (curMode === "MATCH" && r) {
        drawWorldSpeechBubbles(ctx, proj, r, av, otherAvatarsRef.current, wallNow);
      }

      // Diegetic walk-to-target ring
      if (av.target && canWalk) {
        const tScr = worldToScreen(av.target.x, av.target.y, proj, 1);
        ctx.strokeStyle = "rgba(184,201,74,0.65)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(tScr.x, tScr.y, 12 * tScr.scale, 6 * tScr.scale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Thick rolling greenish-bone Sedation Gas Blackout during PURGE!
      if (curMode === "MATCH" && r && r.phase === "PURGE") {
        const p = 1 - Math.max(0, r.phaseEndsAt - wallNow) / GAME_CONFIG.PURGE_MS;
        drawSedationGasOverlay(ctx, width, height, p, perfNow);
      }

      // Ambient dark film vignette matching Screenshot 2 corners
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        Math.min(width, height) * 0.25,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(4,6,5,0.68)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      ctx.restore();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const hitTestTableTargets = (
    clientX: number,
    clientY: number
  ): {
    dishId: string | null;
    hitCloche: boolean;
    cellmateId: string | null;
    hitHole: boolean;
    hitEmptySlab: boolean;
    hitBunk: boolean;
    world: { x: number; y: number };
  } | null => {
    const canvas = canvasRef.current;
    const proj = lastProjRef.current;
    if (!canvas || !proj) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const world = screenToWorld(sx, sy, proj);
    const r = roomRef.current;

    if (r && modeRef.current === "MATCH" && r.self.alive) {
      // Detect living cellmate hover during DROP/LOCKDOWN (shows FORCE LOCKED or active gate reason)
      const cm = r.cellmate;
      const showCellmateHover =
        cm !== null &&
        cm.alive &&
        cm.floor === r.self.floor &&
        (r.phase === "DROP" || r.phase === "LOCKDOWN");
      if (showCellmateHover && cm) {
        const other = otherAvatarsRef.current.get(cm.id);
        const cx = other?.x ?? cm.posX;
        const cy = other?.y ?? cm.posY;
        const cmScr = worldToScreen(cx, cy, proj, 34);
        if (Math.hypot(sx - cmScr.x, sy - cmScr.y) < 36 * cmScr.scale) {
          return {
            dishId: null,
            hitCloche: false,
            cellmateId: cm.id,
            hitHole: false,
            hitEmptySlab: false,
            hitBunk: false,
            world,
          };
        }
      }

      // Interactive BUNK REST target while waiting during DROP
      if (
        r.phase === "DROP" &&
        r.slab.currentFloor !== r.self.floor &&
        !r.self.restedToday
      ) {
        const { minX, maxX, minY, maxY } = CELL_WORLD.BUNK_RECT;
        if (
          world.x >= minX - 10 &&
          world.x <= maxX + 10 &&
          world.y >= minY - 18 &&
          world.y <= maxY + 14
        ) {
          return {
            dishId: null,
            hitCloche: false,
            cellmateId: null,
            hitHole: false,
            hitEmptySlab: false,
            hitBunk: true,
            world,
          };
        }
      }

      if (r.phase === "DROP" && r.slab.currentFloor === r.self.floor) {
        // Check central silver cloche ONLY when optional Smuggler mode is enabled
        if (r.smugglerEnabled && r.slab.contrabandIntact) {
          const cScr = worldToScreen(0, 0, proj, 26);
          if (Math.hypot(sx - cScr.x, sy - cScr.y) < 30 * cScr.scale) {
            return {
              dishId: null,
              hitCloche: true,
              cellmateId: null,
              hitHole: false,
              hitEmptySlab: false,
              hitBunk: false,
              world,
            };
          }
        }
        // Pick closest uneaten FOOD big plate or inner DRINK carafe under pointer
        let bestDishId: string | null = null;
        let bestDist = Infinity;
        for (const dish of r.slab.tableDishes) {
          if (dish.eaten) continue;
          const dw = dishNormToWorld(dish.normX, dish.normY);
          const dScr = worldToScreen(dw.x, dw.y, proj, 24);
          const hitRadius = (isDrinkItem(dish) ? 26 : 35) * dScr.scale;
          const dist = Math.hypot(sx - dScr.x, sy - dScr.y);
          if (dist < hitRadius && dist < bestDist) {
            bestDist = dist;
            bestDishId = dish.id;
          }
        }
        if (bestDishId) {
          return {
            dishId: bestDishId,
            hitCloche: false,
            cellmateId: null,
            hitHole: false,
            hitEmptySlab: false,
            hitBunk: false,
            world,
          };
        }
        // Empty hexagonal slab SCRAPE TRAY click target
        if (
          r.slab.rationsRemaining === 0 &&
          !r.slab.scrapedThisDrop &&
          Math.hypot(
            world.x / (CELL_WORLD.SHAFT_RADIUS_X + 12),
            world.y / (CELL_WORLD.SHAFT_RADIUS_Y + 12)
          ) <= 1
        ) {
          return {
            dishId: null,
            hitCloche: false,
            cellmateId: null,
            hitHole: false,
            hitEmptySlab: true,
            hitBunk: false,
            world,
          };
        }
      }

      // LOCKDOWN central hexagonal shaft PASS DOWN hover/click target
      if (
        r.phase === "LOCKDOWN" &&
        r.self.pocketRations > 0 &&
        r.self.floor < r.totalFloors &&
        Math.hypot(
          world.x / (CELL_WORLD.SHAFT_RADIUS_X + 10),
          world.y / (CELL_WORLD.SHAFT_RADIUS_Y + 10)
        ) <= 1
      ) {
        return {
          dishId: null,
          hitCloche: false,
          cellmateId: null,
          hitHole: true,
          hitEmptySlab: false,
          hitBunk: false,
          world,
        };
      }
    }
    return {
      dishId: null,
      hitCloche: false,
      cellmateId: null,
      hitHole: false,
      hitEmptySlab: false,
      hitBunk: false,
      world,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = hitTestTableTargets(e.clientX, e.clientY);
    if (!hit) return;
    hoverDishIdRef.current = hit.dishId;
    hoverClocheRef.current = hit.hitCloche;
    hoverCellmateIdRef.current = hit.cellmateId;
    hoverHoleRef.current = hit.hitHole;
    hoverBunkRef.current = hit.hitBunk;
    pointerWorldRef.current = hit.world;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modeRef.current === "TITLE") return;
    const r = roomRef.current;
    const acts = actionsRef.current;
    if (!r || !acts) return;
    const hit = hitTestTableTargets(e.clientX, e.clientY);
    if (!hit) return;

    const av = localAvatarRef.current;
    const isRightClick = e.button === 2;

    // Click-to-rest at concrete bunk while waiting during DROP
    if (
      hit.hitBunk &&
      modeRef.current === "MATCH" &&
      r.phase === "DROP" &&
      r.slab.currentFloor !== r.self.floor &&
      !r.self.restedToday &&
      !isRightClick
    ) {
      const { minX, maxX, maxY } = CELL_WORLD.BUNK_RECT;
      const nearBunk =
        av.y <= maxY + 46 && av.x >= minX - 20 && av.x <= maxX + 20;
      if (nearBunk) {
        av.facing = "UP";
        triggerRestFeedback(av);
        void acts.restAtBunk?.();
      } else {
        const spot = clampToCellWalkable(
          Math.max(minX + 18, Math.min(maxX - 18, hit.world.x)),
          maxY + CELL_WORLD.PLAYER_RADIUS + 8
        );
        av.target = spot;
        av.pendingAction = { kind: "REST", targetX: spot.x, targetY: spot.y };
      }
      return;
    }

    // Click-to-engage live cellmate (SHOVE in DROP, BRAWL in LOCKDOWN) — gated on canAttackCellmate
    if (
      hit.cellmateId &&
      r.cellmate &&
      r.cellmate.id === hit.cellmateId &&
      modeRef.current === "MATCH" &&
      !isRightClick
    ) {
      if (r.self.canAttackCellmate === false) {
        spawnFloatingText(av.x, av.y, 76, "FORCE LOCKED", "#858479", 900);
        return;
      }
      const alreadyUsed =
        (r.phase === "DROP" && Boolean(r.self.shoveUsedThisDrop)) ||
        (r.phase === "LOCKDOWN" && Boolean(r.self.brawlUsedThisLockdown));
      if (alreadyUsed) return;

      const other = otherAvatarsRef.current.get(r.cellmate.id);
      const tx = other?.x ?? r.cellmate.posX;
      const ty = other?.y ?? r.cellmate.posY;
      const dist = Math.hypot(tx - av.x, ty - av.y);
      const kind = r.phase === "DROP" ? "SHOVE" : "BRAWL";
      if (dist <= 58) {
        av.facing = facingToward(av.x, av.y, tx, ty);
        if (kind === "SHOVE") {
          triggerShoveFeedback(tx, ty);
          void acts.shoveCellmate?.();
        } else {
          triggerBrawlFeedback(tx, ty);
          void acts.brawlCellmate?.();
        }
      } else {
        const ang = Math.atan2(av.y - ty, av.x - tx);
        const spot = clampToCellWalkable(tx + Math.cos(ang) * 44, ty + Math.sin(ang) * 44);
        av.target = spot;
        av.pendingAction = { kind, targetX: spot.x, targetY: spot.y };
      }
      return;
    }

    // Click central hole during LOCKDOWN to pass ration down
    if (
      hit.hitHole &&
      modeRef.current === "MATCH" &&
      r.phase === "LOCKDOWN" &&
      !isRightClick
    ) {
      if (isNearTable(av.x, av.y)) {
        triggerPassDownFeedback(av);
        void acts.passRationDown?.();
      } else {
        const spot = getTablePerimeterSpot(0, 0.7);
        av.target = { x: spot.x, y: spot.y };
        av.pendingAction = { kind: "PASS_DOWN", targetX: spot.x, targetY: spot.y };
      }
      return;
    }

    // Click empty table during DROP to scrape tray
    if (
      hit.hitEmptySlab &&
      modeRef.current === "MATCH" &&
      r.phase === "DROP" &&
      !isRightClick
    ) {
      if (isNearTable(av.x, av.y)) {
        triggerScrapeFeedback(av, r);
        void acts.scrapeTray?.();
      } else {
        const spot = getTablePerimeterSpot(0, 0.65);
        av.target = { x: spot.x, y: spot.y };
        av.pendingAction = { kind: "SCRAPE", targetX: spot.x, targetY: spot.y };
      }
      return;
    }

    if (
      hit.hitCloche &&
      r.smugglerEnabled &&
      r.slab.contrabandIntact &&
      modeRef.current === "MATCH"
    ) {
      if (isNearTable(av.x, av.y)) {
        pitAudio.playContrabandBreach();
        camRef.current.shake = Math.max(camRef.current.shake, 0.55);
        spawnBurst(0, 0, 32, "#D4A72C", 16, 70);
        spawnFloatingText(0, 0, 82, "CLOCHE BREACHED!", "#D4A72C");
        void acts.crackContrabandTray();
      } else {
        const spot = getTablePerimeterSpot(0, 0.4);
        av.target = { x: spot.x, y: spot.y };
        av.pendingAction = { kind: "CLOCHE", targetX: spot.x, targetY: spot.y };
      }
      return;
    }

    if (hit.dishId && modeRef.current === "MATCH") {
      const dish = r.slab.tableDishes.find((d) => d.id === hit.dishId);
      if (dish && !dish.eaten) {
        const kind = isRightClick ? "HOARD" : "EAT";
        if (isDishReachable(av.x, av.y, dish)) {
          if (kind === "EAT") {
            pitAudio.playEat();
            const dw = dishNormToWorld(dish.normX, dish.normY);
            spawnBurst(dw.x, dw.y, 26, "#D4A72C", 10, 45);
            const ft = formatConsumeFloat(dish);
            spawnFloatingText(av.x, av.y, 76, ft.text, ft.color);
            void acts.takeRation(dish.id);
          } else {
            pitAudio.playClick();
            spawnFloatingText(av.x, av.y, 78, "POCKETED (ALARM!)", "#E4E0D3");
            void acts.hoardRation(dish.id);
          }
        } else {
          // Walk automatically around the circular elevator rim to this plate/carafe
          const spot = getTablePerimeterSpot(dish.normX, dish.normY);
          av.target = { x: spot.x, y: spot.y };
          av.pendingAction = {
            kind,
            dishId: dish.id,
            targetX: spot.x,
            targetY: spot.y,
          };
        }
        return;
      }
    }

    if (!isRightClick) {
      const clamped = clampToCellWalkable(hit.world.x, hit.world.y);
      av.target = clamped;
      av.pendingAction = null;
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onContextMenu={(e) => e.preventDefault()}
      className={`block w-full h-full touch-none select-none ${
        mode === "TITLE" ? "cursor-default" : "cursor-crosshair"
      } ${className}`}
      aria-label="Concrete cell 2D game world"
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                      CONCRETE CELL ROOM ARCHITECTURE                       */
/* -------------------------------------------------------------------------- */

function drawConcreteRoomShell(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  noise: CanvasPattern | null,
  floorNum: number,
  alarmFlashing: boolean,
  isCctvWatched: boolean,
  perfNow: number,
  mode: ConcreteCellMode,
  hasBloodDecal: boolean,
  thermalMode: "SCORCH" | "CRYO_FREEZE" | null,
  isPreDrop: boolean
): void {
  const hw = CELL_WORLD.HALF_W;
  const hh = CELL_WORLD.HALF_H;
  const wallH = 260;

  // Floor corners
  const bL = worldToScreen(-hw, -hh, proj, 0);
  const bR = worldToScreen(hw, -hh, proj, 0);
  const fR = worldToScreen(hw, hh + 90, proj, 0);
  const fL = worldToScreen(-hw, hh + 90, proj, 0);

  // Ceiling / top wall corners
  const tbL = worldToScreen(-hw, -hh, proj, wallH);
  const tbR = worldToScreen(hw, -hh, proj, wallH);
  const tfR = worldToScreen(hw, hh + 90, proj, wallH);
  const tfL = worldToScreen(-hw, hh + 90, proj, wallH);

  // 1. Concrete Floor (hazy desaturated olive-gray slab matching Screenshot 2)
  const floorGrad = ctx.createRadialGradient(
    proj.cx,
    proj.cy - 20 * proj.baseScale,
    25 * proj.baseScale,
    proj.cx,
    proj.cy + 15 * proj.baseScale,
    460 * proj.baseScale
  );
  floorGrad.addColorStop(0, "#666e65");
  floorGrad.addColorStop(0.55, "#454c45");
  floorGrad.addColorStop(1, "#1e221e");
  drawPolygon(ctx, [bL, bR, fR, fL], floorGrad);

  // Concrete expansion seams on the floor
  ctx.strokeStyle = "rgba(18, 22, 18, 0.36)";
  ctx.lineWidth = 1;
  for (const fx of [-hw * 0.45, hw * 0.45]) {
    const p0 = worldToScreen(fx, -hh, proj, 0);
    const p1 = worldToScreen(fx, hh + 90, proj, 0);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  for (const fy of [-hh * 0.45, hh * 0.45]) {
    const p0 = worldToScreen(-hw, fy, proj, 0);
    const p1 = worldToScreen(hw, fy, proj, 0);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }

  // Persistent dried-blood concrete smears on violent floors (fl.hasBloodDecal)
  if (hasBloodDecal && mode === "MATCH") {
    const smears = [
      { x: -136, y: 124, rx: 32, ry: 12, rot: -0.25, a: 0.56 },
      { x: -102, y: 146, rx: 16, ry: 7, rot: 0.4, a: 0.44 },
      { x: 118, y: -128, rx: 28, ry: 11, rot: 0.2, a: 0.48 },
      { x: -24, y: -132, rx: 20, ry: 8, rot: -0.1, a: 0.38 },
      { x: 86, y: 138, rx: 14, ry: 6, rot: -0.5, a: 0.36 },
    ];
    for (const sm of smears) {
      const sp = worldToScreen(sm.x, sm.y, proj, 0);
      ctx.fillStyle = `rgba(110, 22, 22, ${sm.a})`;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, sm.rx * sp.scale, sm.ry * sp.scale, sm.rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(156, 30, 30, 0.55)";
    for (const [dx, dy, r] of [
      [-156, 112, 3.2],
      [-94, 128, 2.4],
      [134, -116, 2.8],
      [-8, -118, 2.1],
      [-120, 158, 2.2],
    ]) {
      const dp = worldToScreen(dx, dy, proj, 0);
      ctx.beginPath();
      ctx.arc(dp.x, dp.y, r * dp.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Back Concrete Wall (cool pale hazy glow right above bunk bed like Screenshot 2)
  const backGrad = ctx.createLinearGradient(0, tbL.y, 0, bL.y);
  backGrad.addColorStop(0, "#1c2422");
  backGrad.addColorStop(0.42, "#3a4946");
  backGrad.addColorStop(0.82, "#5b6d67");
  backGrad.addColorStop(1, "#444d47");
  drawPolygon(ctx, [tbL, tbR, bR, bL], backGrad, "#121512", 1.5);

  // 3. Left Concrete Wall (converging wet concrete with stains)
  const leftGrad = ctx.createLinearGradient(tfL.x, 0, bL.x, 0);
  leftGrad.addColorStop(0, "#1d221e");
  leftGrad.addColorStop(0.55, "#424a42");
  leftGrad.addColorStop(1, "#556058");
  drawPolygon(ctx, [tfL, tbL, bL, fL], leftGrad, "#121512", 1.5);

  // Left wall vertical panel joints & damp stains
  ctx.strokeStyle = "rgba(15, 18, 15, 0.35)";
  for (const fy of [-120, 0, 120]) {
    const top = worldToScreen(-hw, fy, proj, wallH);
    const bot = worldToScreen(-hw, fy, proj, 0);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bot.x, bot.y);
    ctx.stroke();
  }

  // Distressed stenciled floor number on left wall (e.g. "03")
  if (floorNum > 0) {
    const st = worldToScreen(-hw, -25, proj, 96);
    ctx.save();
    ctx.translate(st.x + 14 * proj.baseScale, st.y);
    ctx.transform(0.8, -0.26, 0, 1.0, 0, 0);
    ctx.font = `700 ${Math.round(54 * proj.baseScale)}px var(--font-display), Impact, sans-serif`;
    ctx.fillStyle = "rgba(18, 22, 18, 0.56)";
    ctx.fillText(String(floorNum).padStart(2, "0"), 0, 0);
    ctx.restore();
  }

  // 4. Right Concrete Wall (warmer amber wash near upper-right wall light like Screenshot 2)
  const rightGrad = ctx.createLinearGradient(bR.x, 0, tfR.x, 0);
  rightGrad.addColorStop(0, "#505951");
  rightGrad.addColorStop(0.55, "#44473c");
  rightGrad.addColorStop(1, "#21211b");
  drawPolygon(ctx, [tbR, tfR, fR, bR], rightGrad, "#121512", 1.5);

  // Right wall warm recessed lamp fixture (high right corner in Screenshot 2)
  const lampTL = worldToScreen(hw, 25, proj, 178);
  const lampTR = worldToScreen(hw, 68, proj, 178);
  const lampBR = worldToScreen(hw, 68, proj, 128);
  const lampBL = worldToScreen(hw, 25, proj, 128);
  const lampGlow = ctx.createRadialGradient(
    (lampTL.x + lampBR.x) * 0.5,
    (lampTL.y + lampBR.y) * 0.5,
    4,
    (lampTL.x + lampBR.x) * 0.5,
    (lampTL.y + lampBR.y) * 0.5,
    190 * proj.baseScale
  );
  lampGlow.addColorStop(0, "rgba(255, 214, 150, 0.55)");
  lampGlow.addColorStop(0.35, "rgba(212, 167, 44, 0.2)");
  lampGlow.addColorStop(1, "rgba(212, 167, 44, 0)");
  ctx.fillStyle = lampGlow;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  drawPolygon(ctx, [lampTL, lampTR, lampBR, lampBL], "#fff0cf", "#3b2f1c", 2);

  // Wall thermal vent slats (tinted amber-red on SCORCH, bone-steel on CRYO_FREEZE — ZERO cyan)
  const ventRects = [
    [
      worldToScreen(-hw, -90, proj, 198),
      worldToScreen(-hw, -18, proj, 198),
      worldToScreen(-hw, -18, proj, 174),
      worldToScreen(-hw, -90, proj, 174),
    ],
    [
      worldToScreen(hw, -92, proj, 198),
      worldToScreen(hw, -20, proj, 198),
      worldToScreen(hw, -20, proj, 174),
      worldToScreen(hw, -92, proj, 174),
    ],
  ];
  const thermalPulse = 0.55 + Math.sin(perfNow * 0.009) * 0.3;
  for (const vr of ventRects) {
    const ventFill =
      thermalMode === "SCORCH"
        ? `rgba(198, 40, 40, ${0.38 + thermalPulse * 0.35})`
        : thermalMode === "CRYO_FREEZE"
          ? `rgba(228, 224, 211, ${0.28 + thermalPulse * 0.28})`
          : "#161814";
    const ventStroke =
      thermalMode === "SCORCH"
        ? "#d4a72c"
        : thermalMode === "CRYO_FREEZE"
          ? "#e4e0d3"
          : "#2c3028";
    drawPolygon(ctx, vr, ventFill, ventStroke, thermalMode ? 1.8 : 1);
  }

  // Concrete noise texture overlay across whole shell
  if (noise) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  // Floor-wall ambient occlusion dark seam
  ctx.strokeStyle = "rgba(6, 8, 6, 0.52)";
  ctx.lineWidth = Math.max(4, 10 * proj.baseScale);
  ctx.beginPath();
  ctx.moveTo(fL.x, fL.y);
  ctx.lineTo(bL.x, bL.y);
  ctx.lineTo(bR.x, bR.y);
  ctx.lineTo(fR.x, fR.y);
  ctx.stroke();

  // In-canvas thermal cell edge/wall tint during 10s Thermal Containment Override
  if (thermalMode === "SCORCH") {
    const vgL = ctx.createLinearGradient(fL.x, 0, bL.x + 80, 0);
    vgL.addColorStop(0, `rgba(198, 40, 40, ${0.22 * thermalPulse})`);
    vgL.addColorStop(0.5, `rgba(212, 167, 44, ${0.1 * thermalPulse})`);
    vgL.addColorStop(1, "rgba(0,0,0,0)");
    drawPolygon(ctx, [tfL, tbL, bL, fL], vgL);
    const vgR = ctx.createLinearGradient(fR.x, 0, bR.x - 80, 0);
    vgR.addColorStop(0, `rgba(198, 40, 40, ${0.22 * thermalPulse})`);
    vgR.addColorStop(0.5, `rgba(212, 167, 44, ${0.1 * thermalPulse})`);
    vgR.addColorStop(1, "rgba(0,0,0,0)");
    drawPolygon(ctx, [tbR, tfR, fR, bR], vgR);
  } else if (thermalMode === "CRYO_FREEZE") {
    // Stark bone-steel frost rime ONLY (zero cyan/blue)
    const frL = ctx.createLinearGradient(fL.x, 0, bL.x + 90, 0);
    frL.addColorStop(0, `rgba(228, 224, 211, ${0.22 * thermalPulse})`);
    frL.addColorStop(0.55, `rgba(133, 132, 121, ${0.12 * thermalPulse})`);
    frL.addColorStop(1, "rgba(0,0,0,0)");
    drawPolygon(ctx, [tfL, tbL, bL, fL], frL);
    const frR = ctx.createLinearGradient(fR.x, 0, bR.x - 90, 0);
    frR.addColorStop(0, `rgba(228, 224, 211, ${0.22 * thermalPulse})`);
    frR.addColorStop(0.55, `rgba(133, 132, 121, ${0.12 * thermalPulse})`);
    frR.addColorStop(1, "rgba(0,0,0,0)");
    drawPolygon(ctx, [tbR, tfR, fR, bR], frR);
    // Faint bone-steel rime ticks near lower wall corners
    ctx.strokeStyle = `rgba(228, 224, 211, ${0.32 * thermalPulse})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bL.x, bL.y);
    ctx.lineTo(bL.x + 48 * proj.baseScale, bL.y + 8 * proj.baseScale);
    ctx.moveTo(bR.x, bR.y);
    ctx.lineTo(bR.x - 48 * proj.baseScale, bR.y + 8 * proj.baseScale);
    ctx.stroke();
  }

  // Subtle amber warning strobe across ceiling/walls during PRE_DROP
  if (isPreDrop && Math.sin(perfNow * 0.008) > 0.25) {
    ctx.fillStyle = "rgba(212, 167, 44, 0.06)";
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  // Upper-left wall CCTV housing & blinking red REC LED when watched
  if (mode !== "TITLE") {
    const camPos = worldToScreen(-hw, -135, proj, 168);
    const cw = 20 * proj.baseScale;
    const ch = 12 * proj.baseScale;
    ctx.fillStyle = "#161814";
    ctx.strokeStyle = "#2c3028";
    ctx.lineWidth = 1.5;
    ctx.fillRect(camPos.x, camPos.y, cw, ch);
    ctx.strokeRect(camPos.x, camPos.y, cw, ch);
    const ledOn = isCctvWatched && Math.sin(perfNow * 0.015) > 0;
    ctx.fillStyle = ledOn ? "#ff2a2a" : "#441515";
    ctx.beginPath();
    ctx.arc(camPos.x + cw - 5 * proj.baseScale, camPos.y + ch * 0.5, 2.5 * proj.baseScale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crimson emergency wash on Weight-Sensor Alarm
  if (alarmFlashing) {
    ctx.fillStyle = "rgba(198, 40, 40, 0.22)";
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
}

function drawBackConcreteBunk(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  opts?: { canRest: boolean; hovered: boolean; perfNow: number }
): void {
  const { minX, maxX, minY, maxY } = CELL_WORLD.BUNK_RECT;
  const h = 34;

  const tBL = worldToScreen(minX, minY, proj, h);
  const tBR = worldToScreen(maxX, minY, proj, h);
  const tFR = worldToScreen(maxX, maxY, proj, h);
  const tFL = worldToScreen(minX, maxY, proj, h);

  const bFL = worldToScreen(minX, maxY, proj, 0);
  const bFR = worldToScreen(maxX, maxY, proj, 0);

  // Soft contact shadow
  const shL = worldToScreen(minX - 6, maxY + 12, proj, 0);
  const shR = worldToScreen(maxX + 6, maxY + 12, proj, 0);
  drawPolygon(ctx, [bFL, bFR, shR, shL], "rgba(6,8,6,0.45)");

  // Concrete legs & front pedestal
  drawPolygon(ctx, [tFL, tFR, bFR, bFL], "#3d4743", "#1e2421", 1);
  ctx.fillStyle = "#181d1a";
  ctx.fillRect(
    bFL.x + 22 * proj.baseScale,
    tFL.y + 10 * proj.baseScale,
    bFR.x - bFL.x - 44 * proj.baseScale,
    bFL.y - tFL.y - 10 * proj.baseScale
  );

  // Concrete top frame
  drawPolygon(ctx, [tBL, tBR, tFR, tFL], "#58635e", "#2b322e", 1);

  // Rumpled pale linen mattress & tangled blanket (Screenshot 2 back focal prop)
  const mBL = worldToScreen(minX + 10, minY + 4, proj, h + 10);
  const mBR = worldToScreen(maxX - 10, minY + 4, proj, h + 10);
  const mFR = worldToScreen(maxX - 10, maxY - 6, proj, h + 10);
  const mFL = worldToScreen(minX + 10, maxY - 6, proj, h + 10);
  const matGrad = ctx.createLinearGradient(mBL.x, mBL.y, mFR.x, mFR.y);
  matGrad.addColorStop(0, "#cfd4cc");
  matGrad.addColorStop(0.5, "#a6aca3");
  matGrad.addColorStop(1, "#7c847d");
  const canRest = Boolean(opts?.canRest);
  const hovered = Boolean(opts?.hovered);
  const pulse = opts ? 0.55 + Math.sin(opts.perfNow * 0.005) * 0.35 : 0;
  drawPolygon(
    ctx,
    [mBL, mBR, mFR, mFL],
    matGrad,
    hovered ? "#b8c94a" : canRest ? `rgba(212, 167, 44, ${pulse})` : "#4a524c",
    hovered ? 2.4 : canRest ? 1.8 : 1
  );

  // Crumpled blanket mound folds
  const f1 = worldToScreen(minX + 20, minY + 18, proj, h + 16);
  const f2 = worldToScreen(maxX - 42, minY + 12, proj, h + 20);
  const f3 = worldToScreen(maxX - 24, maxY - 16, proj, h + 12);
  const f4 = worldToScreen(minX + 18, maxY - 14, proj, h + 13);
  drawPolygon(ctx, [f1, f2, f3, f4], "#b7bdb4", "rgba(56,62,56,0.4)", 1);

  if (canRest && hovered) {
    const mid = worldToScreen(0, (minY + maxY) * 0.5, proj, h + 38);
    const label = `[CLICK/B] REST (+${GAME_CONFIG.BUNK_REST_ENERGY} ENR)`;
    ctx.save();
    ctx.font = "700 10px var(--font-mono), monospace";
    const bw = ctx.measureText(label).width + 14;
    const bh = 18;
    ctx.fillStyle = "rgba(12, 13, 11, 0.94)";
    ctx.strokeStyle = "#b8c94a";
    ctx.lineWidth = 1;
    ctx.fillRect(mid.x - bw * 0.5, mid.y - bh, bw, bh);
    ctx.strokeRect(mid.x - bw * 0.5, mid.y - bh, bw, bh);
    ctx.textAlign = "center";
    ctx.fillStyle = "#b8c94a";
    ctx.fillText(label, mid.x, mid.y - 5.5);
    ctx.restore();
  }
}

function drawRightWallFixtures(ctx: CanvasRenderingContext2D, proj: RoomProjection): void {
  const hw = CELL_WORLD.HALF_W;

  // Tarnished steel mirror mounted above sink
  const mTL = worldToScreen(hw, -34, proj, 122);
  const mTR = worldToScreen(hw, 28, proj, 122);
  const mBR = worldToScreen(hw, 28, proj, 64);
  const mBL = worldToScreen(hw, -34, proj, 64);
  const mirGrad = ctx.createLinearGradient(mTL.x, mTL.y, mBR.x, mBR.y);
  mirGrad.addColorStop(0, "#7c8276");
  mirGrad.addColorStop(0.5, "#42463d");
  mirGrad.addColorStop(1, "#696e62");
  drawPolygon(ctx, [mTL, mTR, mBR, mBL], mirGrad, "#23261f", 2);

  // Concrete sink block
  const sx0 = CELL_WORLD.SINK_RECT.minX + 14;
  const sx1 = hw;
  const sy0 = -36;
  const sy1 = 36;
  const sh = 50;
  const sTL = worldToScreen(sx0, sy0, proj, sh);
  const sTR = worldToScreen(sx1, sy0, proj, sh);
  const sBR = worldToScreen(sx1, sy1, proj, sh);
  const sBL = worldToScreen(sx0, sy1, proj, sh);
  const sbBL = worldToScreen(sx0, sy1, proj, 0);
  const sbBR = worldToScreen(sx1, sy1, proj, 0);
  const sbTL = worldToScreen(sx0, sy0, proj, 0);

  drawPolygon(ctx, [sTL, sBL, sbBL, sbTL], "#393d35", "#1c1f1a", 1);
  drawPolygon(ctx, [sBL, sBR, sbBR, sbBL], "#292d27", "#141612", 1);
  drawPolygon(ctx, [sTL, sTR, sBR, sBL], "#5a5e52", "#262a23", 1);

  // Recessed sink basin
  const bTL = worldToScreen(sx0 + 12, sy0 + 12, proj, sh - 1);
  const bTR = worldToScreen(sx1 - 12, sy0 + 12, proj, sh - 1);
  const bBR = worldToScreen(sx1 - 12, sy1 - 12, proj, sh - 1);
  const bBL = worldToScreen(sx0 + 12, sy1 - 12, proj, sh - 1);
  drawPolygon(ctx, [bTL, bTR, bBR, bBL], "#1a1d19", "#0f110e", 1);

  // Low concrete toilet block beside sink
  const ty0 = 58;
  const ty1 = 122;
  const th = 30;
  const tTL = worldToScreen(sx0 + 8, ty0, proj, th);
  const tTR = worldToScreen(sx1, ty0, proj, th);
  const tBR = worldToScreen(sx1, ty1, proj, th);
  const tBL = worldToScreen(sx0 + 8, ty1, proj, th);
  const tbBL = worldToScreen(sx0 + 8, ty1, proj, 0);
  const tbBR = worldToScreen(sx1, ty1, proj, 0);
  const tbTL = worldToScreen(sx0 + 8, ty0, proj, 0);

  drawPolygon(ctx, [tTL, tBL, tbBL, tbTL], "#343730", "#171915", 1);
  drawPolygon(ctx, [tBL, tBR, tbBR, tbBL], "#242721", "#121310", 1);
  drawPolygon(ctx, [tTL, tTR, tBR, tBL], "#4f5349", "#21241f", 1);
  const hole = worldToScreen((sx0 + sx1) * 0.5 + 4, (ty0 + ty1) * 0.5, proj, th);
  ctx.fillStyle = "#121411";
  ctx.beginPath();
  ctx.ellipse(hole.x, hole.y, 12 * hole.scale, 8 * hole.scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCentralShaftAbyss(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  r: ClientRoomState | null,
  mode: ConcreteCellMode,
  perfNow: number,
  opts: {
    isPreDrop: boolean;
    isHoistLocked: boolean;
    showPassDownPrompt: boolean;
    passDownHovered: boolean;
  }
): void {
  const shaftRx = CELL_WORLD.SHAFT_RADIUS_X + 4;
  const shaftRy = CELL_WORLD.SHAFT_RADIUS_Y + 4;
  const rimRing = buildHexRingPoints(shaftRx, shaftRy, proj, 0, HEX_SEGMENTS);
  const outerRing = buildHexRingPoints(shaftRx + 11, shaftRy + 9, proj, 0, HEX_SEGMENTS);

  // Outer beveled weathered concrete collar ring around the hexagonal shaft hole
  const collarTop = outerRing.reduce((m, p) => (p.y < m ? p.y : m), Infinity);
  const collarBot = outerRing.reduce((m, p) => (p.y > m ? p.y : m), -Infinity);
  const collarGrad = ctx.createLinearGradient(0, collarTop, 0, collarBot);
  collarGrad.addColorStop(0, "#41473f");
  collarGrad.addColorStop(0.5, "#31362f");
  collarGrad.addColorStop(1, "#222620");

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outerRing[0].x, outerRing[0].y);
  for (let i = 1; i < outerRing.length; i++) ctx.lineTo(outerRing[i].x, outerRing[i].y);
  ctx.closePath();
  ctx.moveTo(rimRing[0].x, rimRing[0].y);
  for (let i = rimRing.length - 1; i >= 0; i--) ctx.lineTo(rimRing[i].x, rimRing[i].y);
  ctx.closePath();
  ctx.fillStyle = collarGrad;
  ctx.fill("evenodd");

  // Outer collar hairline seam & corner concrete expansion ticks
  drawPolygon(ctx, outerRing, undefined, "#151814", 1.2);
  ctx.strokeStyle = "rgba(18, 20, 17, 0.6)";
  ctx.lineWidth = 1;
  for (let i = 0; i < HEX_SEGMENTS; i++) {
    ctx.beginPath();
    ctx.moveTo(rimRing[i].x, rimRing[i].y);
    ctx.lineTo(outerRing[i].x, outerRing[i].y);
    ctx.stroke();
  }
  ctx.restore();

  // Dark pit abyss interior clipped strictly inside the hexagonal floor hole rim
  const pitGrad = ctx.createLinearGradient(0, collarTop, 0, collarBot);
  pitGrad.addColorStop(0, "#050706");
  pitGrad.addColorStop(0.55, "#0c0f0c");
  pitGrad.addColorStop(1, "#020302");
  drawPolygon(ctx, rimRing, pitGrad);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(rimRing[0].x, rimRing[0].y);
  for (let i = 1; i < rimRing.length; i++) ctx.lineTo(rimRing[i].x, rimRing[i].y);
  ctx.closePath();
  ctx.clip();

  // Receding hexagonal inner concrete wall quads shaded by normal facing camera
  const deepRing = buildHexRingPoints(shaftRx, shaftRy, proj, -124, HEX_SEGMENTS);
  for (let i = 0; i < HEX_SEGMENTS; i++) {
    const j = (i + 1) % HEX_SEGMENTS;
    const ny = ((rimRing[i].wy + rimRing[j].wy) * 0.5) / Math.max(1, shaftRy);
    const shade = Math.max(0, -ny); // back wall catches cool overhead pit haze
    const rr = Math.round(8 + shade * 24);
    const gg = Math.round(10 + shade * 28);
    const bb = Math.round(9 + shade * 23);
    drawPolygon(
      ctx,
      [rimRing[i], rimRing[j], deepRing[j], deepRing[i]],
      `rgb(${rr}, ${gg}, ${bb})`
    );
  }

  // Horizontal concrete slab seam rings descending into the dark hexagonal shaft
  ctx.lineWidth = 1;
  for (const rz of [-30, -64, -98]) {
    const seam = buildHexRingPoints(shaftRx - 0.5, shaftRy - 0.5, proj, rz, HEX_SEGMENTS);
    ctx.strokeStyle =
      rz === -30
        ? "rgba(85, 92, 82, 0.42)"
        : rz === -64
          ? "rgba(58, 64, 56, 0.34)"
          : "rgba(38, 42, 36, 0.28)";
    drawPolygon(ctx, seam, undefined, ctx.strokeStyle, 1);
  }

  // 4 vertical steel lift cables / guide rails at hexagonal corners
  const railAngles = [(-2 * Math.PI) / 3, -Math.PI / 3, Math.PI / 3, (2 * Math.PI) / 3];
  for (const ang of railAngles) {
    const rx = Math.cos(ang) * (shaftRx - 2);
    const ry = Math.sin(ang) * (shaftRy - 2);
    const top = worldToScreen(rx, ry, proj, 0);
    const bot = worldToScreen(rx, ry, proj, -165);
    ctx.strokeStyle = opts.isHoistLocked ? "#d4a72c" : "#3a4138";
    ctx.lineWidth = opts.isHoistLocked ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bot.x, bot.y);
    ctx.stroke();

    // Small steel guide bracket collar at rim lip
    ctx.fillStyle = opts.isHoistLocked ? "#d4a72c" : "#555950";
    ctx.fillRect(top.x - 2.5 * top.scale, top.y - 2 * top.scale, 5 * top.scale, 4 * top.scale);
  }

  // Hoist lock crossbar hint on LVL 01 when WINCH_LOCK is active
  if (opts.isHoistLocked) {
    const lb0 = worldToScreen(-shaftRx * 0.72, -shaftRy * 0.24, proj, -18);
    const lb1 = worldToScreen(shaftRx * 0.72, -shaftRy * 0.24, proj, -18);
    const lb2 = worldToScreen(-shaftRx * 0.72, shaftRy * 0.24, proj, -24);
    const lb3 = worldToScreen(shaftRx * 0.72, shaftRy * 0.24, proj, -24);
    ctx.strokeStyle = "#d4a72c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lb0.x, lb0.y);
    ctx.lineTo(lb1.x, lb1.y);
    ctx.moveTo(lb2.x, lb2.y);
    ctx.lineTo(lb3.x, lb3.y);
    ctx.stroke();
  }

  ctx.restore();

  // Subtle floor steel rim bevel highlight around circular opening
  const slabActive =
    mode === "MATCH" && r !== null && r.phase === "DROP" && r.slab.currentFloor === r.self.floor;
  const rimPulse = Math.sin(perfNow * 0.008) > 0;
  const rimStroke = slabActive
    ? rimPulse
      ? "#b8c94a"
      : "#6f7a32"
    : opts.isPreDrop
      ? rimPulse
        ? "#d4a72c"
        : "#6e581a"
      : opts.passDownHovered
        ? "#b8c94a"
        : "#2c3028";
  drawPolygon(
    ctx,
    rimRing,
    undefined,
    rimStroke,
    slabActive || opts.isPreDrop || opts.passDownHovered ? 2.2 : 1.6
  );

  // Subtle stencil cue above open circular shaft during PRE_DROP
  if (opts.isPreDrop) {
    const mid = worldToScreen(0, 0, proj, 10);
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "700 10px var(--font-mono), monospace";
    ctx.fillStyle = rimPulse ? "#d4a72c" : "#858479";
    ctx.fillText("SLAB LOCKED ABOVE", mid.x, mid.y);
    ctx.restore();
  }

  // Diegetic central shaft [G] PASS DOWN prompt during LOCKDOWN
  if (opts.showPassDownPrompt) {
    const mid = worldToScreen(0, 12, proj, 16);
    const label = keyHint("[G] PASS DOWN", "PASS DOWN");
    const sub = `CLICK HOLE · +${GAME_CONFIG.TRUST_PASS_DOWN} TRST`;
    ctx.save();
    ctx.font = "700 11px var(--font-mono), monospace";
    const w1 = ctx.measureText(label).width;
    ctx.font = "500 9px var(--font-mono), monospace";
    const w2 = ctx.measureText(sub).width;
    const bw = Math.max(w1, w2) + 16;
    const bh = 30;
    const bx = mid.x - bw * 0.5;
    const by = mid.y - bh * 0.5;
    ctx.fillStyle = "rgba(12, 13, 11, 0.92)";
    ctx.strokeStyle = opts.passDownHovered ? "#b8c94a" : "#d4a72c";
    ctx.lineWidth = 1;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);
    ctx.textAlign = "center";
    ctx.fillStyle = opts.passDownHovered ? "#b8c94a" : "#e4e0d3";
    ctx.font = "700 11px var(--font-mono), monospace";
    ctx.fillText(label, mid.x, by + 13);
    ctx.fillStyle = "#858479";
    ctx.font = "500 9px var(--font-mono), monospace";
    ctx.fillText(sub, mid.x, by + 24);
    ctx.restore();
  }
}

/* -------------------------------------------------------------------------- */
/*                 CIRCULAR ELEVATOR SLAB & BANQUET PLATTERS                  */
/* -------------------------------------------------------------------------- */

let coarsePointer: boolean | null = null;

/** Keyboard hint on desktop, touch wording on phones and tablets. */
function keyHint(keyboard: string, touch: string): string {
  coarsePointer ??= window.matchMedia("(pointer: coarse)").matches;
  return coarsePointer ? touch : keyboard;
}

function drawBanquetSlab(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  offsetZ: number,
  dishes: readonly ClientSlabDishView[],
  clocheIntact: boolean,
  showCloche: boolean,
  isInteractive: boolean,
  remainingMs: number,
  av: LocalAvatarState,
  hoverDishId: string | null,
  hoverCloche: boolean,
  perfNow: number,
  isSmuggler: boolean,
  scrapedThisDrop: boolean,
  rationsRemaining: number,
  theft: { energyGain: number; trustLoss: number }
): void {
  const slabRx = CELL_WORLD.SHAFT_RADIUS_X;
  const slabRy = CELL_WORLD.SHAFT_RADIUS_Y;
  const slabThick = 24;
  const topZ = offsetZ + slabThick;
  const botZ = offsetZ;

  // Soft hexagonal drop shadow on concrete floor while descending overhead
  if (offsetZ > 6) {
    const shAlpha = Math.max(0.08, 0.44 - offsetZ / 1200);
    const shRing = buildHexRingPoints(slabRx + 2, slabRy + 2, proj, 0, HEX_SEGMENTS);
    drawPolygon(ctx, shRing, `rgba(0,0,0,${shAlpha})`);
  }

  const topRing = buildHexRingPoints(slabRx, slabRy, proj, topZ, HEX_SEGMENTS);
  const botRing = buildHexRingPoints(slabRx, slabRy, proj, botZ, HEX_SEGMENTS);
  const deckRing = buildHexRingPoints(slabRx - 8, slabRy - 6, proj, topZ + 0.5, HEX_SEGMENTS);

  // Heavy hexagonal concrete/steel slab skirt (3 front camera-facing faces: 0->1, 1->2, 2->3)
  for (let i = 0; i < HEX_SEGMENTS; i++) {
    const j = (i + 1) % HEX_SEGMENTS;
    if (topRing[i].wy + topRing[j].wy <= 1) continue;
    const midAngle = Math.atan2(
      topRing[i].wy + topRing[j].wy,
      topRing[i].wx + topRing[j].wx
    );
    const light = 0.5 + 0.5 * Math.cos(midAngle - Math.PI * 0.68);
    const rCol = Math.round(18 + light * 28);
    const gCol = Math.round(20 + light * 28);
    const bCol = Math.round(17 + light * 23);
    drawPolygon(
      ctx,
      [topRing[i], topRing[j], botRing[j], botRing[i]],
      `rgb(${rCol}, ${gCol}, ${bCol})`,
      "#121410",
      1
    );
  }
  const frontBot = botRing.filter((p) => p.wy >= -2);
  if (frontBot.length > 1) {
    ctx.beginPath();
    ctx.moveTo(frontBot[0].x, frontBot[0].y);
    for (let i = 1; i < frontBot.length; i++) {
      ctx.lineTo(frontBot[i].x, frontBot[i].y);
    }
    ctx.strokeStyle = "#0c0d0b";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Outer beveled weathered steel flange rim
  const topMinY = topRing.reduce((m, p) => (p.y < m ? p.y : m), Infinity);
  const topMaxY = topRing.reduce((m, p) => (p.y > m ? p.y : m), -Infinity);
  const rimGrad = ctx.createLinearGradient(0, topMinY, 0, topMaxY);
  rimGrad.addColorStop(0, "#50544a");
  rimGrad.addColorStop(0.5, "#33362f");
  rimGrad.addColorStop(1, "#22251f");
  drawPolygon(ctx, topRing, rimGrad, "#161814", 2);

  // Recessed hexagonal dark banquet surface
  const centerPt = worldToScreen(0, 0, proj, topZ + 0.5);
  const deckGrad = ctx.createRadialGradient(
    centerPt.x,
    centerPt.y - 8 * centerPt.scale,
    8 * centerPt.scale,
    centerPt.x,
    centerPt.y,
    slabRx * 1.05 * centerPt.scale
  );
  deckGrad.addColorStop(0, "#4b453b");
  deckGrad.addColorStop(0.62, "#342f27");
  deckGrad.addColorStop(1, "#1f1d18");
  drawPolygon(ctx, deckRing, deckGrad, "#181915", 1.4);

  // Concentric brushed-steel inlay ring dividing outer personal plates & inner drinks centerpiece
  const dividerRing = buildHexRingPoints(slabRx * 0.45, slabRy * 0.45, proj, topZ + 0.7, HEX_SEGMENTS);
  ctx.save();
  ctx.setLineDash([5, 4]);
  drawPolygon(ctx, dividerRing, undefined, "rgba(133, 132, 121, 0.34)", 1.1);
  ctx.restore();

  // Subtle grime smears, spilled stains & scattered crumbs/cutlery kept strictly inside hexagonal deck
  for (let i = 0; i < 8; i++) {
    const ang = i * 0.83 + 0.25;
    const rad = 26 + ((i * 23) % 58);
    const sp = worldToScreen(
      Math.cos(ang) * rad * 1.05,
      Math.sin(ang) * rad * 0.78,
      proj,
      topZ + 0.8
    );
    ctx.fillStyle = i % 2 === 0 ? "rgba(44,18,14,0.26)" : "rgba(20,17,13,0.3)";
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 16 * sp.scale, 8.5 * sp.scale, i * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(216, 208, 186, 0.34)";
  for (let i = 0; i < 16; i++) {
    const ang = i * 2.399;
    const rad = 18 + ((i * 31) % 72);
    const cp = worldToScreen(
      Math.cos(ang) * rad * 1.05,
      Math.sin(ang) * rad * 0.78,
      proj,
      topZ + 0.8
    );
    ctx.fillRect(cp.x, cp.y, 2.2 * cp.scale, 1.5 * cp.scale);
  }
  ctx.strokeStyle = "rgba(195, 198, 186, 0.42)";
  ctx.lineWidth = 1.1;
  for (const [fx, fy, ang] of [
    [-58, 28, 0.5],
    [54, -26, -0.8],
    [16, 62, 0.15],
  ]) {
    const fp = worldToScreen(fx, fy, proj, topZ + 0.8);
    ctx.beginPath();
    ctx.moveTo(fp.x - Math.cos(ang) * 7 * fp.scale, fp.y - Math.sin(ang) * 4 * fp.scale);
    ctx.lineTo(fp.x + Math.cos(ang) * 7 * fp.scale, fp.y + Math.sin(ang) * 4 * fp.scale);
    ctx.stroke();
  }

  // 4 hydraulic lock clamps & taut vertical steel lift cables at hexagonal corners
  let lockColor = "#b8c94a";
  if (isInteractive) {
    if (remainingMs < 2500) {
      lockColor = Math.sin(perfNow * 0.025) > 0 ? "#c62828" : "#6b1515";
    } else if (remainingMs < 4500) {
      lockColor = "#d4a72c";
    }
  }
  const clampAngles = [(-2 * Math.PI) / 3, -Math.PI / 3, Math.PI / 3, (2 * Math.PI) / 3];
  for (const ang of clampAngles) {
    const cx = Math.cos(ang) * (slabRx - 3);
    const cy = Math.sin(ang) * (slabRy - 3);
    const lp = worldToScreen(cx, cy, proj, topZ + 1);
    if (offsetZ > -10) {
      const cableTop = worldToScreen(cx, cy, proj, topZ + 290);
      ctx.strokeStyle = "rgba(133, 132, 121, 0.28)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(lp.x, lp.y);
      ctx.lineTo(cableTop.x, cableTop.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#161814";
    ctx.fillRect(lp.x - 4.5 * lp.scale, lp.y - 3 * lp.scale, 9 * lp.scale, 6 * lp.scale);
    ctx.fillStyle = isInteractive ? lockColor : "#5c5d54";
    ctx.fillRect(lp.x - 2.6 * lp.scale, lp.y - 1.6 * lp.scale, 5.2 * lp.scale, 3.2 * lp.scale);
  }

  // Render outer-ring big plates & inner-ring drink carafes (Y-sorted on circular slab)
  const sortedDishes = [...dishes].sort((a, b) => a.normY - b.normY);
  let promptToDraw: {
    x: number;
    y: number;
    badge?: string;
    badgeColor?: string;
    text: string;
    perks?: string;
    sub?: string;
    color: string;
    poisonedBySelf?: boolean;
  } | null = null;

  for (const dish of sortedDishes) {
    const dw = dishNormToWorld(dish.normX, dish.normY);
    const pt = worldToScreen(dw.x, dw.y, proj, topZ + 1.5);
    const reachable = isInteractive && isDishReachable(av.x, av.y, dish);
    const hovered = isInteractive && hoverDishId === dish.id && !dish.eaten;

    drawTableDish(ctx, pt.x, pt.y, pt.scale, dish, reachable || hovered);

    if ((hovered || (reachable && !promptToDraw && !hoverDishId)) && !dish.eaten) {
      const drink = isDrinkItem(dish);
      const pot = (dish.effectivePotencyPct ?? 100) / 100;
      const perkParts: string[] = [];
      if (drink) {
        if ((dish.energyGain ?? 0) > 0) perkParts.push(`+${Math.round((dish.energyGain ?? 0) * pot)} ENR`);
        if (dish.hpGain > 0) perkParts.push(`+${Math.round(dish.hpGain * pot)} HP`);
        if ((dish.trustDelta ?? 0) > 0) perkParts.push(`+${Math.round((dish.trustDelta ?? 0) * pot)} TRST`);
        if (dish.effectivePotencyPct !== undefined && dish.effectivePotencyPct < 100) {
          perkParts.push(`${dish.effectivePotencyPct}% POT`);
        }
      } else {
        // The dish carries its owner's values; a rival's plate pays out differently
        const rival = !dish.isOwnDish && Boolean(dish.ownerLabel);
        const energyGain = rival ? theft.energyGain : (dish.energyGain ?? 0);
        const hpGain = rival ? GAME_CONFIG.OVEREAT_HP_GAIN : dish.hpGain;
        const trustDelta = rival ? -theft.trustLoss : dish.isOwnDish ? (dish.trustDelta ?? 0) : 0;
        perkParts.push(`+${dish.hungerGain} HGR`);
        if (energyGain > 0) perkParts.push(`+${energyGain} ENR`);
        if (hpGain > 0) perkParts.push(`+${hpGain} HP`);
        if (trustDelta !== 0) perkParts.push(`${trustDelta > 0 ? "+" : ""}${trustDelta} TRST`);
      }

      const badge = drink
        ? "SHARED CARAFE"
        : dish.isOwnDish
          ? "★ YOURS"
          : dish.ownerLabel
            ? `[${dish.ownerLabel}]`
            : undefined;
      const badgeColor = drink
        ? dish.kind === "BITTER_TEA"
          ? "#b8c94a"
          : "#d4a72c"
        : dish.isOwnDish
          ? "#b8c94a"
          : "#858479";

      promptToDraw = {
        x: pt.x,
        y: pt.y - (drink ? 30 : 28) * pt.scale,
        badge,
        badgeColor,
        text: dish.label,
        perks: perkParts.join(" · "),
        sub: drink
          ? reachable
            ? keyHint("[E] DRINK", "TAP TO DRINK")
            : "CLICK TO WALK & DRINK"
          : reachable
            ? keyHint("[E] EAT · [R] POCKET", "TAP TO EAT")
            : "CLICK TO WALK & EAT",
        color: hovered ? "#b8c94a" : dish.isOwnDish ? "#b8c94a" : "#e4e0d3",
        poisonedBySelf: Boolean(dish.poisonedBySelf),
      };
    }
  }

  // Draw sealed silver Cloche ONLY when optional Smuggler mode is enabled!
  const clochePt = worldToScreen(0, 0, proj, topZ + 2);
  if (showCloche) {
    drawContrabandCloche(
      ctx,
      clochePt.x,
      clochePt.y,
      clochePt.scale,
      clocheIntact,
      isInteractive && hoverCloche,
      perfNow
    );
  }

  if (showCloche && isInteractive && hoverCloche && clocheIntact) {
    promptToDraw = {
      x: clochePt.x,
      y: clochePt.y - 32 * clochePt.scale,
      text: isSmuggler ? "YOUR CONTRABAND CLOCHE" : "SEALED CLOCHE (+25 HP)",
      sub: isSmuggler ? "LEAVE SEALED!" : keyHint("[G] CRACK OPEN", "TAP TO CRACK OPEN"),
      color: "#d4a72c",
    };
  } else if (
    isInteractive &&
    !promptToDraw &&
    rationsRemaining === 0 &&
    !scrapedThisDrop
  ) {
    promptToDraw = {
      x: clochePt.x,
      y: clochePt.y - 28 * clochePt.scale,
      text: keyHint("[E] SCRAPE TRAY", "TAP TO SCRAPE"),
      perks: `+${GAME_CONFIG.SCRAPE_HUNGER_GAIN} HGR SCRAP`,
      sub: "CLICK EMPTY SLAB",
      color: "#d4a72c",
    };
  }

  // Draw crisp diegetic hover/proximity prompt above active plate, carafe, or empty slab
  if (promptToDraw && Math.abs(offsetZ) < 12) {
    ctx.save();
    const lines: { text: string; font: string; color: string; dot?: boolean }[] = [];
    if (promptToDraw.badge) {
      lines.push({
        text: promptToDraw.badge,
        font: "700 9px var(--font-mono), monospace",
        color: promptToDraw.badgeColor ?? "#b8c94a",
      });
    }
    lines.push({
      text: promptToDraw.text,
      font: "700 11px var(--font-mono), monospace",
      color: promptToDraw.color,
      dot: promptToDraw.poisonedBySelf,
    });
    if (promptToDraw.perks) {
      lines.push({
        text: promptToDraw.perks,
        font: "600 9px var(--font-mono), monospace",
        color: "#d4a72c",
      });
    }
    if (promptToDraw.sub) {
      lines.push({
        text: promptToDraw.sub,
        font: "500 9px var(--font-mono), monospace",
        color: "#858479",
      });
    }

    let maxW = 0;
    for (const ln of lines) {
      ctx.font = ln.font;
      const w = ctx.measureText(ln.text).width + (ln.dot ? 12 : 0);
      if (w > maxW) maxW = w;
    }
    const lineH = 12;
    const bw = maxW + 16;
    const bh = lines.length * lineH + 8;
    const bx = promptToDraw.x - bw * 0.5;
    const by = promptToDraw.y - bh;

    ctx.fillStyle = "rgba(12, 13, 11, 0.94)";
    ctx.strokeStyle = promptToDraw.color;
    ctx.lineWidth = 1;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);

    ctx.textAlign = "center";
    lines.forEach((ln, idx) => {
      const ly = by + 13 + idx * lineH;
      ctx.font = ln.font;
      ctx.fillStyle = ln.color;
      const tx = ln.dot ? promptToDraw!.x - 4 : promptToDraw!.x;
      ctx.fillText(ln.text, tx, ly);
      if (ln.dot) {
        const tw = ctx.measureText(ln.text).width;
        ctx.fillStyle = "#c62828";
        ctx.beginPath();
        ctx.arc(tx + tw * 0.5 + 6, ly - 3.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
  }
}

function drawTableDish(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  dish: ClientSlabDishView,
  highlighted: boolean
): void {
  ctx.save();
  ctx.translate(x, y);

  // Inner-ring shared DRINK carafes (strictly L4D2 palette — ZERO cyan!)
  if (isDrinkItem(dish)) {
    if (highlighted && !dish.eaten) {
      ctx.strokeStyle = "#b8c94a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 1 * s, 16 * s, 9.2 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Steel coaster shadow
    ctx.fillStyle = "rgba(0,0,0,0.48)";
    ctx.beginPath();
    ctx.ellipse(1.5 * s, 2.2 * s, 12.5 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base coaster plate
    ctx.fillStyle = dish.eaten ? "#2c3028" : "#44483f";
    ctx.strokeStyle = "#161814";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0.5 * s, 11.5 * s, 6.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (dish.eaten) {
      // Drained ring stain + fallen vessel stub
      ctx.fillStyle = "rgba(22, 24, 20, 0.72)";
      ctx.beginPath();
      ctx.ellipse(-1 * s, 0, 6.5 * s, 3.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5a574f";
      ctx.fillRect(-5 * s, -4 * s, 10 * s, 4 * s);
      ctx.restore();
      return;
    }

    if (dish.kind === "BLACK_COFFEE") {
      // Dark weathered steel thermal carafe
      ctx.fillStyle = "#161814";
      ctx.strokeStyle = "#858479";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-8 * s, 0);
      ctx.lineTo(-6.2 * s, -18 * s);
      ctx.lineTo(6.2 * s, -18 * s);
      ctx.lineTo(8 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Amber band stripe + lid
      ctx.fillStyle = "#d4a72c";
      ctx.fillRect(-6.8 * s, -9 * s, 13.6 * s, 3 * s);
      ctx.fillStyle = "#2c3028";
      ctx.fillRect(-5.5 * s, -21 * s, 11 * s, 3.5 * s);
      // Handle
      ctx.strokeStyle = "#858479";
      ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(6.5 * s, -16 * s);
      ctx.lineTo(11 * s, -12 * s);
      ctx.lineTo(7.5 * s, -5 * s);
      ctx.stroke();
      // Subtle steam ticks
      ctx.strokeStyle = "rgba(228, 224, 211, 0.45)";
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.moveTo(-2 * s, -23 * s);
      ctx.lineTo(-1 * s, -27 * s);
      ctx.moveTo(2 * s, -22 * s);
      ctx.lineTo(3 * s, -26 * s);
      ctx.stroke();
    } else if (dish.kind === "BONE_TONIC") {
      // Amber glass apothecary bottle with bone label + crimson cross tick
      ctx.fillStyle = "#7a5b14";
      ctx.strokeStyle = "#d4a72c";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-6.5 * s, 0);
      ctx.lineTo(-6 * s, -14 * s);
      ctx.lineTo(-3 * s, -19 * s);
      ctx.lineTo(-3 * s, -24 * s);
      ctx.lineTo(3 * s, -24 * s);
      ctx.lineTo(3 * s, -19 * s);
      ctx.lineTo(6 * s, -14 * s);
      ctx.lineTo(6.5 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Highlight sheen & bone label
      ctx.fillStyle = "#d4a72c";
      ctx.fillRect(-4.5 * s, -13 * s, 2 * s, 10 * s);
      ctx.fillStyle = "#e4e0d3";
      ctx.fillRect(-5.2 * s, -11 * s, 10.4 * s, 6.5 * s);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(-0.8 * s, -10 * s, 1.6 * s, 4.5 * s);
      ctx.fillRect(-2.2 * s, -8.6 * s, 4.4 * s, 1.6 * s);
      // Cork stopper
      ctx.fillStyle = "#858479";
      ctx.fillRect(-2.8 * s, -26.5 * s, 5.6 * s, 2.8 * s);
    } else {
      // BITTER_TEA — bone-clay kettle with olive-signal herb band
      ctx.fillStyle = "#c7c2b3";
      ctx.strokeStyle = "#2c3028";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, -8 * s, 8.5 * s, 7.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Herb band
      ctx.fillStyle = "#b8c94a";
      ctx.fillRect(-8 * s, -9.5 * s, 16 * s, 3 * s);
      // Spout & arched handle
      ctx.strokeStyle = "#e4e0d3";
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(-7.5 * s, -9 * s);
      ctx.lineTo(-12.5 * s, -13 * s);
      ctx.stroke();
      ctx.strokeStyle = "#858479";
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.arc(0, -13 * s, 6.2 * s, Math.PI, 0, false);
      ctx.stroke();
      // Lid knob
      ctx.fillStyle = "#2c3028";
      ctx.beginPath();
      ctx.arc(0, -16.5 * s, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Potency decay badge below carafe when mid-pit penalty applies (< 100%)
    if (dish.effectivePotencyPct !== undefined && dish.effectivePotencyPct < 100) {
      const potText = `${dish.effectivePotencyPct}%`;
      const potColor = dish.effectivePotencyPct <= 40 ? "#c62828" : "#d4a72c";
      ctx.font = `700 ${Math.max(8, Math.round(8.5 * s))}px var(--font-mono), monospace`;
      const tw = ctx.measureText(potText).width + 6;
      ctx.fillStyle = "rgba(12, 13, 11, 0.9)";
      ctx.strokeStyle = potColor;
      ctx.lineWidth = 1;
      ctx.fillRect(-tw * 0.5, 4 * s, tw, 11);
      ctx.strokeRect(-tw * 0.5, 4 * s, tw, 11);
      ctx.textAlign = "center";
      ctx.fillStyle = potColor;
      ctx.fillText(potText, 0, 4 * s + 8.5);
    }

    ctx.restore();
    return;
  }

  // Outer-ring 1.35x scaled hero FOOD personal platter
  const ps = 1.35;

  // Rim highlight ring if reachable / hovered / own personal plate
  if (highlighted && !dish.eaten) {
    ctx.strokeStyle = "#b8c94a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 20.5 * ps * s, 11.4 * ps * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (dish.isOwnDish && !dish.eaten) {
    ctx.strokeStyle = "rgba(184, 201, 74, 0.72)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19.6 * ps * s, 10.8 * ps * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Secret poisoner-only crimson indicator dot on plate rim
  if (dish.poisonedBySelf && !dish.eaten) {
    ctx.fillStyle = "#c62828";
    ctx.strokeStyle = "#0c0d0b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(14 * ps * s, -8.5 * ps * s, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Base plate shadow & crisp dual-bevel porcelain/steel hero platter
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(2 * s, 2.5 * s, 18.2 * ps * s, 10.1 * ps * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = dish.eaten ? "#5a574f" : "#d8d3c3";
  ctx.strokeStyle = "#1c1d18";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17 * ps * s, 9.5 * ps * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner plate well bevel
  ctx.fillStyle = dish.eaten ? "#4a4740" : "#b8b2a2";
  ctx.beginPath();
  ctx.ellipse(0, 0.4 * s, 13.4 * ps * s, 7.2 * ps * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp subtle ★ marker on self plate so owner spots it immediately from across the cell
  if (dish.isOwnDish && !dish.eaten) {
    ctx.font = `700 ${Math.max(8, Math.round(9 * s))}px var(--font-mono), monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0c0d0b";
    ctx.fillText("★", 0.5, 11.5 * ps * s + 0.5);
    ctx.fillStyle = "#b8c94a";
    ctx.fillText("★", 0, 11.5 * ps * s);
  }

  if (dish.eaten) {
    ctx.save();
    ctx.scale(ps * 0.92, ps * 0.92);
    // Ravaged dirty plate: spilled grease/sauce stains, gnawed bone & stray cutlery
    ctx.fillStyle = "rgba(74, 42, 26, 0.55)";
    ctx.beginPath();
    ctx.ellipse(-2 * s, 1 * s, 9 * s, 4.5 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d9d4c4";
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(-8 * s, -2 * s);
    ctx.lineTo(7 * s, 3 * s);
    ctx.stroke();
    ctx.fillStyle = "#d9d4c4";
    ctx.beginPath();
    ctx.arc(-8 * s, -2 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.arc(7 * s, 3 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
    return;
  }

  // Distinct 2D food art per DishKind scaled proportionally for the big hero platter
  ctx.save();
  ctx.scale(1.28, 1.28);
  switch (dish.kind) {
    case "ROAST_FOWL":
      ctx.fillStyle = "#8a4d22";
      ctx.beginPath();
      ctx.ellipse(-1 * s, -3 * s, 11 * s, 6.5 * s, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b97236";
      ctx.beginPath();
      ctx.ellipse(-2 * s, -5 * s, 7 * s, 3.2 * s, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e4e0d3";
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(8 * s, -2 * s);
      ctx.lineTo(13 * s, -4 * s);
      ctx.stroke();
      break;
    case "RIB_ROAST":
      ctx.fillStyle = "#62221c";
      ctx.fillRect(-10 * s, -7 * s, 20 * s, 8 * s);
      ctx.fillStyle = "#8d3428";
      ctx.fillRect(-8 * s, -8 * s, 16 * s, 3 * s);
      ctx.fillStyle = "#e4e0d3";
      for (const bx of [-7, -2, 3, 7]) {
        ctx.fillRect(bx * s, -1 * s, 1.8 * s, 3.5 * s);
      }
      break;
    case "STEW_POT":
      ctx.fillStyle = "#2b2c2a";
      ctx.beginPath();
      ctx.ellipse(0, -4 * s, 10 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7d4b23";
      ctx.beginPath();
      ctx.ellipse(0, -5 * s, 7.5 * s, 4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d4a72c";
      ctx.fillRect(-3 * s, -6 * s, 2.2 * s, 2 * s);
      ctx.fillRect(2 * s, -4.5 * s, 2 * s, 2 * s);
      break;
    case "BREAD_LOAF":
      ctx.fillStyle = "#9b6b34";
      ctx.beginPath();
      ctx.ellipse(0, -4 * s, 11 * s, 6.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#5c3b19";
      ctx.lineWidth = 1.2 * s;
      for (const sx of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.moveTo((sx - 2) * s, -7 * s);
        ctx.lineTo((sx + 2) * s, -2 * s);
        ctx.stroke();
      }
      break;
    case "FRUIT_BOWL":
      ctx.fillStyle = "#7b2626";
      ctx.beginPath();
      ctx.arc(-5 * s, -4 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b8c94a";
      ctx.beginPath();
      ctx.arc(3 * s, -3 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d4a72c";
      ctx.beginPath();
      ctx.arc(-1 * s, -8 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "CAKE_TIER":
      ctx.fillStyle = "#d8d1bf";
      ctx.fillRect(-9 * s, -8 * s, 18 * s, 9 * s);
      ctx.fillStyle = "#8e2d2d";
      ctx.fillRect(-9 * s, -4 * s, 18 * s, 2 * s);
      ctx.fillStyle = "#ece6d6";
      ctx.beginPath();
      ctx.ellipse(0, -8 * s, 9 * s, 4.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c62828";
      ctx.beginPath();
      ctx.arc(0, -10 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "WINE_DECANT":
      ctx.fillStyle = "#1c241b";
      ctx.fillRect(-6 * s, -21 * s, 6 * s, 19 * s);
      ctx.fillRect(-4.5 * s, -26 * s, 3 * s, 6 * s);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(-5 * s, -14 * s, 4 * s, 5 * s);
      ctx.fillStyle = "#7a1919";
      ctx.fillRect(3 * s, -9 * s, 5 * s, 7 * s);
      break;
    case "CANNED_HASH":
    default:
      ctx.fillStyle = "#6e7368";
      ctx.fillRect(-8 * s, -9 * s, 16 * s, 9 * s);
      ctx.fillStyle = "#b8b4a4";
      ctx.beginPath();
      ctx.ellipse(0, -9 * s, 8 * s, 3.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#8c4a2e";
      ctx.beginPath();
      ctx.ellipse(0, -9 * s, 6 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();

  ctx.restore();
}

function drawContrabandCloche(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  intact: boolean,
  hovered: boolean,
  perfNow: number
): void {
  ctx.save();
  ctx.translate(x, y);

  // Platter rim
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.ellipse(2 * s, 3 * s, 25 * s, 13 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = intact ? "#8e9185" : "#44423b";
  ctx.strokeStyle = hovered ? "#d4a72c" : "#1b1c17";
  ctx.lineWidth = hovered ? 2.5 : 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 23 * s, 12 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (intact) {
    // Gleaming metallic dome cloche (the iconic sealed luxury tray)
    const domeGrad = ctx.createRadialGradient(-6 * s, -12 * s, 2, 0, -6 * s, 20 * s);
    domeGrad.addColorStop(0, "#f2efe4");
    domeGrad.addColorStop(0.45, "#a7a99c");
    domeGrad.addColorStop(1, "#45473f");
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(0, -1 * s, 18 * s, Math.PI, 0, false);
    ctx.ellipse(0, -1 * s, 18 * s, 7 * s, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hovered ? "#d4a72c" : "#2b2c26";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle amber beacon ring pulsing when intact
    const pulse = 0.35 + Math.sin(perfNow * 0.005) * 0.25;
    ctx.strokeStyle = `rgba(212, 167, 44, ${pulse})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Top handle knob
    ctx.fillStyle = "#e4e0d3";
    ctx.beginPath();
    ctx.arc(0, -21 * s, 3.2 * s, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Breached: dented lid discarded crookedly beside empty tray
    ctx.fillStyle = "#5c3329";
    ctx.beginPath();
    ctx.ellipse(0, -1 * s, 14 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(15 * s, -4 * s);
    ctx.rotate(0.55);
    ctx.fillStyle = "#6c6e64";
    ctx.beginPath();
    ctx.arc(0, 0, 11 * s, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                     2D ARTICULATED PRISONER CHARACTERS                     */
/* -------------------------------------------------------------------------- */

function drawInmateCharacter(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  opts: {
    x: number;
    y: number;
    facing: PlayerFacing;
    pose: "IDLE" | "WALK" | "EAT" | "STRIKE" | "RESTRAINED" | "DEAD";
    nickname: string;
    labelLift?: number;
    appearance: InmateAppearance;
    walkCycle: number;
    isSelf: boolean;
    showLabel: boolean;
    restrained: boolean;
    intimidated: boolean;
    bloodStained?: boolean;
    scar?: "SCORCHED" | "FROSTBIT" | null;
    engagePrompt?: string | null;
    engageLocked?: boolean;
    repTier?: "CLEAN" | "SUSPECT" | "FLAGGED";
    shorted?: boolean;
    perfNow?: number;
  }
): void {
  const app = opts.appearance;
  const base = worldToScreen(opts.x, opts.y, proj, 0);
  const s = base.scale * app.heightScale;
  const bob =
    opts.pose === "WALK"
      ? Math.abs(Math.sin(opts.walkCycle)) * 4.5 * s
      : Math.sin(opts.walkCycle) * 1.1 * s;
  const swing = opts.pose === "WALK" ? Math.sin(opts.walkCycle) * 7 * s : 0;
  const perfNow = opts.perfNow ?? 0;

  const shoulderW =
    app.build === "BROAD"
      ? 17.5 * s
      : app.build === "SLIM"
        ? 13.5 * s
        : app.build === "COMPACT"
          ? 14.5 * s
          : 15.5 * s;
  const waistW = app.taperedTorso ? shoulderW * 0.78 : shoulderW * 0.96;
  const elderStoop = app.age === "ELDER" ? 2.5 * s : 0;

  ctx.save();
  ctx.translate(base.x, base.y);

  // Soft floor contact shadow
  ctx.fillStyle = "rgba(4, 6, 4, 0.56)";
  ctx.beginPath();
  ctx.ellipse(0, 2 * s, shoulderW * 1.12, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  if (opts.pose === "DEAD") {
    // Slumped lifeless body with dried blood stain
    ctx.fillStyle = "rgba(130, 24, 24, 0.65)";
    ctx.beginPath();
    ctx.ellipse(-4 * s, 1 * s, 24 * s, 11 * s, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = app.jacketColor;
    ctx.beginPath();
    ctx.ellipse(0, -4 * s, 21 * s, 10 * s, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = app.skinShadow;
    ctx.beginPath();
    ctx.arc(16 * s, -6 * s, 7 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const engageAccent = opts.engagePrompt
    ? opts.engageLocked
      ? "#858479"
      : opts.engagePrompt.includes("JUSTICE")
        ? "#b8c94a"
        : opts.engagePrompt.includes("BRAWL") || opts.engagePrompt.includes("AMBUSH")
          ? "#c62828"
          : "#d4a72c"
    : null;

  // Tactical ring on hovered cellmate (subtle gray FORCE LOCKED or active V3 gate ring)
  if (opts.engagePrompt && engageAccent) {
    if (opts.engageLocked) {
      ctx.strokeStyle = "rgba(133, 132, 121, 0.62)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4 * s, 4 * s]);
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 23 * s, 10.5 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = engageAccent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 24 * s, 11 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4 * s, 3 * s]);
      ctx.beginPath();
      ctx.ellipse(0, 2 * s, 29 * s, 13.5 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (opts.isSelf && opts.showLabel) {
    // Self highlight ring under feet (ultra-subtle bone-green ring)
    ctx.strokeStyle = "rgba(184, 201, 74, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 2 * s, 19 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Legs / dark weathered boots
  const legSpread = waistW * 0.42;
  ctx.fillStyle = app.pantsColor;
  ctx.fillRect(-legSpread - 3.5 * s + swing * 0.4, -18 * s, 7 * s, 20 * s);
  ctx.fillRect(legSpread - 3.5 * s - swing * 0.4, -18 * s, 7 * s, 20 * s);

  const hunch = (opts.pose === "EAT" ? 10 * s : 0) + elderStoop;
  const torsoTop = -52 * s - bob + hunch;
  const torsoBot = -16 * s - bob + hunch * 0.65;

  // Back-draping long hair / braids behind torso when facing DOWN/LEFT/RIGHT
  const headY = -61 * s - bob + hunch * 1.15;
  if (app.hairStyle === "LONG" && opts.facing !== "UP") {
    ctx.fillStyle = app.hairColor;
    ctx.beginPath();
    ctx.roundRect(-11.5 * s, headY - 1 * s, 23 * s, 20 * s, 5 * s);
    ctx.fill();
  }

  // Torso (distinct silhouette per build & gender)
  ctx.fillStyle = app.jacketColor;
  ctx.strokeStyle =
    opts.scar === "FROSTBIT"
      ? "#e4e0d3"
      : opts.scar === "SCORCHED"
        ? "#d4a72c"
        : "#181713";
  ctx.lineWidth = opts.scar ? 1.8 : 1.4;
  ctx.beginPath();
  ctx.moveTo(-shoulderW, torsoTop + 6 * s);
  ctx.quadraticCurveTo(-shoulderW, torsoTop, -shoulderW + 6 * s, torsoTop);
  ctx.lineTo(shoulderW - 6 * s, torsoTop);
  ctx.quadraticCurveTo(shoulderW, torsoTop, shoulderW, torsoTop + 6 * s);
  ctx.lineTo(waistW, torsoBot);
  ctx.lineTo(-waistW, torsoBot);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Outfit style details (collars, lapels, rolled sleeves / sleeveless arms)
  if (app.outfitStyle === "HEAVY_COAT") {
    ctx.fillStyle = app.trimColor;
    ctx.beginPath();
    ctx.moveTo(-6 * s, torsoTop);
    ctx.lineTo(0, torsoTop + 12 * s);
    ctx.lineTo(6 * s, torsoTop);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(12,13,11,0.55)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, torsoTop + 11 * s);
    ctx.lineTo(0, torsoBot);
    ctx.stroke();
  } else if (app.outfitStyle === "WORK_JACKET") {
    ctx.fillStyle = app.trimColor;
    ctx.fillRect(-shoulderW * 0.45, torsoTop, shoulderW * 0.9, 4 * s);
    ctx.strokeStyle = "rgba(12,13,11,0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, torsoTop + 4 * s);
    ctx.lineTo(0, torsoBot);
    ctx.stroke();
  } else if (app.outfitStyle === "HENLEY") {
    ctx.fillStyle = app.trimColor;
    ctx.fillRect(-2 * s, torsoTop + 2 * s, 4 * s, 9 * s);
    ctx.fillStyle = "#c8c3b4";
    ctx.fillRect(-0.8 * s, torsoTop + 4 * s, 1.6 * s, 1.6 * s);
    ctx.fillRect(-0.8 * s, torsoTop + 8 * s, 1.6 * s, 1.6 * s);
  }

  // Sleeveless vest / rolled-sleeves exposed forearms in character's skin tone
  if (
    opts.pose !== "EAT" &&
    (app.outfitStyle === "SLEEVELESS_VEST" || app.outfitStyle === "ROLLED_SLEEVES")
  ) {
    const armTop =
      app.outfitStyle === "SLEEVELESS_VEST" ? torsoTop + 6 * s : torsoTop + 16 * s;
    const armLen = app.outfitStyle === "SLEEVELESS_VEST" ? 21 * s : 12 * s;
    ctx.fillStyle = app.skinColor;
    ctx.strokeStyle = "#181713";
    ctx.lineWidth = 1;
    ctx.fillRect(-shoulderW - 2.2 * s, armTop, 4.5 * s, armLen);
    ctx.strokeRect(-shoulderW - 2.2 * s, armTop, 4.5 * s, armLen);
    ctx.fillRect(shoulderW - 2.3 * s, armTop, 4.5 * s, armLen);
    ctx.strokeRect(shoulderW - 2.3 * s, armTop, 4.5 * s, armLen);
  }

  // Chest inmate stencil patch or weathered neck bandana
  if (app.accessory === "CHEST_PATCH" && opts.facing !== "UP") {
    ctx.fillStyle = "#d8d4c5";
    ctx.fillRect(shoulderW * 0.22, torsoTop + 9 * s, 7 * s, 4.5 * s);
    ctx.fillStyle = "#161814";
    ctx.fillRect(shoulderW * 0.26, torsoTop + 10.6 * s, 5 * s, 1.4 * s);
  } else if (app.accessory === "NECK_BANDANA") {
    ctx.fillStyle = "#6e382b";
    ctx.beginPath();
    ctx.moveTo(-7.5 * s, torsoTop - 1 * s);
    ctx.lineTo(7.5 * s, torsoTop - 1 * s);
    ctx.lineTo(0, torsoTop + 8.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#261612";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Bone-steel frost rime outline on FROSTBIT scar (zero cyan!)
  if (opts.scar === "FROSTBIT") {
    ctx.strokeStyle = "rgba(228, 224, 211, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(
      -shoulderW - 2 * s,
      torsoTop - 2 * s,
      (shoulderW + 2 * s) * 2,
      torsoBot - torsoTop + 4 * s,
      9 * s
    );
    ctx.stroke();
    ctx.fillStyle = "rgba(228, 224, 211, 0.25)";
    ctx.fillRect(-12 * s, torsoTop + 2 * s, 6 * s, 3 * s);
    ctx.fillRect(6 * s, torsoTop + 5 * s, 5 * s, 3 * s);
  }

  // Crimson hand/torso smudge receipt when bloodStained
  if (opts.bloodStained) {
    ctx.fillStyle = "rgba(198, 40, 40, 0.72)";
    ctx.beginPath();
    ctx.ellipse(-6 * s, torsoTop + 20 * s, 6.5 * s, 4.2 * s, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c62828";
    ctx.fillRect(7 * s, torsoTop + 24 * s, 4.5 * s, 4.5 * s);
    ctx.fillRect(-13 * s, torsoTop + 26 * s, 3.8 * s, 4.5 * s);
  }

  // Flickering amber scorch embers on SCORCHED scar
  if (opts.scar === "SCORCHED") {
    const ePulse = 0.5 + Math.sin(perfNow * 0.012 + opts.x) * 0.45;
    ctx.fillStyle = `rgba(212, 167, 44, ${0.45 + ePulse * 0.4})`;
    ctx.fillRect(-12 * s, torsoTop + 6 * s - ((perfNow * 0.01) % 6) * s, 2.5 * s, 2.5 * s);
    ctx.fillStyle = `rgba(198, 40, 40, ${0.5 + ePulse * 0.35})`;
    ctx.fillRect(9 * s, torsoTop + 10 * s - ((perfNow * 0.014 + 3) % 7) * s, 2.5 * s, 2.5 * s);
    ctx.fillStyle = "rgba(38, 22, 14, 0.55)";
    ctx.fillRect(-13 * s, torsoTop + 2 * s, 8 * s, 10 * s);
  }

  // Subtle fabric shoulder highlight
  ctx.fillStyle = "rgba(228, 224, 211, 0.08)";
  ctx.beginPath();
  ctx.ellipse(0, torsoTop + 3 * s, shoulderW * 0.85, 4.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arms / Pose variation
  if (opts.pose === "EAT") {
    const chew = Math.sin(opts.walkCycle * 3.5) * 2.5 * s;
    ctx.strokeStyle =
      app.outfitStyle === "SLEEVELESS_VEST" ? app.skinColor : app.jacketColor;
    ctx.lineWidth = 6.5 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-shoulderW * 0.9, torsoTop + 10 * s);
    ctx.lineTo(-9 * s, torsoTop + 20 * s + chew);
    ctx.moveTo(shoulderW * 0.9, torsoTop + 10 * s);
    ctx.lineTo(9 * s, torsoTop + 20 * s - chew);
    ctx.stroke();
  } else if (opts.pose === "STRIKE") {
    ctx.strokeStyle = "#c62828";
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(0, -34 * s, 26 * s, -0.7, 0.8);
    ctx.stroke();
    ctx.strokeStyle = "#858479";
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(10 * s, -38 * s);
    ctx.lineTo(29 * s, -22 * s);
    ctx.stroke();
  }

  // Head (diverse skin tone + jaw shadow)
  const headR = app.build === "SLIM" ? 10 * s : 10.6 * s;
  ctx.fillStyle = app.skinColor;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  // Subtle lower-face shading for depth
  ctx.fillStyle = app.skinShadow;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.arc(0, headY + 1.4 * s, headR * 0.92, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = opts.scar === "FROSTBIT" ? "#e4e0d3" : "#1d1b16";
  ctx.lineWidth = opts.scar === "FROSTBIT" ? 1.5 : 1.2;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.stroke();

  // Face details when not turned away (facing DOWN / LEFT / RIGHT)
  const faceShiftX =
    opts.facing === "LEFT" ? -2.8 * s : opts.facing === "RIGHT" ? 2.8 * s : 0;
  if (opts.facing !== "UP") {
    // Eyes
    ctx.fillStyle = "#141310";
    const eyeY = headY + 0.4 * s;
    ctx.beginPath();
    ctx.arc(faceShiftX - 3.3 * s, eyeY, 1.35 * s, 0, Math.PI * 2);
    ctx.arc(faceShiftX + 3.3 * s, eyeY, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();

    // Elder / veteran brow crease
    if (app.age === "ELDER" || app.age === "VETERAN") {
      ctx.strokeStyle = app.skinShadow;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 5 * s, eyeY - 2.6 * s);
      ctx.lineTo(faceShiftX - 1.5 * s, eyeY - 2.3 * s);
      ctx.moveTo(faceShiftX + 1.5 * s, eyeY - 2.3 * s);
      ctx.lineTo(faceShiftX + 5 * s, eyeY - 2.6 * s);
      ctx.stroke();
    }

    // Facial hair
    if (app.facialHair === "FULL_BEARD") {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.6, headY + 2.2 * s, headR * 0.88, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fill();
    } else if (app.facialHair === "MUSTACHE") {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.roundRect(faceShiftX - 4.5 * s, headY + 3.4 * s, 9 * s, 2.6 * s, 1.2 * s);
      ctx.fill();
    } else if (app.facialHair === "GOATEE") {
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.ellipse(faceShiftX, headY + 6.4 * s, 3.2 * s, 2.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (app.facialHair === "STUBBLE") {
      ctx.fillStyle = "rgba(22, 20, 18, 0.28)";
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.5, headY + 2.5 * s, headR * 0.82, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.fill();
    }

    // Facial accessories: Glasses, Eye Patch, Cheek Scar
    if (app.accessory === "GLASSES") {
      ctx.strokeStyle = "#d8d4c5";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(faceShiftX - 6.2 * s, eyeY - 2 * s, 5 * s, 3.8 * s);
      ctx.strokeRect(faceShiftX + 1.2 * s, eyeY - 2 * s, 5 * s, 3.8 * s);
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 1.2 * s, eyeY - 0.2 * s);
      ctx.lineTo(faceShiftX + 1.2 * s, eyeY - 0.2 * s);
      ctx.stroke();
    } else if (app.accessory === "EYE_PATCH") {
      ctx.strokeStyle = "#161614";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 8 * s, eyeY - 4 * s);
      ctx.lineTo(faceShiftX + 8 * s, eyeY + 2 * s);
      ctx.stroke();
      ctx.fillStyle = "#161614";
      ctx.beginPath();
      ctx.ellipse(faceShiftX + 3.3 * s, eyeY, 2.6 * s, 2.1 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (app.accessory === "CHEEK_SCAR") {
      ctx.strokeStyle = "#7a2c24";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(faceShiftX + 2 * s, eyeY + 1.5 * s);
      ctx.lineTo(faceShiftX + 5.6 * s, eyeY + 5.2 * s);
      ctx.stroke();
    }
  }

  // Hairstyles (10 distinct silhouettes, facing-aware)
  ctx.fillStyle = app.hairColor;
  if (app.hairStyle === "AFRO") {
    ctx.beginPath();
    ctx.arc(0, headY - 3.5 * s, headR * 1.22, opts.facing === "UP" ? 0 : Math.PI * 0.85, opts.facing === "UP" ? Math.PI * 2 : Math.PI * 2.15);
    ctx.fill();
  } else if (app.hairStyle === "HIGH_BUN") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.03, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.04, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, headY - headR - 2.6 * s, 4.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#858479";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-4 * s, headY - headR - 0.3 * s);
    ctx.lineTo(4 * s, headY - headR - 0.3 * s);
    ctx.stroke();
  } else if (app.hairStyle === "BRAIDS") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.04, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.05, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    }
    // Twin hanging braids
    for (const side of [-1, 1]) {
      ctx.fillRect(side * (headR - 2.5 * s) - 2 * s, headY - 2 * s, 4 * s, 17 * s);
      ctx.fillStyle = "#858479";
      ctx.fillRect(side * (headR - 2.5 * s) - 2 * s, headY + 12.5 * s, 4 * s, 1.5 * s);
      ctx.fillStyle = app.hairColor;
    }
  } else if (app.hairStyle === "LONG") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-11.5 * s, headY - 1 * s, 23 * s, 22 * s, 5 * s);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.06, Math.PI * 0.95, Math.PI * 2.05, false);
      ctx.closePath();
      ctx.fill();
    }
  } else if (app.hairStyle === "BOB") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-11 * s, headY, 22 * s, 11 * s);
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2 * s, headR * 1.08, Math.PI * 0.9, Math.PI * 2.1, false);
      ctx.fill();
      ctx.fillRect(-11 * s, headY - 2 * s, 3.2 * s, 11 * s);
      ctx.fillRect(7.8 * s, headY - 2 * s, 3.2 * s, 11 * s);
    }
  } else if (app.hairStyle === "MOHAWK") {
    ctx.beginPath();
    ctx.roundRect(-3.2 * s, headY - headR - 4.5 * s, 6.4 * s, 11 * s, 2 * s);
    ctx.fill();
  } else if (app.hairStyle === "BEANIE") {
    ctx.fillStyle = "#33362f";
    ctx.beginPath();
    ctx.arc(0, headY - 2.5 * s, headR * 1.08, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#484d42";
    ctx.fillRect(-headR * 1.08, headY - 4.5 * s, headR * 2.16, 4 * s);
    ctx.strokeStyle = "#181a16";
    ctx.lineWidth = 1;
    ctx.strokeRect(-headR * 1.08, headY - 4.5 * s, headR * 2.16, 4 * s);
  } else if (app.hairStyle === "BALD") {
    // Subtle specular sheen on shaved crown + side fringe
    ctx.fillStyle = "rgba(228, 224, 211, 0.18)";
    ctx.beginPath();
    ctx.ellipse(-2.5 * s, headY - 5 * s, 3.5 * s, 2 * s, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (app.hairStyle === "BUZZ") {
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 0.98, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 3 * s, headR * 0.98, Math.PI * 1.05, Math.PI * 1.95, false);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // SWEPT
    if (opts.facing === "UP") {
      ctx.beginPath();
      ctx.arc(0, headY - 1 * s, headR * 1.06, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, headY - 2.5 * s, headR * 1.1, Math.PI * 0.95, Math.PI * 2.05, false);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Bound wrists indicator (Zip-Ties)
  if (opts.restrained) {
    ctx.strokeStyle = "#d4a72c";
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(-10 * s, -30 * s);
    ctx.lineTo(10 * s, -26 * s);
    ctx.moveTo(-10 * s, -26 * s);
    ctx.lineTo(10 * s, -30 * s);
    ctx.stroke();
  }

  // Minimal floating stencil name tag + public repTier indicator (FLAGGED/SUSPECT)
  if (opts.showLabel && opts.nickname) {
    const repSuffix =
      opts.repTier === "FLAGGED"
        ? " [!]"
        : opts.repTier === "SUSPECT"
          ? " [?]"
          : "";
    const displayTag = `${opts.nickname}${repSuffix}${opts.shorted ? " · NO PLATE" : ""}`;
    ctx.textAlign = "center";
    ctx.font = `700 ${Math.max(9, Math.round(10 * s))}px var(--font-mono), monospace`;
    const tagY = headY - (18.5 + 13 * (opts.labelLift ?? 0)) * s;
    ctx.fillStyle = "rgba(8, 10, 9, 0.72)";
    ctx.fillText(displayTag, 1, tagY + 1);
    ctx.fillStyle = opts.isSelf
      ? "#b8c94a"
      : opts.shorted || opts.repTier === "SUSPECT" || opts.intimidated
          ? "#d4a72c"
          : "#e4e0d3";
    ctx.fillText(displayTag, 0, tagY);
  }

  // Tactical engage micro-tag above hovered cellmate (FORCE LOCKED or V3 gate reason)
  if (opts.engagePrompt && engageAccent) {
    const py = headY - 34 * s;
    ctx.font = "700 10px var(--font-mono), monospace";
    const bw = ctx.measureText(opts.engagePrompt).width + 12;
    const bh = 16;
    ctx.fillStyle = "rgba(12, 13, 11, 0.94)";
    ctx.strokeStyle = engageAccent;
    ctx.lineWidth = 1;
    ctx.fillRect(-bw * 0.5, py - bh, bw, bh);
    ctx.strokeRect(-bw * 0.5, py - bh, bw, bh);
    ctx.textAlign = "center";
    ctx.fillStyle = engageAccent;
    ctx.fillText(opts.engagePrompt, 0, py - 4);
  }

  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*                     LIGHTING, BUBBLES & GAS BLACKOUT                       */
/* -------------------------------------------------------------------------- */

function drawAtmosphericLighting(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  proj: RoomProjection,
  dustMotes: DustMote[],
  perfNow: number,
  alarmFlashing: boolean,
  isPreDrop = false
): void {
  // Cold pale overhead shaft light cone (amber-warm pulse during PRE_DROP)
  const coneGrad = ctx.createLinearGradient(proj.cx, 0, proj.cx, height * 0.76);
  if (isPreDrop) {
    const p = 0.14 + Math.sin(perfNow * 0.008) * 0.06;
    coneGrad.addColorStop(0, `rgba(212, 167, 44, ${p})`);
    coneGrad.addColorStop(0.55, "rgba(212, 167, 44, 0.05)");
    coneGrad.addColorStop(1, "rgba(212, 167, 44, 0)");
  } else {
    coneGrad.addColorStop(0, "rgba(205, 224, 214, 0.22)");
    coneGrad.addColorStop(0.55, "rgba(180, 200, 190, 0.08)");
    coneGrad.addColorStop(1, "rgba(180, 200, 190, 0)");
  }
  drawPolygon(
    ctx,
    [
      { x: proj.cx - 120 * proj.baseScale, y: 0 },
      { x: proj.cx + 120 * proj.baseScale, y: 0 },
      { x: proj.cx + 300 * proj.baseScale, y: height * 0.78 },
      { x: proj.cx - 300 * proj.baseScale, y: height * 0.78 },
    ],
    coneGrad
  );

  // Drifting concrete dust motes
  for (const mote of dustMotes) {
    const mx = ((mote.x + Math.sin(perfNow * 0.0005 + mote.phase) * 0.02 + 1) % 1) * width;
    const my = ((mote.y + (perfNow * 0.000018 * (mote.speed * 100))) % 1) * height;
    ctx.fillStyle = alarmFlashing
      ? `rgba(255, 110, 110, ${mote.alpha * 0.9})`
      : isPreDrop
        ? `rgba(212, 167, 44, ${mote.alpha * 0.95})`
        : `rgba(228, 224, 211, ${mote.alpha})`;
    ctx.beginPath();
    ctx.arc(mx, my, mote.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWorldSpeechBubbles(
  ctx: CanvasRenderingContext2D,
  proj: RoomProjection,
  r: ClientRoomState,
  av: LocalAvatarState,
  others: Map<string, { x: number; y: number; facing: PlayerFacing; walkCycle: number }>,
  wallNow: number
): void {
  const TTL = 6500;
  const recent = (list: ClientMessageView[]) =>
    list.filter((m) => wallNow - m.createdAt < TTL).slice(-1);

  const cellBubbles = recent(r.messages.CELL);
  for (const msg of cellBubbles) {
    const speaker = r.players.find((p) => p.nickname === msg.senderName);
    if (!speaker) continue;
    const sx = speaker.isSelf ? av.x : others.get(speaker.id)?.x ?? speaker.posX;
    const sy = speaker.isSelf ? av.y : others.get(speaker.id)?.y ?? speaker.posY;
    const pt = worldToScreen(sx, sy, proj, 96);
    drawBubbleBox(ctx, pt.x, pt.y, msg.text, "#e4e0d3", wallNow - msg.createdAt, TTL);
  }

  const aboveBubbles = recent(r.messages.ABOVE);
  for (const msg of aboveBubbles) {
    const pt = worldToScreen(0, -140, proj, 185);
    drawBubbleBox(
      ctx,
      pt.x,
      pt.y,
      `▲ ${formatFloorCode(msg.senderFloor)}: ${msg.text}`,
      "#b8c94a",
      wallNow - msg.createdAt,
      TTL
    );
  }

  const belowBubbles = recent(r.messages.BELOW);
  for (const msg of belowBubbles) {
    const pt = worldToScreen(0, 12, proj, 12);
    drawBubbleBox(
      ctx,
      pt.x,
      pt.y,
      `▼ ${formatFloorCode(msg.senderFloor)}: ${msg.text}`,
      "#d4a72c",
      wallNow - msg.createdAt,
      TTL
    );
  }
}

function drawBubbleBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  accent: string,
  age: number,
  ttl: number
): void {
  const alpha = age > ttl - 1200 ? Math.max(0, (ttl - age) / 1200) : 1;
  const trimmed = text.length > 44 ? `${text.slice(0, 41)}...` : text;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = "600 10px var(--font-mono), monospace";
  const w = ctx.measureText(trimmed).width + 16;
  const h = 22;
  ctx.fillStyle = "rgba(12, 13, 11, 0.88)";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.fillRect(x - w * 0.5, y - h, w, h);
  ctx.strokeRect(x - w * 0.5, y - h, w, h);
  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.fillText(trimmed, x, y - 7);
  ctx.restore();
}

function drawSedationGasOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  perfNow: number
): void {
  const gasAlpha = Math.min(0.78, progress * 1.15);
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * (0.35 - progress * 0.25),
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.65
  );
  grad.addColorStop(0, `rgba(148, 166, 128, ${gasAlpha * 0.28})`);
  grad.addColorStop(1, `rgba(92, 110, 74, ${gasAlpha * 0.88})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Rolling fog plumes entering from sides
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const cx =
      width * 0.5 +
      side * width * (0.58 - progress * 0.42) +
      Math.sin(perfNow * 0.001 + i) * 35;
    const cy = height * (0.18 + i * 0.14);
    const rad = Math.max(width, height) * (0.28 + progress * 0.18);
    const pg = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
    pg.addColorStop(0, `rgba(176, 192, 152, ${0.26 * Math.min(1, progress * 1.4)})`);
    pg.addColorStop(1, "rgba(176, 192, 152, 0)");
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth blackout fade during final 0.8s
  if (progress > 0.82) {
    const blackAlpha = (progress - 0.82) / 0.18;
    ctx.fillStyle = `rgba(6, 7, 5, ${Math.min(1, blackAlpha)})`;
    ctx.fillRect(0, 0, width, height);
  }
}
