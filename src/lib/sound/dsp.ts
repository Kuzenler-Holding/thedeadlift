/**
 * A small physical-modelling kit. Things are struck, rubbed, torn, breathed and shouted into a
 * `Tape` sample by sample; no audio files and no plain oscillators. Pure maths: no browser needed.
 */

/** Dark sounds need nothing above 16 kHz, and this keeps phones fast. */
export const SR = 32000;
const TAU = Math.PI * 2;
/** Filters move once per this many samples. */
const STEP = 16;

/** Seeded, so a take can be measured today and is the same take tomorrow. */
export class Dice {
  constructor(private s: number) {}
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  in(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  /** `x`, give or take this share of it. */
  near(x: number, spread: number): number {
    return x * this.in(1 - spread, 1 + spread);
  }
}

/** A line through [position 0..1, value] points. A bare number never moves. */
export type Curve = number | readonly (readonly [number, number])[];

export function follow(c: Curve, u: number): number {
  if (typeof c === "number") return c;
  if (u <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (u <= c[i][0]) {
      const [a, x] = c[i - 1];
      const [b, y] = c[i];
      return b > a ? x + ((y - x) * (u - a)) / (b - a) : y;
    }
  }
  return c[c.length - 1][1];
}

/** What something is made of: [Hz, strength, seconds until it is 60 dB down]. */
export type Body = readonly (readonly [number, number, number])[];

/** Same thing, bigger or smaller, longer or shorter ringing. */
export function resize(b: Body, pitch: number, ring = 1): Body {
  return b.map(([f, a, d]) => [f * pitch, a, d * ring] as const);
}

/** State variable filter that survives being moved while it sings. */
export class Filter {
  private z1 = 0;
  private z2 = 0;
  private k = 1;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  low = 0;
  band = 0;
  high = 0;
  constructor(f = 1000, q = 0.7) {
    this.set(f, q);
  }
  set(f: number, q: number): void {
    const g = Math.tan((Math.PI * Math.min(SR * 0.46, Math.max(10, f))) / SR);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  tick(x: number): void {
    const v3 = x - this.z2;
    const v1 = this.a1 * this.z1 + this.a2 * v3;
    const v2 = this.z2 + this.a2 * this.z1 + this.a3 * v3;
    this.z1 = 2 * v1 - this.z1;
    this.z2 = 2 * v2 - this.z2;
    this.band = v1 * this.k;
    this.low = v2;
    this.high = x - this.k * v1 - v2;
  }
}

export interface NoiseOpts {
  /** Middle of the band in Hz, over the length of the sound. */
  f: Curve;
  q?: number;
  /** Loudness over the length of the sound. */
  amp: Curve;
  kind?: "band" | "low" | "high";
  /** Cloth in the wind: how fast it flaps, and how much of the sound that is (0..1). */
  flap?: readonly [Curve, number];
}

/** Throat and mouth: [Hz, bandwidth, strength] of each resonance. */
export type Tract = readonly (readonly [number, number, number])[];

export const MOUTH = {
  AH: [[860, 130, 1], [1290, 140, 0.62], [2620, 220, 0.24], [3500, 300, 0.12], [4400, 400, 0.05]],
  UH: [[620, 110, 1], [1130, 130, 0.5], [2420, 220, 0.16], [3300, 300, 0.07], [4300, 400, 0.03]],
  OH: [[460, 100, 1], [840, 110, 0.6], [2350, 220, 0.1], [3200, 300, 0.05], [4200, 400, 0.02]],
  EH: [[540, 110, 1], [1750, 160, 0.5], [2500, 220, 0.22], [3500, 300, 0.09], [4400, 400, 0.03]],
  /** Lips shut, teeth clenched. */
  MM: [[245, 90, 1], [980, 220, 0.16], [2150, 320, 0.05], [3000, 400, 0.02], [4000, 500, 0.01]],
} as const satisfies Record<string, Tract>;

export interface VoiceOpts {
  /** Pitch in Hz over the length. */
  f0: Curve;
  amp: Curve;
  /** Air next to the tone, 0..1+. */
  air?: Curve;
  /** 0 = clean, 1 = torn vocal cords. */
  rough?: Curve;
  from: Tract;
  to?: Tract;
  /** Size of the head: above 1 is smaller. */
  head?: number;
  /** [Hz, share of the pitch]. */
  vibrato?: readonly [number, number];
}

export class Tape {
  readonly d: Float32Array;
  constructor(seconds: number, readonly dice: Dice) {
    this.d = new Float32Array(Math.ceil(seconds * SR));
  }

