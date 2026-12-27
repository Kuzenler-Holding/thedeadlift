"use client";

import { useEffect, useRef } from "react";
import { RECKON, RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { getServerNow } from "@/lib/serverClock";

/** Turns what happens in the pit into noise. Mount once per match. */
export function usePitAudio(view: PitView): void {
  const lastEvent = useRef<number | null>(null);
  const { events, phase, stage, me, report } = view;

  useEffect(() => {
    const newest = events.reduce((m, e) => Math.max(m, e.id), 0);
    const seen = lastEvent.current;
    lastEvent.current = newest;
    // Joining or reloading mid-match: do not replay history
    if (seen === null) return;
    for (const e of events) {
      if (e.id <= seen) continue;
      switch (e.kind) {
        case "SLAB_ARRIVE":
          pitAudio.playSlabClank();
          break;
        case "SLAB_LEAVE":
          pitAudio.playSlabLeave();
          break;
        case "SHOVE":
          pitAudio.playShoveThud();
          break;
        case "FALL":
          pitAudio.playFall();
          break;
        case "SCREAM":
          pitAudio.playScream();
          break;
        case "ATE":
          pitAudio.playEat();
          break;
        case "VOMIT":
          pitAudio.playVomit();
          break;
        case "WINCH":
          pitAudio.playWinchLatch();
          break;
        case "MERCY":
          pitAudio.playMercy();
          break;
        case "BOARD":
          pitAudio.playBoard(
            view.report?.board.length ?? 0,
            view.report?.board.filter((r) => r.clash || r.clashAbove).length ?? 0
          );
          break;
      }
    }
    // The board that came with this very event is the one on screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  const tooHeavy = Boolean(report && report.loadKg > report.limitKg);
  useEffect(() => {
    if (phase === "WAKE") pitAudio.playSting(view.starvedLastNight.length > 0);
    if (phase === "ENDED") pitAudio.playSting((view.winner === "GLUTTONS") !== (me.role === "GLUTTON"));
    // One sound per phase change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, view.day]);

  // The scale only speaks once the oaths are in
  useEffect(() => {
    if (stage !== "TALK" || !tooHeavy) return;
    const id = window.setTimeout(() => pitAudio.playAlarm(), 1600);
    return () => window.clearTimeout(id);
  }, [stage, tooHeavy, view.day]);

  // The reckoning, beat by beat, on the same clock as the picture
  const startedAt = view.phaseStartedAt;
  useEffect(() => {
    if (phase !== "RECKONING" || !report) return;
    const thrown = Boolean(report.thrownId);
    const t = thrown ? RECKON.THROW : RECKON.CALM;
    const glutton = report.thrownRole === "GLUTTON";
    const goodForMe = glutton !== (me.role === "GLUTTON");
    const beats: [number, () => void][] = [
      [t.CLIMB_AT, () => report.climbed > 0 && pitAudio.playClimb(t.CLIMB_MS, report.outcome === "STRAINED")],
    ];
    if (thrown) {
      beats.push(
        [0, () => pitAudio.playHush()],
        [t.PUSH_AT, () => pitAudio.playShoveThud()],
        [t.FALL_AT, () => pitAudio.playLongFall()],
        [t.NAME_AT, () => pitAudio.playStamp()],
        [t.ROLE_AT, () => pitAudio.playVerdict(goodForMe)]
      );
    }
    if (report.outcome === "WRONG") beats.push([t.CLIMB_AT, () => pitAudio.playCableSnap()]);
    const ids = beats.flatMap(([at, play]) => {
      const wait = startedAt + at - getServerNow();
      return wait > -120 ? [window.setTimeout(play, Math.max(0, wait))] : [];
    });
    return () => ids.forEach((id) => window.clearTimeout(id));
    // The report is fixed once the reckoning starts; new views must not restart the beats
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, startedAt]);

  useEffect(() => {
    pitAudio.setLiftStrain(phase === "LIFT" && stage !== "SWEAR" && tooHeavy);
    return () => pitAudio.setLiftStrain(false);
  }, [phase, stage, tooHeavy]);

  const inPit = phase !== "LOBBY" && phase !== "ENDED";
  useEffect(() => {
    pitAudio.setPitAir(inPit);
    return () => pitAudio.setPitAir(false);
  }, [inPit, view.day]);

  const coming = phase === "FEED" && view.slab.where === "COMING";
  useEffect(() => {
    if (coming) pitAudio.playSlabComing();
  }, [coming]);

  const cranking = me.doing === "CRANK";
  useEffect(() => {
    if (!cranking) return;
    const id = window.setInterval(() => pitAudio.playWinchRatchet(), 240);
    return () => window.clearInterval(id);
  }, [cranking]);

  const sworn = view.players.filter((p) => p.sworn).length;
  const prevSworn = useRef(sworn);
  useEffect(() => {
    if (sworn > prevSworn.current && stage === "SWEAR") pitAudio.playChalk();
    prevSworn.current = sworn;
  }, [sworn, stage]);

  const fingers = view.players.map((p) => p.point ?? "-").join();
  const atMe = view.players.filter((p) => p.point === me.id).length;
  const prevFingers = useRef({ fingers, atMe });
  useEffect(() => {
    const prev = prevFingers.current;
    if (prev.fingers !== fingers && stage === "POINT") {
      if (atMe > prev.atMe) pitAudio.playAccused();
      else pitAudio.playPoint();
    }
    prevFingers.current = { fingers, atMe };
  }, [fingers, atMe, stage]);

  const lastLine = view.chat.at(-1);
  const prevLine = useRef(lastLine?.id);
  useEffect(() => {
    if (lastLine && lastLine.id !== prevLine.current && lastLine.fromId !== me.id) {
      pitAudio.playRadioStatic();
    }
    prevLine.current = lastLine?.id;
  }, [lastLine, me.id]);

  // Countdown: the slab leaving your level, or the last seconds to swear, point or speak
  const slabMine = phase === "FEED" && view.slab.where === "HERE" && me.alive;
  const pressing = phase === "LIFT" && stage !== "TALK";
  const deadline = pressing ? view.phaseEndsAt : slabMine ? (view.slab.nextAt ?? 0) : 0;
  useEffect(() => {
    if (!deadline || !me.alive) return;
    const ids: number[] = [];
    for (let s = pressing ? 5 : 3; s >= 1; s--) {
      const wait = deadline - s * 1000 - getServerNow();
      if (wait > 0) ids.push(window.setTimeout(() => pitAudio.playTick(s === 1), wait));
    }
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [deadline, pressing, me.alive]);

  const news = me.intel.at(-1);
  const prevNews = useRef(me.intel.length);
  useEffect(() => {
    if (me.intel.length > prevNews.current && news) pitAudio.playNote();
    prevNews.current = me.intel.length;
  }, [me.intel.length, news]);

  const starving = me.alive && phase === "FEED" && me.life <= RULES.LIFE_NIGHT;
  useEffect(() => {
    if (!starving) return;
    const id = window.setInterval(() => pitAudio.playHeartbeat(), 1300);
    return () => window.clearInterval(id);
  }, [starving]);
}
