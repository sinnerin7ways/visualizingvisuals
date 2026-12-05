import { SynthAudio } from '../../game-engine/audio';

export class AcrossAudio extends SynthAudio {
  playKeyTap(): void {
    this.playTone({
      type: 'triangle',
      freq: 460,
      endFreq: 290,
      duration: 0.032,
      gain: 0.045,
      lowpassHz: 1800,
    });
  }

  playDelete(): void {
    this.playTone({
      type: 'sine',
      freq: 270,
      endFreq: 165,
      duration: 0.04,
      gain: 0.04,
    });
  }

  playCheckOk(): void {
    this.playTone({
      type: 'triangle',
      freq: 587.33,
      duration: 0.12,
      gain: 0.075,
    });
  }

  playCheckWrong(): void {
    this.playTone({
      type: 'sawtooth',
      freq: 180,
      endFreq: 125,
      duration: 0.14,
      gain: 0.065,
      lowpassHz: 600,
    });
  }

  playSolve(): void {
    this.playArpeggio([523.25, 659.25, 783.99, 1046.5], {
      type: 'triangle',
      stepSec: 0.075,
      duration: 0.3,
      gain: 0.11,
    });
  }
}