  get seconds(): number {
    return this.d.length / SR;
  }

  /**
   * Things that last are written on a tape of their own first, so that `gain` 1 is the same loudness
   * for a whisper, a groan and a scream, whatever their pitch does to the mouth in front of it.
   */
  private lay(own: Float32Array, at: number, gain: number): this {
    const win = Math.floor(0.08 * SR);
    let sum = 0;
    let top = 1e-9;
    for (let i = 0; i < own.length; i++) {
      sum += own[i] * own[i];
      if (i >= win) sum -= own[i - win] * own[i - win];
      if (sum > top) top = sum;
    }
    const g = (0.25 * gain) / Math.sqrt(top / win);
    const n = Math.min(own.length, this.d.length - at);
    for (let i = 0; i < n; i++) this.d[at + i] += own[i] * g;
    return this;
  }

  /** Strike something. `soft` is how long the two things touch, in ms: a fist is 6, a hammer 0.3. */
  hit(at: number, gain: number, body: Body, soft = 0.8): this {
    const { d, dice } = this;
    const from = Math.floor(at * SR);
    if (from < 0 || from >= d.length) return this;
    const touch = soft / 1000;
    for (const [f0, a0, ring] of body) {
      const f = dice.near(f0, 0.012);
      if (f > SR * 0.45) continue;
      // Nobody hits the same spot twice, so the balance of the modes moves
      const a = (a0 * gain * dice.in(0.45, 1.35)) / (1 + (1.5 * f * touch) ** 2);
      const r = Math.pow(10, -3 / (ring * SR));
      const w = (TAU * f) / SR;
      const c = 2 * r * Math.cos(w);
      const rr = r * r;
      let y1 = 0;
      let y2 = -a * Math.sin(w) / r;
      const n = Math.min(d.length - from, Math.ceil(ring * SR * 1.25));
      for (let i = 0; i < n; i++) {
        const y = c * y1 - rr * y2;
        y2 = y1;
        y1 = y;
        d[from + i] += y;
      }
    }
    return this;
  }

  /** The push of air behind something very heavy: a pitch that drops while it dies. */
  thump(at: number, dur: number, gain: number, from: number, to: number): this {
    const { d } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      ph += (TAU * (to + (from - to) * Math.exp(-7 * u))) / SR;
      const env = Math.min(1, i / 60) * Math.exp(-4.2 * u) * (1 - u);
      const knock = Math.exp(-13 * u);
      // The overtones are for loudspeakers the size of a coin
      d[s + i] += (Math.sin(ph) + (0.7 * Math.sin(2 * ph) + 0.55 * Math.sin(3 * ph) + 0.35 * Math.sin(5 * ph)) * knock) * env * gain * 0.5;
    }
    return this;
  }

  /** Air, cloth, grit, water: noise with a moving band. */
  noise(at: number, dur: number, gain: number, o: NoiseOpts): this {
    const { d, dice } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    const flt = new Filter();
    const second = new Filter();
    const kind = o.kind ?? "band";
    const q = o.q ?? 1;
    let amp = 0;
    let step = 0;
    let flap = 1;
    let flapTo = 1;
    let flapIn = 0;
    for (let i = 0; i < n; i++) {
      if (i % STEP === 0) {
        const u = i / n;
        const f = follow(o.f, u);
        flt.set(f, q);
        // A band has a long hissing skirt above it; the pit is darker than that
        second.set(kind === "band" ? f * 2.3 : f, 0.7);
        step = (follow(o.amp, u) - amp) / STEP;
        if (o.flap) {
          flapIn -= STEP;
          if (flapIn <= 0) {
            flapTo = 1 - o.flap[1] * dice.next();
            flapIn = SR / Math.max(1, dice.near(follow(o.flap[0], u), 0.4));
          }
          flap += (flapTo - flap) * 0.09;
        }
      }
      amp += step;
      flt.tick(dice.next() * 2 - 1);
      let y = kind === "low" ? flt.low : kind === "high" ? flt.high : flt.band;
      if (kind !== "high") {
        second.tick(y);
        y = second.low;
      }
      d[s + i] += y * amp * flap * gain;
    }
    return this;
  }

