/**
 * The desk between the takes and the loudspeaker: four groups, two rooms made of generated
 * concrete, room for people who are talking, and a limiter at the very end.
 */
import { Dice } from "./dsp";
import type { Group } from "./takes";

const db = (x: number): number => Math.pow(10, x / 20);

/** Is anybody on a live microphone? ROOM: they could be. SPEAKING: somebody is, right now. */
export type Talk = "NONE" | "ROOM" | "SPEAKING";

/** How far each group steps back for speech, in dB. Screams live where words live, so they step back most. */
const STEP_BACK: Record<Talk, Record<Group | "WET", number>> = {
  NONE: { WORLD: 0, PEOPLE: 0, HANDS: 0, BED: 0, WET: 0 },
  ROOM: { WORLD: -5, PEOPLE: -7, HANDS: -4, BED: -8, WET: -7 },
  SPEAKING: { WORLD: -11, PEOPLE: -12, HANDS: -7, BED: -16, WET: -14 },
};

/** What the browser's compressor adds on its own at these settings; measured, taken back out. */
const MAKEUP = -3.86;

/** Into the limiter, so that a whole evening lands around -20 LUFS. */
const LIFT = 2.5;
/** And out of it: the loudest moment of a match peaks around -3 dB. */
const OUT = 1.5;

export interface Placed {
  /** Context time. */
  at: number;
  gain: number;
  rate: number;
  /** -1 left, 1 right. */
  pan: number;
  /** Through walls: only what is below this many Hz arrives. 0 = in the open. */
  lowpass: number;
  room: number;
  shaft: number;
  loop?: boolean;
  /** Seconds into the take. */
  offset?: number;
  fadeIn?: number;
}

export interface Voice {
  readonly from: number;
  readonly endsAt: number;
  readonly weight: number;
  stop: (fadeSec?: number) => void;
  gain: (to: number, sec: number) => void;
}

/** More than this at once is mud, and phones start to stutter. */
const MOST_VOICES = 22;

export class Mix {
  private groups: Record<Group, GainNode>;
  /** Beds go through a second gain: the one that makes room for big moments. */
  private under: GainNode;
  private wet: GainNode;
  private room: ConvolverNode;
  private shaft: ConvolverNode;
  private words: BiquadFilterNode;
  readonly master: GainNode;
  private live = new Set<Voice>();
  private ducked = { until: 0, depth: 1 };
  /** Seconds ahead of the clock. Zero in the game; the tools use it to write a whole night at once. */
  shift = 0;

