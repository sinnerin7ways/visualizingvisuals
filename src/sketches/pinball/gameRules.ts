import type { PinballAudio } from './audio';
import type { PinballPhysics } from './physics';
import { BUMPERS, DROP_TARGETS, SLINGSHOTS, TABLE_BOUNDS } from './tableLayout';
import type { PhysicsEvent } from './types';

export type GamePhase = 'ready' | 'playing' | 'gameOver';

export interface ScoreCallout {
  text: string;
  color: string;
  /** Optional table coordinates; if omitted, displays centered on table. */
  x?: number;
  y?: number;
  major?: boolean;
}

export interface GameRulesCallbacks {
  onCallout: (callout: ScoreCallout) => void;
  onStatusMessage: (text: string) => void;
  onGameOver: (finalScore: number) => void;
}

const BALL_SAVE_DURATION_SEC = 8.0;
const COMBO_WINDOW_SEC = 2.4;
const MAX_COMBO = 8;
const TILT_WARNING_THRESHOLD = 1.7;
const TILT_LOCKOUT_THRESHOLD = 2.65;

export class PinballGameRules {
  phase: GamePhase = 'ready';
  score = 0;
  multiplier = 1;
  ballsLeft = 3;
  ballBonus = 0;

  comboCount = 0;
  comboTimer = 0;
  ballSaveTimer = 0;
  tilted = false;
  tiltWarningShown = false;

  private audio: PinballAudio;
  private callbacks: GameRulesCallbacks;

  constructor(audio: PinballAudio, callbacks: GameRulesCallbacks) {
    this.audio = audio;
    this.callbacks = callbacks;
  }

  startNewGame(physics: PinballPhysics): void {
    physics.balls = [];
    physics.resetDropTargets();
    physics.resetRollovers();
    physics.tiltMeter = 0;

    this.phase = 'ready';
    this.score = 0;
    this.multiplier = 1;
    this.ballsLeft = 3;
    this.ballBonus = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.ballSaveTimer = 0;
    this.tilted = false;
    this.tiltWarningShown = false;

    physics.spawnBallInLane();
    this.callbacks.onStatusMessage(
      'Hold Space / Launch to shoot. Z / ← and / / → (or tap left/right) for flippers.'
    );
  }