  /** A short burst that dies on its own: the crunch inside an impact. */
  burst(at: number, dur: number, gain: number, from: number, to: number, q = 0.7, kind: NoiseOpts["kind"] = "low"): this {
    return this.noise(at, dur, gain, {
      kind, q,
      f: [[0, from], [0.25, (from + to) / 2], [1, to]],
      amp: [[0, 0], [0.012, 1], [0.12, 0.5], [0.35, 0.17], [0.7, 0.04], [1, 0]],
    });
  }

  /** Many little things falling, cracking or tearing. Thins out by `when` (above 1 = early). */
  crumbs(at: number, dur: number, count: number, gain: number, f: readonly [number, number], ring: readonly [number, number], when = 1.8): this {
    const { dice } = this;
    for (let i = 0; i < count; i++) {
      const u = Math.pow(dice.next(), when);
      const hz = f[0] * Math.pow(f[1] / f[0], dice.next());
      const a = gain * Math.pow(dice.next(), 2.2) * (1 - 0.65 * u);
      const r = dice.in(ring[0], ring[1]) / 1000;
      this.hit(at + u * dur, a, [[hz, 1, r], [hz * dice.in(1.4, 2.3), 0.5, r * 0.7]], 0.12);
    }
    return this;
  }

  /**
   * Stick and slip: steel that bends, concrete on concrete, a nail over a wall. `rate` is how often
   * it slips per second, `rough` how irregular, `hiss` how much plain rubbing is mixed in.
   */
  rub(at: number, dur: number, gain: number, o: { rate: Curve; load: Curve; rough: number; body: Body; hiss?: number }): this {
    const { d, dice } = this;
    if (at * SR >= d.length) return this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    if (n <= 0) return this;
    const push = new Float32Array(n);
    let next = 0;
    let load = follow(o.load, 0);
    let rate = follow(o.rate, 0);
    let surge = 1;
    let aim = 1;
    const hiss = o.hiss ?? 0.05;
    const own = new Float32Array(Math.min(d.length - s, n + Math.floor(0.4 * SR)));
    for (let i = 0; i < n; i++) {
      if (i % STEP === 0) {
        const u = i / n;
        if (dice.next() < 0.012) aim = dice.in(1 - 0.75 * o.rough, 1);
        surge += (aim - surge) * 0.02;
        load = follow(o.load, u) * surge;
        rate = follow(o.rate, u) * (0.8 + 0.2 * surge);
      }
      if (i >= next) {
        // The longer it held, the harder it lets go
        const held = 1 + o.rough * (dice.next() * 1.7 - 0.85);
        next = i + (SR / Math.max(1, rate)) * Math.max(0.12, held);
        const kick = load * (0.4 + 0.6 * held) * (1 - o.rough * 0.5 * dice.next());
        push[i] += kick;
        if (i + 1 < n) push[i + 1] -= kick * 0.55;
      }
      push[i] += (dice.next() * 2 - 1) * hiss * load;
    }
    for (const [f0, a, ring] of o.body) {
      const f = dice.near(f0, 0.015);
      if (f > SR * 0.45) continue;
      const r = Math.pow(10, -3 / (ring * SR));
      const w = (TAU * f) / SR;
      const c = 2 * r * Math.cos(w);
      const rr = r * r;
      const b = a * Math.sin(w);
      let y1 = 0;
      let y2 = 0;
      const end = Math.min(own.length, n + Math.floor(ring * SR));
      for (let i = 0; i < end; i++) {
        const y = (i < n ? push[i] * b : 0) + c * y1 - rr * y2;
        y2 = y1;
        y1 = y;
        own[i] += y;
      }
    }
    return this.lay(own, s, gain);
  }

