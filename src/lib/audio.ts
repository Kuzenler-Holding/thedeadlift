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
  private muted = false;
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