  tick(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) {
        this.comboCount = 0;
      }
    }
    if (this.ballSaveTimer > 0) {
      this.ballSaveTimer = Math.max(0, this.ballSaveTimer - dt);
    }
  }

  handleNudge(physics: PinballPhysics): void {
    if (this.tilted || this.phase === 'gameOver') return;
    if (physics.tiltMeter >= TILT_LOCKOUT_THRESHOLD) {
      this.tilted = true;
      this.audio.playNudge(true);
      this.callbacks.onCallout({
        text: 'TILT!',
        color: '#ff5e7e',
        major: true,
      });
      this.callbacks.onStatusMessage('TILT! Flippers locked until ball drains.');
    } else if (physics.tiltMeter >= TILT_WARNING_THRESHOLD && !this.tiltWarningShown) {
      this.tiltWarningShown = true;
      this.audio.playNudge(false);
      this.callbacks.onCallout({
        text: 'DANGER',
        color: '#ff9f43',
        major: true,
      });
      this.callbacks.onStatusMessage('DANGER — one more hard nudge will TILT!');
    } else {
      this.audio.playNudge(false);
    }
  }

  processEvents(events: PhysicsEvent[], physics: PinballPhysics): void {
    for (const ev of events) {
      if (ev.type === 'plungerLaunch') {
        this.audio.playPlungerLaunch(ev.power);
        if (this.phase === 'ready') {
          this.phase = 'playing';
        }
        if (this.ballSaveTimer <= 0 && physics.balls.length === 1) {
          this.ballSaveTimer = BALL_SAVE_DURATION_SEC;
          this.callbacks.onCallout({
            text: 'WARP SHIELD',
            color: '#4bf1ac',
            x: TABLE_BOUNDS.playfieldCenterX,
            y: 5.2,
          });
        }
        continue;
      }

      if (ev.type === 'drain') {
        this.handleDrain(physics);
        continue;
      }

      // If tilted, ignore scoring events until ball drains
      if (this.tilted) continue;

      switch (ev.type) {
        case 'bumperHit': {
          const def = BUMPERS.find((b) => b.id === ev.id);
          const combo = this.advanceCombo();
          const pts = (def?.points ?? 150) * this.multiplier + (combo > 1 ? combo * 25 : 0);
          this.score += pts;
          this.ballBonus += 50;
          this.audio.playBumper(combo);
          this.callbacks.onCallout({
            text: combo >= 3 ? `+${pts} · ${combo}×` : `+${pts}`,
            color: ev.color,
            x: ev.x,
            y: ev.y,
          });
          break;
        }
        case 'slingshotHit': {
          const def = SLINGSHOTS.find((s) => s.id === ev.id);
          const pts = (def?.points ?? 75) * this.multiplier;
          this.score += pts;
          this.ballBonus += 25;
          this.audio.playSlingshot();
          this.callbacks.onCallout({
            text: `+${pts}`,
            color: ev.color,
            x: ev.x,
            y: ev.y,
          });
          break;
        }
        case 'targetHit': {
          const def = DROP_TARGETS.find((t) => t.id === ev.id);
          const pts = (def?.points ?? 500) * this.multiplier;
          this.score += pts;
          this.ballBonus += 200;
          this.advanceCombo();
          this.audio.playTarget(ev.allDown);

          if (ev.allDown) {
            const bankBonus = 2500 * this.multiplier;
            this.score += bankBonus;
            physics.resetDropTargets();
            if (physics.balls.length < 2) {
              physics.spawnBonusBall();
              this.ballSaveTimer = Math.max(this.ballSaveTimer, 6.0);
              this.callbacks.onCallout({
                text: `METEOR MULTIBALL! +${bankBonus.toLocaleString()}`,
                color: '#4bf1ac',
                major: true,
              });
              this.callbacks.onStatusMessage('Meteor Multiball! Two balls active.');
            } else {
              this.callbacks.onCallout({
                text: `SHIELD BANK +${bankBonus.toLocaleString()}`,
                color: '#4bf1ac',
                major: true,
              });
            }
          } else {
            this.callbacks.onCallout({
              text: `+${pts}`,
              color: ev.color,
              x: ev.x,
              y: ev.y,
            });
          }
          break;
        }
        case 'rollover': {
          const pts = 250 * this.multiplier;
          this.score += pts;
          this.ballBonus += 100;
          this.advanceCombo();
          const allLit = physics.rollovers.every((r) => r.lit);
          this.audio.playRollover(allLit);

          if (allLit) {
            this.multiplier = Math.min(5, this.multiplier + 1);
            physics.resetRollovers();
            this.callbacks.onCallout({
              text: `MULTIPLIER ${this.multiplier}×`,
              color: '#38e8ff',
              major: true,
            });
            this.callbacks.onStatusMessage(`Star-Gate cleared! Multiplier is now ${this.multiplier}×.`);
          } else {
            this.callbacks.onCallout({
              text: `+${pts}`,
              color: ev.color,
              x: ev.x,
              y: ev.y,
            });
          }
          break;
        }
        case 'wormholeCapture': {
          this.audio.playWormholeCapture();
          break;
        }
        case 'wormholeEject': {
          const combo = this.advanceCombo();
          const pts = (1000 + combo * 150) * this.multiplier;
          this.score += pts;
          this.ballBonus += 400;
          this.audio.playWormholeEject();
          this.callbacks.onCallout({
            text: `WARP SHOT! +${pts.toLocaleString()}`,
            color: '#b45cff',
            x: ev.x,
            y: ev.y,
            major: true,
          });
          this.callbacks.onStatusMessage(`Warp Slingshot! +${pts.toLocaleString()} pts.`);
          break;
        }
        case 'tunnelEnter': {
          this.audio.playWormholeCapture();
          break;
        }
        case 'tunnelExit': {
          const combo = this.advanceCombo();
          const pts = (750 + combo * 100) * this.multiplier;
          this.score += pts;
          this.ballBonus += 300;
          this.audio.playWormholeEject();
          this.callbacks.onCallout({
            text: `HYPERSPACE! +${pts.toLocaleString()}`,
            color: '#38e8ff',
            x: ev.x,
            y: ev.y,
            major: true,
          });
          this.callbacks.onStatusMessage(`Hyperspace Tunnel! +${pts.toLocaleString()} pts.`);
          break;
        }
      }
    }
  }

  private advanceCombo(): number {
    this.comboCount = Math.min(MAX_COMBO, this.comboCount + 1);
    this.comboTimer = COMBO_WINDOW_SEC;
    return this.comboCount;
  }

  private handleDrain(physics: PinballPhysics): void {
    // Still have another ball in play during Multiball
    if (physics.balls.length > 0) return;

    // Active Warp Shield ball-save!
    if (this.ballSaveTimer > 0 && !this.tilted) {
      this.ballSaveTimer = 0;
      physics.spawnBallInLane();
      this.audio.playBallSave();
      this.callbacks.onCallout({
        text: 'WARP SHIELD SAVE!',
        color: '#4bf1ac',
        major: true,
      });
      this.callbacks.onStatusMessage('Warp Shield saved your ball! Launch again.');
      return;
    }

    // Tally End-of-Ball bonus (forfeited if tilted)
    if (!this.tilted && this.ballBonus > 0) {
      const totalBonus = this.ballBonus * this.multiplier;
      this.score += totalBonus;
      this.callbacks.onCallout({
        text: `BONUS +${totalBonus.toLocaleString()}`,
        color: '#38e8ff',
        major: true,
      });
    }

    this.ballBonus = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.tilted = false;
    this.tiltWarningShown = false;
    physics.tiltMeter = 0;

    if (this.ballsLeft > 1) {
      this.ballsLeft--;
      this.multiplier = 1;
      this.phase = 'ready';
      this.audio.playDrain(false);
      physics.spawnBallInLane();
      const ballNum = 4 - this.ballsLeft;
      this.callbacks.onStatusMessage(`Ball ${ballNum} of 3 ready in shooter lane.`);
    } else {
      this.ballsLeft = 0;
      this.phase = 'gameOver';
      this.audio.playDrain(true);
      this.callbacks.onStatusMessage(
        `Game Over — Final Score: ${this.score.toLocaleString()}.`
      );
      this.callbacks.onGameOver(this.score);
    }
  }
}
