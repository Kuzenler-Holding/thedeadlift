"use client";

import type { PitVoice } from "@/game/types";

/**
 * The microphones of one room: a direct sound connection to everybody else in the pit, made once
 * and kept. Whether our voice goes down one of them is decided again each time somebody moves, and
 * only by the relay (realtime-relay/src/index.ts), which has it from the game server. Where it may
 * not go, the track is taken off the connection, so not one packet leaves this browser.
 *
 * A direct connection shows both sides' network addresses to each other. So nothing here says hello
 * to anybody, or can be reached by anybody, before this player has pressed the microphone themselves.
 *
 * No React in here; src/lib/voice.ts plugs it in.
 */

/** The relay socket, lent by useMovementSync. */
export interface RelayLine {
  opened(send: (msg: object) => void): void;
  heard(msg: Record<string, unknown>): void;
  /** `replaced`: another tab took this seat, and this one has nothing to say any more. */
  closed(replaced: boolean): void;
}

/** What our own view of the game says. The relay's word only counts while it agrees with this. */
export interface Around {
  /** Where our voice goes; "" = not our turn. */
  say: string;
  /** People who stand where we stand: their voices are clear. */
  here: readonly string[];
  /** We hear through walls: a voice from anybody else is a neighbour's. */
  walls: boolean;
}

export interface MeshState {
  on: boolean;
  mic: PitVoice["mic"];
  speaking: readonly string[];
  silent: readonly string[];
}

const MIC_KEY = "deadlift_mic";
const STUN: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const BITRATE = 24_000;
/** Twice the usual packet: half the headers, which outweigh the speech itself, for 20 ms nobody hears. */
const PACKET_MS = 40;
const LOOK_MS = 100;
/** Louder than this is a voice, and it counts for a while so pauses between words do not flicker. */
const LOUD = 0.012;
const HOLD_MS = 450;
/** A handshake takes a moment. Only after this long is somebody out of reach. */
const PATIENCE_MS = 3500;
/** Without the relay nobody tells us who moved, so its last word is not good for long. */
const WORD_KEEPS_MS = 10_000;
/** Someone whose relay socket blinks comes right back; their connection is worth keeping. */
const PEER_KEEPS_MS = 12_000;
/** The relay has never answered, or it is one from before there were voices: this room has none. */
const NO_LINE_MS = 8000;

interface Peer {
  id: string;
  /** Their page load. After a reload it is a new one, and so is everything here. */
  n: string;
  /** This attempt at a connection; answers to an older one are thrown away. */
  g: string;
  /** One side makes all the offers, so they never cross. */
  offers: boolean;
  pc: RTCPeerConnection;
  sender: RTCRtpSender | null;
  sending: MediaStreamTrack | null;
  outbox: RTCIceCandidateInit[];
  inbox: RTCIceCandidateInit[];
  audio: HTMLAudioElement;
  ear: Ear | null;
  /** Not connected since, and how often we have tried to mend it. */
  downAt: number | null;
  tries: number;
  goneAt: number | null;
}

/** Listens to one stream: how loud it is, and what it sounds like through concrete. */
interface Ear {
  analyser: AnalyserNode;
  wall: GainNode | null;
  loudAt: number;
  close(): void;
}

type Signal =
  | { k: "o"; g: string; sdp: string }
  | { k: "a"; g: string; sdp: string }
  | { k: "c"; g: string; c: RTCIceCandidateInit[] }
  | { k: "r"; g: string };

const id = () => Math.random().toString(36).slice(2, 12);
const samples = new Float32Array(512);

/** Asks the other side for speech at a low rate, and for nothing at all while nobody speaks. */
function lean(sdp: string): string {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  const want = `maxaveragebitrate=${BITRATE};usedtx=1;stereo=0`;
  if (!pt) return sdp;
  const line = new RegExp(`(a=fmtp:${pt} [^\\r\\n]*)`);
  const packets = `\r\na=ptime:${PACKET_MS}`;
  const rest = sdp.replace(/a=ptime:.*\r\n/g, "");
  return line.test(rest)
    ? rest.replace(line, `$1;${want}${packets}`)
    : rest.replace(new RegExp(`(a=rtpmap:${pt} [^\\r\\n]*)`), `$1\r\na=fmtp:${pt} ${want}${packets}`);
}

export class VoiceMesh implements RelayLine {
  onChange: (state: MeshState) => void = () => {};

