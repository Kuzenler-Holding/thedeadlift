/**
 * Everything the game can sound like, by what happened. No files: `sound/takes.ts` builds every
 * noise from struck steel, rubbed concrete and breath, `sound/mix.ts` puts it in the shaft.
 * Nothing is built, and no audio device is opened, before the first click or key.
 */
import type { Load, Winner } from "@/game/types";
import { SR, type Take } from "./sound/dsp";
import { Mix, type Talk, type Voice } from "./sound/mix";
import { TAKES, renderTake, type Recipe, type SoundName } from "./sound/takes";

export type { Talk } from "./sound/mix";
export { TAKES, renderTake, type SoundName } from "./sound/takes";

/** Where a noise comes from, as far as the listener can tell. */
export interface Place {
  /** -1 left edge of the picture, 1 right edge. */
  pan?: number;
  /** Levels away, up or down. 0 or nothing: right here. */
  levels?: number;
  below?: boolean;
}

interface PlayOpts extends Place {
  /** Seconds from now. */
  in?: number;
  gain?: number;
  rate?: number;
  offset?: number;
  fadeIn?: number;
}

/** Moments that push the bed out of the way: [dB, seconds]. */
const CLEARS: Partial<Record<SoundName, readonly [number, number]>> = {
  slabArrive: [-8, 0.9], ateSecond: [-16, 1.7], hollow: [-14, 1.8], crack: [-6, 0.5], hang: [-10, 4.8], accused: [-9, 0.9],
  loadHeavy: [-8, 2], loadCrushing: [-10, 3], push: [-20, 1], longFall: [-24, 3], stamp: [-12, 1], caught: [-14, 2.4],
  wrong: [-14, 2.6], cableSnap: [-18, 3], hooked: [-20, 2.2], liftFalls: [-24, 4], scream: [-12, 2.6], dayCard: [-10, 1.4], starved: [-18, 4],
  roster: [-8, 3], dieMe: [-40, 3.6], fallMe: [-12, 1], fallIn: [-8, 0.8],
};

/** What to build first, so it is there before it is needed. */
const FIRST: readonly SoundName[] = [
  "press", "slabArrive", "air", "step", "roster", "card", "ready", "dayCard", "morning", "slabTravel", "chew", "ate", "slabLeave", "leaves", "jumpOn",
  "shove", "fallAway", "fallIn", "fallMe", "chalk", "slate", "crack", "loadHolds", "loadHeavy", "loadCrushing", "ateSecond", "scream",
];

const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const KEY = "pit:muted";

/** What the worker sends back. */
interface Built {
  name: SoundName;
  take: number;
  data: Take;
}

export class PitAudio {
  private ctx: BaseAudioContext | null = null;
  private live: AudioContext | null = null;
  private mix: Mix | null = null;
  private muted = false;
  private built = new Map<SoundName, (AudioBuffer | undefined)[]>();
  private lastTake: Partial<Record<SoundName, number>> = {};
  private lastAt: Record<string, number> = {};
  private gestureAt = -Infinity;
  private warming = false;
  private worker: Worker | null = null;

  /** What should be running, whether or not we are allowed to make noise right now. */
  private want: { air: boolean; load: Load; dread: number | null; lamp: boolean; talk: Talk } = {
    air: false, load: "HOLDS", dread: null, lamp: false, talk: "NONE",
  };
  private beds = new Map<SoundName, { voice: Voice; gain: number }>();
  private pulseId = 0;
  private dripId = 0;
  private onDeck = false;
  /** Long sounds that something else can cut short. */
  private held = new Map<string, Voice>();

  constructor() {
    if (typeof window === "undefined") return;
    try {
      this.muted = window.localStorage.getItem(KEY) === "1";
    } catch {
      // Storage blocked: start with sound
    }
    for (const kind of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) {
      window.addEventListener(kind, this.gesture, { capture: true, passive: true });
    }
  }

