export interface PitAudioApi {
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  toggleMute(): boolean;
  playClick(): void;
  playSlabClank(): void;
  playWeightAlarm(): void;
  playRadioStatic(): void;
  playHeartbeat(): void;
  playGasSiren(): void;
  playStrike(): void;
  playContrabandBreach(): void;
  playEat(): void;
  playFootstep(): void;
  playThermalScorch(): void;
  playCryoFreeze(): void;
  playShoveThud(): void;
  playBrawlImpact(): void;
  playScrapeGrate(): void;
  playReadyLatch(): void;
  playFlatlineBeep(): void;
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window &
    typeof globalThis & { webkitAudioContext?: AudioContextCtor };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

class ProceduralPitAudio implements PitAudioApi {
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
  private lastFootstepAt = 0;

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

  public playClick(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // Crisp mechanical switch impulse
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1450, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.018);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);

    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.026);

    // Subtle high-passed tactile snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(2600, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.12, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(out);
    noise.start(t);
    noise.stop(t + 0.018);
  }

  public playSlabClank(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Concrete sub-impact thud
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(118, t);
    subOsc.frequency.exponentialRampToValueAtTime(34, t + 0.28);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.62, t + 0.005);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(t);
    subOsc.stop(t + 0.36);

    // 2. Heavy steel lock bolt ring
    const clankFreqs = [214, 319];
    for (const freq of clankFreqs) {
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + 0.22);

      bp.type = "bandpass";
      bp.frequency.setValueAtTime(640, t);
      bp.Q.setValueAtTime(3.6, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.26);
    }

    // 3. Concrete rumble burst
    const impactNoise = ctx.createBufferSource();
    impactNoise.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(620, t);
    lp.frequency.exponentialRampToValueAtTime(130, t + 0.34);
    const impactGain = ctx.createGain();
    impactGain.gain.setValueAtTime(0.36, t);
    impactGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    impactNoise.connect(lp);
    lp.connect(impactGain);
    impactGain.connect(out);
    impactNoise.start(t);
    impactNoise.stop(t + 0.38);

    // 4. Short hydraulic pneumatic hiss on lock-in
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.getNoiseBuffer(ctx);
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = "bandpass";
    hissFilter.frequency.setValueAtTime(2400, t + 0.07);
    hissFilter.Q.setValueAtTime(1.8, t + 0.07);
    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.0001, t + 0.07);
    hissGain.gain.linearRampToValueAtTime(0.09, t + 0.1);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    hiss.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(out);
    hiss.start(t + 0.07);
    hiss.stop(t + 0.3);
  }

  public playWeightAlarm(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // Two muffled industrial emergency klaxon blasts
    const pulses = [0, 0.42];
    for (const offset of pulses) {
      const start = t + offset;
      const end = start + 0.32;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(980, start);
      filter.Q.setValueAtTime(3.2, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.26, start + 0.025);
      gain.gain.setValueAtTime(0.24, end - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      filter.connect(gain);
      gain.connect(out);

      for (const freq of [392, 416]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.linearRampToValueAtTime(freq * 0.96, end);
        osc.connect(filter);
        osc.start(start);
        osc.stop(end + 0.02);
      }
    }
  }

  public playRadioStatic(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // Short filtered noise burst for vertical shaft intercom
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1900, t);
    bp.Q.setValueAtTime(2.4, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.012);
    gain.gain.setValueAtTime(0.15, t + 0.075);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.135);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    noise.start(t, Math.random() * 0.8);
    noise.stop(t + 0.145);

    // Subtle intercom squelch carrier blip
    const squelch = ctx.createOscillator();
    const sGain = ctx.createGain();
    squelch.type = "sine";
    squelch.frequency.setValueAtTime(1120, t);
    sGain.gain.setValueAtTime(0.045, t);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

    squelch.connect(sGain);
    sGain.connect(out);
    squelch.start(t);
    squelch.stop(t + 0.032);
  }

  public playHeartbeat(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    const triggerBeat = (
      offset: number,
      startFreq: number,
      endFreq: number,
      peak: number,
      dur: number
    ) => {
      const start = t + offset;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(startFreq, start);
      osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);

      lp.type = "lowpass";
      lp.frequency.setValueAtTime(135, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);

      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    // Low-frequency lub-dub thump
    triggerBeat(0, 68, 36, 0.44, 0.15);
    triggerBeat(0.22, 56, 32, 0.34, 0.18);
  }

  public playGasSiren(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Descending pressurized gas vent hiss
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(3400, t);
    bp.frequency.exponentialRampToValueAtTime(680, t + 1.45);
    bp.Q.setValueAtTime(1.5, t);

    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.0001, t);
    hissGain.gain.linearRampToValueAtTime(0.24, t + 0.18);
    hissGain.gain.setValueAtTime(0.2, t + 0.95);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.55);

    hiss.connect(bp);
    bp.connect(hissGain);
    hissGain.connect(out);
    hiss.start(t);
    hiss.stop(t + 1.6);

    // 2. Muffled descending blackout klaxon
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(720, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 1.35);
    lp.Q.setValueAtTime(2.8, t);

    const sirenGain = ctx.createGain();
    sirenGain.gain.setValueAtTime(0.0001, t);
    sirenGain.gain.linearRampToValueAtTime(0.24, t + 0.09);
    sirenGain.gain.setValueAtTime(0.21, t + 0.85);
    sirenGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);

    lp.connect(sirenGain);
    sirenGain.connect(out);

    for (const [startF, endF] of [
      [310, 158],
      [323, 165],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(endF, t + 1.35);
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + 1.42);
    }
  }

  public playStrike(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Blunt impact punch
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = "sine";
    punch.frequency.setValueAtTime(165, t);
    punch.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    punchGain.gain.setValueAtTime(0.55, t);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

    punch.connect(punchGain);
    punchGain.connect(out);
    punch.start(t);
    punch.stop(t + 0.17);

    // 2. Sharp strike crack transient
    const crack = ctx.createBufferSource();
    crack.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1150, t);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.32, t);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

    crack.connect(hp);
    hp.connect(crackGain);
    crackGain.connect(out);
    crack.start(t);
    crack.stop(t + 0.055);

    // 3. Inharmonic crowbar steel ring
    const ringFreqs = [485, 792, 1340];
    for (const freq of ringFreqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, t + 0.25);

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(freq, t);
      bp.Q.setValueAtTime(5.5, t);

      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);
    }
  }

  public playContrabandBreach(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Sharp metallic seal latch-crack
    const snap = ctx.createBufferSource();
    snap.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2600, t);
    bp.Q.setValueAtTime(2.0, t);
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.34, t);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

    snap.connect(bp);
    bp.connect(snapGain);
    snapGain.connect(out);
    snap.start(t);
    snap.stop(t + 0.05);

    const latch = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latch.type = "sawtooth";
    latch.frequency.setValueAtTime(920, t);
    latch.frequency.exponentialRampToValueAtTime(240, t + 0.048);
    latchGain.gain.setValueAtTime(0.2, t);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    latch.connect(latchGain);
    latchGain.connect(out);
    latch.start(t);
    latch.stop(t + 0.06);

    // 2. Twin-tone institutional breach alert chime
    const notes = [
      { offset: 0.07, freq: 880, dur: 0.14 },
      { offset: 0.22, freq: 1175, dur: 0.28 },
    ];
    for (const note of notes) {
      const start = t + note.offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(note.freq, start);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(note.freq * 1.1, start);
      filter.Q.setValueAtTime(1.6, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.26, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + note.dur + 0.02);
    }
  }

  public playThermalScorch(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Low furnace ignition thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = "sine";
    thump.frequency.setValueAtTime(98, t);
    thump.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.linearRampToValueAtTime(0.26, t + 0.01);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    thump.connect(thumpGain);
    thumpGain.connect(out);
    thump.start(t);
    thump.stop(t + 0.21);

    // 2. Pressurized low-mid superheated hiss
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1280, t);
    bp.frequency.exponentialRampToValueAtTime(540, t + 0.56);
    bp.Q.setValueAtTime(1.1, t);

    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.0001, t);
    hissGain.gain.linearRampToValueAtTime(0.24, t + 0.045);
    hissGain.gain.setValueAtTime(0.2, t + 0.24);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);

    hiss.connect(bp);
    bp.connect(hissGain);
    hissGain.connect(out);
    hiss.start(t, Math.random() * 0.6);
    hiss.stop(t + 0.64);

    // 3. Hot steel expansion ticks
    const ticks = [
      { offset: 0.08, freq: 2420, peak: 0.11 },
      { offset: 0.23, freq: 1940, peak: 0.095 },
      { offset: 0.41, freq: 2680, peak: 0.08 },
    ];
    for (const tick of ticks) {
      const start = t + tick.offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "square";
      osc.frequency.setValueAtTime(tick.freq, start);
      osc.frequency.exponentialRampToValueAtTime(tick.freq * 0.72, start + 0.028);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(tick.freq, start);
      filter.Q.setValueAtTime(4.8, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(tick.peak, start + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.038);
    }
  }

  public playCryoFreeze(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Dry high-passed sub-zero air bed
    const bed = ctx.createBufferSource();
    bed.buffer = this.getNoiseBuffer(ctx);
    const hpBed = ctx.createBiquadFilter();
    hpBed.type = "highpass";
    hpBed.frequency.setValueAtTime(4200, t);
    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, t);
    bedGain.gain.linearRampToValueAtTime(0.11, t + 0.035);
    bedGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);

    bed.connect(hpBed);
    hpBed.connect(bedGain);
    bedGain.connect(out);
    bed.start(t, Math.random() * 0.5);
    bed.stop(t + 0.5);

    // 2. Brittle high-passed frost crackle micro-bursts
    const crackles = [0.0, 0.055, 0.115, 0.19, 0.275, 0.36];
    for (let i = 0; i < crackles.length; i += 1) {
      const start = t + crackles[i];
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(3600 + (i % 3) * 650, start);

      const gain = ctx.createGain();
      const peak = 0.19 - i * 0.018;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(Math.max(0.06, peak), start + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.026);

      noise.connect(hp);
      hp.connect(gain);
      gain.connect(out);
      noise.start(start, (i * 0.17) % 1.0);
      noise.stop(start + 0.032);
    }

    // 3. Sharp hollow frost ping (steel-cold inharmonic pair)
    const partials = [
      { freq: 1760, peak: 0.14, dur: 0.38 },
      { freq: 2510, peak: 0.085, dur: 0.29 },
    ];
    for (const part of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(part.freq, t + 0.015);
      osc.frequency.exponentialRampToValueAtTime(part.freq * 0.992, t + part.dur);

      gain.gain.setValueAtTime(0.0001, t + 0.015);
      gain.gain.linearRampToValueAtTime(part.peak, t + 0.019);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + part.dur);

      osc.connect(gain);
      gain.connect(out);
      osc.start(t + 0.015);
      osc.stop(t + part.dur + 0.02);
    }
  }

  public playShoveThud(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Dull chest-impact thump
    const thud = ctx.createOscillator();
    const thudLp = ctx.createBiquadFilter();
    const thudGain = ctx.createGain();
    thud.type = "sine";
    thud.frequency.setValueAtTime(138, t);
    thud.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    thudLp.type = "lowpass";
    thudLp.frequency.setValueAtTime(240, t);
    thudGain.gain.setValueAtTime(0.0001, t);
    thudGain.gain.linearRampToValueAtTime(0.56, t + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

    thud.connect(thudLp);
    thudLp.connect(thudGain);
    thudGain.connect(out);
    thud.start(t);
    thud.stop(t + 0.2);

    // 2. Muffled fabric/shoulder smack
    const smack = ctx.createBufferSource();
    smack.buffer = this.getNoiseBuffer(ctx);
    const smackBp = ctx.createBiquadFilter();
    smackBp.type = "bandpass";
    smackBp.frequency.setValueAtTime(560, t);
    smackBp.Q.setValueAtTime(1.2, t);
    const smackGain = ctx.createGain();
    smackGain.gain.setValueAtTime(0.24, t);
    smackGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

    smack.connect(smackBp);
    smackBp.connect(smackGain);
    smackGain.connect(out);
    smack.start(t, Math.random() * 0.6);
    smack.stop(t + 0.065);

    // 3. Rough boot/body concrete scrape
    const scrape = ctx.createBufferSource();
    scrape.buffer = this.getNoiseBuffer(ctx);
    const scrapeBp = ctx.createBiquadFilter();
    scrapeBp.type = "bandpass";
    scrapeBp.frequency.setValueAtTime(980, t + 0.055);
    scrapeBp.frequency.exponentialRampToValueAtTime(480, t + 0.34);
    scrapeBp.Q.setValueAtTime(2.2, t + 0.055);

    const scrapeGain = ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.0001, t + 0.055);
    scrapeGain.gain.linearRampToValueAtTime(0.18, t + 0.09);
    scrapeGain.gain.linearRampToValueAtTime(0.09, t + 0.16);
    scrapeGain.gain.linearRampToValueAtTime(0.14, t + 0.22);
    scrapeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    scrape.connect(scrapeBp);
    scrapeBp.connect(scrapeGain);
    scrapeGain.connect(out);
    scrape.start(t + 0.055, Math.random() * 0.5);
    scrape.stop(t + 0.38);
  }

  public playBrawlImpact(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Primary close-quarters punch impact + crunch burst
    const punch = ctx.createOscillator();
    const punchLp = ctx.createBiquadFilter();
    const punchGain = ctx.createGain();
    punch.type = "triangle";
    punch.frequency.setValueAtTime(158, t);
    punch.frequency.exponentialRampToValueAtTime(36, t + 0.12);
    punchLp.type = "lowpass";
    punchLp.frequency.setValueAtTime(340, t);
    punchGain.gain.setValueAtTime(0.56, t);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    punch.connect(punchLp);
    punchLp.connect(punchGain);
    punchGain.connect(out);
    punch.start(t);
    punch.stop(t + 0.16);

    const crunch = ctx.createBufferSource();
    crunch.buffer = this.getNoiseBuffer(ctx);
    const crunchBp = ctx.createBiquadFilter();
    crunchBp.type = "bandpass";
    crunchBp.frequency.setValueAtTime(1250, t);
    crunchBp.Q.setValueAtTime(1.5, t);
    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0.36, t);
    crunchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

    crunch.connect(crunchBp);
    crunchBp.connect(crunchGain);
    crunchGain.connect(out);
    crunch.start(t, Math.random() * 0.5);
    crunch.stop(t + 0.085);

    // 2. Follow-up grapple hit + abrasive floor scuffle
    const hit2 = ctx.createOscillator();
    const hit2Gain = ctx.createGain();
    hit2.type = "sine";
    hit2.frequency.setValueAtTime(122, t + 0.13);
    hit2.frequency.exponentialRampToValueAtTime(44, t + 0.24);
    hit2Gain.gain.setValueAtTime(0.0001, t + 0.13);
    hit2Gain.gain.linearRampToValueAtTime(0.38, t + 0.135);
    hit2Gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    hit2.connect(hit2Gain);
    hit2Gain.connect(out);
    hit2.start(t + 0.13);
    hit2.stop(t + 0.28);

    const scuffle = ctx.createBufferSource();
    scuffle.buffer = this.getNoiseBuffer(ctx);
    const scuffleBp = ctx.createBiquadFilter();
    scuffleBp.type = "bandpass";
    scuffleBp.frequency.setValueAtTime(1650, t + 0.11);
    scuffleBp.frequency.exponentialRampToValueAtTime(760, t + 0.3);
    scuffleBp.Q.setValueAtTime(1.8, t + 0.11);
    const scuffleGain = ctx.createGain();
    scuffleGain.gain.setValueAtTime(0.0001, t + 0.11);
    scuffleGain.gain.linearRampToValueAtTime(0.22, t + 0.14);
    scuffleGain.gain.linearRampToValueAtTime(0.08, t + 0.2);
    scuffleGain.gain.linearRampToValueAtTime(0.16, t + 0.23);
    scuffleGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.31);

    scuffle.connect(scuffleBp);
    scuffleBp.connect(scuffleGain);
    scuffleGain.connect(out);
    scuffle.start(t + 0.11, Math.random() * 0.5);
    scuffle.stop(t + 0.33);
  }

  public playScrapeGrate(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Sharp contact tap on stainless tray
    const tap = ctx.createBufferSource();
    tap.buffer = this.getNoiseBuffer(ctx);
    const tapBp = ctx.createBiquadFilter();
    tapBp.type = "bandpass";
    tapBp.frequency.setValueAtTime(3100, t);
    tapBp.Q.setValueAtTime(4.0, t);
    const tapGain = ctx.createGain();
    tapGain.gain.setValueAtTime(0.22, t);
    tapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);

    tap.connect(tapBp);
    tapBp.connect(tapGain);
    tapGain.connect(out);
    tap.start(t, 0.1);
    tap.stop(t + 0.026);

    // 2. Dual resonant bandpass metal-on-steel tray scrape with chatter envelope
    const offset = Math.random() * 0.5;
    const bands = [
      { f0: 1650, f1: 2420, f2: 1480, q: 6.8, peak: 0.22 },
      { f0: 2920, f1: 3680, f2: 2580, q: 8.2, peak: 0.15 },
    ];
    for (const band of bands) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.setValueAtTime(band.q, t);
      bp.frequency.setValueAtTime(band.f0, t);
      bp.frequency.linearRampToValueAtTime(band.f1, t + 0.15);
      bp.frequency.exponentialRampToValueAtTime(band.f2, t + 0.34);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t + 0.01);
      gain.gain.linearRampToValueAtTime(band.peak, t + 0.04);
      gain.gain.linearRampToValueAtTime(band.peak * 0.55, t + 0.11);
      gain.gain.linearRampToValueAtTime(band.peak * 0.92, t + 0.18);
      gain.gain.linearRampToValueAtTime(band.peak * 0.45, t + 0.25);
      gain.gain.linearRampToValueAtTime(band.peak * 0.72, t + 0.29);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      noise.start(t + 0.01, offset);
      noise.stop(t + 0.37);
    }
  }

  public playReadyLatch(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Crisp detent release ("click")
    const detent = ctx.createOscillator();
    const detentGain = ctx.createGain();
    detent.type = "triangle";
    detent.frequency.setValueAtTime(1680, t);
    detent.frequency.exponentialRampToValueAtTime(520, t + 0.022);
    detentGain.gain.setValueAtTime(0.0001, t);
    detentGain.gain.linearRampToValueAtTime(0.24, t + 0.002);
    detentGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);
    detent.connect(detentGain);
    detentGain.connect(out);
    detent.start(t);
    detent.stop(t + 0.03);

    const snap1 = ctx.createBufferSource();
    snap1.buffer = this.getNoiseBuffer(ctx);
    const hp1 = ctx.createBiquadFilter();
    hp1.type = "highpass";
    hp1.frequency.setValueAtTime(2900, t);
    const s1Gain = ctx.createGain();
    s1Gain.gain.setValueAtTime(0.16, t);
    s1Gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    snap1.connect(hp1);
    hp1.connect(s1Gain);
    s1Gain.connect(out);
    snap1.start(t, 0.2);
    snap1.stop(t + 0.024);

    // 2. Heavy steel lockbolt seating home ("clack")
    const boltAt = t + 0.085;
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = "sine";
    body.frequency.setValueAtTime(220, boltAt);
    body.frequency.exponentialRampToValueAtTime(76, boltAt + 0.068);
    bodyGain.gain.setValueAtTime(0.0001, boltAt);
    bodyGain.gain.linearRampToValueAtTime(0.36, boltAt + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, boltAt + 0.078);
    body.connect(bodyGain);
    bodyGain.connect(out);
    body.start(boltAt);
    body.stop(boltAt + 0.085);

    for (const freq of [420, 675]) {
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, boltAt);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.9, boltAt + 0.07);
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(800, boltAt);
      bp.Q.setValueAtTime(4.2, boltAt);
      gain.gain.setValueAtTime(0.0001, boltAt);
      gain.gain.linearRampToValueAtTime(0.18, boltAt + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, boltAt + 0.078);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      osc.start(boltAt);
      osc.stop(boltAt + 0.084);
    }

    const snap2 = ctx.createBufferSource();
    snap2.buffer = this.getNoiseBuffer(ctx);
    const hp2 = ctx.createBiquadFilter();
    hp2.type = "highpass";
    hp2.frequency.setValueAtTime(2200, boltAt);
    const s2Gain = ctx.createGain();
    s2Gain.gain.setValueAtTime(0.22, boltAt);
    s2Gain.gain.exponentialRampToValueAtTime(0.0001, boltAt + 0.025);
    snap2.connect(hp2);
    hp2.connect(s2Gain);
    s2Gain.connect(out);
    snap2.start(boltAt, 0.45);
    snap2.stop(boltAt + 0.03);
  }

  public playFlatlineBeep(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // 1. Subtle relay tick signaling vitals drop-out
    const relay = ctx.createOscillator();
    const relayGain = ctx.createGain();
    relay.type = "triangle";
    relay.frequency.setValueAtTime(1180, t);
    relay.frequency.exponentialRampToValueAtTime(420, t + 0.012);
    relayGain.gain.setValueAtTime(0.09, t);
    relayGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
    relay.connect(relayGain);
    relayGain.connect(out);
    relay.start(t);
    relay.stop(t + 0.018);

    // 2. Stark institutional flatline monitor tone (short, chilling, non-annoying)
    const start = t + 0.015;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2200, start);
    lp.connect(out);

    const fundamental = ctx.createOscillator();
    const fGain = ctx.createGain();
    fundamental.type = "sine";
    fundamental.frequency.setValueAtTime(985, start);
    fGain.gain.setValueAtTime(0.0001, start);
    fGain.gain.linearRampToValueAtTime(0.15, start + 0.012);
    fGain.gain.setValueAtTime(0.145, start + 0.68);
    fGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.92);
    fundamental.connect(fGain);
    fGain.connect(lp);
    fundamental.start(start);
    fundamental.stop(start + 0.94);

    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(1970, start);
    oGain.gain.setValueAtTime(0.0001, start);
    oGain.gain.linearRampToValueAtTime(0.025, start + 0.012);
    oGain.gain.setValueAtTime(0.022, start + 0.68);
    oGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
    overtone.connect(oGain);
    oGain.connect(lp);
    overtone.start(start);
    overtone.stop(start + 0.92);
  }

  public playEat(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // Tactile ceramic plate clink
    const clink = ctx.createOscillator();
    const cGain = ctx.createGain();
    clink.type = "triangle";
    clink.frequency.setValueAtTime(1920, t);
    clink.frequency.exponentialRampToValueAtTime(1340, t + 0.05);
    cGain.gain.setValueAtTime(0.0001, t);
    cGain.gain.linearRampToValueAtTime(0.11, t + 0.003);
    cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    clink.connect(cGain);
    cGain.connect(out);
    clink.start(t);
    clink.stop(t + 0.07);

    // Two muffled bite/crunch impulses
    for (const offset of [0.04, 0.14]) {
      const start = t + offset;
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(760 + Math.random() * 240, start);
      bp.Q.setValueAtTime(1.6, start);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, start);
      nGain.gain.linearRampToValueAtTime(0.13, start + 0.01);
      nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.075);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      noise.start(start, Math.random() * 0.5);
      noise.stop(start + 0.085);
    }
  }

  public playFootstep(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastFootstepAt < 260) return;
    this.lastFootstepAt = nowMs;

    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    // Subtle low concrete boot tap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(340 + Math.random() * 80, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.065, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    noise.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    noise.start(t, Math.random() * 0.6);
    noise.stop(t + 0.075);
  }
}

export const pitAudio: PitAudioApi = new ProceduralPitAudio();
