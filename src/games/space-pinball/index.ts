import { createInputManager } from '../../game-engine/input';
import {
  createArcadeLeaderboardUI,
  createLeaderboardClient,
} from '../../game-engine/leaderboard';
import { createGameLoop } from '../../game-engine/loop';
import { createStageOverlay } from '../../game-engine/overlay';
import { createGameViewport } from '../../game-engine/viewport';
import { PinballAudio } from './audio';
import { PinballGameRules, type ScoreCallout } from './gameRules';
import { PinballPhysics } from './physics';
import { PinballRenderer3D, type CameraMode } from './renderer';
import type { InputState, PhysicsEvent } from './types';

const FIXED_DT = 1 / 60;
const CAMERA_MODES: readonly CameraMode[] = ['angled', 'follow', 'top'];
const CAMERA_LABELS: Record<CameraMode, string> = {
  angled: 'Cam: Angled',
  follow: 'Cam: Follow',
  top: 'Cam: Top',
};

const WORKER_HOST = 'vv-pinball-leaderboard.pinball-visualization.workers.dev';
const DEFAULT_LIVE_API_URL = `https://${WORKER_HOST}`;

export function mountSpacePinball(containerId: string): (() => void) | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const physics = new PinballPhysics();
  const renderer = new PinballRenderer3D(container);
  const audio = new PinballAudio();

  const overlay = createStageOverlay(container, {
    showFullscreenButton: true,
    fullscreenHudSlots: 3,
    touchHints: {
      top: 'TAP TOP EDGE TO NUDGE',
      bottomLeft: 'TAP LEFT',
      bottomRight: 'TAP RIGHT',
    },
  });

  // Pinball-specific on-canvas Launch prompt + plunger spring charge bar
  const launchPrompt = document.createElement('div');
  launchPrompt.className = 'pinball-launch-prompt';
  launchPrompt.setAttribute('aria-hidden', 'true');

  const launchLabel = document.createElement('span');
  launchLabel.className = 'pinball-launch-prompt__label';
  launchLabel.textContent = 'HOLD ANYWHERE TO LAUNCH';

  const launchTrack = document.createElement('div');
  launchTrack.className = 'pinball-launch-prompt__track';

  const plungerMeterFill = document.createElement('div');
  plungerMeterFill.id = 'plungerMeterFill';
  plungerMeterFill.className = 'pinball-launch-prompt__fill';

  launchTrack.appendChild(plungerMeterFill);
  launchPrompt.append(launchLabel, launchTrack);
  overlay.root.appendChild(launchPrompt);

  const scoreEl = document.getElementById('pinballScore');
  const multEl = document.getElementById('pinballMult');
  const ballEl = document.getElementById('pinballBalls');
  const messageEl = document.getElementById('message');
  const resetBtn = document.getElementById('resetBtn') as HTMLButtonElement | null;
  const cameraBtn = document.getElementById('cameraBtn') as HTMLButtonElement | null;
  const soundBtn = document.getElementById('soundBtn') as HTMLButtonElement | null;

  const viewport = createGameViewport(container, {
    fullscreenButtons: [overlay.fullscreenBtn],
    onResize: (w, h) => renderer.resize(w, h),
    onFullscreenChange: (active) => {
      overlay.setFullscreenButtonActive(active);
      renderer.setFullscreen(active);
    },
  });

  const leaderboardClient = createLeaderboardClient({
    gameId: 'space-pinball',
    storageKey: 'vv_space_pinball_scores_v2',
    apiUrls: [import.meta.env.PUBLIC_PINBALL_LEADERBOARD_URL ?? '', DEFAULT_LIVE_API_URL],
  });

  const input: InputState = {
    leftFlipper: false,
    rightFlipper: false,
    plungerHeld: false,
  };
  const keyState = { left: false, right: false, plunger: false };
  const touchPointers = new Map<number, 'left' | 'right' | 'launch'>();

  const clearHeldInputs = (): void => {
    keyState.left = false;
    keyState.right = false;
    keyState.plunger = false;
    touchPointers.clear();
    syncInput();
  };

  const leaderboardUI = createArcadeLeaderboardUI(leaderboardClient, {
    emptyText: 'No scores yet — launch to claim #1.',
    onModalOpen: () => {
      if (viewport.isFullscreen()) void viewport.exitFullscreen();
      clearHeldInputs();
    },
    onPlayAgain: () => startNewGame(),
  });

  const rules = new PinballGameRules(audio, {
    onCallout: (callout: ScoreCallout) => {
      const projected =
        callout.x !== undefined && callout.y !== undefined && !callout.major
          ? renderer.projectToScreen(callout.x, callout.y)
          : undefined;
      overlay.spawnCallout({
        text: callout.text,
        color: callout.color,
        px: projected?.px,
        py: projected?.py,
        major: callout.major,
      });
    },
    onStatusMessage: (text) => {
      if (messageEl) messageEl.textContent = text;
    },
    onGameOver: (finalScore) => {
      leaderboardUI.openGameOver(finalScore);
    },
  });

  const isLaunchMode = (): boolean =>
    rules.phase !== 'gameOver' &&
    physics.balls.length === 1 &&
    physics.hasBallReadyToLaunch();

  const syncInput = (): void => {
    if (rules.tilted || leaderboardUI.isModalOpen()) {
      input.leftFlipper = false;
      input.rightFlipper = false;
      input.plungerHeld = false;
      return;
    }

    let touchLeft = false;
    let touchRight = false;
    let touchLaunch = false;
    for (const role of touchPointers.values()) {
      if (role === 'left') touchLeft = true;
      else if (role === 'right') touchRight = true;
      else touchLaunch = true;
    }

    if (isLaunchMode()) {
      input.leftFlipper = false;
      input.rightFlipper = false;
      input.plungerHeld = keyState.plunger || touchLaunch;
      return;
    }

    const nextLeft = keyState.left || touchLeft;
    const nextRight = keyState.right || touchRight;
    if (nextLeft && !input.leftFlipper) audio.playFlipper();
    if (nextRight && !input.rightFlipper) audio.playFlipper();

    input.leftFlipper = nextLeft;
    input.rightFlipper = nextRight;
    input.plungerHeld = keyState.plunger || touchLaunch;
  };

  const syncHud = (): void => {
    const scoreStr = rules.score.toLocaleString();
    const multStr = `${rules.multiplier}×`;
    const ballsDots =
      rules.ballsLeft > 0 ? Array(rules.ballsLeft).fill('●').join(' ') : '—';

    if (scoreEl) scoreEl.textContent = scoreStr;
    if (multEl) multEl.textContent = multStr;
    if (ballEl) ballEl.textContent = String(rules.ballsLeft);
    overlay.setFullscreenHud(scoreStr, multStr, ballsDots);

    renderer.setMultiplierDisplay(rules.multiplier);
    renderer.setWarpShieldTimer(rules.ballSaveTimer);
    renderer.setTilted(rules.tilted);
  };

  let cameraIdx = 0;
  const cycleCamera = (): void => {
    cameraIdx = (cameraIdx + 1) % CAMERA_MODES.length;
    const mode = CAMERA_MODES[cameraIdx];
    renderer.setCameraMode(mode);
    if (cameraBtn) cameraBtn.textContent = CAMERA_LABELS[mode];
  };

  const toggleSound = (): void => {
    const muted = audio.toggleMute();
    if (soundBtn) {
      soundBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
      soundBtn.setAttribute('aria-pressed', String(!muted));
    }
  };

  const startNewGame = (): void => {
    audio.unlock();
    leaderboardUI.closeModal();
    clearHeldInputs();
    rules.startNewGame(physics);
    syncInput();
    syncHud();
  };

  const triggerNudge = (): void => {
    if (rules.tilted || rules.phase === 'gameOver' || leaderboardUI.isModalOpen()) return;
    audio.unlock();
    const nudgeEvents: PhysicsEvent[] = [];
    if (physics.nudge((Math.random() - 0.5) * 2.4, -2.2, nudgeEvents)) {
      renderer.handleEvents(nudgeEvents);
      rules.handleNudge(physics);
      renderer.setTilted(rules.tilted);
      overlay.flashEdge();
      if (rules.tilted) syncInput();
    }
  };

  const inputMgr = createInputManager({
    isBlocked: () => leaderboardUI.isModalOpen(),
    onBlockedKeyDown: (e) => leaderboardUI.handleKeyDown(e),
    onClear: clearHeldInputs,
    onKeyDown: (e) => {
      audio.unlock();
      if (e.code === 'ArrowLeft' || e.code === 'KeyZ' || e.code === 'KeyA') {
        e.preventDefault();
        overlay.dismissHints();
        if (!keyState.left && !rules.tilted) physics.shiftRollovers(-1);
        keyState.left = true;
        syncInput();
      } else if (e.code === 'ArrowRight' || e.code === 'Slash' || e.code === 'KeyD') {
        e.preventDefault();
        overlay.dismissHints();
        if (!keyState.right && !rules.tilted) physics.shiftRollovers(1);
        keyState.right = true;
        syncInput();
      } else if (e.code === 'Space' || e.code === 'ArrowDown') {
        e.preventDefault();
        overlay.dismissHints();
        keyState.plunger = true;
        syncInput();
      } else if (e.code === 'ArrowUp' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
        triggerNudge();
      } else if (e.code === 'KeyC') {
        cycleCamera();
      } else if (e.code === 'KeyM') {
        toggleSound();
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        void viewport.toggleFullscreen();
      } else if (e.code === 'Escape' && viewport.isFullscreen()) {
        void viewport.exitFullscreen();
      }
    },
    onKeyUp: (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyZ' || e.code === 'KeyA') {
        keyState.left = false;
        syncInput();
      } else if (e.code === 'ArrowRight' || e.code === 'Slash' || e.code === 'KeyD') {
        keyState.right = false;
        syncInput();
      } else if (e.code === 'Space' || e.code === 'ArrowDown') {
        keyState.plunger = false;
        syncInput();
      }
    },
  });

  // Multi-touch controls directly on the 3D canvas
  const canvasEl = renderer.renderer.domElement;
  canvasEl.style.touchAction = 'none';
  canvasEl.style.userSelect = 'none';
  canvasEl.setAttribute('role', 'application');
  canvasEl.setAttribute('aria-label', 'Space Pinball 3D game table');

  const preventDefaultEvent = (e: Event): void => e.preventDefault();
  canvasEl.addEventListener('contextmenu', preventDefaultEvent);
  canvasEl.addEventListener('selectstart', preventDefaultEvent);
  canvasEl.addEventListener('touchstart', preventDefaultEvent, { passive: false });

  const onPointerDown = (e: PointerEvent): void => {
    if (leaderboardUI.isModalOpen()) return;
    e.preventDefault();
    audio.unlock();
    canvasEl.setPointerCapture(e.pointerId);

    if (isLaunchMode()) {
      touchPointers.set(e.pointerId, 'launch');
      syncInput();
      return;
    }

    overlay.dismissHints();
    const { x: relX, y: relY } = inputMgr.getNormalizedPoint(e, canvasEl);
    if (relY < 0.22) {
      triggerNudge();
      return;
    }

    const side: 'left' | 'right' = relX < 0.5 ? 'left' : 'right';
    touchPointers.set(e.pointerId, side);
    if (!rules.tilted) physics.shiftRollovers(side === 'left' ? -1 : 1);
    syncInput();
  };

  const onPointerEnd = (e: PointerEvent): void => {
    if (touchPointers.delete(e.pointerId)) syncInput();
  };

  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointerup', onPointerEnd);
  canvasEl.addEventListener('pointercancel', onPointerEnd);

  cameraBtn?.addEventListener('click', cycleCamera);
  soundBtn?.addEventListener('click', toggleSound);
  resetBtn?.addEventListener('click', startNewGame);

  const gameLoop = createGameLoop({
    fixedStep: FIXED_DT,
    onPause: clearHeldInputs,
    onUpdate: (dt) => {
      rules.tick(dt);
      const events = physics.step(dt, input);
      if (events.length > 0) {
        renderer.handleEvents(events);
        rules.processEvents(events, physics);
        syncHud();
      } else {
        renderer.setWarpShieldTimer(rules.ballSaveTimer);
      }
    },
    onRender: (rawDt) => {
      const readyToLaunch = isLaunchMode() && !leaderboardUI.isModalOpen();
      launchPrompt.classList.toggle('pinball-launch-prompt--visible', readyToLaunch);
      plungerMeterFill.style.transform = `scaleX(${physics.plungerCompression.toFixed(3)})`;
      renderer.syncAndRender(physics, rawDt);
    },
  });

  void leaderboardUI.refresh();
  startNewGame();
  gameLoop.start();

  return () => {
    gameLoop.destroy();
    viewport.destroy();
    inputMgr.destroy();
    leaderboardUI.destroy();
    overlay.destroy();
    canvasEl.removeEventListener('contextmenu', preventDefaultEvent);
    canvasEl.removeEventListener('selectstart', preventDefaultEvent);
    canvasEl.removeEventListener('touchstart', preventDefaultEvent);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    canvasEl.removeEventListener('pointerup', onPointerEnd);
    canvasEl.removeEventListener('pointercancel', onPointerEnd);
    cameraBtn?.removeEventListener('click', cycleCamera);
    soundBtn?.removeEventListener('click', toggleSound);
    resetBtn?.removeEventListener('click', startNewGame);
    audio.dispose();
    renderer.dispose();
  };
}