  constructor(readonly ctx: BaseAudioContext, out: AudioNode = ctx.destination) {
    const gain = (v = 1): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const sum = gain(db(LIFT));
    this.groups = { WORLD: gain(), PEOPLE: gain(), HANDS: gain(), BED: gain() };
    this.under = gain();
    this.groups.BED.connect(this.under).connect(sum);
    for (const g of [this.groups.WORLD, this.groups.PEOPLE, this.groups.HANDS]) g.connect(sum);

    this.wet = gain();
    // Echoes of the very low end are only mud
    const mud = ctx.createBiquadFilter();
    mud.type = "highpass";
    mud.frequency.value = 115;
    this.wet.connect(mud).connect(sum);
    this.room = ctx.createConvolver();
    this.room.buffer = cellWalls(ctx);
    this.room.connect(this.wet);
    this.shaft = ctx.createConvolver();
    this.shaft.buffer = shaftWalls(ctx);
    this.shaft.connect(this.wet);

    // Below this only the cone moves, and nobody hears it
    const rumble = ctx.createBiquadFilter();
    rumble.type = "highpass";
    rumble.frequency.value = 32;
    // Words live here; the pit gives them the space
    this.words = ctx.createBiquadFilter();
    this.words.type = "peaking";
    this.words.frequency.value = 1500;
    this.words.Q.value = 0.55;
    this.words.gain.value = 0;
    // Where a sound starts to hurt
    const edge = ctx.createBiquadFilter();
    edge.type = "peaking";
    edge.frequency.value = 3200;
    edge.Q.value = 0.8;
    edge.gain.value = -3.5;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    const back = gain(db(MAKEUP + OUT));
    // The last word: whatever slips through the limiter is bent, never clipped
    const guard = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 1024 - 1) * 1;
      const a = Math.abs(x);
      curve[i] = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.24 * Math.tanh((a - 0.7) / 0.24));
    }
    guard.curve = curve;
    this.master = gain();
    sum.connect(rumble).connect(this.words).connect(edge).connect(limiter).connect(back).connect(guard).connect(this.master).connect(out);
  }

  get now(): number {
    return this.ctx.currentTime + this.shift;
  }

  /** How many one-shots are sounding. */
  get playing(): number {
    return this.live.size;
  }

  play(buffer: AudioBuffer, group: Group, p: Placed): Voice {
    const { ctx } = this;
    if (!p.loop) this.makeRoom(p.at, p.gain);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = Boolean(p.loop);
    src.playbackRate.value = p.rate;
    const nodes: AudioNode[] = [src];
    let tail: AudioNode = src;
    const chain = (n: AudioNode): void => {
      tail.connect(n);
      nodes.push(n);
      tail = n;
    };
    if (p.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = p.lowpass;
      lp.Q.value = 0.4;
      chain(lp);
    }
    const level = ctx.createGain();
    if (p.fadeIn) {
      level.gain.setValueAtTime(0, p.at);
      level.gain.linearRampToValueAtTime(p.gain, p.at + p.fadeIn);
    } else level.gain.value = p.gain;
    chain(level);
    for (const [to, amount] of [[this.room, p.room], [this.shaft, p.shaft]] as const) {
      if (!amount) continue;
      const send = ctx.createGain();
      send.gain.value = amount;
      level.connect(send).connect(to);
      nodes.push(send);
    }
    if (p.pan && ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = p.pan;
      chain(pan);
      // A mono take in the middle feeds both ears in full; moved aside it must not get quieter
      if (buffer.numberOfChannels === 1) {
        const even = ctx.createGain();
        even.gain.value = Math.SQRT2;
        chain(even);
      }
    }
    tail.connect(this.groups[group]);

    const offset = p.offset ?? 0;
    src.start(p.at, offset);
    let done = false;
    const voice: Voice = {
      from: p.at,
      endsAt: p.loop ? Infinity : p.at + (buffer.duration - offset) / p.rate,
      weight: p.gain,
      gain: (to, sec) => {
        if (!done) level.gain.setTargetAtTime(to, this.now, Math.max(0.005, sec / 3));
      },
      stop: (fade = 0.05) => {
        if (done) return;
        done = true;
        const { now } = this;
        level.gain.cancelScheduledValues(now);
        level.gain.setTargetAtTime(0, now, Math.max(0.004, fade / 4));
        try {
          src.stop(now + fade * 1.6 + 0.02);
        } catch {
          // Already over
        }
      },
    };
    src.onended = () => {
      done = true;
      this.live.delete(voice);
      for (const n of nodes) n.disconnect();
    };
    if (!p.loop) this.live.add(voice);
    return voice;
  }

  /** The quietest one goes first. */
  private makeRoom(at: number, weight: number): void {
    const now = [...this.live].filter((v) => v.from <= at && v.endsAt > at);
    if (now.length < MOST_VOICES) return;
    const least = now.reduce((a, b) => (b.weight < a.weight || (b.weight === a.weight && b.endsAt < a.endsAt) ? b : a));
    if (least.weight > weight * 4) return;
    this.live.delete(least);
    least.stop(0.03);
  }

  /** Pushes the bed down by `depth` dB for a while. The deeper of two wins, and the longer one. */
  duck(depth: number, at: number, hold: number, back = 0.5): void {
    const g = this.under.gain;
    const busy = at < this.ducked.until;
    const to = busy ? Math.min(this.ducked.depth, db(depth)) : db(depth);
    const until = busy ? Math.max(this.ducked.until, at + hold) : at + hold;
    this.ducked = { until, depth: to };
    g.cancelScheduledValues(at);
    g.setTargetAtTime(to, at, 0.035);
    g.setTargetAtTime(1, until, back);
  }

  talk(t: Talk): void {
    const { now } = this;
    // Quick to step aside, slow to come back, or it pumps with every syllable
    const tc = t === "SPEAKING" ? 0.05 : 0.45;
    const step = STEP_BACK[t];
    for (const k of ["WORLD", "PEOPLE", "HANDS", "BED"] as const) this.groups[k].gain.setTargetAtTime(db(step[k]), now, tc);
    this.wet.gain.setTargetAtTime(db(step.WET), now, tc);
    this.words.gain.setTargetAtTime(t === "NONE" ? 0 : t === "ROOM" ? -4 : -7, now, tc);
  }

  mute(on: boolean): void {
    this.master.gain.setTargetAtTime(on ? 0 : 1, this.now, 0.012);
  }
}

