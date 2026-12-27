"use client";

import { useEffect, useRef } from "react";
import { RULES } from "@/game/rules";
import type { PitView } from "@/game/types";
import { pitAudio } from "@/lib/audio";
import { getServerNow } from "@/lib/serverClock";

/** Turns what happens in the pit into noise. Mount once per match. */
export function usePitAudio(view: PitView): void {
  const lastEvent = useRef<number | null>(null);
  const { events, phase, me, report } = view;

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
        case "HOOK":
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
        case "ATE":
          pitAudio.playEat();
          break;
        case "WINCH":
          pitAudio.playWinchLatch();
          break;
        case "DEATH":
          pitAudio.playAlarm();
          break;
        case "THROWN":
          pitAudio.playFall();
          break;
      }
    }
  }, [events]);

  const tooHeavy = Boolean(report && report.loadKg > report.limitKg);
  useEffect(() => {
    if (phase === "WAKE") pitAudio.playSting(view.starvedLastNight.length > 0);
    if (phase === "RECKONING") pitAudio.playReckoning();
    if (phase === "ENDED") pitAudio.playSting(view.winner === "GLUTTONS");
    if (phase === "LIFT" && tooHeavy) pitAudio.playAlarm();
    // One sound per phase change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, view.day]);

  useEffect(() => {
    pitAudio.setLiftStrain(phase === "LIFT" && tooHeavy);
    return () => pitAudio.setLiftStrain(false);
  }, [phase, tooHeavy]);

  const cranking = me.doing === "CRANK";
  useEffect(() => {
    if (!cranking) return;
    const id = window.setInterval(() => pitAudio.playWinchRatchet(), 240);
    return () => window.clearInterval(id);
  }, [cranking]);

  const fingers = view.players.map((p) => p.point ?? "-").join();
  const prevFingers = useRef(fingers);
  useEffect(() => {
    if (prevFingers.current !== fingers && phase === "LIFT") pitAudio.playPoint();
    prevFingers.current = fingers;
  }, [fingers, phase]);

  const lastLine = view.chat.at(-1);
  const prevLine = useRef(lastLine?.id);
  useEffect(() => {
    if (lastLine && lastLine.id !== prevLine.current && lastLine.fromId !== me.id) {
      pitAudio.playRadioStatic();
    }
    prevLine.current = lastLine?.id;
  }, [lastLine, me.id]);

  // Countdown: the slab leaving your level, or the last seconds on the lift
  const slabMine = phase === "FEED" && view.slab.here && view.slab.floor === me.floor;
  const deadline = phase === "LIFT" ? view.phaseEndsAt : slabMine ? view.slab.nextAt : 0;
  useEffect(() => {
    if (!deadline || !me.alive) return;
    const ids: number[] = [];
    for (let s = phase === "LIFT" ? 5 : 3; s >= 1; s--) {
      const wait = deadline - s * 1000 - getServerNow();
      if (wait > 0) ids.push(window.setTimeout(() => pitAudio.playTick(s === 1), wait));
    }
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [deadline, phase, me.alive]);

  const starving = me.alive && phase === "FEED" && me.life <= RULES.LIFE_NIGHT;
  useEffect(() => {
    if (!starving) return;
    const id = window.setInterval(() => pitAudio.playHeartbeat(), 1300);
    return () => window.clearInterval(id);
  }, [starving]);
}