  /**
   * A taut cable, a motor, a far horn: partials that wander against each other. `stretch` pulls
   * them out of tune the way stiff steel does, `damp` lets the high ones die first.
   */
  sing(at: number, dur: number, gain: number, o: { f0: Curve; amp: Curve; partials: number; tilt: number; stretch?: number; wander?: number; beat?: number; damp?: number; skip?: (k: number) => number }): this {
    const { d, dice } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    const own = new Float32Array(Math.max(0, n));
    const wander = o.wander ?? 0.5;
    const beat = o.beat ?? 0.002;
    for (let k = 1; k <= o.partials; k++) {
      const shape = o.skip ? o.skip(k) : 1;
      if (!shape) continue;
      const a = shape / Math.pow(k, o.tilt);
      const ratio = k * Math.sqrt(1 + (o.stretch ?? 0) * k * k);
      for (const side of beat ? [1 - beat, 1 + beat] : [1]) {
        const w1 = dice.in(0.15, 0.9);
        const p1 = dice.next() * TAU;
        const off = 1 + beat * (dice.next() - 0.5);
        const ph = dice.next() * TAU;
        // A point on a circle, turned a little per sample: ten times cheaper than asking for the sine
        let x = Math.cos(ph);
        let y = Math.sin(ph);
        let c = 1;
        let z = 0;
        let amp = 0;
        let da = 0;
        const share = beat ? 0.5 * a : a;
        for (let i = 0; i < n; i++) {
          if (i % (STEP * 4) === 0) {
            const u = i / n;
            const f = follow(o.f0, u) * ratio * side * off;
            const w = (TAU * f) / SR;
            const fix = 1.5 - 0.5 * (x * x + y * y);
            x *= fix;
            y *= fix;
            c = Math.cos(w);
            z = Math.sin(w);
            const live = 1 - wander * 0.5 * (1 + Math.sin(TAU * w1 * (i / SR) + p1));
            const left = o.damp ? Math.exp(-o.damp * (k - 1) * (i / SR)) : 1;
            da = ((f > SR * 0.45 ? 0 : follow(o.amp, u) * live * share * left) - amp) / (STEP * 4);
          }
          const nx = x * c - y * z;
          y = x * z + y * c;
          x = nx;
          amp += da;
          own[i] += y * amp;
        }
      }
    }
    return this.lay(own, s, gain);
  }

  /** A throat. Vocal cords that slam shut, air leaking past them, a mouth in front. */
  voice(at: number, dur: number, gain: number, o: VoiceOpts): this {
    const { d, dice } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    const own = new Float32Array(Math.max(0, n));
    const head = o.head ?? 1;
    const to = o.to ?? o.from;
    const mouth = o.from.map(() => new Filter());
    let ph = 0;
    let cycle = 1;
    let loud = 1;
    let odd = false;
    let f0 = 0;
    let rough = 0;
    let air = 0;
    let amp = 0;
    let da = 0;
    let growl = 0;
    let gAim = 0;
    let hush = 0;
    let drift = 0;
    let broke = 0;
    let jump = 1;
    let raspAt = 0;
    let raspHz = 62;
    let rasp = 1;
    const strength = o.from.map((x) => x[2]);
    for (let i = 0; i < n; i++) {
      if (i % STEP === 0) {
        const u = i / n;
        const t = i / SR;
        rough = follow(o.rough ?? 0.1, u);
        // Nobody holds a note while they fall: the pitch drifts, and now and then it breaks
        drift += (dice.next() - 0.5) * 0.034 * rough - drift * 0.035;
        if (broke > 0) broke -= STEP / SR;
        else if (dice.next() < rough * rough * 0.0035) {
          broke = dice.in(0.02, 0.07);
          jump = dice.next() < 0.6 ? dice.in(0.5, 0.78) : dice.in(1.12, 1.3);
        }
        f0 = follow(o.f0, u) * (1 + drift + (o.vibrato ? o.vibrato[1] * Math.sin(TAU * o.vibrato[0] * t) : 0)) * (broke > 0 ? jump : 1);
        // The rattle that makes a scream a scream
        raspAt += (TAU * raspHz * STEP) / SR;
        if (dice.next() < 0.02) raspHz = dice.in(42, 88);
        rasp = 1 - rough * rough * 0.62 * (0.5 + 0.5 * Math.sin(raspAt));
        air = follow(o.air ?? 0.15, u);
        da = (follow(o.amp, u) - amp) / STEP;
        if (dice.next() < 0.05) gAim = dice.next();
        growl += (gAim - growl) * 0.12;
        for (let k = 0; k < mouth.length; k++) {
          const f = (o.from[k][0] + (to[k][0] - o.from[k][0]) * u) * head;
          const bw = o.from[k][1] + (to[k][1] - o.from[k][1]) * u;
          strength[k] = o.from[k][2] + (to[k][2] - o.from[k][2]) * u;
          mouth[k].set(f, f / bw);
        }
      }
      amp += da;
      let g = 0;
      // Twice per sample: the edge where the cords shut must not fold back
      for (let twice = 0; twice < 2; twice++) {
        ph += (f0 * cycle) / (SR * 2);
        if (ph >= 1) {
          ph -= 1;
          odd = !odd;
          cycle = 1 + (dice.next() * 2 - 1) * (0.012 + rough * 0.075);
          // Torn cords skip every other beat
          loud = (1 - (0.04 + rough * 0.4) * dice.next()) * (odd ? 1 - rough * 0.42 * growl : 1);
        }
        g += ph < 0.42 ? (6 * (ph / 0.42) * (1 - ph / 0.42)) * 0.32 : ph < 0.6 ? -2.1 * ((ph - 0.42) / 0.18) : 0;
      }
      hush += ((dice.next() * 2 - 1) - hush) * 0.3;
      const x = g * 0.5 * loud + hush * 1.9 * air * (ph < 0.6 ? 1 : 0.45);
      let y = 0;
      for (let k = 0; k < mouth.length; k++) {
        mouth[k].tick(x);
        y += mouth[k].band * strength[k];
      }
      own[i] = y * amp * rasp;
    }
    return this.lay(own, s, gain);
  }

