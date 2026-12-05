import { SynthAudio } from '../../game-engine/audio';
import type { TileState } from './types';

export class LettersAudio extends SynthAudio {
  playKeyTap(): void {
    this.playTone({
      type: 'triangle',
      freq: 420,
      endFreq: 260,
      duration: 0.035,
      gain: 0.05,
      lowpassHz: 1800,
    });
  }

  playDelete(): void {
    this.playTone({
      type: 'sine',
      freq: 280,
      endFreq: 170,
      duration: 0.045,
      gain: 0.045,
    });
  }

  playInvalid(): void {
    this.playTone({
      type: 'sawtooth',
      freq: 175,
      endFreq: 120,
      duration: 0.14,
      gain: 0.07,
      lowpassHz: 600,
    });
  }

  playReveal(state: TileState, index: number): void {
    const baseFreq =
      state === 'correct' ? 523.25 : state === 'present' ? 392.0 : 220.0;
    this.playTone({
      type: state === 'absent' ? 'sine' : 'triangle',
      freq: baseFreq + index * 18,
      duration: state === 'absent' ? 0.08 : 0.14,
      gain: state === 'absent' ? 0.04 : 0.085,
    });
  }

  playWin(): void {
    this.playArpeggio([523.25, 659.25, 783.99, 1046.5], {
      type: 'triangle',
      stepSec: 0.075,
      duration: 0.28,
      gain: 0.11,
    });
  }

  playLose(): void {
    this.playArpeggio([311.13, 277.18, 233.08], {
      type: 'sine',
      stepSec: 0.11,
      duration: 0.24,
      gain: 0.08,
    });
  }
}
