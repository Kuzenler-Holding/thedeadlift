import type { Comms, LiftStage, Phase } from "../game/types";
import type { Job, TwistId } from "../game/rules";

/**
 * Who hears whom. A voice goes to one place and ears are open to some places, so "may A hear B"
 * is one comparison. The server works this out (convex/store.ts), the relay compares, and a
 * browser sends sound to nobody the relay has not named.
 */
export interface VoiceScene {
  comms: Comms;
  phase: Phase;
  stage: LiftStage | null;
  twist: TwistId;
  day: number;
  doomed: string | null;
}

export interface VoiceBody {
  id: string;
  alive: boolean;
  floor: number;
  job: Job | null;
}

export interface VoiceWord {
  /** Where their voice goes. "" = nobody hears them now. */
  say: string;
  /** Places they hear as if they stood there. */
  hear: string[];
  /** Places they hear through a wall: quieter, muffled. */
  wall: string[];
}

/** null = this room does not talk through the game. */
export function voiceWord(s: VoiceScene, p: VoiceBody): VoiceWord | null {
  if (s.comms !== "VOICE") return null;
  if (s.phase === "LOBBY" || s.phase === "ENDED") return { say: "all", hear: ["all"], wall: [] };

  // The day is part of every place, so yesterday's word never matches today's
  const lift = `${s.day}:lift`;
  const cell = (floor: number) => `${s.day}:${floor}`;
  const together = s.phase === "LIFT" || s.phase === "RECKONING";
  if (!p.alive) return { say: "dead", hear: together ? ["dead", lift] : ["dead"], wall: [] };
  if (together) return { say: mayTalk(s, p.id) ? lift : "", hear: [lift], wall: [] };
  return {
    say: cell(p.floor),
    hear: [cell(p.floor)],
    wall: p.job === "EAR" ? [cell(p.floor - 1), cell(p.floor + 1)] : [],
  };
}

/** The same rule as for typing (`voiceProblem` in the engine): last words are heard even on a silent night. */
function mayTalk(s: VoiceScene, id: string): boolean {
  if (s.phase !== "LIFT") return true;
  if (s.stage === "LAST_WORDS") return s.doomed === id;
  return s.twist !== "SILENCE";
}

export type Heard = "CLEAR" | "WALL" | null;

export function heard(listener: VoiceWord | null, speaker: VoiceWord | null): Heard {
  if (!listener || !speaker?.say) return null;
  if (listener.hear.includes(speaker.say)) return "CLEAR";
  return listener.wall.includes(speaker.say) ? "WALL" : null;
}