  /** Browsers only let a page make noise after a touch, and phones take it back after a call. */
  private gesture = (): void => {
    this.gestureAt = performance.now();
    if (this.muted || this.live?.state === "running") return;
    if (!this.live) this.open();
    this.live?.resume().catch(() => {
      // The next touch tries again
    });
  };

  private open(): void {
    const win = window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) return;
    try {
      this.live = new Ctor();
      this.use(this.live);
      this.live.onstatechange = () => {
        if (this.live?.state === "running") this.applyBeds();
      };
      this.warm();
    } catch {
      this.live = null;
      this.ctx = null;
      this.mix = null;
    }
  }

  /** Plays into this context from now on. The measuring tools hand in an offline one. */
  use(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    this.mix = new Mix(ctx);
    this.mix.talk(this.want.talk);
  }

  /** Builds every take ahead of time, most urgent first, on another thread if the browser has one. */
  private warm(): void {
    if (this.warming) return;
    this.warming = true;
    const names = Object.keys(TAKES) as SoundName[];
    const order = [...FIRST, ...names.filter((n) => !FIRST.includes(n))];
    // A phone keeps two of each: a third of the memory, and still never the same one twice
    const most = window.matchMedia("(pointer: coarse)").matches ? 2 : 6;
    const jobs = [0, 1, 2, 3, 4, 5].slice(0, most).flatMap((take) => order.filter((n) => take < TAKES[n].takes).map((n): [SoundName, number] => [n, take]));
    try {
      const worker = new Worker(new URL("./sound/worker.ts", import.meta.url));
      this.worker = worker;
      worker.onmessage = ({ data }: MessageEvent<Built | null>) => {
        if (!data) {
          worker.terminate();
          this.worker = null;
          return;
        }
        this.store(data.name, data.take, data.data);
        if (TAKES[data.name].loops) this.applyBeds();
      };
      worker.onerror = () => {
        worker.terminate();
        this.worker = null;
        this.warmHere(jobs);
      };
      worker.postMessage(jobs);
    } catch {
      this.warmHere(jobs);
    }
  }

  /** The same between frames, for browsers that will not lend a thread. */
  private warmHere(jobs: [SoundName, number][]): void {
    const idle = (f: () => void): void => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(f, { timeout: 400 });
      else window.setTimeout(f, 40);
    };
    const next = (): void => {
      const job = jobs.shift();
      if (!job) return;
      this.build(job[0], job[1]);
      idle(next);
    };
    idle(next);
  }

  private store(name: SoundName, take: number, data: Take): AudioBuffer | null {
    const list = this.built.get(name) ?? [];
    this.built.set(name, list);
    if (!this.ctx) return null;
    const buffer = this.ctx.createBuffer(data.length, data[0].length, SR);
    data.forEach((d, c) => buffer.getChannelData(c).set(d));
    list[take] = buffer;
    return buffer;
  }

  private build(name: SoundName, take: number): AudioBuffer | null {
    return this.built.get(name)?.[take] ?? this.store(name, take, renderTake(name, take));
  }

  /** Any finished take but the last one played; builds one on the spot if there is none yet. */
  private pick(name: SoundName): AudioBuffer | null {
    const list = this.built.get(name) ?? [];
    const last = this.lastTake[name];
    const every = Array.from({ length: TAKES[name].takes }, (_, i) => i);
    const ready = every.filter((i) => list[i]);
    const fresh = ready.filter((i) => i !== last);
    // Before the worker is through: a short one is quicker to build than to hear twice
    const missing = every.filter((i) => !list[i]).slice(0, 1);
    const short = ready.every((i) => (list[i]?.duration ?? 0) < 0.7);
    const from = fresh.length ? fresh : short && missing.length ? missing : ready;
    const take = from[Math.floor(Math.random() * from.length)];
    this.lastTake[name] = take;
    return this.build(name, take);
  }

  /** Seconds ahead of the clock. Zero in the game; the measuring tools write a whole night at once. */
  set shift(sec: number) {
    if (this.mix) this.mix.shift = sec;
  }

  private get awake(): boolean {
    if (this.muted || !this.ctx || !this.mix) return false;
    // While the device wakes up only the click that woke it may queue; everything else would arrive in one lump
    return !this.live || this.live.state === "running" || performance.now() - this.gestureAt < 400;
  }

  private now(delay = 0): number {
    return (this.mix?.now ?? 0) + delay;
  }

  /** Puts one sound into the room. */
  play(name: SoundName, o: PlayOpts = {}): Voice | null {
    if (!this.awake || !this.mix) return null;
    const buffer = this.pick(name);
    if (!buffer) return null;
    const r: Recipe = TAKES[name];
    const away = o.levels ?? 0;
    // Every level of concrete takes the top off and half of the rest, and leaves the shaft
    const far = away > 0;
    const lowpass = far ? (o.below ? 760 : 1050) * Math.pow(0.74, away - 1) : 0;
    const at = this.now(o.in);
    const clears = CLEARS[name];
    if (clears && !far) this.mix.duck(clears[0], at, clears[1]);
    return this.mix.play(buffer, r.group, {
      at,
      gain: (o.gain ?? 1) * lerp(0.86, 1.08, Math.random()) * (far ? 0.5 * Math.pow(0.66, away - 1) : 1),
      // Long or tuned things must keep their time and their pitch
      rate: (o.rate ?? 1) * (buffer.duration > 2.3 ? 1 : lerp(0.965, 1.035, Math.random())),
      pan: o.pan ?? 0,
      lowpass,
      room: far ? 0 : r.room,
      shaft: far ? Math.max(0.55, r.shaft) * 1.1 : r.shaft,
      offset: o.offset,
      fadeIn: o.fadeIn,
    });
  }

  private hold(key: string, voice: Voice | null): void {
    this.held.get(key)?.stop(0.05);
    if (voice) this.held.set(key, voice);
    else this.held.delete(key);
  }

  private release(key: string, fade = 0.08): void {
    this.held.get(key)?.stop(fade);
    this.held.delete(key);
  }

  /** Ends whatever is being held: a chain, a mouthful, a grip. */
  stopHeld(): void {
    for (const key of [...this.held.keys()]) this.release(key);
  }

  private throttled(key: string, ms: number): boolean {
    const now = performance.now() + (this.mix?.shift ?? 0) * 1000;
    if (now - (this.lastAt[key] ?? -Infinity) < ms) return true;
    this.lastAt[key] = now;
    return false;
  }

  /* ---------- mute ---------- */

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(KEY, muted ? "1" : "0");
    } catch {
      // Storage blocked: the toggle still works for this session.
    }
    if (muted) {
      this.mix?.mute(true);
      this.stopHeld();
      this.applyBeds();
      const { live } = this;
      // No reason to keep the device warm for silence
      window.setTimeout(() => this.muted && live?.state === "running" && live.suspend().catch(() => {}), 400);
      return;
    }
    if (!this.live) this.open();
    this.gestureAt = performance.now();
    this.live?.resume().catch(() => {});
    this.mix?.mute(false);
    this.applyBeds();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /* ---------- what never quite stops ---------- */

  /** Safe to call as often as you like: starts what is missing, stops what is over. */
  private applyBeds(): void {
    const { want } = this;
    const on = !this.muted && this.mix !== null && (!this.live || this.live.state === "running");
    const x = want.dread ?? 0;
    this.bed("air", on && want.air ? (want.dread !== null || want.lamp ? 0.7 : 1) : 0, 2.5);
    this.bed("strainHeavy", on && want.load === "HEAVY" ? 1 : 0, 1.6);
    this.bed("strainCrushing", on && want.load === "CRUSHING" ? 1 : 0, 1.6);
    this.bed("dread", on && want.dread !== null ? lerp(0.4, 1.15, x) : 0, 2);
    this.bed("dreadHigh", on && x > 0.35 ? Math.pow((x - 0.35) / 0.65, 1.4) : 0, 2);
    this.bed("lamp", on && want.lamp ? 1 : 0, 0.25);
    if (on && want.dread !== null && !this.pulseId) this.pulse();
    if (on && want.air && !this.dripId) this.drip();
  }

  private bed(name: SoundName, gain: number, fade: number): void {
    const b = this.beds.get(name);
    if (gain <= 0) {
      if (b) {
        b.voice.stop(Math.min(fade, 0.7));
        this.beds.delete(name);
      }
      return;
    }
    if (b) {
      if (Math.abs(b.gain - gain) > 0.01) {
        b.gain = gain;
        b.voice.gain(gain, fade);
      }
      return;
    }
    // Loops are the long ones: if they are still being built, they start when they arrive
    const buffer = this.mix && (this.worker ? this.built.get(name)?.[0] : this.build(name, 0));
    if (!buffer || !this.mix) return;
    const r: Recipe = TAKES[name];
    const voice = this.mix.play(buffer, r.group, {
      at: this.now(), gain, rate: 1, pan: 0, lowpass: 0, room: r.room, shaft: r.shaft, loop: true, fadeIn: fade,
      offset: Math.random() * buffer.duration * 0.9,
    });
    this.beds.set(name, { voice, gain });
  }

  /** The wheel turns faster as the clock runs out. */
  private pulse = (): void => {
    this.pulseId = 0;
    const x = this.want.dread;
    if (x === null || this.muted || typeof window === "undefined") return;
    this.play("pulse", { gain: lerp(0.45, 1.1, x), rate: lerp(0.94, 1.08, x) });
    this.pulseId = window.setTimeout(this.pulse, lerp(2500, 760, Math.pow(x, 0.85)));
  };

  private drip = (): void => {
    if (!this.want.air || this.muted || typeof window === "undefined") {
      this.dripId = 0;
      return;
    }
    if (this.dripId && !this.want.lamp) this.play("drip", { pan: lerp(-0.8, 0.8, Math.random()), gain: lerp(0.5, 1, Math.random()) });
    this.dripId = window.setTimeout(this.drip, lerp(5000, 17000, Math.random()));
  };

  /** The pit breathing: a low draught that never stops while you are in a match. */
  setPitAir(on: boolean): void {
    this.want.air = on;
    if (!on) window.clearTimeout(this.dripId);
    if (!on) this.dripId = 0;
    this.applyBeds();
  }

  /** How the cables sound while everybody stands under them. HOLDS is quiet. */
  setLiftStrain(load: Load): void {
    this.want.load = load;
    this.applyBeds();
  }

  /** 0 = the talk just began, 1 = no time left. null = no tension at all. */
  setDread(x: number | null): void {
    this.want.dread = x === null ? null : clamp01(x);
    if (x === null) window.clearTimeout(this.pulseId);
    if (x === null) this.pulseId = 0;
    this.applyBeds();
  }

  /** One lamp, one person, nobody else. */
  setLamp(on: boolean): void {
    this.want.lamp = on;
    this.applyBeds();
  }

  /** Live microphones: everything sits clearly under the people, and lower still while one of them speaks. */
  setTalk(talk: Talk): void {
    if (this.want.talk === talk) return;
    this.want.talk = talk;
    this.mix?.talk(talk);
  }

  /** Steel under the shoes instead of concrete. */
  setDeck(on: boolean): void {
    this.onDeck = on;
  }

  /* ---------- your own hands ---------- */

  playClick(): void {
    this.play("press");
  }
  playReady(): void {
    this.play("ready");
  }
  /** Not now, too far, too late. */
  playRefuse(): void {
    if (!this.throttled("refuse", 250)) this.play("refuse");
  }
  playTick(last: boolean): void {
    this.play(last ? "tickLast" : "tick");
  }
  playFootstep(pan = 0): void {
    if (this.throttled("step", 210)) return;
    this.play(this.onDeck ? "stepSteel" : "step", { pan });
  }
  /** The tin on the floor of the cell. `force` 0..1. */
  playTin(kind: "KICK" | "WALL" | "DROP", force: number, pan = 0): void {
    if (kind === "DROP") this.play("tinDown", { pan });
    else if (!this.throttled("tin", 60)) this.play("tin", { pan, gain: 0.35 + 0.65 * force, rate: kind === "WALL" ? 0.88 : 1 });
  }
  /** Somebody typed. */
  playRadioStatic(): void {
    if (!this.throttled("line", 260)) this.play("line");
  }
  playNote(): void {
    this.play("note");
  }
  playStone(): void {
    this.play("stone");
  }
  playHeartbeat(): void {
    this.play("heart");
  }

  /* ---------- the slab ---------- */

  playSlabClank(from: Place = {}): void {
    this.release("travel", 0.05);
    this.play("slabArrive", from);
  }
  playSlabLeave(from: Place = {}): void {
    this.play("slabLeave", from);
  }
  /** The table turns into the lift. */
  playLeaves(): void {
    this.play("leaves");
  }
  playJumpOn(from: Place = {}): void {
    this.play("jumpOn", from);
  }
  /** On its way to you, and it arrives in this many ms. */
  playSlabComing(ms = 3500): void {
    const len = 6;
    const left = Math.min(len, ms / 1000);
    if (left < 0.4) return;
    this.hold("travel", this.play("slabTravel", { offset: len - left, fadeIn: Math.min(1, left * 0.4) }));
  }
  stopSlabComing(): void {
    this.release("travel", 0.3);
  }

  /* ---------- food ---------- */

  startEating(who: string, from: Place = {}): void {
    this.hold(`eat:${who}`, this.play("chew", from));
  }
  stopEating(who: string): void {
    this.release(`eat:${who}`);
  }
  playEat(from: Place = {}): void {
    this.play("ate", from);
  }
  /** Everybody in the cell has seen this person eat before today. */
  playSecondPlate(from: Place = {}): void {
    this.play("ateSecond", from);
  }
  /** Only ever for the one who was cheated. */
  playHollowPlate(): void {
    this.play("hollow");
  }
  playVomit(from: Place = {}): void {
    this.play("sick", from);
  }

  /* ---------- bodies ---------- */

  playShoveThud(from: Place = {}): void {
    this.play("shove", from);
  }
  /** AWAY: over the edge and gone. IN: into your cell. ME: you. DEATH: you, for good. */
  playFall(how: "AWAY" | "IN" | "ME" | "DEATH", from: Place = {}): void {
    this.play(({ AWAY: "fallAway", IN: "fallIn", ME: "fallMe", DEATH: "dieMe" } as const)[how], { ...from, in: how === "IN" ? 0.25 : 0 });
  }
  /** By the fingertips, with this many ms left in them. */
  startHang(who: string, msLeft: number, from: Place & { mine?: boolean } = {}): void {
    const left = Math.min(5, msLeft / 1000);
    if (left < 0.3) return;
    this.hold(`hang:${who}`, this.play("hang", { ...from, gain: from.mine ? 1.5 : 1, offset: 5 - left, fadeIn: 0.03 }));
  }
  stopHang(who: string): void {
    this.release(`hang:${who}`, 0.05);
  }
  /** Back over the edge, by a hand or by themselves. */
  playPull(alone: boolean, from: Place = {}): void {
    this.play(alone ? "climbOut" : "pull", from);
  }
  /** Somebody far away in the shaft. No name, no level. */
  playScream(): void {
    this.play("scream");
  }
  /** Words from another level: a voice, never whose. */
  playShout(below: boolean): void {
    if (!this.throttled("shout", 400)) this.play("shout", { gain: below ? 0.75 : 1, rate: below ? 0.97 : 1 });
  }
  playPeek(): void {
    this.play("peek");
  }
  playRide(): void {
    this.play("ride");
  }

  /* ---------- the lift ---------- */

  /** Chalk on concrete: somebody swore. */
  playChalk(from: Place = {}): void {
    if (!this.throttled("chalk", 120)) this.play("chalk", from);
  }
  /** The board turns over, one slab of concrete per level, then a crack for each pair that does not meet. */
  playBoard(rows: number, cracks: number): void {
    for (let i = 0; i < rows; i++) this.play("slate", { in: 0.05 + i * 0.12, rate: 1.06 - i * 0.05, pan: -0.2, gain: 0.9 });
    for (let i = 0; i < Math.min(cracks, 8); i++) this.play("crack", { in: rows * 0.12 + 0.25 + i * 0.2, pan: lerp(-0.5, 0.3, Math.random()), gain: 1 - Math.min(0.4, i * 0.08) });
  }
  playScale(load: Load): void {
    this.play(({ HOLDS: "loadHolds", HEAVY: "loadHeavy", CRUSHING: "loadCrushing" } as const)[load]);
  }
  /** A finger lands on somebody; `share` is how close that is to being enough (0..1). */
  playPoint(share = 0, from: Place = {}): void {
    if (this.throttled("point", 70)) return;
    this.play("point", { ...from, gain: lerp(0.8, 1.35, clamp01(share)), rate: lerp(1.08, 0.84, clamp01(share)) });
  }
  playAccused(share = 0): void {
    this.play("accused", { gain: lerp(0.8, 1.15, clamp01(share)), rate: lerp(1.03, 0.97, clamp01(share)) });
  }
  /** A finger taken back. */
  playMercy(from: Place = {}): void {
    this.play("mercy", from);
  }
  playLastWords(): void {
    this.play("lastWords");
  }

  /* ---------- the reckoning ---------- */

  /** One breath in, and then nothing for as long as it takes. */
  playHush(): void {
    this.mix?.duck(-46, this.now(), 1.1, 0.8);
    this.play("hush");
  }
  playPush(): void {
    this.play("push");
  }
  playLongFall(): void {
    this.play("longFall");
  }
  /** A name on a steel plate. */
  playStamp(): void {
    this.play("stamp");
  }
  /** What they were. The same for everybody who hears it, or the loudspeaker would tell on a glutton. */
  playVerdict(was: "CAUGHT" | "WRONG" | "BAIT"): void {
    this.play(({ CAUGHT: "caught", WRONG: "wrong", BAIT: "hooked" } as const)[was]);
  }
  /** `last`: nothing holds the lift any more. */
  playCableSnap(last: boolean): void {
    this.play("cableSnap");
    if (last) this.play("liftFalls", { in: 0.78 });
  }
  playClimb(levels: number, heavy: boolean): void {
    this.play(heavy ? "climbHeavy" : "climb");
    // One more level goes by
    for (let i = 1; i <= levels; i++) this.play("pulse", { in: (i / (levels + 0.4)) * 2.3, gain: 2.2 });
  }
  playGas(): void {
    this.play("gas");
  }

  /* ---------- mornings and endings ---------- */

  playMorning(): void {
    this.play("morning");
  }
  playDay(): void {
    this.play("dayCard");
  }
  /** Who could be in here. */
  playRoster(): void {
    this.play("roster");
  }
  /** Your own card. Must not depend on what is on it. */
  playCard(): void {
    if (!this.throttled("card", 9500)) this.play("card");
  }
  playStarved(): void {
    this.play("starved");
  }
  playBlackout(): void {
    this.play("blackout");
  }
  playWin(winner: Winner): void {
    this.mix?.duck(-40, this.now(), 7, 1.5);
    this.play(({ INMATES: "winInmates", GLUTTONS: "winGluttons", BAIT: "winBait" } as const)[winner]);
  }
}

export const pitAudio = new PitAudio();