  /** Air without a tone, through the same mouth. In is higher and thinner than out. */
  breath(at: number, dur: number, gain: number, inward: boolean, o: { amp?: Curve; head?: number; teeth?: number } = {}): this {
    const tract = inward
      ? ([[820, 380, 0.9], [1380, 460, 0.8], [2250, 700, 0.22 + (o.teeth ?? 0)]] as const)
      : ([[560, 330, 1], [1250, 420, 0.65], [2300, 700, 0.2 + (o.teeth ?? 0)]] as const);
    const amp = o.amp ?? (inward ? [[0, 0], [0.55, 0.8], [0.85, 1], [1, 0]] : [[0, 0], [0.12, 1], [0.4, 0.55], [1, 0]]);
    for (const [f, bw, a] of tract) {
      this.noise(at, dur, gain * a, { f: [[0, f * (o.head ?? 1)], [1, f * (o.head ?? 1) * (inward ? 1.12 : 0.86)]], q: f / bw, amp, flap: [26, 0.35] });
    }
    return this;
  }

  /** One strand of a steel cable letting go: the high part of the wave runs ahead of the low part. */
  ping(at: number, gain: number, f: number, ring = 0.6): this {
    const { d, dice } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(ring * SR));
    for (let echo = 0; echo < 4; echo++) {
      const lag = 0.0016 * (1 + echo * 2);
      const from = Math.floor(echo * dice.near(0.021, 0.1) * SR);
      let ph = 0;
      for (let i = from; i < n; i++) {
        const t = (i - from) / SR + lag * 0.35;
        const hz = f * Math.min(7, 1 + Math.pow(lag / t, 0.9) * 2.4);
        ph += (TAU * hz) / SR;
        const env = Math.min(1, (i - from) / 24) * Math.exp((-6.9 * (i - from)) / (n - from));
        d[s + i] += Math.sin(ph) * env * gain * Math.pow(0.52, echo);
      }
    }
    return this.hit(at, gain * 0.5, [[f, 0.6, ring], [f * 1.51, 0.5, ring * 0.8], [f * 2.3, 0.25, ring * 0.5]], 0.15);
  }

