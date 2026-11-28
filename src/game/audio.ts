import type { ParkourEventType } from './types';

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];

export class ParkourAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private muted = false;
  private masterVolume = 0.85;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.setupWindLoop(this.ctx);
      this.initialized = true;
    } catch {
      // Ignore if audio context is unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.windGain && this.ctx && (this.muted || this.masterVolume <= 0.001)) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    }
  }

  public pauseLoops(): void {
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  public updateWind(speed: number, active: boolean): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active || this.ctx.state !== 'running') {
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const norm = Math.min(1, Math.max(0, (speed - 8) / 26));
    this.windGain.gain.setTargetAtTime(norm * 0.09 * this.masterVolume, now, 0.1);
    this.windFilter.frequency.setTargetAtTime(320 + norm * 1200, now, 0.1);
  }

  public playFootstep(wallRun = false): void {
    if (this.muted || this.masterVolume <= 0.001 || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const pitchVar = 0.92 + Math.random() * 0.16;
    filter.frequency.setValueAtTime((wallRun ? 620 : 340) * pitchVar, now);
    filter.Q.value = wallRun ? 2.4 : 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, 0.08 * this.masterVolume), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now, Math.random() * 0.4, 0.08);
  }

  public playEvent(type: ParkourEventType, combo = 1): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    switch (type) {
      case 'jump':
        this.playSweep(180, 420, 0.11, 'triangle', 0.11);
        break;
      case 'double_jump':
        this.playSweep(280, 680, 0.12, 'sine', 0.12);
        break;
      case 'wall_run_start':
        this.playSweep(240, 520, 0.1, 'sawtooth', 0.06);
        break;
      case 'wall_slide_start':
        this.playSweep(420, 880, 0.16, 'sawtooth', 0.09);
        this.playNoiseBurst(1450, 0.28, 0.12);
        break;
      case 'wall_jump':
        this.playSweep(260, 740, 0.14, 'triangle', 0.14);
        break;
      case 'slide_start':
        this.playNoiseBurst(900, 0.24, 0.11);
        break;
      case 'slide_clear':
        this.playChord([587.33, 880], 0.16, 0.1);
        break;
      case 'dash':
        this.playSweep(520, 140, 0.18, 'sawtooth', 0.13);
        this.playNoiseBurst(1600, 0.16, 0.12);
        break;
      case 'launch_pad':
        this.playSweep(190, 960, 0.34, 'triangle', 0.16);
        this.playSweep(380, 1420, 0.28, 'sine', 0.09);
        break;
      case 'ring_collect': {
        const note = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, combo - 1))];
        this.playTone(note, 0.14, 'sine', 0.13);
        this.playTone(note * 1.5, 0.18, 'triangle', 0.07, now + 0.03);
        break;
      }
      case 'vault_boost':
        this.playSweep(220, 540, 0.11, 'triangle', 0.1);
        break;
      case 'landing':
        this.playNoiseBurst(220, 0.09, 0.12);
        break;
      case 'fall_out':
        this.playSweep(320, 88, 0.45, 'sawtooth', 0.14);
        break;
      default:
        break;
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    startTime?: number
  ): void {
    if (!this.ctx) return;
    const t0 = startTime ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    const vol = Math.max(0.001, volume * this.masterVolume);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private playChord(freqs: number[], duration: number, volume: number): void {
    freqs.forEach((f) => this.playTone(f, duration, 'triangle', volume / freqs.length));
  }

  private playSweep(
    fromFreq: number,
    toFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), now + duration);
    const vol = Math.max(0.001, volume * this.masterVolume);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(centerFreq: number, duration: number, volume: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    const vol = Math.max(0.001, volume * this.masterVolume);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now, Math.random() * 0.3, duration + 0.03);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate;
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private setupWindLoop(ctx: AudioContext): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 400;
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    this.windFilter = filter;
    this.windGain = gain;
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
