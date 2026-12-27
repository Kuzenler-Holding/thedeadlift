"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  GAME_CONFIG,
  QUICK_PINGS,
  formatDayCode,
  formatFloorCode,
  type PactKind,
  type QuickPingText,
  type RepTier,
} from "@/config/game";
import type {
  ClientPactView,
  ClientRoomState,
  GameActions,
  IntercomChannel,
  ItemUseMode,
  LiveRemotePosition,
  ThermalChoice,
} from "@/types/game";
import {
  BloodStainedIcon,
  BrawlIcon,
  CctvLensIcon,
  ContrabandTrayIcon,
  FrostbitIcon,
  GluttonIcon,
  IntercomIcon,
  ItemIcon,
  KeeperIcon,
  PassRationIcon,
  RationPlateIcon,
  ReadyLatchIcon,
  ScorchedIcon,
  ScrapeIcon,
  ShoveIcon,
  SkullIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "@/components/icons/PrisonIcons";
import { ConcreteCellCanvas } from "@/components/game/ConcreteCellCanvas";
import { ChapterCardOverlay } from "@/components/hud/ChapterCardOverlay";
import { AccusePicker } from "@/components/hud/AccusePicker";
import { DailyGoal, LedgerScore } from "@/components/hud/PitLedger";
import { pitAudio } from "@/lib/audio";

export interface TacticalCockpitProps {
  room: ClientRoomState;
  actions: GameActions;
  busy: boolean;
  error: string | null;
  livePositionsRef?: React.RefObject<Map<string, LiveRemotePosition>>;
}

const PACT_KINDS: readonly { kind: PactKind; label: string }[] = [
  { kind: "SAVE_MY_PLATE", label: "SAVE PLATE" },
  { kind: "SEND_DRINK", label: "SEND DRINK" },
  { kind: "HOLD_THIEF", label: "HOLD THIEF" },
];

function repTierBadgeClass(tier: RepTier): string {
  switch (tier) {
    case "FLAGGED":
      return "border-pit-blood bg-pit-blood text-pit-bone animate-pulse";
    case "SUSPECT":
      return "border-pit-amber text-pit-amber";
    case "CLEAN":
    default:
      return "border-pit-border text-pit-stencil";
  }
}

function formatPactKindLabel(kind: PactKind): string {
  return kind.replaceAll("_", " ");
}

function formatTimer(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10000) return `${(clamped / 1000).toFixed(1)}s`;
  const s = Math.ceil(clamped / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function shortedNames(floor: ClientRoomState["floors"][number]): string {
  const names = floor.inmates.filter((i) => i.alive && i.shortedToday).map((i) => i.nickname);
  return names.length ? ` — no plate: ${names.join(", ")}` : "";
}

export function TacticalCockpit({
  room,
  actions,
  busy,
  error,
  livePositionsRef,
}: TacticalCockpitProps) {
  const [muted, setMuted] = useState(false);
  const [shoutOpen, setShoutOpen] = useState(false);
  const [pactsOpen, setPactsOpen] = useState(false);
  const [pactDir, setPactDir] = useState<"ABOVE" | "BELOW">("ABOVE");
  const [pactKind, setPactKind] = useState<PactKind>("SAVE_MY_PLATE");
  const [shoutChannel, setShoutChannel] = useState<IntercomChannel>("CELL");
  const [shoutText, setShoutText] = useState("");
  const [nearestDishId, setNearestDishId] = useState<string | null>(null);
  const shoutInputRef = useRef<HTMLInputElement | null>(null);
  const pactsToggleRef = useRef<HTMLButtonElement | null>(null);
  const shoutToggleRef = useRef<HTMLButtonElement | null>(null);
  const [accuseOpen, setAccuseOpen] = useState(false);
  const accuseBtnRef = useRef<HTMLButtonElement | null>(null);

  // Server-anchored smooth countdown clock
  const clockOffsetRef = useRef<number>(room.serverNow - Date.now());
  const [now, setNow] = useState<number>(room.serverNow);

  useEffect(() => {
    clockOffsetRef.current = room.serverNow - Date.now();
    setNow(room.serverNow);
  }, [room.serverNow]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now() + clockOffsetRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setMuted(pitAudio.isMuted());
  }, []);

  // Audio feedback transitions
  const prevSlabKeyRef = useRef<string>("");
  useEffect(() => {
    const key = `${room.day}:${room.phase}:${room.slab.currentFloor}`;
    if (room.phase === "DROP" && prevSlabKeyRef.current && prevSlabKeyRef.current !== key) {
      pitAudio.playSlabClank();
    }
    prevSlabKeyRef.current = key;
  }, [room.day, room.phase, room.slab.currentFloor]);

  const prevAlarmAtRef = useRef<number | null>(room.slab.weightAlarmAt);
  useEffect(() => {
    if (room.slab.weightAlarmAt !== null && room.slab.weightAlarmAt !== prevAlarmAtRef.current) {
      pitAudio.playWeightAlarm();
    }
    prevAlarmAtRef.current = room.slab.weightAlarmAt;
  }, [room.slab.weightAlarmAt]);

  const prevIntactRef = useRef<boolean>(room.slab.contrabandIntact);
  useEffect(() => {
    if (prevIntactRef.current && !room.slab.contrabandIntact) {
      pitAudio.playContrabandBreach();
    }
    prevIntactRef.current = room.slab.contrabandIntact;
  }, [room.slab.contrabandIntact]);

  const prevPhaseRef = useRef<string>(room.phase);
  useEffect(() => {
    if (room.phase === "PURGE" && prevPhaseRef.current !== "PURGE") {
      pitAudio.playGasSiren();
    }
    prevPhaseRef.current = room.phase;
  }, [room.phase]);

  const prevAliveRef = useRef<number>(room.aliveCount);
  useEffect(() => {
    if (
      room.phase !== "LOBBY" &&
      room.phase !== "ENDED" &&
      room.aliveCount < prevAliveRef.current
    ) {
      pitAudio.playFlatlineBeep();
    }
    prevAliveRef.current = room.aliveCount;
  }, [room.aliveCount, room.phase]);

  // Thermal Containment Override active flag + audio cue + local 10s visual countdown
  const pendingThermalActive = Boolean(
    room.self.alive && room.self.pendingThermal && room.phase === "LOCKDOWN"
  );
  const thermalIsFreeze = room.thermalMode === "CRYO_FREEZE";
  const prevThermalRef = useRef<boolean>(false);
  const thermalDeadlineRef = useRef<number>(0);

  useEffect(() => {
    if (pendingThermalActive && !prevThermalRef.current) {
      thermalDeadlineRef.current = now + GAME_CONFIG.THERMAL_OVERRIDE_MS;
      if (thermalIsFreeze) pitAudio.playCryoFreeze();
      else pitAudio.playThermalScorch();
    }
    if (!pendingThermalActive) {
      thermalDeadlineRef.current = 0;
    }
    prevThermalRef.current = pendingThermalActive;
  }, [pendingThermalActive, thermalIsFreeze, now]);

  const selfEnergy = room.self.energy ?? 60;
  const selfTrust = room.self.trust ?? 50;
  const selfRepTier: RepTier = room.self.repTier ?? "CLEAN";
  const selfAlignment = room.self.alignment ?? null;
  const selfSubRole = room.self.subRole ?? null;
  const attackAllowed = room.self.canAttackCellmate !== false;
  const attackGateLabel = room.self.attackGateReason ?? (attackAllowed ? "" : "FORCE LOCKED");

  const isLowHp =
    room.self.alive &&
    room.self.hp < GAME_CONFIG.LOW_HP_THRESHOLD &&
    room.phase !== "ENDED";
  const isLowHunger =
    room.self.alive &&
    room.self.hunger < GAME_CONFIG.HUNGER_RAGE_THRESHOLD &&
    room.phase !== "ENDED";
  const isHighCrt =
    room.self.alive &&
    room.phase !== "ENDED" &&
    ((selfTrust < GAME_CONFIG.TRUST_FLAGGED_THRESHOLD &&
      selfEnergy < GAME_CONFIG.LOW_ENERGY_THRESHOLD) ||
      selfTrust < 20 ||
      selfEnergy < 10);
  const isMildCrt =
    room.self.alive &&
    room.phase !== "ENDED" &&
    !isHighCrt &&
    (selfTrust < GAME_CONFIG.TRUST_FLAGGED_THRESHOLD ||
      selfEnergy < GAME_CONFIG.LOW_ENERGY_THRESHOLD);

  useEffect(() => {
    if (!isLowHp) return;
    pitAudio.playHeartbeat();
    const id = window.setInterval(() => pitAudio.playHeartbeat(), 1500);
    return () => window.clearInterval(id);
  }, [isLowHp]);

  // Bound shout channel validity on floor change / death
  const canAbove = room.self.alive && room.self.floor > 1;
  const canBelow = room.self.alive && room.self.floor < room.totalFloors;
  useEffect(() => {
    if (!room.self.alive) {
      setShoutChannel("DEAD");
      return;
    }
    if (shoutChannel === "DEAD") setShoutChannel("CELL");
    else if (shoutChannel === "ABOVE" && !canAbove) setShoutChannel("CELL");
    else if (shoutChannel === "BELOW" && !canBelow) setShoutChannel("CELL");
  }, [room.self.alive, canAbove, canBelow, shoutChannel]);

  useEffect(() => {
    if (pactDir === "ABOVE" && !canAbove && canBelow) setPactDir("BELOW");
    else if (pactDir === "BELOW" && !canBelow && canAbove) setPactDir("ABOVE");
  }, [pactDir, canAbove, canBelow]);

  const isSlabHere =
    room.self.alive &&
    room.phase === "DROP" &&
    room.slab.currentFloor === room.self.floor;
  const remainingMs = Math.max(0, room.phaseEndsAt - now);
  const phaseDuration =
    room.phase === "PRE_DROP"
      ? GAME_CONFIG.PRE_DROP_MS
      : room.phase === "DROP"
        ? GAME_CONFIG.DROP_FLOOR_MS
        : room.phase === "LOCKDOWN"
          ? GAME_CONFIG.LOCKDOWN_MS
          : room.phase === "PURGE"
            ? GAME_CONFIG.PURGE_MS
            : GAME_CONFIG.CHAPTER_CARD_MS;
  const phasePct = Math.max(0, Math.min(100, (remainingMs / phaseDuration) * 100));

  const cellmateAlive = Boolean(room.cellmate && room.cellmate.alive);
  const selfFloorView = room.floors.find((f) => f.floor === room.self.floor);
  const aboveFloorView = room.floors.find((f) => f.floor === room.self.floor - 1);
  const belowFloorView = room.floors.find((f) => f.floor === room.self.floor + 1);

  const pactList: ClientPactView[] = room.activePacts ?? [];
  const incomingPendingPacts = pactList.filter(
    (p) => p.status === "PENDING" && p.toId === room.self.id
  );
  const otherPacts = pactList.filter(
    (p) => !(p.status === "PENDING" && p.toId === room.self.id)
  );
  const aboveTargets = (aboveFloorView?.inmates ?? []).filter((m) => m.alive && !m.isSelf);
  const belowTargets = (belowFloorView?.inmates ?? []).filter((m) => m.alive && !m.isSelf);
  const activePactTargets = pactDir === "ABOVE" ? aboveTargets : belowTargets;
  const canProposePact =
    room.self.alive &&
    (room.phase === "PRE_DROP" || room.phase === "DROP" || room.phase === "LOCKDOWN") &&
    selfEnergy >= GAME_CONFIG.ENERGY_COST_PACT &&
    activePactTargets.length > 0 &&
    !busy;

  const primaryItemAction = useMemo((): {
    mode: ItemUseMode | null;
    label: string;
    enabled: boolean;
  } => {
    const s = room.self;
    if (!s.alive || s.itemChargesLeft <= 0) {
      return { mode: null, label: s.item.replace("_", " "), enabled: false };
    }
    switch (s.item) {
      case "CROWBAR":
        return {
          mode: "STRIKE",
          label: "STRIKE",
          enabled:
            cellmateAlive &&
            s.canAttackCellmate !== false &&
            (room.phase === "DROP" || room.phase === "LOCKDOWN"),
        };
      case "PILLS":
        return {
          mode: "CONSUME",
          label: "PILLS",
          enabled: room.phase === "DROP" || room.phase === "LOCKDOWN",
        };
      case "TAINTED_CAN":
        return {
          mode: "LACE_SLAB",
          label: "LACE",
          enabled: isSlabHere && room.slab.rationsRemaining > 0,
        };
      case "ZIP_TIES":
        return {
          mode: "RESTRAIN",
          label: "TIE",
          enabled:
            cellmateAlive &&
            (isSlabHere || room.phase === "LOCKDOWN"),
        };
      case "WINCH_CABLE":
        if (s.floor === 1) {
          return {
            mode: "WINCH_LOCK",
            label: "LOCK",
            enabled:
              room.phase === "LOCKDOWN" && !Boolean(selfFloorView?.isHoistLocked),
          };
        }
        return {
          mode: "WINCH_RAID",
          label: "RAID UP",
          enabled:
            room.phase === "LOCKDOWN" &&
            s.floor > 1 &&
            !Boolean(aboveFloorView?.isHoistLocked),
        };
    }
  }, [
    room.self,
    room.phase,
    room.slab.rationsRemaining,
    cellmateAlive,
    isSlabHere,
    selfFloorView?.isHoistLocked,
    aboveFloorView?.isHoistLocked,
  ]);

  const secondaryItemAction = useMemo((): {
    mode: ItemUseMode;
    label: string;
    enabled: boolean;
  } | null => {
    const s = room.self;
    if (!s.alive || s.itemChargesLeft <= 0) return null;
    if (s.item === "CROWBAR") {
      return {
        mode: "INTIMIDATE",
        label: "BLOCK",
        enabled: isSlabHere && cellmateAlive,
      };
    }
    if (s.item === "WINCH_CABLE" && s.floor > 1) {
      return {
        mode: "WINCH_SNAG",
        label: "SNAG",
        enabled:
          room.phase === "LOCKDOWN" && !Boolean(aboveFloorView?.isHoistLocked),
      };
    }
    return null;
  }, [
    room.self,
    room.phase,
    cellmateAlive,
    isSlabHere,
    aboveFloorView?.isHoistLocked,
  ]);

  const canShove =
    room.self.alive &&
    isSlabHere &&
    cellmateAlive &&
    attackAllowed &&
    selfEnergy >= GAME_CONFIG.ENERGY_COST_SHOVE &&
    !Boolean(room.self.shoveUsedThisDrop) &&
    now >= room.self.restrainedUntil &&
    !busy;
  const canBrawl =
    room.self.alive &&
    room.phase === "LOCKDOWN" &&
    cellmateAlive &&
    attackAllowed &&
    selfEnergy >= GAME_CONFIG.ENERGY_COST_BRAWL &&
    !Boolean(room.self.brawlUsedThisLockdown) &&
    now >= room.self.restrainedUntil &&
    !busy;
  const showRest = room.self.alive && room.phase === "DROP" && !isSlabHere;
  const canRest = showRest && !Boolean(room.self.restedToday) && !busy;
  const showWarrant =
    room.self.alive &&
    selfSubRole === "ENFORCER" &&
    cellmateAlive &&
    room.cellmate?.repTier === "FLAGGED" &&
    (room.phase === "DROP" || room.phase === "LOCKDOWN");
  const canWarrant = showWarrant && !Boolean(room.self.warrantUsedToday) && !busy;
  const uneatenFoodDishes = room.slab.tableDishes.filter(
    (d) => !d.eaten && (d.itemCategory ?? "FOOD") === "FOOD"
  );
  const showFrame =
    room.self.alive &&
    selfSubRole === "SABOTEUR" &&
    isSlabHere &&
    !Boolean(room.self.frameUsed);
  const canFrame = showFrame && uneatenFoodDishes.length >= 2 && !busy;

  const showScrape =
    room.self.alive &&
    isSlabHere &&
    room.slab.rationsRemaining === 0;
  const canScrape = showScrape && !Boolean(room.slab.scrapedThisDrop) && !busy;
  const showPassDown =
    room.self.alive &&
    room.phase === "LOCKDOWN" &&
    room.self.floor < room.totalFloors;
  const canPassDown = showPassDown && room.self.pocketRations > 0 && !busy;
  const showReady = room.self.alive && room.phase === "LOCKDOWN";
  const canToggleReady =
    showReady && !(pendingThermalActive && !room.self.lockdownReady) && !busy;

  const cctvCost =
    selfTrust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
      ? GAME_CONFIG.ENERGY_COST_CCTV_TRUSTED
      : GAME_CONFIG.ENERGY_COST_CCTV;
  const canPeekCctv =
    room.self.alive &&
    room.phase === "DROP" &&
    !isSlabHere &&
    room.self.cctvChargesLeft > 0 &&
    !room.self.cctvUsedThisDrop &&
    selfEnergy >= cctvCost &&
    !busy;

  const canEatPocket =
    room.self.alive &&
    room.self.pocketRations > 0 &&
    (room.phase === "DROP" || room.phase === "LOCKDOWN") &&
    !busy;

  const triggerItem = (mode: ItemUseMode | null) => {
    if (!mode || busy) return;
    if (mode === "STRIKE") pitAudio.playStrike();
    else pitAudio.playClick();
    if (mode === "LACE_SLAB") {
      void actions.useItem(mode, nearestDishId ?? undefined);
    } else {
      void actions.useItem(mode);
    }
  };

  const triggerThermal = (choice: ThermalChoice) => {
    if (!pendingThermalActive || busy) return;
    if (choice === "FORCE_EAT") pitAudio.playEat();
    else pitAudio.playClick();
    void actions.resolveThermal?.(choice);
  };

  const triggerShoveOrBrawl = () => {
    if (canShove) {
      pitAudio.playShoveThud();
      void actions.shoveCellmate?.();
    } else if (canBrawl) {
      pitAudio.playBrawlImpact();
      void actions.brawlCellmate?.();
    }
  };

  const triggerRest = () => {
    if (!canRest) return;
    pitAudio.playClick();
    void actions.restAtBunk?.();
  };

  const triggerWarrant = () => {
    if (!canWarrant) return;
    pitAudio.playBrawlImpact();
    void actions.issueWarrant?.();
  };

  const triggerFrame = () => {
    if (!canFrame) return;
    const own = uneatenFoodDishes.find((d) => d.isOwnDish);
    const other = uneatenFoodDishes.find((d) => d.id !== own?.id);
    const d1 = own ?? uneatenFoodDishes[0];
    const d2 = other ?? uneatenFoodDishes.find((d) => d.id !== d1.id);
    if (!d1 || !d2) return;
    pitAudio.playClick();
    void actions.frameDishes?.(d1.id, d2.id);
  };

  const triggerReady = () => {
    if (!canToggleReady) return;
    pitAudio.playReadyLatch();
    void actions.toggleReady?.();
  };

  // Hotkeys: 1/2/3 (Thermal when active), Q (item), 2 (secondary), F (pocket), C (CCTV),
  // X (SHOVE/BRAWL), B (REST), P (PACTS), V (FRAME), Shift+W (WARRANT — unadorned W stays WASD north), Space (READY), Enter (shout)
  // NOTE: E (EAT / empty-slab SCRAPE) and G (CLOCHE / LOCKDOWN PASS DOWN) live solely in ConcreteCellCanvas to prevent double-fire!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
        if (e.key === "Escape") {
          t.blur();
          closePopups();
        }
        return;
      }

      // Leave browser shortcuts alone, and let Enter/Space press the focused button.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === "Enter" || e.code === "Space") && t?.closest("button, a")) {
        return;
      }

      if (accusePickerOpen) {
        if (e.key === "Escape") setAccuseOpen(false);
        return;
      }

      if (pendingThermalActive) {
        if (e.key === "1") {
          e.preventDefault();
          triggerThermal("DUMP");
          return;
        }
        if (e.key === "2") {
          e.preventDefault();
          triggerThermal("FORCE_EAT");
          return;
        }
        if (e.key === "3") {
          e.preventDefault();
          triggerThermal("SEAL");
          return;
        }
      }

      if (e.code === "Space" && showReady) {
        e.preventDefault();
        triggerReady();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === "q" && primaryItemAction.enabled && primaryItemAction.mode) {
        triggerItem(primaryItemAction.mode);
      } else if (k === "2" && secondaryItemAction?.enabled) {
        triggerItem(secondaryItemAction.mode);
      } else if (k === "x" && (canShove || canBrawl)) {
        triggerShoveOrBrawl();
      } else if (k === "b" && canRest) {
        triggerRest();
      } else if (k === "v" && canFrame) {
        triggerFrame();
      } else if (k === "w" && e.shiftKey && canWarrant) {
        e.preventDefault();
        triggerWarrant();
      } else if (k === "t" && showAccuse) {
        e.preventDefault();
        openAccuse();
      } else if (k === "p") {
        pitAudio.playClick();
        setShoutOpen(false);
        setPactsOpen((prev) => !prev);
      } else if (k === "f" && canEatPocket) {
        pitAudio.playEat();
        void actions.eatPocketRation();
      } else if (k === "c" && canPeekCctv) {
        pitAudio.playClick();
        void actions.peekCctv();
      } else if (k === "enter") {
        e.preventDefault();
        setPactsOpen(false);
        setShoutOpen(true);
        window.setTimeout(() => shoutInputRef.current?.focus(), 20);
      } else if (e.key === "Escape") {
        closePopups();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const closePopups = () => {
    if (pactsOpen) pactsToggleRef.current?.focus();
    else if (shoutOpen) shoutToggleRef.current?.focus();
    setPactsOpen(false);
    setShoutOpen(false);
  };

  const handleShoutSend = async (text: string) => {
    const clean = text.trim().slice(0, 100);
    if (!clean || busy) return;
    pitAudio.playRadioStatic();
    setShoutText("");
    setShoutOpen(false);
    await actions.sendIntercom(shoutChannel, clean);
  };

  const handleQuickPing = async (ping: QuickPingText) => {
    if (busy) return;
    pitAudio.playRadioStatic();
    setShoutOpen(false);
    if (actions.sendQuickPing) {
      await actions.sendQuickPing(ping);
    } else {
      await actions.sendIntercom(shoutChannel, ping);
    }
  };

  const cctvActive = Boolean(room.activeCctv && room.activeCctv.expiresAt > now);
  const cctvLeftSec = room.activeCctv
    ? Math.max(0, (room.activeCctv.expiresAt - now) / 1000).toFixed(1)
    : "0.0";

  const sealHpCost =
    room.self.role === "GLUTTON" || selfSubRole === "GLUTTON"
      ? GAME_CONFIG.GLUTTON_THERMAL_SEAL_HP
      : GAME_CONFIG.THERMAL_SEAL_HP;
  const thermalLeftMs =
    room.thermalEndsAt && room.thermalEndsAt > 0
      ? Math.max(0, Math.min(remainingMs, room.thermalEndsAt - now))
      : thermalDeadlineRef.current > 0
        ? Math.max(0, Math.min(remainingMs, thermalDeadlineRef.current - now))
        : Math.min(remainingMs, GAME_CONFIG.THERMAL_OVERRIDE_MS);
  const thermalPct = Math.max(
    0,
    Math.min(100, (thermalLeftMs / GAME_CONFIG.THERMAL_OVERRIDE_MS) * 100)
  );

  const phaseLabel =
    room.phase === "PRE_DROP"
      ? `PRE-DROP · ${formatTimer(remainingMs)}`
      : room.phase === "DROP" && !isSlabHere
        ? `SLAB ${formatFloorCode(room.slab.currentFloor)} · ${formatTimer(remainingMs)}`
        : `${room.phase === "CHAPTER_CARD" ? "STARTING" : room.phase} · ${formatTimer(remainingMs)}`;

  // Accusation (LOCKDOWN only)
  const accuseCharges = room.self.accuseChargesLeft ?? 0;
  const accuseTargets = room.players
    .filter((p) => p.alive && !p.isSelf)
    .sort((a, b) => a.floor - b.floor);
  const showAccuse = room.phase === "LOCKDOWN" && room.self.alive && Boolean(actions.accuse);
  const accuseBlock = pendingThermalActive
    ? "PLATE FIRST"
    : room.self.restrainedUntil > now
      ? "TIED UP"
      : room.self.accusedToday
        ? "DONE TODAY"
        : accuseCharges <= 0
          ? "NONE LEFT"
          : accuseTargets.length === 0
            ? "NOBODY"
            : null;
  const accusePickerOpen = accuseOpen && showAccuse && !accuseBlock;
  useEffect(() => {
    if (accuseOpen && (!showAccuse || accuseBlock)) setAccuseOpen(false);
  }, [accuseOpen, showAccuse, accuseBlock]);
  const openAccuse = () => {
    if (!showAccuse || accuseBlock || busy) return;
    pitAudio.playClick();
    setPactsOpen(false);
    setShoutOpen(false);
    accuseBtnRef.current?.focus(); // the picker hands focus back here
    setAccuseOpen(true);
  };

  // Newest public accusation verdict, shown to the whole pit for a few seconds
  const verdict = [...room.events]
    .filter((ev) => ev.text.startsWith("ACCUSATION ") && now - ev.createdAt < 7000)
    .sort((a, b) => b.createdAt - a.createdAt)[0];

  const hasCondition = Boolean(
    selfRepTier !== "CLEAN" ||
      room.self.scar ||
      room.self.bloodStained ||
      room.self.poisonedPending ||
      room.self.poisonedLingering ||
      room.self.hasGrudgeOnCellmate
  );

  return (
    <div
      className={`relative h-[100dvh] w-screen overflow-hidden bg-pit-void text-pit-bone ${
        isLowHp ? "pit-desaturate" : ""
      }`}
    >
      {/* FULL-VIEWPORT 2D CONCRETE CELL GAME WORLD */}
      <main className="w-full h-full">
        <ConcreteCellCanvas
          mode="MATCH"
          room={room}
          actions={actions}
          now={now}
          onNearestDishChange={setNearestDishId}
          livePositionsRef={livePositionsRef}
          className="w-full h-full"
        />
      </main>

      {/* --------------------- TOP-CENTER MINIMAL STENCIL --------------------- */}
      {room.phase !== "CHAPTER_CARD" && (
      <div className="pointer-events-none fixed top-14 lg:top-3 left-1/2 -translate-x-1/2 z-20 w-max flex flex-col items-center gap-1">
        <div className="flex items-center gap-2 sm:gap-2.5 bg-pit-void/90 px-3 py-1 border border-pit-border font-mono text-xs tabular-nums">
          <span className="font-display text-sm sm:text-base uppercase tracking-wider text-pit-bone leading-none">
            {formatDayCode(room.day)}
            <span className="text-pit-bone/60">/{String(room.maxDays).padStart(2, "0")}</span>
          </span>
          <span className="text-pit-border">•</span>
          <span className="font-display text-sm sm:text-base uppercase tracking-wider text-pit-signal leading-none">
            {room.self.alive && room.self.floor > 0
              ? formatFloorCode(room.self.floor)
              : "SPEC"}
          </span>
          <span className="text-pit-border">•</span>
          <span
            className={`font-bold ${
              room.phase === "PURGE" || (isSlabHere && remainingMs < 2500)
                ? "bg-pit-blood text-pit-bone px-1 animate-pulse"
                : isSlabHere
                  ? "text-pit-signal"
                  : room.phase === "PRE_DROP"
                    ? "text-pit-amber"
                    : "text-pit-bone"
            }`}
          >
            {phaseLabel}
          </span>
          {(room.phase === "PRE_DROP" || room.phase === "DROP") && (
            <>
              <span className="text-pit-border hidden sm:inline">•</span>
              <span className="hidden sm:inline text-[10px] text-pit-bone/75">
                PLATES{" "}
                <strong className="text-pit-bone">
                  {room.slab.rationsRemaining}/{room.slab.rationsTotal}
                </strong>
              </span>
            </>
          )}
        </div>

        {/* Hairline Phase Timer Bar */}
        <div className="w-48 sm:w-64 h-1 bg-pit-void/90 border border-pit-border/80 overflow-hidden">
          <div
            className={`h-full transition-all duration-100 ${
              room.phase === "PURGE" || (isSlabHere && remainingMs < 2500)
                ? "bg-pit-blood"
                : isSlabHere
                  ? "bg-pit-signal"
                  : "bg-pit-amber"
            }`}
            style={{ width: `${phasePct}%` }}
          />
        </div>

        {room.phase !== "ENDED" && room.ledger && (
          <div className="flex flex-col items-center gap-0.5 bg-pit-void/90 border border-pit-border px-2.5 py-1 max-w-[calc(100vw-5rem)] text-center">
            <LedgerScore ledger={room.ledger} />
            <DailyGoal self={room.self} />
          </div>
        )}

        {room.self.alive &&
          room.self.shortedToday &&
          (room.phase === "PRE_DROP" || room.phase === "DROP") && (
            <div
              role="status"
              className="max-w-[calc(100vw-7.5rem)] border border-pit-amber bg-pit-void/95 px-2.5 py-1 text-center font-mono text-[11px] leading-tight text-pit-bone"
            >
              <strong className="block uppercase text-pit-amber">Your plate did not come</strong>
              Scrape the tray, or ask for a share.
            </div>
          )}

        {verdict && (
          <div
            role="status"
            className="w-max max-w-[min(28rem,calc(100vw-7.5rem))] border-l-2 border-pit-amber bg-pit-void/95 px-2.5 py-1 text-center font-mono text-[11px] uppercase leading-snug text-pit-bone"
          >
            {verdict.text.replace(" // ", ": ")}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="bg-pit-void/95 border-l-2 border-pit-blood px-2.5 py-0.5 text-[10px] font-mono uppercase text-pit-bone"
          >
            {error}
          </div>
        )}
      </div>
      )}

      {/* Top-Right Minimal Audio, Secret Alignment/Sub-Role & Exit Icons */}
      <div className="fixed top-3 right-3 z-20 flex items-center gap-1.5">
        {selfAlignment && selfSubRole && (
          <div
            title={`Secret Alignment: ${selfAlignment === "ORDER" ? "THE ORDER" : "BLIND RAVAGERS"} · ${selfSubRole.replaceAll("_", " ")}`}
            className={`h-8 px-2 border bg-pit-void/85 flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tabular-nums ${
              selfAlignment === "ORDER"
                ? "border-pit-signal text-pit-signal"
                : selfSubRole === "GLUTTON" || selfSubRole === "SABOTEUR"
                  ? "border-pit-amber text-pit-amber"
                  : "border-pit-blood bg-pit-blood text-pit-bone"
            }`}
          >
            <span>{selfAlignment}</span>
            <span className="text-pit-border hidden sm:inline">·</span>
            <span className="hidden sm:inline">{selfSubRole.replaceAll("_", " ")}</span>
          </div>
        )}
        {(room.smugglerEnabled || (!selfAlignment && room.self.role === "SMUGGLER")) &&
          (room.self.role === "SMUGGLER" || selfSubRole === "SMUGGLER") && (
            <div
              title={`Smuggler — Keep Cloche Sealed (${room.smugglerDeliveries}/${GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED})`}
              className="h-8 px-2 border border-pit-amber bg-pit-void/85 flex items-center gap-1.5 text-[10px] font-mono font-bold text-pit-amber tabular-nums"
            >
              <ContrabandTrayIcon className="w-3.5 h-3.5" />
              <span>
                {room.smugglerDeliveries}/{GAME_CONFIG.SMUGGLER_DELIVERIES_REQUIRED}
              </span>
            </div>
          )}
        {!selfAlignment && room.self.role === "KEEPER" && (
          <div
            title="Keeper — CCTV Code Check"
            className="h-8 px-2 border border-pit-signal bg-pit-void/85 flex items-center gap-1.5 text-[10px] font-mono font-bold text-pit-signal"
          >
            <KeeperIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">KEEPER</span>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            const next = pitAudio.toggleMute();
            setMuted(next);
            if (!next) pitAudio.playClick();
          }}
          aria-label={muted ? "Unmute audio" : "Mute audio"}
          className="w-8 h-8 border border-pit-border bg-pit-void/80 hover:border-pit-signal flex items-center justify-center transition-colors"
        >
          {muted ? (
            <VolumeOffIcon className="w-3.5 h-3.5 text-pit-blood" />
          ) : (
            <VolumeOnIcon className="w-3.5 h-3.5 text-pit-signal" />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            pitAudio.playClick();
            actions.leaveRoom();
          }}
          className="h-8 px-2.5 border border-pit-border bg-pit-void/90 hover:border-pit-blood hover:text-pit-blood text-[10px] font-mono uppercase text-pit-bone/80 transition-colors"
        >
          EXIT
        </button>
      </div>

      {/* ---------------- LEFT EDGE: SLIM 44px VERTICAL SHAFT GAUGE ----------- */}
      <aside
        aria-label="Vertical shaft depth gauge"
        className="fixed left-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2"
      >
        <div className="w-11 border border-pit-border bg-pit-void/80 py-1.5 px-1 flex flex-col gap-1">
          {room.floors.map((fl) => {
            const isSelfFloor = room.self.alive && room.self.floor === fl.floor;
            const isSpectated =
              !room.self.alive && room.activeCctv?.targetFloor === fl.floor;
            const isSlabFloor =
              (room.phase === "DROP" || room.phase === "LOCKDOWN") &&
              room.slab.currentFloor === fl.floor;
            const alarmNow =
              fl.hasWeightAlarm ||
              (room.slab.weightAlarmFloor === fl.floor &&
                room.slab.weightAlarmAt !== null &&
                now - room.slab.weightAlarmAt < 5000);
            const aliveHere = fl.inmates.filter((i) => i.alive).length;

            const cellClass = `relative h-8 w-full border flex flex-col items-center justify-center font-mono text-[9px] tabular-nums transition-colors ${
              alarmNow
                ? "border-pit-blood bg-pit-blood/35 text-pit-bone animate-pulse"
                : isSpectated
                  ? "border-pit-amber bg-pit-amber/20 text-pit-amber font-bold"
                  : isSlabFloor
                    ? "border-pit-signal bg-pit-signal/25 text-pit-signal font-bold"
                    : isSelfFloor
                      ? "border-pit-bone/70 bg-pit-slab text-pit-bone"
                      : "border-pit-border/70 bg-pit-void text-pit-stencil"
            } ${!room.self.alive ? "hover:border-pit-amber cursor-pointer" : ""}`;

            const inner = (
              <>
                <span>{String(fl.floor).padStart(2, "0")}</span>
                <div className="flex items-center gap-0.5 mt-0.5">
                  {fl.inmates.map((m) =>
                    m.alive ? (
                      <span
                        key={m.id}
                        className={`w-1.5 h-1.5 ${
                          m.shortedToday
                            ? "border border-pit-amber"
                            : m.isSelf
                              ? "bg-pit-signal"
                              : "bg-pit-bone/70"
                        }`}
                      />
                    ) : (
                      <SkullIcon key={m.id} className="w-2 h-2 text-pit-blood" />
                    )
                  )}
                </div>
                {fl.isCctvWatched && (
                  <span className="absolute -right-1 -top-1 w-2 h-2 bg-pit-blood animate-pulse" />
                )}
              </>
            );

            if (!room.self.alive) {
              return (
                <button
                  key={fl.floor}
                  type="button"
                  title={`Spectate ${formatFloorCode(fl.floor)} — ${aliveHere} alive${shortedNames(fl)}`}
                  onClick={() => {
                    pitAudio.playClick();
                    void actions.spectateFloor?.(fl.floor);
                  }}
                  className={cellClass}
                >
                  {inner}
                </button>
              );
            }

            return (
              <div
                key={fl.floor}
                title={`${formatFloorCode(fl.floor)} — ${aliveHere} alive${shortedNames(fl)}`}
                className={cellClass}
              >
                {inner}
              </div>
            );
          })}
        </div>

        {/* Compact [C] CCTV Trigger */}
        <button
          type="button"
          disabled={!canPeekCctv}
          onClick={() => {
            pitAudio.playClick();
            void actions.peekCctv();
          }}
          title={`Peek active Slab floor via CCTV [C] (-${cctvCost} ENR)`}
          aria-label={`Peek the Slab floor on CCTV, ${room.self.cctvChargesLeft} charges left`}
          className="w-11 h-10 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-35 flex flex-col items-center justify-center text-pit-signal transition-colors"
        >
          <CctvLensIcon className="w-4 h-4" />
          <span className="text-[8px] font-mono tabular-nums text-pit-bone">
            [C]{room.self.cctvChargesLeft}
          </span>
        </button>
      </aside>

      {/* Top-Left Grainy CCTV Picture-in-Picture Feed */}
      {cctvActive && room.activeCctv && (
        <div className="pit-cctv-scanlines fixed top-28 lg:top-14 left-16 z-20 w-52 sm:w-56 border border-pit-signal bg-pit-void/95 p-2 space-y-1.5 font-mono">
          <div className="flex items-center justify-between text-[10px]">
            {room.self.alive ? (
              <span className="flex items-center gap-1 text-pit-bone font-bold">
                <span className="text-pit-blood animate-pulse">●</span> REC{" "}
                {formatFloorCode(room.activeCctv.targetFloor)}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-pit-amber font-bold">
                CAM {formatFloorCode(room.activeCctv.targetFloor)}
              </span>
            )}
            <span className="text-pit-signal tabular-nums">
              {room.self.alive ? `${cctvLeftSec}s` : "SPEC"}
            </span>
          </div>
          {room.activeCctv.stolenPlatesCount !== undefined && (
            <div className="text-[10px] font-bold border-t border-pit-border/60 pt-1 text-pit-amber tabular-nums">
              [STOLEN PLATES: {room.activeCctv.stolenPlatesCount}]
            </div>
          )}
          {room.activeCctv.codeStatus && (
            <div
              className={`text-[10px] font-bold border-t border-pit-border/60 pt-1 ${
                room.activeCctv.codeStatus === "FLAGGED"
                  ? "text-pit-bone"
                  : "text-pit-signal"
              }`}
            >
              [CODE: {room.activeCctv.codeStatus}]
            </div>
          )}
          {room.activeCctv.inmates.map((w) => (
            <div
              key={w.id}
              className="flex items-center justify-between gap-2 text-[10px] border-t border-pit-border/60 pt-1"
            >
              <div className="min-w-0">
                <div className="text-pit-bone font-bold truncate">{w.nickname}</div>
                <div className="text-[9px] text-pit-signal truncate">
                  {w.lastAction}
                </div>
              </div>
              <span className={w.alive ? "text-pit-bone tabular-nums" : "text-pit-bone font-bold"}>
                {w.alive ? `${w.hp}` : "DEAD"}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ---------------- 10s THERMAL CONTAINMENT OVERRIDE DILEMMA -------------- */}
      {pendingThermalActive && (
        <div className="fixed bottom-60 lg:bottom-28 left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-24px)] max-w-xl bg-pit-void/95 border border-pit-border p-2.5 space-y-2 font-mono">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {thermalIsFreeze ? (
                <FrostbitIcon className="w-4 h-4 text-pit-bone shrink-0" />
              ) : (
                <ScorchedIcon className="w-4 h-4 text-pit-amber shrink-0" />
              )}
              <span
                className={`font-display text-sm sm:text-base uppercase tracking-wider leading-none ${
                  thermalIsFreeze ? "text-pit-bone" : "text-pit-amber"
                }`}
              >
                {thermalIsFreeze ? "CRYO-FREEZE OVERRIDE" : "THERMAL SCORCH OVERRIDE"}
              </span>
            </div>
            <span className="text-xs font-bold tabular-nums text-pit-bone">
              AUTO-DUMP IN {formatTimer(thermalLeftMs)}
            </span>
          </div>

          <div className="w-full h-1 bg-pit-steel overflow-hidden">
            <div
              className={`h-full transition-all duration-100 ${
                thermalIsFreeze ? "bg-pit-bone" : "bg-pit-amber"
              }`}
              style={{ width: `${thermalPct}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerThermal("DUMP")}
              className="border border-pit-border bg-pit-slab hover:border-pit-signal p-1.5 text-left transition-colors disabled:opacity-40"
            >
              <div className="text-[10px] font-bold text-pit-signal leading-tight">
                [1] DUMP DOWN HOLE
              </div>
              <div className="text-[9px] text-pit-stencil tabular-nums mt-0.5">
                0 HP · NO SCAR
              </div>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerThermal("FORCE_EAT")}
              className="border border-pit-border bg-pit-slab hover:border-pit-amber p-1.5 text-left transition-colors disabled:opacity-40"
            >
              <div className="text-[10px] font-bold text-pit-amber leading-tight">
                [2] FORCE-EAT
              </div>
              <div className="text-[9px] text-pit-stencil tabular-nums mt-0.5">
                +{GAME_CONFIG.RATION_HUNGER_GAIN} HGR · -{GAME_CONFIG.THERMAL_FORCE_EAT_HP} HP
              </div>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerThermal("SEAL")}
              className="border border-pit-blood/80 bg-pit-slab hover:border-pit-blood p-1.5 text-left transition-colors disabled:opacity-40"
            >
              <div className="text-[10px] font-bold text-pit-bone leading-tight">
                [3] SEAL &amp; KEEP
              </div>
              <div className="text-[9px] text-pit-stencil tabular-nums mt-0.5">
                +1 POCKET · -{sealHpCost} HP · SCAR
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ------------------ BOTTOM HUD DOCK (ZERO OVERLAP ALL VIEWPORTS) ----- */}
      <div className="pointer-events-none fixed bottom-3 left-3 right-3 z-20 flex flex-wrap lg:flex-nowrap items-end justify-between gap-2">
        {/* Left: L4D2 4-Bar Vitals (HP, HGR, ENR, TRST) + Secret Role & Public repTier */}
        <div className="flex items-end gap-2 min-w-0">
          <div className="w-[156px] sm:w-56 bg-pit-void/90 border border-pit-border p-1.5 sm:p-2 space-y-1 font-mono shrink-0">
            <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px]">
              <span className="font-display text-xs sm:text-sm uppercase tracking-wider text-pit-bone truncate">
                {room.self.nickname}
              </span>
              {room.self.alive ? (
                <span
                  className={`font-bold tabular-nums ${
                    room.self.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                      ? "bg-pit-blood text-pit-bone px-1 animate-pulse"
                      : "text-pit-bone"
                  }`}
                >
                  {room.self.hp}
                </span>
              ) : (
                <SkullIcon className="w-3.5 h-3.5 text-pit-blood shrink-0" />
              )}
            </div>

            {/* 1. HP Bar */}
            <div className="w-full h-2 sm:h-2.5 bg-pit-steel border border-pit-border/70 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  room.self.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                    ? "bg-pit-blood"
                    : room.self.hp > GAME_CONFIG.MAX_HP
                      ? "bg-pit-signal"
                      : "bg-pit-bone"
                }`}
                style={{
                  width: `${
                    room.self.alive
                      ? Math.min(100, (room.self.hp / GAME_CONFIG.MAX_HP) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>

            {/* 2. HGR Bar */}
            <div className="flex items-center gap-1.5 text-[9px] tabular-nums">
              <span className="text-pit-stencil w-6">HGR</span>
              <div className="flex-1 h-1.5 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    room.self.hunger < GAME_CONFIG.HUNGER_RAGE_THRESHOLD
                      ? "bg-pit-blood"
                      : "bg-pit-amber"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, room.self.hunger))}%` }}
                />
              </div>
              <span className="text-pit-bone w-5 text-right">{room.self.hunger}</span>
            </div>

            {/* 3. ENR Bar */}
            <div className="flex items-center gap-1.5 text-[9px] tabular-nums">
              <span className="text-pit-stencil w-6">ENR</span>
              <div className="flex-1 h-1.5 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    selfEnergy < GAME_CONFIG.LOW_ENERGY_THRESHOLD
                      ? "bg-pit-blood animate-pulse"
                      : "bg-pit-amber"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, selfEnergy))}%` }}
                />
              </div>
              <span
                className={`w-5 text-right ${
                  selfEnergy < GAME_CONFIG.LOW_ENERGY_THRESHOLD
                    ? "bg-pit-blood text-pit-bone font-bold"
                    : "text-pit-amber"
                }`}
              >
                {selfEnergy}
              </span>
            </div>

            {/* 4. TRST Bar (private self-only!) */}
            <div className="flex items-center gap-1.5 text-[9px] tabular-nums">
              <span className="text-pit-stencil w-6">TRST</span>
              <div className="flex-1 h-1.5 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    selfTrust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
                      ? "bg-pit-signal"
                      : selfTrust < GAME_CONFIG.TRUST_FLAGGED_THRESHOLD
                        ? "bg-pit-blood"
                        : "bg-pit-bone"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, selfTrust))}%` }}
                />
              </div>
              <span
                className={`w-5 text-right ${
                  selfTrust >= GAME_CONFIG.TRUST_HIGH_THRESHOLD
                    ? "text-pit-signal"
                    : selfTrust < GAME_CONFIG.TRUST_FLAGGED_THRESHOLD
                      ? "bg-pit-blood text-pit-bone font-bold"
                      : "text-pit-bone"
                }`}
              >
                {selfTrust}
              </span>
            </div>

            {/* Public repTier, Secret Alignment/Sub-Role & Condition Chips */}
            <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[8px] font-bold uppercase tabular-nums">
              <span
                title="Public reputation tier visible to everyone"
                className={`border px-1 py-0.5 ${repTierBadgeClass(selfRepTier)}`}
              >
                {selfRepTier}
              </span>
              {selfAlignment && selfSubRole && (
                <span
                  className={`border px-1 py-0.5 ${
                    selfAlignment === "ORDER"
                      ? "border-pit-signal text-pit-signal"
                      : selfSubRole === "GLUTTON" || selfSubRole === "SABOTEUR"
                        ? "border-pit-amber text-pit-amber"
                        : "border-pit-blood bg-pit-blood text-pit-bone"
                  }`}
                >
                  {selfAlignment === "ORDER" ? "ORDER" : "RAV"} ·{" "}
                  {selfSubRole.replaceAll("_", " ")}
                </span>
              )}
              {room.self.shortedToday && room.self.alive && (
                <span className="border border-pit-amber px-1 py-0.5 text-pit-amber">
                  NO PLATE
                </span>
              )}
              {room.self.hasGrudgeOnCellmate && (
                <span className="border border-pit-amber px-1 py-0.5 text-pit-amber">
                  GRUDGE
                </span>
              )}
              {hasCondition && (
                <>
                  {room.self.scar === "SCORCHED" && (
                    <span className="inline-flex items-center gap-0.5 border border-pit-amber px-1 py-0.5 text-pit-amber">
                      <ScorchedIcon className="w-2.5 h-2.5" />
                      SCORCHED
                    </span>
                  )}
                  {room.self.scar === "FROSTBIT" && (
                    <span className="inline-flex items-center gap-0.5 border border-pit-bone/80 px-1 py-0.5 text-pit-bone">
                      <FrostbitIcon className="w-2.5 h-2.5" />
                      FROSTBIT
                    </span>
                  )}
                  {room.self.bloodStained && (
                    <span className="inline-flex items-center gap-0.5 border border-pit-blood px-1 py-0.5 text-pit-bone">
                      <BloodStainedIcon className="w-2.5 h-2.5" />
                      BLOOD
                    </span>
                  )}
                  {(room.self.poisonedPending || room.self.poisonedLingering) && (
                    <span className="inline-flex items-center gap-0.5 border border-pit-blood bg-pit-blood px-1 py-0.5 text-pit-bone animate-pulse">
                      POISONED
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Compact Cellmate Status Bar (shown xl+) with public repTier */}
          {room.cellmate && (
            <div className="hidden xl:block w-36 bg-pit-void/85 border border-pit-border/90 p-1.5 space-y-1 font-mono shrink-0">
              <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className="truncate text-pit-bone/90 uppercase">
                  {room.cellmate.nickname}
                </span>
                {!room.cellmate.alive ? (
                  <SkullIcon className="w-3 h-3 text-pit-blood shrink-0" />
                ) : (
                  <span className="text-pit-stencil tabular-nums">
                    {room.cellmate.hp}
                  </span>
                )}
              </div>
              <div className="w-full h-1.5 bg-pit-steel overflow-hidden">
                <div
                  className={`h-full ${
                    room.cellmate.hp < GAME_CONFIG.LOW_HP_THRESHOLD
                      ? "bg-pit-blood"
                      : "bg-pit-bone/75"
                  }`}
                  style={{
                    width: `${
                      room.cellmate.alive
                        ? Math.min(100, (room.cellmate.hp / GAME_CONFIG.MAX_HP) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              {room.cellmate.shortedToday && room.cellmate.alive && (
                <div className="text-[9px] font-bold uppercase text-pit-amber">No plate today</div>
              )}
              {room.cellmate.repTier && (
                <div className="pt-0.5">
                  <span
                    className={`inline-block text-[8px] font-bold uppercase border px-1 py-0.5 ${repTierBadgeClass(room.cellmate.repTier)}`}
                  >
                    {room.cellmate.repTier}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center: Equipped Item, Pocket Ration & V3 Tactical Action Belt */}
        {room.self.alive && (
          <div className="pointer-events-auto order-last w-full flex flex-wrap justify-center lg:order-none lg:w-auto lg:flex-nowrap items-end gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!primaryItemAction.enabled || busy}
              onClick={() => triggerItem(primaryItemAction.mode)}
              title={`${primaryItemAction.label} [Q]`}
              className="w-11 h-12 sm:w-14 sm:h-14 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 transition-colors relative"
            >
              <ItemIcon
                item={room.self.item}
                className={`w-5 h-5 sm:w-6 sm:h-6 ${
                  room.self.itemChargesLeft > 0 ? "text-pit-bone" : "text-pit-stencil"
                }`}
              />
              <span className="text-[7px] sm:text-[8px] font-mono uppercase text-pit-signal leading-none truncate max-w-full px-0.5">
                <span className="hidden sm:inline">[Q] </span>
                {primaryItemAction.label}
              </span>
            </button>

            {secondaryItemAction && (
              <button
                type="button"
                disabled={!secondaryItemAction.enabled || busy}
                onClick={() => triggerItem(secondaryItemAction.mode)}
                title={`${secondaryItemAction.label} [2]`}
                className="w-10 h-12 sm:w-12 sm:h-14 border border-pit-border bg-pit-void/80 hover:border-pit-amber disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-amber transition-colors"
              >
                <span className="font-display text-[10px] sm:text-xs uppercase leading-none">
                  {secondaryItemAction.label}
                </span>
                <span className="text-[8px] font-mono text-pit-stencil">[2]</span>
              </button>
            )}

            {/* [B] REST AT BUNK (waiting during DROP while Slab is elsewhere) */}
            {showRest && (
              <button
                type="button"
                disabled={!canRest}
                onClick={triggerRest}
                title={
                  room.self.restedToday
                    ? "Already rested at bunk today"
                    : `Rest at bunk (+${GAME_CONFIG.BUNK_REST_ENERGY} ENR, cap ${GAME_CONFIG.BUNK_REST_CAP}) [B]`
                }
                className="w-11 h-12 sm:w-[54px] sm:h-14 border border-pit-amber/80 bg-pit-void/85 hover:border-pit-signal disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-amber font-mono transition-colors"
              >
                <span className="font-display text-xs uppercase leading-none">
                  {room.self.restedToday ? "RESTED" : "REST"}
                </span>
                <span className="text-[7px] sm:text-[8px] uppercase text-pit-stencil leading-none tabular-nums">
                  {room.self.restedToday ? "DONE" : `[B] +${GAME_CONFIG.BUNK_REST_ENERGY}`}
                </span>
              </button>
            )}

            {/* ENFORCER [W] JUSTICE WARRANT (click or Shift+W; W moves UP!) */}
            {showWarrant && (
              <button
                type="button"
                disabled={!canWarrant}
                onClick={triggerWarrant}
                title="Issue Justice Warrant strike (0 TRUST loss) on FLAGGED cellmate [Shift+W]"
                className="w-12 h-12 sm:w-[60px] sm:h-14 border border-pit-signal bg-pit-void/90 hover:bg-pit-signal/20 disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-signal font-mono transition-colors"
              >
                <span className="font-display text-[11px] uppercase leading-none">
                  WARRANT
                </span>
                <span className="text-[7px] sm:text-[8px] uppercase leading-none">
                  {room.self.warrantUsedToday ? "USED" : "[W]"}
                </span>
              </button>
            )}

            {/* SABOTEUR [V] PLATE FRAME */}
            {showFrame && (
              <button
                type="button"
                disabled={!canFrame}
                onClick={triggerFrame}
                title="Plate Frame: swap owner labels on 2 uneaten FOOD plates (1x/match) [V]"
                className="w-11 h-12 sm:w-[54px] sm:h-14 border border-pit-amber bg-pit-void/90 hover:border-pit-blood disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-amber font-mono transition-colors"
              >
                <span className="font-display text-[11px] uppercase leading-none">
                  FRAME
                </span>
                <span className="text-[7px] sm:text-[8px] uppercase leading-none">
                  [V] SWAP
                </span>
              </button>
            )}

            {/* [X] SHOVE (DROP) / BRAWL (LOCKDOWN) — gated cleanly when FORCE LOCKED */}
            {(room.phase === "DROP" || room.phase === "LOCKDOWN") && cellmateAlive && (
              <button
                type="button"
                disabled={!(canShove || canBrawl)}
                onClick={triggerShoveOrBrawl}
                title={
                  !attackAllowed
                    ? attackGateLabel || "FORCE LOCKED"
                    : attackGateLabel
                      ? `${attackGateLabel} [X]`
                      : room.phase === "DROP"
                        ? `Shove cellmate (-${GAME_CONFIG.SHOVE_DROP_DMG} HP, -${GAME_CONFIG.ENERGY_COST_SHOVE} ENR) [X]`
                        : `Brawl cellmate (-${GAME_CONFIG.BRAWL_LOCKDOWN_DMG} HP, -${GAME_CONFIG.ENERGY_COST_BRAWL} ENR) [X]`
                }
                className={`w-11 h-12 sm:w-[54px] sm:h-14 border bg-pit-void/85 disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  attackAllowed
                    ? "border-pit-border hover:border-pit-blood text-pit-bone"
                    : "border-pit-border/60 text-pit-stencil"
                }`}
              >
                {room.phase === "DROP" ? (
                  <ShoveIcon
                    className={`w-4 h-4 sm:w-5 sm:h-5 ${
                      attackAllowed ? "text-pit-amber" : "text-pit-stencil"
                    }`}
                  />
                ) : (
                  <BrawlIcon
                    className={`w-4 h-4 sm:w-5 sm:h-5 ${
                      attackAllowed ? "text-pit-blood" : "text-pit-stencil"
                    }`}
                  />
                )}
                <span className="text-[7px] sm:text-[8px] font-mono uppercase leading-none">
                  {attackAllowed
                    ? `[X] ${room.phase === "DROP" ? "SHOVE" : "BRAWL"}`
                    : "LOCKED"}
                </span>
              </button>
            )}

            {/* [T] ACCUSE (LOCKDOWN) */}
            {showAccuse && (
              <button
                ref={accuseBtnRef}
                type="button"
                disabled={Boolean(accuseBlock) || busy}
                onClick={openAccuse}
                aria-haspopup="dialog"
                title="Name today's thief. Wrong guesses cost trust. [T]"
                className="w-14 h-12 sm:w-[64px] sm:h-14 border border-pit-amber bg-pit-void/90 hover:border-pit-signal disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 text-pit-amber font-mono transition-colors"
              >
                <span className="font-display text-[11px] uppercase leading-none">ACCUSE</span>
                <span className="text-[8px] uppercase leading-none tabular-nums">
                  {accuseBlock ?? `[T] ${accuseCharges} LEFT`}
                </span>
              </button>
            )}

            {/* [E] SCRAPE EMPTY SLAB */}
            {showScrape && (
              <button
                type="button"
                disabled={!canScrape}
                onClick={() => {
                  pitAudio.playScrapeGrate();
                  void actions.scrapeTray?.();
                }}
                title="Scrape empty tray for crumbs [E]"
                className="w-11 h-12 sm:w-[52px] sm:h-14 border border-pit-amber/80 bg-pit-void/85 hover:border-pit-amber disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-amber transition-colors"
              >
                <ScrapeIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-[7px] sm:text-[8px] font-mono uppercase leading-none">
                  [E] SCRAPE
                </span>
              </button>
            )}

            {/* [G] PASS RATION DOWN */}
            {showPassDown && (
              <button
                type="button"
                disabled={!canPassDown}
                onClick={() => {
                  pitAudio.playClick();
                  void actions.passRationDown?.();
                }}
                title={`Pass 1 pocket ration down shaft (+${GAME_CONFIG.TRUST_PASS_DOWN} TRST) [G]`}
                className="w-11 h-12 sm:w-[52px] sm:h-14 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-pit-signal transition-colors"
              >
                <PassRationIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-[7px] sm:text-[8px] font-mono uppercase leading-none">
                  [G] PASS
                </span>
              </button>
            )}

            {/* [R] HOARD the plate in reach (touch + keyboard path for right-click) */}
            {isSlabHere && nearestDishId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  pitAudio.playClick();
                  void actions.hoardRation(nearestDishId);
                }}
                title="Pocket the plate in reach [R]"
                className="w-11 h-12 sm:w-14 sm:h-14 border border-pit-amber/80 bg-pit-void/85 hover:border-pit-amber flex flex-col items-center justify-center gap-0.5 text-pit-amber font-mono transition-colors"
              >
                <span className="font-display text-[11px] uppercase leading-none">
                  HOARD
                </span>
                <span className="text-[8px] leading-none">[R]</span>
              </button>
            )}

            {/* [F] POCKET RATION */}
            <button
              type="button"
              disabled={!canEatPocket}
              onClick={() => {
                pitAudio.playEat();
                void actions.eatPocketRation();
              }}
              title="Eat pocket ration [F]"
              className="w-11 h-12 sm:w-14 sm:h-14 border border-pit-border bg-pit-void/85 hover:border-pit-signal disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 transition-colors relative"
            >
              <RationPlateIcon
                className={`w-4 h-4 sm:w-5 sm:h-5 ${
                  room.self.pocketRations > 0 ? "text-pit-signal" : "text-pit-stencil"
                }`}
              />
              <span className="text-[8px] font-mono tabular-nums text-pit-bone leading-none">
                [F] ×{room.self.pocketRations}
              </span>
            </button>

            {/* [SPACE] READY SKIP TOGGLE */}
            {showReady && (
              <button
                type="button"
                disabled={!canToggleReady}
                onClick={triggerReady}
                title="Toggle ready to skip remaining lockdown [SPACE]"
                className={`h-12 px-2 sm:h-14 sm:px-2.5 border flex flex-col items-center justify-center gap-0.5 font-mono transition-colors disabled:opacity-35 ${
                  room.self.lockdownReady
                    ? "border-pit-signal bg-pit-signal/20 text-pit-signal"
                    : "border-pit-border bg-pit-void/85 text-pit-bone hover:border-pit-signal"
                }`}
              >
                <ReadyLatchIcon className="w-4 h-4" />
                <span className="text-[7px] sm:text-[8px] uppercase leading-none tabular-nums">
                  [SPC] {room.readyCount ?? 0}/{room.readyTotal ?? 0}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Right: Collapsible [P] PACTS + [ENTER] Radio / Shout Toggles */}
        <div className="pointer-events-auto relative flex items-end gap-1.5 shrink-0">
          {pactsOpen && (
            <div className="absolute bottom-14 right-0 w-72 sm:w-80 border border-pit-border bg-pit-void/95 p-2.5 space-y-2 font-mono text-[10px]">
              <div className="flex items-center justify-between border-b border-pit-border pb-1">
                <span className="font-display text-sm uppercase tracking-wider text-pit-signal">
                  VERTICAL PACTS
                </span>
                <span className="text-[9px] text-pit-stencil tabular-nums">
                  -{GAME_CONFIG.ENERGY_COST_PACT} ENR
                </span>
              </div>

              {/* Incoming PENDING pacts with instant Accept/Refuse */}
              {incomingPendingPacts.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[9px] uppercase text-pit-amber font-bold">
                    INCOMING ({incomingPendingPacts.length})
                  </div>
                  {incomingPendingPacts.map((pact) => (
                    <div
                      key={pact.id}
                      className="border border-pit-amber/80 bg-pit-slab p-1.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-pit-bone">
                        <span className="font-bold truncate">
                          {formatFloorCode(pact.fromFloor)} {pact.fromName}
                        </span>
                        <span className="text-pit-amber shrink-0">
                          {formatPactKindLabel(pact.kind)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            pitAudio.playClick();
                            void actions.respondPact?.(pact.id, true);
                          }}
                          className="border border-pit-signal text-pit-signal hover:bg-pit-signal hover:text-pit-void py-0.5 font-bold uppercase transition-colors disabled:opacity-40"
                        >
                          [ACCEPT]
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            pitAudio.playClick();
                            void actions.respondPact?.(pact.id, false);
                          }}
                          className="border border-pit-blood text-pit-bone hover:bg-pit-blood hover:text-pit-bone py-0.5 font-bold uppercase transition-colors disabled:opacity-40"
                        >
                          [REFUSE]
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Active / Sent / History Pacts */}
              {otherPacts.length > 0 && (
                <div className="space-y-1 max-h-24 overflow-y-auto pit-scroll">
                  <div className="text-[9px] uppercase text-pit-stencil">
                    ACTIVE &amp; LOG ({otherPacts.length})
                  </div>
                  {otherPacts.map((pact) => (
                    <div
                      key={pact.id}
                      className="flex items-center justify-between gap-1 border border-pit-border/70 px-1.5 py-1 text-[9px]"
                    >
                      <span className="text-pit-bone truncate">
                        {formatFloorCode(pact.fromFloor)}→{formatFloorCode(pact.toFloor)}{" "}
                        {formatPactKindLabel(pact.kind)}
                      </span>
                      <span
                        className={`font-bold shrink-0 ${
                          pact.status === "HONORED"
                            ? "text-pit-signal"
                            : pact.status === "BROKEN"
                              ? "bg-pit-blood text-pit-bone px-1"
                              : pact.status === "ACTIVE"
                                ? "text-pit-amber"
                                : "text-pit-stencil"
                        }`}
                      >
                        {pact.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* 1-Tap Propose Pact */}
              {room.self.alive && (
                <div className="space-y-1.5 border-t border-pit-border pt-1.5">
                  <div className="text-[9px] uppercase text-pit-stencil">
                    PROPOSE PACT (-{GAME_CONFIG.ENERGY_COST_PACT} ENR)
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[9px]">
                    <button
                      type="button"
                      disabled={!canAbove || aboveTargets.length === 0}
                      onClick={() => setPactDir("ABOVE")}
                      className={`py-0.5 border ${
                        pactDir === "ABOVE"
                          ? "border-pit-signal text-pit-signal bg-pit-slab"
                          : "border-pit-border text-pit-stencil disabled:opacity-30"
                      }`}
                    >
                      ▲ ABOVE ({aboveTargets.length})
                    </button>
                    <button
                      type="button"
                      disabled={!canBelow || belowTargets.length === 0}
                      onClick={() => setPactDir("BELOW")}
                      className={`py-0.5 border ${
                        pactDir === "BELOW"
                          ? "border-pit-signal text-pit-signal bg-pit-slab"
                          : "border-pit-border text-pit-stencil disabled:opacity-30"
                      }`}
                    >
                      ▼ BELOW ({belowTargets.length})
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-[9px]">
                    {PACT_KINDS.map((pk) => (
                      <button
                        key={pk.kind}
                        type="button"
                        onClick={() => setPactKind(pk.kind)}
                        className={`py-1 px-0.5 border truncate ${
                          pactKind === pk.kind
                            ? "border-pit-amber text-pit-amber bg-pit-slab"
                            : "border-pit-border text-pit-stencil hover:text-pit-bone"
                        }`}
                      >
                        {pk.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-col gap-1">
                    {activePactTargets.length > 0 ? (
                      activePactTargets.map((target) => (
                        <button
                          key={target.id}
                          type="button"
                          disabled={!canProposePact}
                          onClick={() => {
                            pitAudio.playClick();
                            void actions.proposePact?.(target.id, pactKind);
                          }}
                          className="w-full py-1 px-2 border border-pit-signal bg-pit-slab hover:bg-pit-signal hover:text-pit-void text-pit-signal font-bold uppercase text-[9px] flex items-center justify-between transition-colors disabled:opacity-35"
                        >
                          <span className="truncate">
                            SEND TO {formatFloorCode(target.floor)} {target.nickname}
                          </span>
                          <span>-{GAME_CONFIG.ENERGY_COST_PACT}</span>
                        </button>
                      ))
                    ) : (
                      <div className="text-[9px] text-pit-stencil text-center py-0.5">
                        NO LIVING INMATE {pactDir}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {shoutOpen && (
            <div className="absolute bottom-14 right-0 w-64 sm:w-72 border border-pit-border bg-pit-void/95 p-2 space-y-1.5 font-mono">
              {room.self.alive ? (
                <div className="grid grid-cols-3 gap-1 text-[9px]">
                  <button
                    type="button"
                    disabled={!canAbove}
                    onClick={() => setShoutChannel("ABOVE")}
                    className={`py-0.5 border ${
                      shoutChannel === "ABOVE"
                        ? "border-pit-signal text-pit-signal bg-pit-slab"
                        : "border-pit-border text-pit-stencil disabled:opacity-30"
                    }`}
                  >
                    ▲ ABOVE
                  </button>
                  <button
                    type="button"
                    onClick={() => setShoutChannel("CELL")}
                    className={`py-0.5 border ${
                      shoutChannel === "CELL"
                        ? "border-pit-signal text-pit-signal bg-pit-slab"
                        : "border-pit-border text-pit-stencil"
                    }`}
                  >
                    ● CELL
                  </button>
                  <button
                    type="button"
                    disabled={!canBelow}
                    onClick={() => setShoutChannel("BELOW")}
                    className={`py-0.5 border ${
                      shoutChannel === "BELOW"
                        ? "border-pit-signal text-pit-signal bg-pit-slab"
                        : "border-pit-border text-pit-stencil disabled:opacity-30"
                    }`}
                  >
                    ▼ BELOW
                  </button>
                </div>
              ) : (
                <div className="text-[9px] text-pit-bone uppercase font-bold">
                  DEAD CHANNEL
                </div>
              )}

              <div className="grid grid-cols-2 gap-1">
                {QUICK_PINGS.map((ping) => (
                  <button
                    key={ping}
                    type="button"
                    onClick={() => void handleQuickPing(ping)}
                    className="border border-pit-border hover:border-pit-signal py-0.5 px-1 text-[9px] uppercase text-pit-stencil hover:text-pit-bone transition-colors truncate"
                  >
                    {ping}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleShoutSend(shoutText);
                }}
                className="flex items-center gap-1"
              >
                <input
                  ref={shoutInputRef}
                  type="text"
                  value={shoutText}
                  onChange={(e) => setShoutText(e.target.value)}
                  maxLength={100}
                  placeholder={`SHOUT ${shoutChannel}...`}
                  className="flex-1 min-w-0 bg-pit-steel border border-pit-border focus:border-pit-signal focus:outline-none px-2 py-1 text-[11px] text-pit-bone"
                />
                <button
                  type="submit"
                  disabled={busy || !shoutText.trim()}
                  className="px-2 py-1 bg-pit-signal text-pit-void font-display text-xs uppercase disabled:opacity-40"
                >
                  OK
                </button>
              </form>
            </div>
          )}

          {/* [P] PACTS Toggle Button w/ Pending Badge */}
          <button
            ref={pactsToggleRef}
            type="button"
            aria-expanded={pactsOpen}
            onClick={() => {
              pitAudio.playClick();
              setShoutOpen(false);
              setPactsOpen((prev) => !prev);
            }}
            aria-label="Toggle vertical pacts"
            className={`relative h-12 px-2.5 border flex items-center gap-1.5 font-mono text-[10px] uppercase transition-colors ${
              pactsOpen
                ? "border-pit-signal bg-pit-slab text-pit-signal"
                : incomingPendingPacts.length > 0
                  ? "border-pit-amber bg-pit-void/90 text-pit-amber animate-pulse"
                  : "border-pit-border bg-pit-void/85 text-pit-bone hover:border-pit-signal"
            }`}
          >
            <span>[P]</span>
            <span className="hidden sm:inline">PACTS</span>
            {incomingPendingPacts.length > 0 && (
              <span className="bg-pit-amber text-pit-void font-bold px-1 text-[9px] tabular-nums leading-tight">
                {incomingPendingPacts.length}
              </span>
            )}
          </button>

          <button
            ref={shoutToggleRef}
            type="button"
            aria-expanded={shoutOpen}
            onClick={() => {
              pitAudio.playClick();
              setPactsOpen(false);
              setShoutOpen((prev) => {
                const next = !prev;
                if (next) window.setTimeout(() => shoutInputRef.current?.focus(), 20);
                return next;
              });
            }}
            aria-label="Toggle radio shout"
            className={`h-12 px-2.5 sm:px-3 border flex items-center gap-2 font-mono text-[10px] uppercase transition-colors ${
              shoutOpen
                ? "border-pit-signal bg-pit-slab text-pit-signal"
                : "border-pit-border bg-pit-void/85 text-pit-bone hover:border-pit-signal"
            }`}
          >
            <IntercomIcon className="w-4 h-4" />
            <span className="hidden sm:inline">[ENTER]</span>
          </button>
        </div>
      </div>

      {accusePickerOpen && (
        <AccusePicker
          targets={accuseTargets}
          chargesLeft={accuseCharges}
          busy={busy}
          onClose={() => setAccuseOpen(false)}
          onPick={(id) => {
            pitAudio.playClick();
            setAccuseOpen(false);
            void actions.accuse?.(id);
          }}
        />
      )}

      {/* L4D2 Grindhouse Progressive Vital, Thermal & Low Trust/Energy CRT Overlays */}
      {pendingThermalActive && (
        <div
          className={thermalIsFreeze ? "pit-thermal-freeze" : "pit-thermal-scorch"}
          aria-hidden="true"
        />
      )}
      {isLowHunger && !isLowHp && !pendingThermalActive && (
        <div className="pit-hunger-warn" aria-hidden="true" />
      )}
      {isLowHp && <div className="pit-bleedout" aria-hidden="true" />}
      {isMildCrt && (
        <div className="pit-panic-crt-mild" aria-hidden="true" />
      )}
      {isHighCrt && <div className="pit-panic-crt" aria-hidden="true" />}

      {/* Chapter Card / Purge Banner / Match Finale */}
      <ChapterCardOverlay
        room={room}
        actions={actions}
        now={now}
        busy={busy}
      />
    </div>
  );
}
