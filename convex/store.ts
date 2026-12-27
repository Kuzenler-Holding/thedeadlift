/** How a match is kept in its row, and the small seat rows that mirror it. No I/O in here. */
import { ROOM } from "../src/game/rules";
import type { GameState, PlayerState } from "../src/game/types";
import { ROOM_VERSION } from "../src/lib/roomVersion";
import { voiceWord, type VoiceWord } from "../src/lib/voiceRules";
import { squeeze, unsqueeze } from "./squeeze";

/** Three decimals are plenty for a spot or a hunch, and long fractions are most of what will not compress. */
const short = (_: string, v: unknown) =>
  typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v;

export function pack(s: GameState): ArrayBuffer {
  return squeeze(JSON.stringify(s, short), ROOM_VERSION);
}

/** null = written by an older version of the game. */
export function unpack(state: unknown): GameState | null {
  const text = state instanceof ArrayBuffer ? unsqueeze(state, ROOM_VERSION) : null;
  return text === null ? null : (JSON.parse(text) as GameState);
}

export const running = (s: GameState): boolean => s.phase !== "LOBBY" && s.phase !== "ENDED";

/** The channel somebody's steps go out on: their cell, the lift, or the lobby. */
export function syncFloor(s: GameState, floor: number): number {
  if (!running(s)) return ROOM.LOBBY_FLOOR;
  return s.phase === "LIFT" || s.phase === "RECKONING" ? ROOM.LIFT_FLOOR : floor;
}

export interface Seat {
  session: string;
  playerId: string;
  away: boolean;
  alive: boolean;
  riding: boolean;
  day: number;
  floor: number;
  spyFloor: number;
  voice: VoiceWord | null;
}

export function seatOf(s: GameState, p: PlayerState): Seat {
  const looking = p.alive && p.peeking && p.job === "LOOKOUT" && s.phase === "FEED" && s.twist !== "BLACKOUT";
  return {
    session: p.session, playerId: p.id,
    away: p.away, alive: p.alive, riding: p.riding,
    day: s.day,
    floor: syncFloor(s, p.floor),
    spyFloor: looking && p.floor < s.floors ? p.floor + 1 : -1,
    voice: voiceWord(s, p),
  };
}

export const seatsOf = (s: GameState): Seat[] => s.players.filter((p) => !p.bot).map((p) => seatOf(s, p));
