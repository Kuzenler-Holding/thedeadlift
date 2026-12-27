"use client";

import { useEffect, useRef } from "react";
import { RECKON, RULES, boarding, stepOn } from "@/game/rules";
import type { NightReport, PitEvent, PitView } from "@/game/types";
import { pitAudio, type Place } from "@/lib/audio";
import { getServerNow } from "@/lib/serverClock";

/*
 * Turns what happens in the pit into noise. Two rules, or the loudspeaker becomes a witness:
 * only `PitView` may cause a sound, and what only you know makes a sound that others would hear as
 * nothing special (your own card, a note, a verdict) or do not hear at all.
 */

/** Runs each `[ms after start, sound]` on the server's clock. What is already over stays silent. */
function onClock(start: number, beats: readonly (readonly [number, () => void])[]): () => void {
  const ids = beats.flatMap(([at, play]) => {
    const wait = start + at - getServerNow();
    return wait > -150 ? [window.setTimeout(play, Math.max(0, wait))] : [];
  });
  return () => ids.forEach((id) => window.clearTimeout(id));
}

/** We were here when this began, instead of reloading into the middle of it. */
const justNow = (start: number, ms = 1500): boolean => getServerNow() - start < ms;

/** Where somebody stands on the screen. */
function panOf(view: PitView, id: string | null | undefined): number {
  const p = view.players.find((q) => q.id === id);
  return p && p.floor !== null ? Math.max(-0.7, Math.min(0.7, p.x / 420)) : 0;
}

function placeOf(view: PitView, e: PitEvent): Place {
  const levels = e.floor === 0 ? 0 : Math.abs(e.floor - view.me.floor);
  return levels ? { levels, below: e.floor > view.me.floor } : { pan: panOf(view, e.actorId ?? e.targetId) };
}

/** One crack per line of the board that does not meet, in the order the board draws them. */
function cracksIn(report: NightReport): number {
  return report.board.reduce((sum, row) => {
    const stories = new Set(row.oaths.map((o) => `${o.came}/${o.left}`)).size;
    return sum + (row.clashAbove ? 1 : 0) + Math.max(0, stories - 1);
  }, 0);
}

const boardMs = (report: NightReport): number => report.board.length * 120 + 250 + cracksIn(report) * 200;