  /** A drop or a bubble: a little cavity that shrinks. */
  bubble(at: number, gain: number, f: number, dur: number): this {
    const { d } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      ph += (TAU * f * (1 + 0.55 * u * u)) / SR;
      d[s + i] += Math.sin(ph) * Math.min(1, i / 20) * Math.exp(-5 * u) * (1 - u) * gain;
    }
    return this;
  }

  /** Lips and breath: a tone with air around it, sliding from note to note. */
  whistle(at: number, dur: number, gain: number, f: Curve, amp: Curve): this {
    const { d, dice } = this;
    const s = Math.floor(at * SR);
    const n = Math.min(d.length - s, Math.floor(dur * SR));
    const lips = new Filter(1000, 9);
    let ph = 0;
    let wob = 0;
    let hz = 0;
    let a = 0;
    let da = 0;
    for (let i = 0; i < n; i++) {
      if (i % STEP === 0) {
        const u = i / n;
        wob += (dice.next() - 0.5) * 0.004 - wob * 0.02;
        hz = follow(f, u) * (1 + wob + 0.009 * Math.sin((TAU * 5.4 * i) / SR));
        lips.set(hz, 9);
        da = (follow(amp, u) - a) / STEP;
      }
      a += da;
      ph += (TAU * hz) / SR;
      lips.tick(dice.next() * 2 - 1);
      d[s + i] += (Math.sin(ph) + 0.05 * Math.sin(2 * ph) + lips.band * 0.42) * a * gain;
    }
    return this;
  }

  /** Lay another tape on top, optionally later and quieter. */
  add(other: Tape, at = 0, gain = 1): this {
    const s = Math.floor(at * SR);
    const n = Math.min(other.d.length, this.d.length - s);
    for (let i = 0; i < n; i++) this.d[s + i] += other.d[i] * gain;
    return this;
  }

  /** Close or open the whole tape like a door. */
  muffle(f: Curve, q = 0.7): this {
    const a = new Filter();
    const b = new Filter();
    const { d } = this;
    for (let i = 0; i < d.length; i++) {
      if (i % STEP === 0) {
        const hz = follow(f, i / d.length);
        a.set(hz, q);
        b.set(hz, 0.7);
      }
      a.tick(d[i]);
      b.tick(a.low);
      d[i] = b.low;
    }
    return this;
  }

  /** Take the mud out. */
  thin(f: number): this {
    const a = new Filter(f, 0.7);
    const { d } = this;
    for (let i = 0; i < d.length; i++) {
      a.tick(d[i]);
      d[i] = a.high;
    }
    return this;
  }

  /** Push it into itself: louder without being higher. */
  press(drive: number): this {
    const { d } = this;
    let top = 1e-6;
    for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i]));
    const k = drive / top;
    const norm = top / Math.tanh(drive);
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k) * norm;
    return this;
  }

  /** Loudness of the whole tape over its length. */
  shape(amp: Curve): this {
    const { d } = this;
    let a = follow(amp, 0);
    let da = 0;
    for (let i = 0; i < d.length; i++) {
      if (i % STEP === 0) da = (follow(amp, i / d.length) - a) / STEP;
      a += da;
      d[i] *= a;
    }
    return this;
  }
}

/* ---------- finishing a take ---------- */

/** Mono, or left and right. */
export type Take = Float32Array[];

/** No clicks at either end. */
export function trim(take: Take, inMs = 1, outMs = 40): Take {
  for (const d of take) {
    const a = Math.floor((inMs / 1000) * SR);
    const b = Math.min(d.length, Math.floor((outMs / 1000) * SR));
    for (let i = 0; i < a; i++) d[i] *= i / a;
    for (let i = 0; i < b; i++) d[d.length - 1 - i] *= i / b;
  }
  return take;
}

/** Folds the end over the beginning, so the loop has no seam. */
export function loop(take: Take, fadeSec: number): Take {
  const n = Math.floor(fadeSec * SR);
  return take.map((d) => {
    const out = d.slice(0, d.length - n);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      out[i] = d[i] * Math.sqrt(u) + d[d.length - n + i] * Math.sqrt(1 - u);
    }
    return out;
  });
}

/**
 * How loud an ear finds the loudest 0.2 s, in dB below full scale. Low end counts less, the
 * middle a little more, roughly like the broadcast standard.
 */
export function loudest(take: Take, windowSec = 0.2): number {
  const win = Math.floor(windowSec * SR);
  let power: Float32Array | null = null;
  for (const d of take) {
    const hp = new Filter(75, 0.6);
    const shelf = new Filter(1600, 0.7);
    power ??= new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) {
      hp.tick(d[i]);
      shelf.tick(hp.high);
      const y = hp.high + shelf.high * 0.58;
      power[i] += y * y;
    }
  }
  if (!power) return -120;
  let sum = 0;
  let top = 0;
  for (let i = 0; i < power.length; i++) {
    sum += power[i];
    if (i >= win) sum -= power[i - win];
    if (sum > top) top = sum;
  }
  return 10 * Math.log10(top / win + 1e-12);
}

/** Sets a take to its place in the mix. Peaks bend instead of breaking. */
export function level(take: Take, db: number, ceiling = 0.89): Take {
  const g = Math.pow(10, (db - loudest(take)) / 20);
  for (const d of take) {
    for (let i = 0; i < d.length; i++) {
      const x = d[i] * g;
      const a = Math.abs(x);
      const knee = ceiling * 0.6;
      d[i] = a <= knee ? x : Math.sign(x) * (knee + (ceiling - knee) * Math.tanh((a - knee) / (ceiling - knee)));
    }
  }
  return take;
}
