import type { PitVoice } from "@/game/types";

/** Solo, CALL and TEXT rooms: the microphone is never touched. */
export const NO_VOICE: PitVoice = { on: false, mic: "OFF", toggle: () => {}, speaking: [], silent: [] };