  private state: MeshState = { on: false, mic: "OFF", speaking: [], silent: [] };
  private running = false;
  /** They pressed the microphone in this room: from then on we connect. Before that nobody even knows of us. */
  private joined = false;
  private room = "";
  private startedAt = 0;
  private n = id();
  private around: Around = { say: "", here: [], walls: false };

  private send: ((msg: object) => void) | null = null;
  private lineEver = false;
  private refused = 0;
  private lineDownAt: number | null = null;
  private ice: { config: RTCConfiguration; until: number } | null = null;
  private iceAskedAt = -Infinity;
  /** Page loads of everybody else with voice, and what they said before we knew how to reach them. */
  private known = new Map<string, string>();
  private early: { pid: string; n: string; d: Signal }[] = [];

  private word: { say: string; to: Set<string>; mics: Set<string> } = { say: "", to: new Set(), mics: new Set() };
  private peers = new Map<string, Peer>();
  private missing = new Map<string, number>();

  private mic: MediaStreamTrack | null = null;
  private micEar: Ear | null = null;
  private micState: "OFF" | "ASKING" | "OPEN" | "BLOCKED" = "OFF";
  private muted = false;
  private ctx: AudioContext | null = null;
  private timer = 0;
  private ticks = 0;

  static possible(): boolean {
    return typeof RTCPeerConnection !== "undefined" && typeof WebSocket !== "undefined";
  }

  /* ---------- on and off ---------- */

  start(room: string): void {
    if (this.running || !VoiceMesh.possible()) return;
    this.running = true;
    this.room = room;
    this.startedAt = performance.now();
    this.timer = window.setInterval(this.tick, LOOK_MS);
    for (const e of ["pointerdown", "keydown", "touchend"]) window.addEventListener(e, this.wake, true);
    window.addEventListener("online", this.otherNetwork);
    (navigator as { connection?: EventTarget }).connection?.addEventListener?.("change", this.otherNetwork);
    void this.reopen();
    this.publish();
  }

  stop(): void {
    if (!this.running) return;
    this.running = this.joined = false;
    window.clearInterval(this.timer);
    for (const e of ["pointerdown", "keydown", "touchend"]) window.removeEventListener(e, this.wake, true);
    window.removeEventListener("online", this.otherNetwork);
    (navigator as { connection?: EventTarget }).connection?.removeEventListener?.("change", this.otherNetwork);
    this.closeMic("OFF");
    this.remember(null);
    this.hangUp();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.ice = null;
    this.iceAskedAt = -Infinity;
    // Our next room gets a new name, so nobody mistakes it for this connection
    this.n = id();
    this.publish();
  }

  look(around: Around): void {
    this.around = around;
    this.route();
    this.publish();
  }

  private hangUp(): void {
    for (const p of [...this.peers.values()]) this.drop(p);
    this.word = { say: "", to: new Set(), mics: new Set() };
    this.missing.clear();
    this.known.clear();
    this.early = [];
  }

  /* ---------- the relay ---------- */

  opened(send: (msg: object) => void): void {
    this.send = send;
    this.lineEver = true;
    this.lineDownAt = null;
    this.iceAskedAt = -Infinity;
    this.hello();
    this.publish();
  }

  closed(replaced: boolean): void {
    this.send = null;
    this.lineDownAt = performance.now();
    this.refused += 1;
    if (!replaced) return;
    this.hangUp();
    this.closeMic("OFF");
    this.publish();
  }

  heard(msg: Record<string, unknown>): void {
    if (!this.running || !this.joined) return;
    if (msg.t === "vi") this.setIce(msg);
    else if (msg.t === "vs") this.setWord(msg);
    else if (msg.t === "vx" && typeof msg.p === "string" && typeof msg.n === "string" && msg.d) {
      void this.signal(msg.p, msg.n, msg.d as Signal).catch(() => undefined);
    }
  }

  /** Only once there is somebody to reach: the relay's stock of detours is limited. */
  private askForIce(): void {
    const now = performance.now();
    if (!this.known.size || !this.send || (this.ice && now < this.ice.until) || now - this.iceAskedAt < 2500) return;
    this.iceAskedAt = now;
    this.send({ t: "vi" });
  }

  private setIce(msg: Record<string, unknown>): void {
    const ice = Array.isArray(msg.ice) ? (msg.ice as RTCIceServer[]) : null;
    const ttl = Math.max(600, Number(msg.ttl) || 0) * 1000;
    const renewed = this.ice !== null;
    this.ice = {
      config: ice ? { iceServers: ice, iceTransportPolicy: "relay" } : { iceServers: STUN, iceTransportPolicy: "all" },
      until: ice ? performance.now() + ttl * 0.75 : Infinity,
    };
    for (const p of this.peers.values()) {
      try {
        p.pc.setConfiguration(this.ice.config);
      } catch {
        // Then the old one serves until this connection ends
      }
    }
    if (renewed) this.otherNetwork();
    this.meetAll();
    for (const { pid, n, d } of this.early.splice(0)) void this.signal(pid, n, d).catch(() => undefined);
  }

