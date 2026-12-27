"use client";

import { useEffect, useMemo, useState } from "react";
import type { PitView, PitVoice } from "@/game/types";
import { VoiceMesh, type MeshState, type RelayLine } from "@/lib/voiceMesh";
import { heard, voiceWord, type VoiceBody } from "@/lib/voiceRules";

/** Solo, CALL and TEXT rooms: the microphone is never touched. */
export const NO_VOICE: PitVoice = { on: false, mic: "OFF", toggle: () => {}, speaking: [], silent: [] };

/** The microphones of the room we are in. `line` goes to whoever holds the relay socket. */
export function useVoice(view: PitView | null, relay: boolean): { voice: PitVoice; line: RelayLine } {
  const [mesh] = useState(() => new VoiceMesh());
  const [state, setState] = useState<MeshState | null>(null);
  const talks = relay && view?.comms === "VOICE";
  const room = talks ? view.roomId : null;

  useEffect(() => {
    if (!room) return;
    mesh.onChange = setState;
    mesh.start();
    return () => mesh.stop();
  }, [mesh, room]);

  const around = useMemo(() => {
    const me = view?.players.find((p) => p.id === view.me.id);
    if (!view || !me || !talks) return null;
    const word = voiceWord(view, { ...view.me });
    // Bots type. Whoever is away has a brain in their body and nobody at the microphone
    const here = view.players.filter((p) => {
      if (p.bot || p.away || p.id === me.id) return false;
      // Nobody we can see: nobody whose voice we should miss
      const them = voiceWord(view, { id: p.id, alive: p.alive, floor: p.floor ?? NaN, job: null } satisfies VoiceBody);
      // Waiting for their turn does not make them unreachable
      return heard(word, them && { ...them, say: them.say || them.hear[0] }) === "CLEAR";
    });
    return JSON.stringify({ say: word?.say ?? "", here: here.map((p) => p.id), walls: Boolean(word?.wall.length) });
  }, [view, talks]);
  useEffect(() => {
    if (around) mesh.look(JSON.parse(around));
  }, [mesh, around, room]);

  const selfId = view?.me.id ?? "";
  const voice = useMemo<PitVoice>(
    () =>
      room && state
        ? { ...state, speaking: state.speaking.map((x) => (x === "me" ? selfId : x)), toggle: mesh.toggle }
        : NO_VOICE,
    [mesh, room, state, selfId]
  );
  return { voice, line: mesh };
}