/** Mount once per match. `speaking`: somebody is talking on a live microphone right now. */
export function usePitAudio(view: PitView, speaking = false): void {
  const { events, phase, stage, me, report, day } = view;

  /* ---------- the room itself ---------- */

  const live = view.comms === "VOICE";
  useEffect(() => {
    pitAudio.setTalk(!live ? "NONE" : speaking ? "SPEAKING" : "ROOM");
  }, [live, speaking]);

  const inPit = phase !== "LOBBY" && phase !== "ENDED";
  const onLift = phase === "LIFT" || phase === "RECKONING";
  useEffect(() => pitAudio.setPitAir(inPit), [inPit]);
  useEffect(() => pitAudio.setDeck(onLift), [onLift]);
  useEffect(
    () => () => {
      pitAudio.setTalk("NONE");
      pitAudio.setDeck(false);
      pitAudio.setPitAir(false);
      pitAudio.stopHeld();
    },
    []
  );
  // Whatever hung, chewed or came down the shaft belongs to the phase it began in
  useEffect(() => () => pitAudio.stopHeld(), [phase, day]);

  /* ---------- what just happened ---------- */

  const lastEvent = useRef<number | null>(null);
  /** Plates each person emptied in front of us today. A fake one counts: it looked the same. */
  const emptied = useRef({ day: 0, by: new Map<string, number>() });
  useEffect(() => {
    if (emptied.current.day !== day) emptied.current = { day, by: new Map() };
    const newest = events.reduce((m, e) => Math.max(m, e.id), 0);
    // Joining or reloading mid-match: remember who ate, but do not replay history
    const seen = lastEvent.current;
    lastEvent.current = Math.max(newest, seen ?? 0);
    for (const e of events) {
      const fresh = seen !== null && e.id > seen;
      if (e.kind === "ATE" && e.actorId && e.floor === me.floor && (fresh || (seen === null && phase === "FEED" && e.at >= view.phaseStartedAt))) {
        emptied.current.by.set(e.actorId, (emptied.current.by.get(e.actorId) ?? 0) + 1);
      }
      if (fresh) hear(view, e, emptied.current.by);
    }
    // Everything else in here is read from the view that carried the events
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  /* ---------- mornings ---------- */

  useEffect(() => {
    if (phase !== "WAKE" || !justNow(view.phaseStartedAt)) return;
    const starved = view.starvedLastNight.length > 0;
    const dark = view.twist === "BLACKOUT";
    if (day === 1) {
      return onClock(view.phaseStartedAt, [
        [0, () => pitAudio.playRoster()],
        [RULES.ROSTER_MS, () => pitAudio.playCard()],
      ]);
    }
    return onClock(view.phaseStartedAt, [
      [0, () => pitAudio.playDay()],
      // Somebody's plate, or the lights, or neither: never all at once
      ...(starved ? ([[700, () => pitAudio.playStarved()]] as const) : []),
      ...(dark ? ([[starved ? 4600 : 900, () => pitAudio.playBlackout()]] as const) : []),
      ...(!starved && !dark ? ([[450, () => pitAudio.playMorning()]] as const) : []),
      ...(me.note ? ([[starved || view.twist !== "NONE" ? 3500 : 2200, () => pitAudio.playNote()]] as const) : []),
    ]);
    // One morning per day
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, day]);

  /* ---------- the table comes back up ---------- */

  useEffect(() => {
    if (phase !== "LIFT") return;
    const t = boarding(day);
    const wait = view.phaseStartedAt + t.LOCK_AT - getServerNow();
    if (wait < 0) return;
    pitAudio.playSlabComing(wait);
    const on = view.players.filter((p) => p.alive);
    const stop = onClock(view.phaseStartedAt, [
      [t.LOCK_AT, () => pitAudio.playSlabClank()],
      [t.LOCK_AT + t.OPEN_MS - 300, () => pitAudio.playLeaves()],
      ...on.map((p, i) => {
        const s = stepOn(day, i, on.length);
        return [s.at + s.jump, () => pitAudio.playJumpOn({ pan: Math.max(-0.7, Math.min(0.7, p.x / 420)) })] as const;
      }),
    ]);
    return () => {
      stop();
      pitAudio.stopSlabComing();
    };
    // One table per night
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, day]);

  /* ---------- the slab ---------- */

  const { where, nextAt } = view.slab;
  const coming = phase === "FEED" && where === "COMING";
  useEffect(() => {
    if (!coming || !nextAt) return;
    pitAudio.playSlabComing(nextAt - getServerNow());
    return () => pitAudio.stopSlabComing();
  }, [coming, nextAt]);

  // It locks on every level in turn. You cannot see those levels; you count the thuds
  useEffect(() => {
    if (phase !== "FEED" || !me.alive) return;
    const lap = RULES.SLAB_STOP_MS + RULES.SLAB_TRAVEL_MS;
    const beats = Array.from({ length: view.floors }, (_, k) => {
      const floor = view.twist === "INVERTED" ? view.floors - k : k + 1;
      const levels = Math.abs(floor - me.floor);
      // On your own level you are there; riding, you arrive together with it
      const mine = levels === 0 || (me.riding && levels === 1);
      return [RULES.SLAB_LEAD_MS + k * lap, () => !mine && pitAudio.playSlabClank({ levels, below: floor > me.floor })] as const;
    });
    return onClock(view.phaseStartedAt, beats);
  }, [phase, view.phaseStartedAt, view.floors, view.twist, me.floor, me.alive, me.riding]);

  /* ---------- bodies near you ---------- */

  const eaters = [
    ...view.players.filter((p) => p.doing === "EAT" && p.floor !== null).map((p) => `${p.id} ${(p.floor ?? 0) - me.floor}`),
    ...view.shadows.filter((s) => s.doing === "EAT").map((s) => `${s.key} 1`),
  ].join("|");
  const eating = useRef<string[]>([]);
  useEffect(() => {
    const now = eaters ? eaters.split("|") : [];
    for (const key of eating.current) if (!now.includes(key)) pitAudio.stopEating(key);
    for (const key of now) {
      if (eating.current.includes(key)) continue;
      const [id, off] = key.split(" ");
      const levels = Math.abs(Number(off));
      pitAudio.startEating(key, levels ? { levels, below: Number(off) > 0 } : { pan: panOf(view, id) });
    }
    eating.current = now;
    // Who eats is the whole story; positions only matter at the first bite
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eaters]);

  const looking = me.doing === "PEEK";
  useEffect(() => {
    if (looking) pitAudio.playPeek();
  }, [looking]);
  useEffect(() => {
    if (me.riding) pitAudio.playRide();
  }, [me.riding]);

  /* ---------- the lift, evening ---------- */

  const swore = view.players.filter((p) => p.sworn).map((p) => p.id).join();
  const prevSwore = useRef(swore);
  useEffect(() => {
    const before = prevSwore.current.split(",");
    prevSwore.current = swore;
    if (stage !== "SWEAR") return;
    const who = swore.split(",").find((id) => id && !before.includes(id));
    if (who) pitAudio.playChalk({ pan: panOf(view, who) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swore, stage]);

  // The scale only speaks once the oaths have been read, and then the cables keep on about it
  const load = report?.load ?? "HOLDS";
  useEffect(() => {
    if (stage !== "TALK" || !report || !justNow(view.stageStartedAt)) return;
    return onClock(view.stageStartedAt, [[Math.max(1600, boardMs(report) + 350), () => pitAudio.playScale(load)]]);
    // Once per evening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, day]);
  const arguing = stage === "TALK" || stage === "POINT";
  useEffect(() => {
    pitAudio.setLiftStrain(arguing ? load : "HOLDS");
    return () => pitAudio.setLiftStrain("HOLDS");
  }, [arguing, load]);

  // The evening tightens with the clock: slowly while people talk, fast while they point
  useEffect(() => {
    if (!arguing) return;
    const tighten = (): void => {
      const u = (getServerNow() - view.stageStartedAt) / Math.max(1, view.phaseEndsAt - view.stageStartedAt);
      pitAudio.setDread(stage === "TALK" ? 0.55 * Math.max(0, u) ** 1.4 : 0.6 + 0.4 * u);
    };
    tighten();
    const id = window.setInterval(tighten, 1000);
    return () => {
      window.clearInterval(id);
      pitAudio.setDread(null);
    };
  }, [arguing, stage, view.stageStartedAt, view.phaseEndsAt]);

  const points = view.players.map((p) => `${p.id}>${p.point ?? ""}`).join();
  const prevPoints = useRef(points);
  useEffect(() => {
    const before = prevPoints.current.split(",");
    prevPoints.current = points;
    if (stage !== "POINT") return;
    const raised = view.players.filter((p) => p.point && !before.includes(`${p.id}>${p.point}`));
    if (!raised.length) return;
    const share = (id: string | null): number =>
      id === "NOBODY" ? 0 : view.players.filter((p) => p.point === id).length / Math.max(1, view.fingersNeeded);
    if (raised.some((p) => p.point === me.id)) pitAudio.playAccused(share(me.id));
    else pitAudio.playPoint(Math.max(...raised.map((p) => share(p.point))), { pan: panOf(view, raised[0].id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, stage]);

  // One lamp, one voice. No clock ticks here: the quiet does that
  const lastWords = stage === "LAST_WORDS";
  useEffect(() => {
    if (!lastWords) return;
    if (justNow(view.stageStartedAt)) pitAudio.playLastWords();
    pitAudio.setLamp(true);
    return () => pitAudio.setLamp(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastWords]);

  /* ---------- the reckoning, beat by beat, on the same clock as the picture ---------- */

  const startedAt = view.phaseStartedAt;
  useEffect(() => {
    if (phase !== "RECKONING" || !report) return;
    const thrown = Boolean(report.thrownId);
    const t = thrown ? RECKON.THROW : RECKON.CALM;
    const last = view.snapped >= view.cables;
    const over = last || report.hooked || day >= view.maxDays || view.height >= view.surface;
    return onClock(startedAt, [
      ...(thrown
        ? ([
            [0, () => pitAudio.playHush()],
            [t.PUSH_AT, () => pitAudio.playPush()],
            [t.FALL_AT, () => (report.thrownId === me.id ? pitAudio.playFall("DEATH") : pitAudio.playLongFall())],
            [t.NAME_AT, () => pitAudio.playStamp()],
            // The same for both sides: a glutton's loudspeaker must not cheer
            // Nor may it tell a bait from an innocent before the picture does
            [t.ROLE_AT, () => pitAudio.playVerdict(report.thrownRole === "GLUTTON" ? "CAUGHT" : "WRONG")],
          ] as const)
        : view.doomed
          ? ([[100, () => pitAudio.playMercy()]] as const)
          : []),
      [t.CLIMB_AT, () => {
        if (report.hooked) pitAudio.playVerdict("BAIT");
        else if (report.outcome === "WRONG") pitAudio.playCableSnap(last);
        else if (report.climbed > 0) pitAudio.playClimb(report.climbed, report.outcome === "STRAINED");
      }],
      ...(over ? [] : ([[t.END - 1500, () => pitAudio.playGas()]] as const)),
    ]);
    // The report is fixed once the reckoning starts; new views must not restart the beats
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, startedAt]);

  const before = useRef(phase);
  useEffect(() => {
    const from = before.current;
    before.current = phase;
    if (phase !== "ENDED" || from === "ENDED" || !view.winner) return;
    const { winner } = view;
    // If a fall in the shaft ended it, let them land first; the dead who skipped ahead have heard it all
    const died = view.players.find((p) => p.id === me.id)?.death?.day;
    const id = window.setTimeout(() => pitAudio.playWin(winner), from === "FEED" && (died ?? day) === day ? 2600 : 250);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /* ---------- words, clocks and what only you know ---------- */

  const line = view.chat.at(-1);
  const prevLine = useRef(line?.id);
  useEffect(() => {
    if (line && line.id !== prevLine.current && line.fromId !== me.id) {
      if (line.voice) pitAudio.playShout(line.voice === "BELOW");
      else pitAudio.playRadioStatic();
    }
    prevLine.current = line?.id;
  }, [line, me.id]);

  // The slab about to leave your level, or the last seconds to swear or point
  const slabMine = phase === "FEED" && where === "HERE" && me.alive;
  const pressing = stage === "SWEAR" || stage === "POINT";
  const deadline = pressing ? view.phaseEndsAt : slabMine ? (nextAt ?? 0) : 0;
  useEffect(() => {
    if (!deadline || !me.alive) return;
    const from = pressing ? 5 : 3;
    return onClock(deadline, Array.from({ length: from }, (_, i) => [(i - from) * 1000, () => pitAudio.playTick(i === from - 1)] as const));
  }, [deadline, pressing, me.alive]);

  const known = useRef(me.intel.length);
  useEffect(() => {
    const news = me.intel.slice(known.current);
    known.current = me.intel.length;
    for (const i of news) {
      // The morning card first, then the hand in the pocket
      if (i.kind === "STONE") window.setTimeout(() => pitAudio.playStone(), RULES.WAKE_MS);
      // These have a sound of their own
      else if (!["FAKE_PLATE", "ROTTEN_PLATE", "SLIPPED", "CAUGHT"].includes(i.kind)) pitAudio.playNote();
    }
  }, [me.intel]);

  useEffect(() => {
    if (me.ready) pitAudio.playReady();
  }, [me.ready]);

  const mine = view.doomed === me.id && lastWords;
  const starving = me.alive && phase === "FEED" && me.life <= RULES.LIFE_NIGHT;
  const beat = mine ? 780 : starving ? 980 + 9 * me.life : 0;
  useEffect(() => {
    if (!beat) return;
    const id = window.setInterval(() => pitAudio.playHeartbeat(), beat);
    return () => window.clearInterval(id);
  }, [beat]);
}

/** One event, once. */
function hear(view: PitView, e: PitEvent, emptied: ReadonlyMap<string, number>): void {
  const { me, events } = view;
  const at = placeOf(view, e);
  const mine = e.targetId === me.id;
  /** The same moment, told as several events. */
  const with_ = (kind: PitEvent["kind"], floor?: number): PitEvent | undefined =>
    events.find((o) => o !== e && o.kind === kind && o.at === e.at && (floor === undefined || o.floor === floor));

  switch (e.kind) {
    case "SLAB_ARRIVE":
      // Other levels are heard on the clock, whether you happen to look or not
      if (!at.levels) pitAudio.playSlabClank();
      break;
    case "SLAB_LEAVE":
      if (at.levels) break;
      pitAudio.playSlabLeave();
      if (me.riding) pitAudio.playSlabComing(RULES.SLAB_TRAVEL_MS);
      break;
    case "ATE": {
      if (at.levels || !e.actorId) return pitAudio.playEat(at);
      const cheated = e.actorId === me.id && me.intel.some((i) => i.kind === "FAKE_PLATE" && i.at === e.at);
      if (cheated) pitAudio.playHollowPlate();
      else if ((emptied.get(e.actorId) ?? 0) >= 2) pitAudio.playSecondPlate(at);
      else pitAudio.playEat(at);
      break;
    }
    case "VOMIT":
      pitAudio.playVomit(at);
      break;
    case "SHOVE":
      pitAudio.playShoveThud(at);
      break;
    case "HANG":
      pitAudio.startHang(e.targetId ?? "shadow", e.at + RULES.HANG_MS - getServerNow(), { ...at, pan: panOf(view, e.targetId), mine });
      break;
    case "PULL":
      pitAudio.stopHang(e.targetId ?? "shadow");
      pitAudio.playPull(!e.actorId, at);
      break;
    case "CLIMB":
      pitAudio.playPull(true, at);
      break;
    case "FALL": {
      pitAudio.stopHang(e.targetId ?? "shadow");
      if (mine) {
        // Leaving one level and landing on the next are two events for the one who does both
        const landing = with_("FALL");
        if (!landing || landing.id > e.id) pitAudio.playFall(me.alive ? "ME" : "DEATH");
      } else if (!with_("SHOVE", e.floor)) pitAudio.playFall("IN", { ...at, pan: panOf(view, e.targetId) });
      // Whoever stood there hears all of a killing fall; everybody else only the scream
      else if (with_("SCREAM") && !at.levels) pitAudio.playLongFall();
      else pitAudio.playFall("AWAY", at);
      break;
    }
    case "SCREAM":
      if (!events.some((o) => o.kind === "FALL" && o.at === e.at && (o.targetId === me.id || (o.floor === me.floor && with_("SHOVE", o.floor))))) pitAudio.playScream();
      break;
    case "MERCY":
      pitAudio.playMercy(at);
      break;
    case "BOARD":
      if (view.report) pitAudio.playBoard(view.report.board.length, cracksIn(view.report));
      break;
  }
}