  private hello(): void {
    if (this.running && this.joined) this.send?.({ t: "vh", n: this.n, on: this.mic !== null });
  }

  private meetAll(): void {
    if (this.ice) for (const [pid, n] of this.known) if (!this.peers.has(pid)) this.meet(pid, n);
  }

  private setWord(msg: Record<string, unknown>): void {
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    this.word = { say: String(msg.say ?? ""), to: new Set(list(msg.to)), mics: new Set(list(msg.mics)) };
    this.known = new Map((Array.isArray(msg.peers) ? msg.peers : []) as [string, string][]);
    for (const p of [...this.peers.values()]) {
      const n = this.known.get(p.id);
      if (n && n !== p.n) this.drop(p);
      else p.goneAt = n ? null : (p.goneAt ?? performance.now());
    }
    this.meetAll();
    this.askForIce();
    this.route();
    this.publish();
  }

  /* ---------- connections ---------- */

  private meet(pid: string, n: string, g?: string): Peer | null {
    if (!this.ice || !this.running || !this.joined) return null;
    const offers = this.n < n;
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection(this.ice.config);
    } catch {
      return null;
    }
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = true;
    const p: Peer = {
      id: pid, n, g: g ?? id(), offers, pc, sender: null, sending: null, outbox: [], inbox: [], audio,
      ear: null, downAt: performance.now(), tries: 0, goneAt: null,
    };
    this.peers.set(pid, p);
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      p.outbox.push(e.candidate.toJSON());
      if (p.outbox.length === 1) window.setTimeout(() => this.post(p), 80);
    };
    pc.ontrack = (e) => {
      p.audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      void p.audio.play().catch(() => undefined);
      this.listen(p);
      this.route();
    };
    pc.onconnectionstatechange = () => {
      if (this.peers.get(pid) !== p) return;
      if (pc.connectionState === "connected") {
        p.downAt = null;
        p.tries = 0;
        this.route();
      } else p.downAt ??= performance.now();
      this.publish();
    };
    if (offers) {
      p.sender = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      void this.offer(p).catch(() => undefined);
    }
    return p;
  }

  private drop(p: Peer): void {
    if (this.peers.get(p.id) === p) this.peers.delete(p.id);
    p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null;
    p.pc.close();
    p.ear?.close();
    p.audio.srcObject = null;
  }

  private tell(p: Peer, d: Signal): void {
    this.send?.({ t: "vx", to: p.id, m: p.n, d });
  }

  private post(p: Peer): void {
    const c = p.outbox.splice(0);
    if (c.length && this.peers.get(p.id) === p) this.tell(p, { k: "c", g: p.g, c });
  }

  private async offer(p: Peer, restart = false): Promise<void> {
    await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart: restart }));
    this.tell(p, { k: "o", g: p.g, sdp: lean(p.pc.localDescription!.sdp) });
  }

  private async signal(pid: string, n: string, d: Signal): Promise<void> {
    if (!this.ice) return void (this.early.length < 200 && this.early.push({ pid, n, d }));
    let p = this.peers.get(pid);
    if (d.k === "o") {
      if (this.n < n) return;
      if (!p || p.n !== n || p.g !== d.g || p.pc.connectionState === "closed") {
        if (p) this.drop(p);
        p = this.meet(pid, n, d.g) ?? undefined;
      }
      if (!p) return;
      await p.pc.setRemoteDescription({ type: "offer", sdp: d.sdp });
      const line = p.pc.getTransceivers()[0];
      if (!line) return;
      line.direction = "sendrecv";
      p.sender = line.sender;
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      this.tell(p, { k: "a", g: p.g, sdp: lean(p.pc.localDescription!.sdp) });
    } else {
      if (!p || p.n !== n || p.g !== d.g) {
        // They wait for an offer to a connection we no longer have
        if (d.k === "r" && p?.offers && p.n === n) this.again(p);
        return;
      }
      if (d.k === "r") {
        if (p.offers && p.pc.connectionState === "closed") this.again(p);
        else if (p.offers) await this.offer(p, true);
        return;
      }
      if (d.k === "a") {
        if (p.pc.signalingState !== "have-local-offer") return;
        await p.pc.setRemoteDescription({ type: "answer", sdp: d.sdp });
      } else p.inbox.push(...d.c.slice(0, 40));
    }
    if (!p.pc.remoteDescription) return;
    for (const c of p.inbox.splice(0)) await p.pc.addIceCandidate(c).catch(() => undefined);
    this.slim(p);
    this.route();
  }

  private slim(p: Peer): void {
    if (!p.sender) return;
    const params = p.sender.getParameters();
    if (!params.encodings?.length || params.encodings[0].maxBitrate === BITRATE) return;
    params.encodings[0].maxBitrate = BITRATE;
    p.sender.setParameters(params).catch(() => undefined);
  }

  /** From scratch. */
  private again(p: Peer): void {
    const { tries, downAt, goneAt } = p;
    this.drop(p);
    const next = this.meet(p.id, p.n);
    if (next) Object.assign(next, { tries, downAt: downAt === null ? performance.now() : downAt, goneAt });
  }

  /** First mend the path, then start over, ever more patiently. */
  private mend(p: Peer): void {
    p.tries += 1;
    p.downAt = performance.now();
    if (!p.offers) this.tell(p, { k: "r", g: p.g });
    else if (p.tries % 2 && p.pc.remoteDescription && p.pc.connectionState !== "closed") void this.offer(p, true).catch(() => this.again(p));
    else this.again(p);
  }

  /** Wifi to mobile, or back online: the old path is dead even if nobody has noticed yet. */
  private otherNetwork = (): void => {
    for (const p of this.peers.values()) {
      if (p.offers && p.pc.remoteDescription) void this.offer(p, true).catch(() => undefined);
      else if (!p.offers) this.tell(p, { k: "r", g: p.g });
    }
  };

  /* ---------- who gets our voice ---------- */

  private route(): void {
    const now = performance.now();
    const { say, here, walls } = this.around;
    const trusted = this.running && say !== "" && this.word.say === say && (this.lineDownAt === null || now - this.lineDownAt < WORD_KEEPS_MS);
    const voice = this.mic && !this.muted ? this.mic : null;
    for (const p of this.peers.values()) {
      const track = trusted && voice && this.word.to.has(p.id) ? voice : null;
      if (p.sender && p.sending !== track) {
        p.sending = track;
        const { sender } = p;
        sender.replaceTrack(track).catch(() => {
          if (p.sender === sender) p.sending = null;
        });
      }
      const clear = here.includes(p.id);
      p.audio.muted = !clear;
      if (p.ear?.wall) p.ear.wall.gain.value = !clear && walls ? 0.45 : 0;
    }
  }

  /* ---------- ears ---------- */

  private listen(p: Peer): void {
    const stream = p.audio.srcObject as MediaStream | null;
    if (!stream || !this.context()) return;
    p.ear?.close();
    p.ear = this.ear(stream, true);
  }

  private ear(stream: MediaStream, wall: boolean): Ear | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = samples.length;
      source.connect(analyser);
      let out: GainNode | null = null;
      if (wall) {
        const concrete = ctx.createBiquadFilter();
        concrete.type = "lowpass";
        concrete.frequency.value = 480;
        out = ctx.createGain();
        out.gain.value = 0;
        source.connect(concrete).connect(out).connect(ctx.destination);
      }
      return {
        analyser, wall: out, loudAt: -Infinity,
        close: () => {
          source.disconnect();
          out?.disconnect();
        },
      };
    } catch {
      return null;
    }
  }

  /** Browsers allow sound only after a first click or key. */
  private context(): AudioContext | null {
    const active = (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (!this.ctx && active?.hasBeenActive !== false) this.wake();
    return this.ctx;
  }

  private wake = (): void => {
    if (!this.running) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      for (const p of this.peers.values()) this.listen(p);
      if (this.mic) this.micEar = this.ear(new MediaStream([this.mic]), false);
      this.route();
    }
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
    for (const p of this.peers.values()) if (p.audio.srcObject && p.audio.paused) void p.audio.play().catch(() => undefined);
  };

  private loud(ear: Ear | null, now: number): boolean {
    if (!ear) return false;
    ear.analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const x of samples) sum += x * x;
    if (Math.sqrt(sum / samples.length) > LOUD) ear.loudAt = now;
    return now - ear.loudAt < HOLD_MS;
  }

  /* ---------- the microphone ---------- */

  /** Always from a click. */
  toggle = (): void => {
    if (!this.running || this.micState === "ASKING") return;
    this.wake();
    this.join();
    if (this.micState !== "OPEN") return void this.openMic(false);
    this.muted = !this.muted;
    if (this.mic) this.mic.enabled = !this.muted;
    this.remember(this.muted ? "muted" : "on");
    this.route();
    this.publish();
  };

  /** Whoever then refuses the microphone can still listen. */
  private join(): void {
    if (this.joined) return;
    this.joined = true;
    this.remember("listen");
    this.hello();
  }

  private async openMic(muted: boolean): Promise<void> {
    this.micState = "ASKING";
    this.publish();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      const track = stream.getAudioTracks()[0];
      if (!this.running) return track.stop();
      this.mic = track;
      this.micState = "OPEN";
      this.muted = muted;
      track.enabled = !muted;
      // Unplugged: take whatever other microphone there is
      track.onended = () => {
        this.closeMic("OFF");
        void this.openMic(muted);
      };
      if (this.context()) this.micEar = this.ear(stream, false);
      this.remember(muted ? "muted" : "on");
    } catch {
      this.closeMic("BLOCKED");
    }
    this.hello();
    this.route();
    this.publish();
  }

  /** After a reload in the same room we are back in, and so is the microphone if the browser need not ask. */
  private async reopen(): Promise<void> {
    let was: string | undefined;
    try {
      const [room, state] = (window.sessionStorage.getItem(MIC_KEY) ?? "").split(":");
      if (room !== this.room || !state) return;
      was = state;
      this.joined = true;
      this.hello();
      if (was === "listen") return;
      const allowed = await navigator.permissions.query({ name: "microphone" as PermissionName });
      if (allowed.state !== "granted") return;
    } catch {
      return;
    }
    if (this.running && this.micState === "OFF") await this.openMic(was === "muted");
  }

  private closeMic(to: "OFF" | "BLOCKED"): void {
    if (this.mic) {
      this.mic.onended = null;
      this.mic.stop();
    }
    this.micEar?.close();
    this.mic = this.micEar = null;
    this.micState = to;
    this.muted = false;
    this.route();
  }

  private remember(state: "on" | "muted" | "listen" | null): void {
    try {
      if (state) window.sessionStorage.setItem(MIC_KEY, `${this.room}:${state}`);
      else window.sessionStorage.removeItem(MIC_KEY);
    } catch {
      // Then a reload takes one more click
    }
  }

  /* ---------- what the screen shows ---------- */

  private tick = (): void => {
    this.ticks += 1;
    if (this.ticks % 10 === 0) this.check();
    this.publish();
  };

  private check(): void {
    const now = performance.now();
    this.askForIce();
    for (const p of [...this.peers.values()]) {
      // A phone may close connections behind our back, and that fires no event
      if (p.pc.connectionState === "closed") p.downAt ??= now - 5000;
      if (p.goneAt !== null && now - p.goneAt > PEER_KEEPS_MS) this.drop(p);
      else if (p.downAt !== null && this.send && p.goneAt === null) {
        const patience = p.pc.connectionState === "failed" ? 500 : Math.min(30_000, 5000 * 1.6 ** p.tries);
        if (now - p.downAt > patience) this.mend(p);
      }
    }
    // The relay's word may have run out
    this.route();
  }

  private publish(): void {
    const now = performance.now();
    const { say, here, walls } = this.around;
    const speaking: string[] = [];
    const silent: string[] = [];
    if (this.running && this.joined) {
      const open = this.micState === "OPEN" && !this.muted && say !== "";
      if (open && this.loud(this.micEar, now)) speaking.push("me");
      for (const p of this.peers.values()) {
        if ((here.includes(p.id) || walls) && this.loud(p.ear, now)) speaking.push(p.id);
      }
      for (const pid of here) {
        const reaches = this.word.mics.has(pid) && this.peers.get(pid)?.pc.connectionState === "connected";
        if (reaches) this.missing.delete(pid);
        else if (!this.missing.has(pid)) this.missing.set(pid, now);
        if (!reaches && now - this.missing.get(pid)! > PATIENCE_MS) silent.push(pid);
      }
      for (const pid of [...this.missing.keys()]) if (!here.includes(pid)) this.missing.delete(pid);
    }
    const mic =
      this.micState !== "OPEN" ? this.micState : this.muted ? "MUTED" : say === "" ? "HUSHED" : ("LIVE" as const);
    const on = this.running && (this.lineEver || (this.refused < 2 && now - this.startedAt < NO_LINE_MS));
    const next: MeshState = { on, mic, speaking: speaking.sort(), silent: silent.sort() };
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next;
    this.onChange(next);
  }
}
