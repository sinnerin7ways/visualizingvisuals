export interface ToneOptions {
  type?: OscillatorType;
  freq: number;
  endFreq?: number;
  duration: number;
  gain?: number;
  delay?: number;
  /** Optional lowpass filter cutoff frequency in Hz. */
  lowpassHz?: number;
}

/**
 * Zero-asset Web Audio synthesizer base class for any browser game.
 * Lazily initializes and resumes AudioContext on the first user gesture,
 * and exposes clean tone/arpeggio/noise primitives for subclasses.
 */
export class SynthAudio {
  protected ctx: AudioContext | null = null;
  protected muted = false;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) this.ensureContext();
    return this.muted;
  }

  /** Call inside a pointerdown/keydown gesture to unlock Web Audio. */
  unlock(): void {
    if (this.muted) return;
    this.ensureContext();
  }

  protected ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** Plays a single enveloped oscillator tone with optional frequency sweep & lowpass filter. */
  playTone(opts: ToneOptions): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const {
      type = 'sine',
      freq,
      endFreq,
      duration,
      gain: peakGain = 0.14,
      delay = 0,
      lowpassHz,
    } = opts;

    const startAt = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), startAt);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(1, endFreq),
        startAt + duration * 0.85
      );
    }

    gain.gain.setValueAtTime(peakGain, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);

    if (lowpassHz !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, startAt);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.02);
  }

  /** Plays a sequence of notes spaced evenly in time (great for chimes, pickups, fanfares). */
  playArpeggio(
    notes: readonly number[],
    opts: {
      type?: OscillatorType;
      stepSec?: number;
      duration?: number;
      gain?: number;
    } = {}
  ): void {
    const { type = 'triangle', stepSec = 0.06, duration = 0.22, gain = 0.13 } = opts;
    notes.forEach((freq, idx) => {
      this.playTone({
        type,
        freq,
        duration,
        gain,
        delay: idx * stepSec,
      });
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
