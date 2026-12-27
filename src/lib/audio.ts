type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window &
    typeof globalThis & { webkitAudioContext?: AudioContextCtor };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

class ProceduralPitAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted =
    typeof window !== "undefined" &&
    (() => {
      try {
        return window.localStorage.getItem("pit:muted") === "1";
      } catch {
        return false;
      }
    })();
  private lastAt: Record<string, number> = {};
  private strain: { stop: () => void } | null = null;
  private air: { stop: () => void } | null = null;

  private ensureContext(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted || typeof window === "undefined") {
      return null;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return null;
    }

    if (!this.ctx) {
      try {
        const ctx = new Ctor();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, ctx.currentTime);
        compressor.knee.setValueAtTime(12, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, ctx.currentTime);
        compressor.release.setValueAtTime(0.15, ctx.currentTime);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(this.muted ? 0 : 0.72, ctx.currentTime);

        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
      } catch {
        return null;
      }
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {
        // Ignore autoplay policy rejection prior to first user gesture.
      });
    }

    if (!this.masterGain) {
      return null;
    }

    return { ctx: this.ctx, out: this.masterGain };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const durationSec = 2.0;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem("pit:muted", muted ? "1" : "0");
    } catch {
      // Storage blocked: the toggle still works for this session.
    }
    if (muted) {
      this.setLiftStrain(false);
      this.setPitAir(false);
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.01);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Pitched hit: glides from `from` to `to` Hz and dies out over `dur` seconds. */
  private tone(o: {
    from: number;
    to?: number;
    dur: number;
    vol: number;
    type?: OscillatorType;
    delay?: number;
    attack?: number;
    lowpass?: number;
  }): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(o.from, t);
    osc.frequency.exponentialRampToValueAtTime(o.to ?? o.from, t + o.dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(o.vol, t + (o.attack ?? 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    if (o.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = o.lowpass;
      osc.connect(lp);
      lp.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(out);
    osc.start(t);
    osc.stop(t + o.dur + 0.02);
  }

  /** Filtered noise burst. */
  private noise(o: {
    dur: number;
    vol: number;
    type: BiquadFilterType;
    from: number;
    to?: number;
    q?: number;
    delay?: number;
    attack?: number;
  }): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type;
    filter.frequency.setValueAtTime(o.from, t);
    filter.frequency.exponentialRampToValueAtTime(o.to ?? o.from, t + o.dur);
    filter.Q.value = o.q ?? 1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(o.vol, t + (o.attack ?? 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t, Math.random());
    src.stop(t + o.dur + 0.02);
  }

  private throttled(key: string, ms: number): boolean {
    const now = Date.now();
    if (now - (this.lastAt[key] ?? 0) < ms) return true;
    this.lastAt[key] = now;
    return false;
  }

  public playClick(): void {
    this.tone({ from: 1450, to: 280, dur: 0.022, vol: 0.24, type: "triangle", attack: 0.002 });
    this.noise({ dur: 0.016, vol: 0.12, type: "highpass", from: 2600 });
  }

  public playFootstep(): void {
    if (this.throttled("step", 210)) return;
    this.noise({ dur: 0.07, vol: 0.07, type: "lowpass", from: 420 + Math.random() * 120, to: 160 });
  }

  /** The slab locks onto a level. */
  public playSlabClank(): void {
    this.tone({ from: 118, to: 34, dur: 0.36, vol: 0.62 });
    this.tone({ from: 214, to: 184, dur: 0.26, vol: 0.2, type: "sawtooth", lowpass: 760 });
    this.tone({ from: 319, to: 274, dur: 0.26, vol: 0.16, type: "sawtooth", lowpass: 760 });
    this.noise({ dur: 0.38, vol: 0.36, type: "lowpass", from: 620, to: 130 });
    this.noise({ dur: 0.22, vol: 0.09, type: "bandpass", from: 2400, q: 1.8, delay: 0.07 });
  }

  /** Chains taking the slab away. */
  public playSlabLeave(): void {
    for (let i = 0; i < 7; i++) {
      this.tone({ from: 260 - i * 14, to: 150, dur: 0.05, vol: 0.09, type: "square", lowpass: 900, delay: i * 0.085 });
    }
    this.noise({ dur: 0.8, vol: 0.14, type: "lowpass", from: 320, to: 110, attack: 0.1 });
  }

  public playWinchRatchet(): void {
    if (this.throttled("winch", 170)) return;
    this.tone({ from: 520, to: 240, dur: 0.045, vol: 0.13, type: "square", lowpass: 1500 });
    this.noise({ dur: 0.05, vol: 0.09, type: "bandpass", from: 1700, q: 3 });
  }

  /** Winch reached the end of its travel. */
  public playWinchLatch(): void {
    this.tone({ from: 180, to: 90, dur: 0.16, vol: 0.34, type: "triangle" });
    this.tone({ from: 720, to: 660, dur: 0.22, vol: 0.1, type: "triangle", delay: 0.05 });
  }

  public playEat(): void {
    for (let i = 0; i < 3; i++) {
      this.noise({ dur: 0.07, vol: 0.2, type: "bandpass", from: 900 + i * 160, to: 500, q: 1.4, delay: i * 0.11 });
    }
    this.tone({ from: 150, to: 90, dur: 0.12, vol: 0.18, delay: 0.36 });
  }

  public playShoveThud(): void {
    this.tone({ from: 150, to: 48, dur: 0.2, vol: 0.5 });
    this.noise({ dur: 0.14, vol: 0.32, type: "lowpass", from: 1100, to: 220 });
  }

  /** Somebody drops past. */
  public playFall(): void {
    this.tone({ from: 760, to: 130, dur: 0.75, vol: 0.13, type: "sawtooth", lowpass: 1100, attack: 0.05 });
    this.noise({ dur: 0.8, vol: 0.26, type: "bandpass", from: 1500, to: 240, q: 1.2, attack: 0.12 });
    this.tone({ from: 92, to: 30, dur: 0.3, vol: 0.55, delay: 0.72 });
    this.noise({ dur: 0.22, vol: 0.3, type: "lowpass", from: 500, to: 120, delay: 0.72 });
  }

  public playRadioStatic(): void {
    if (this.throttled("static", 160)) return;
    this.noise({ dur: 0.13, vol: 0.14, type: "bandpass", from: 1900, q: 2.4, attack: 0.012 });
  }

  public playHeartbeat(): void {
    this.tone({ from: 62, to: 38, dur: 0.14, vol: 0.42 });
    this.tone({ from: 56, to: 34, dur: 0.16, vol: 0.32, delay: 0.19 });
  }

  public playTick(last: boolean): void {
    this.tone({ from: last ? 980 : 640, to: last ? 700 : 480, dur: 0.06, vol: 0.2, type: "square", lowpass: 1800 });
  }

  /** A finger lands on somebody. */
  public playPoint(): void {
    this.tone({ from: 300, to: 200, dur: 0.07, vol: 0.22, type: "square", lowpass: 1000 });
    this.tone({ from: 880, to: 860, dur: 0.05, vol: 0.06, type: "triangle", delay: 0.02 });
  }

  /** Chapter card sting. */
  public playSting(grim: boolean): void {
    this.tone({ from: 58, to: 40, dur: 1.5, vol: 0.5 });
    this.tone({ from: 110, to: 108, dur: 1.6, vol: 0.16, type: "sawtooth", lowpass: 420 });
    this.tone({ from: grim ? 116.5 : 165, to: grim ? 114 : 164, dur: 1.6, vol: 0.13, type: "sawtooth", lowpass: 460 });
    this.noise({ dur: 0.5, vol: 0.3, type: "lowpass", from: 700, to: 90 });
  }

  /** Everybody takes one step closer: a held breath before the shove. */
  public playHush(): void {
    this.noise({ dur: 0.85, vol: 0.12, type: "bandpass", from: 380, to: 900, q: 0.8, attack: 0.6 });
    this.tone({ from: 52, to: 60, dur: 0.85, vol: 0.3, attack: 0.5 });
  }

  /** Down the shaft, further and further away, until it is only a thud. */
  public playLongFall(): void {
    this.tone({ from: 700, to: 90, dur: 1.5, vol: 0.12, type: "sawtooth", lowpass: 900, attack: 0.05 });
    this.noise({ dur: 1.5, vol: 0.22, type: "bandpass", from: 1400, to: 160, q: 1.1, attack: 0.1 });
    this.tone({ from: 74, to: 26, dur: 0.5, vol: 0.4, delay: 1.45 });
    this.noise({ dur: 0.3, vol: 0.16, type: "lowpass", from: 260, to: 80, delay: 1.45 });
  }

  /** A name on a steel plate. */
  public playStamp(vol = 1): void {
    this.tone({ from: 130, to: 42, dur: 0.22, vol: 0.55 * vol });
    this.noise({ dur: 0.09, vol: 0.34 * vol, type: "lowpass", from: 1800, to: 300 });
  }

  /** What they were. Two notes: down for a mistake, up for a catch. */
  public playVerdict(good: boolean): void {
    this.playStamp();
    const [a, b] = good ? [147, 220] : [147, 104];
    this.tone({ from: a, dur: 0.5, vol: 0.18, type: "sawtooth", lowpass: 700 });
    this.tone({ from: b, to: b * 0.99, dur: 1.4, vol: 0.22, type: "sawtooth", lowpass: 700, delay: 0.28 });
  }

  /** One of the two cables the inmates hang on lets go. */
  public playCableSnap(): void {
    this.tone({ from: 2400, to: 180, dur: 0.12, vol: 0.32, type: "sawtooth", lowpass: 3800 });
    this.noise({ dur: 0.1, vol: 0.5, type: "highpass", from: 2200 });
    // The loose end whipping through the shaft
    for (let i = 0; i < 4; i++) {
      this.noise({ dur: 0.16, vol: 0.16 - i * 0.03, type: "bandpass", from: 1500 - i * 220, to: 420, q: 4, delay: 0.16 + i * 0.17 });
    }
    this.tone({ from: 88, to: 24, dur: 1.3, vol: 0.75, delay: 0.1 });
    this.tone({ from: 61, to: 44, dur: 1.8, vol: 0.2, type: "sawtooth", lowpass: 300, delay: 0.3, attack: 0.2 });
  }

  /** The motor pulling; labouring when the lift is too heavy. */
  public playClimb(ms: number, labour: boolean): void {
    const dur = ms / 1000;
    this.tone({ from: labour ? 38 : 48, to: labour ? 46 : 92, dur, vol: 0.24, type: "sawtooth", lowpass: 420, attack: 0.3 });
    const beats = labour ? 5 : 12;
    for (let i = 0; i < beats; i++) {
      this.tone({ from: labour ? 170 : 240 + i * 12, to: 120, dur: 0.06, vol: 0.12, type: "square", lowpass: 900, delay: (i / beats) * dur });
    }
  }

  /** Chalk on concrete: somebody swore. */
  public playChalk(): void {
    if (this.throttled("chalk", 90)) return;
    this.noise({ dur: 0.11, vol: 0.13, type: "bandpass", from: 3200, to: 2300, q: 5 });
    this.noise({ dur: 0.07, vol: 0.1, type: "bandpass", from: 2700, to: 3400, q: 5, delay: 0.13 });
  }

  /** The board turns over, one slab of concrete per level, then a crack for each pair that does not meet. */
  public playBoard(rows: number, cracks: number): void {
    for (let i = 0; i < rows; i++) {
      this.tone({ from: 120 - i * 6, to: 50, dur: 0.14, vol: 0.34, delay: i * 0.12 });
      this.noise({ dur: 0.1, vol: 0.16, type: "lowpass", from: 900, to: 200, delay: i * 0.12 });
    }
    for (let i = 0; i < cracks; i++) {
      const delay = rows * 0.12 + 0.25 + i * 0.2;
      this.noise({ dur: 0.05, vol: 0.4, type: "highpass", from: 1500, delay });
      this.noise({ dur: 0.3, vol: 0.2, type: "bandpass", from: 1100, to: 240, q: 2, delay: delay + 0.03 });
    }
  }

  /** A finger, and it is pointing at you. */
  public playAccused(): void {
    this.tone({ from: 196, to: 98, dur: 0.34, vol: 0.34, type: "sawtooth", lowpass: 900 });
    this.tone({ from: 207, to: 104, dur: 0.34, vol: 0.26, type: "sawtooth", lowpass: 900 });
  }

  /** A finger taken back. */
  public playMercy(): void {
    this.tone({ from: 220, to: 330, dur: 0.3, vol: 0.16, type: "triangle", attack: 0.03 });
  }

  /** Somebody far away in the shaft. No name, no level. */
  public playScream(): void {
    this.tone({ from: 620, to: 210, dur: 1.1, vol: 0.09, type: "sawtooth", lowpass: 760, attack: 0.04 });
    this.tone({ from: 655, to: 190, dur: 1.1, vol: 0.06, type: "sawtooth", lowpass: 760, attack: 0.06, delay: 0.04 });
    this.tone({ from: 60, to: 28, dur: 0.6, vol: 0.4, delay: 1.1 });
  }

  public playVomit(): void {
    this.tone({ from: 130, to: 70, dur: 0.3, vol: 0.2, type: "sawtooth", lowpass: 500, attack: 0.05 });
    this.noise({ dur: 0.5, vol: 0.26, type: "lowpass", from: 900, to: 260, delay: 0.26, attack: 0.04 });
    this.noise({ dur: 0.24, vol: 0.18, type: "lowpass", from: 700, to: 200, delay: 0.72 });
  }

  /** The slab grinding somewhere in the shaft, on its way to you. */
  public playSlabComing(): void {
    for (let i = 0; i < 5; i++) {
      this.tone({ from: 150 + i * 16, to: 130, dur: 0.06, vol: 0.04 + i * 0.015, type: "square", lowpass: 700, delay: i * 0.3 });
    }
    this.noise({ dur: 1.6, vol: 0.1, type: "lowpass", from: 120, to: 340, attack: 1.2 });
  }

  /** Paper under the bunk. */
  public playNote(): void {
    this.noise({ dur: 0.09, vol: 0.12, type: "highpass", from: 3000 });
    this.noise({ dur: 0.14, vol: 0.1, type: "highpass", from: 2400, delay: 0.1 });
  }

  /** The pit breathing: a low draught that never stops while you are in a match. */
  public setPitAir(on: boolean): void {
    if (!on) {
      this.air?.stop();
      this.air = null;
      return;
    }
    if (this.air) return;
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 190;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.075, t + 3);
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.09;
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 70;
    gust.connect(gustDepth);
    gustDepth.connect(lp.frequency);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    src.start(t);
    gust.start(t);
    this.air = {
      stop: () => {
        const end = ctx.currentTime;
        gain.gain.cancelScheduledValues(end);
        gain.gain.setTargetAtTime(0.0001, end, 0.3);
        src.stop(end + 1.5);
        gust.stop(end + 1.5);
      },
    };
  }

  public playAlarm(): void {
    for (const delay of [0, 0.42]) {
      this.tone({ from: 392, to: 376, dur: 0.34, vol: 0.2, type: "sawtooth", lowpass: 980, delay, attack: 0.025 });
      this.tone({ from: 416, to: 400, dur: 0.34, vol: 0.2, type: "sawtooth", lowpass: 980, delay, attack: 0.025 });
    }
  }

  /** Looping cable groan while the lift is overweight. Safe to call every render. */
  public setLiftStrain(on: boolean): void {
    if (!on) {
      this.strain?.stop();
      this.strain = null;
      return;
    }
    if (this.strain) return;
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 1.2);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 340;
    lp.Q.value = 5;
    const sway = ctx.createOscillator();
    sway.frequency.value = 0.23;
    const swayDepth = ctx.createGain();
    swayDepth.gain.value = 9;
    sway.connect(swayDepth);
    const oscs = [47, 70.5].map((hz) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = hz;
      swayDepth.connect(osc.frequency);
      osc.connect(lp);
      osc.start(t);
      return osc;
    });
    lp.connect(gain);
    gain.connect(out);
    sway.start(t);
    this.strain = {
      stop: () => {
        const end = ctx.currentTime;
        gain.gain.cancelScheduledValues(end);
        gain.gain.setTargetAtTime(0.0001, end, 0.15);
        for (const osc of [...oscs, sway]) osc.stop(end + 0.8);
      },
    };
  }
}

export const pitAudio = new ProceduralPitAudio();
