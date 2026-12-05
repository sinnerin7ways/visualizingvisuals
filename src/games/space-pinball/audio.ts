import { SynthAudio } from '../../game-engine/audio';

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51] as const;

/** Space Pinball sound recipes built on top of the shared SynthAudio engine. */
export class PinballAudio extends SynthAudio {
  playFlipper(): void {
    this.playTone({
      type: 'triangle',
      freq: 195,
      endFreq: 58,
      duration: 0.055,
      gain: 0.16,
    });
  }

  playPlungerLaunch(power: number): void {
    const startFreq = 110 + power * 60;
    this.playTone({
      type: 'sawtooth',
      freq: startFreq,
      endFreq: startFreq * 2.8,
      duration: 0.19,
      gain: 0.11,
      lowpassHz: 900 + power * 1200,
    });
  }

  playBumper(comboStep: number): void {
    const freq = PENTATONIC_HZ[comboStep % PENTATONIC_HZ.length];
    this.playTone({
      type: 'sine',
      freq,
      endFreq: freq * 1.02,
      duration: 0.2,
      gain: 0.15,
    });
    this.playTone({
      type: 'triangle',
      freq: 150,
      endFreq: 48,
      duration: 0.06,
      gain: 0.14,
    });
  }

  playSlingshot(): void {
    this.playTone({
      type: 'square',
      freq: 280,
      endFreq: 95,
      duration: 0.075,
      gain: 0.09,
      lowpassHz: 1100,
    });
  }

  playTarget(allCleared: boolean): void {
    this.playArpeggio(allCleared ? [523.25, 659.25, 783.99, 1046.5] : [698.46, 932.33], {
      type: 'triangle',
      stepSec: 0.055,
      duration: 0.22,
      gain: 0.13,
    });
  }

  playRollover(cleared: boolean): void {
    this.playArpeggio(cleared ? [587.33, 783.99, 1174.66] : [880], {
      type: 'sine',
      stepSec: 0.05,
      duration: 0.16,
      gain: 0.1,
    });
  }

  playWormholeCapture(): void {
    this.playTone({
      type: 'sine',
      freq: 640,
      endFreq: 140,
      duration: 0.36,
      gain: 0.14,
    });
  }

  playWormholeEject(): void {
    this.playTone({
      type: 'sawtooth',
      freq: 180,
      endFreq: 980,
      duration: 0.26,
      gain: 0.11,
      lowpassHz: 1800,
    });
  }

  playBallSave(): void {
    this.playArpeggio([440, 659.25], {
      type: 'sine',
      stepSec: 0.08,
      duration: 0.22,
      gain: 0.13,
    });
  }

  playNudge(tilted: boolean): void {
    this.playTone({
      type: tilted ? 'sawtooth' : 'triangle',
      freq: tilted ? 140 : 95,
      endFreq: tilted ? 55 : 42,
      duration: tilted ? 0.42 : 0.12,
      gain: tilted ? 0.16 : 0.14,
    });
  }

  playDrain(isGameOver: boolean): void {
    this.playArpeggio(
      isGameOver ? [329.63, 261.63, 196.0, 130.81] : [293.66, 196.0],
      {
        type: 'triangle',
        stepSec: 0.11,
        duration: 0.24,
        gain: 0.13,
      }
    );
  }
}
