import { SynthAudio } from '../../game-engine/audio';
import type { ClusterLevel } from './types';

const TIER_CHORDS: Record<ClusterLevel, readonly number[]> = {
  0: [440, 554.37, 659.25],
  1: [493.88, 622.25, 739.99],
  2: [523.25, 659.25, 783.99],
  3: [587.33, 739.99, 880.0, 1174.66],
};

export class ClustersAudio extends SynthAudio {
  playSelect(count: number): void {
    this.playTone({
      type: 'triangle',
      freq: 360 + count * 42,
      endFreq: 420 + count * 42,
      duration: 0.045,
      gain: 0.055,
      lowpassHz: 2000,
    });
  }

  playDeselect(): void {
    this.playTone({
      type: 'sine',
      freq: 310,
      endFreq: 220,
      duration: 0.04,
      gain: 0.045,
    });
  }

  playShuffle(): void {
    this.playArpeggio([280, 340, 400], {
      type: 'sine',
      stepSec: 0.028,
      duration: 0.06,
      gain: 0.04,
    });
  }

  playMatch(level: ClusterLevel): void {
    this.playArpeggio(TIER_CHORDS[level], {
      type: 'triangle',
      stepSec: 0.065,
      duration: 0.24,
      gain: 0.095,
    });
  }

  playOneAway(): void {
    this.playArpeggio([349.23, 392.0], {
      type: 'triangle',
      stepSec: 0.08,
      duration: 0.16,
      gain: 0.075,
    });
  }

  playWrong(): void {
    this.playTone({
      type: 'sawtooth',
      freq: 175,
      endFreq: 118,
      duration: 0.16,
      gain: 0.07,
      lowpassHz: 580,
    });
  }

  playWin(): void {
    this.playArpeggio([523.25, 659.25, 783.99, 1046.5], {
      type: 'triangle',
      stepSec: 0.075,
      duration: 0.32,
      gain: 0.11,
    });
  }
}