/* ---------- rooms ---------- */

/** Noise that dies at its own speed in the bass, the middle and the top. */
function tail(rate: number, sec: number, dice: Dice, t60: readonly [number, number, number], split: readonly [number, number], swell: number): Float32Array {
  const n = Math.floor(rate * sec);
  const out = new Float32Array(n);
  const kl = 1 - Math.exp((-2 * Math.PI * split[0]) / rate);
  const kh = 1 - Math.exp((-2 * Math.PI * split[1]) / rate);
  const [dl, dm, dh] = t60.map((x) => Math.pow(10, -3 / (x * rate)));
  let el = 1.9;
  let em = 1;
  let eh = 0.55;
  let low = 0;
  let mid = 0;
  for (let i = 0; i < n; i++) {
    const x = dice.next() * 2 - 1;
    low += (x - low) * kl;
    mid += (x - mid) * kh;
    el *= dl;
    em *= dm;
    eh *= dh;
    out[i] = (low * el + (mid - low) * em + (x - mid) * eh) * Math.min(1, i / (swell * rate));
  }
  // The end must not be a cut
  const f = Math.floor(rate * 0.12);
  for (let i = 0; i < f; i++) out[n - 1 - i] *= i / f;
  return out;
}

function echo(d: Float32Array, rate: number, at: number, gain: number, dull: number): void {
  // A reflection off wet concrete is a small smear, not a click
  const s = Math.floor(at * rate);
  const w = Math.max(2, Math.floor((dull / 1000) * rate));
  for (let i = 0; i < w && s + i < d.length; i++) d[s + i] += (gain * Math.sin((Math.PI * i) / w) * 1.6) / Math.sqrt(w);
}

/** Long, dark, and every level throws it back once more. */
function shaftWalls(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const b = ctx.createBuffer(2, Math.floor(rate * 3.3), rate);
  for (let c = 0; c < 2; c++) {
    const dice = new Dice(91 + c * 17);
    const d = tail(rate, 3.3, dice, [3.6, 2.3, 0.75], [380, 1700], 0.045);
    // Three metres of concrete per level
    for (let k = 1; k <= 13; k++) echo(d, rate, 0.0187 * k * dice.near(1, 0.03) + (c ? 0.0021 : 0), 2.2 * Math.pow(0.8, k) * ((k + c) % 2 ? 1 : 0.55), 0.25 + k * 0.09);
    b.getChannelData(c).set(d.subarray(0, b.length));
  }
  return b;
}

/** Five steps from wall to wall. */
function cellWalls(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const b = ctx.createBuffer(2, Math.floor(rate * 0.62), rate);
  for (let c = 0; c < 2; c++) {
    const dice = new Dice(7 + c * 31);
    const d = tail(rate, 0.62, dice, [0.62, 0.5, 0.24], [350, 2000], 0.012);
    for (let k = 0; k < 9; k++) echo(d, rate, dice.in(0.004, 0.034), 2 * dice.in(0.3, 1) * (k % 2 ? -1 : 1), dice.in(0.12, 0.4));
    b.getChannelData(c).set(d.subarray(0, b.length));
  }
  return b;
}
