import { PinballAudio } from './audio';
import { PinballGameRules, type ScoreCallout } from './gameRules';
import {
  fetchLeaderboard,
  getSavedLastTag,
  qualifiesForLeaderboard,
  submitLeaderboardScore,
  validateTag,
  type LeaderboardEntry,
} from './leaderboard';
import { PinballPhysics } from './physics';
import { PinballRenderer3D, type CameraMode } from './renderer3d';
import type { InputState, PhysicsEvent } from './types';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const CAMERA_MODES: readonly CameraMode[] = ['angled', 'follow', 'top'];
const CAMERA_LABELS: Record<CameraMode, string> = {
  angled: 'Cam: Angled',
  follow: 'Cam: Follow',
  top: 'Cam: Top',
};

const CHAR_WHEEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SLOT4_WHEEL = ' ' + CHAR_WHEEL;

export function mountSpacePinball(containerId: string): (() => void) | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const physics = new PinballPhysics();
  const renderer = new PinballRenderer3D(container);
  const audio = new PinballAudio();

  // Floating callout & touch-hint overlay inside the canvas stage
  const overlay = document.createElement('div');
  overlay.className = 'pinball-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  container.appendChild(overlay);

  const touchHints = document.createElement('div');
  touchHints.className = 'pinball-touch-hints';
  touchHints.innerHTML = '<span>TAP LEFT</span><span>TAP RIGHT</span>';
  overlay.appendChild(touchHints);

  let hintsDismissed = false;
  const dismissHints = (): void => {
    if (hintsDismissed) return;
    hintsDismissed = true;
    touchHints.classList.add('pinball-touch-hints--hidden');
  };

  const spawnCallout = (callout: ScoreCallout): void => {
    const el = document.createElement('div');
    el.className = callout.major
      ? 'pinball-callout pinball-callout--major'
      : 'pinball-callout';
    el.textContent = callout.text;
    el.style.color = callout.color;

    if (callout.x !== undefined && callout.y !== undefined && !callout.major) {
      const { px, py } = renderer.projectToScreen(callout.x, callout.y);
      el.style.left = `${Math.max(48, Math.min(container.clientWidth - 48, px))}px`;
      el.style.top = `${Math.max(36, Math.min(container.clientHeight - 36, py))}px`;
    } else {
      el.style.left = '50%';
      el.style.top = callout.major ? '34%' : '45%';
    }

    overlay.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, callout.major ? 1250 : 820);
  };

  // DOM references
  const scoreEl = document.getElementById('pinballScore');
  const multEl = document.getElementById('pinballMult');
  const ballEl = document.getElementById('pinballBalls');
  const messageEl = document.getElementById('message');
  const launchBtn = document.getElementById('launchBtn') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('resetBtn') as HTMLButtonElement | null;
  const nudgeBtn = document.getElementById('nudgeBtn') as HTMLButtonElement | null;
  const cameraBtn = document.getElementById('cameraBtn') as HTMLButtonElement | null;
  const soundBtn = document.getElementById('soundBtn') as HTMLButtonElement | null;

  const lbListEl = document.getElementById('pinballLeaderboardList');
  const lbSourceEl = document.getElementById('pinballLeaderboardSource');

  // Game Over & 3–4 char initial picker modal mounted inside #canvas-container
  const modalEl = document.getElementById('pinballModal');
  const modalScoreEl = document.getElementById('pinballModalScore');
  const modalSubtitleEl = document.getElementById('pinballModalSubtitle');
  const modalErrorEl = document.getElementById('pinballModalError');
  const pickerSectionEl = document.getElementById('pinballInitialPicker');
  const slotEls = Array.from(
    document.querySelectorAll<HTMLElement>('.pinball-slot__char')
  );
  const slotButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.pinball-slot__btn')
  );
  const submitScoreBtn = document.getElementById('submitScoreBtn') as HTMLButtonElement | null;
  const playAgainBtn = document.getElementById('playAgainBtn') as HTMLButtonElement | null;

  let leaderboardEntries: LeaderboardEntry[] = [];
  let highlightedEntryId = '';
  let modalOpen = false;
  let modalQualifies = false;
  let pendingScore = 0;
  let activeSlot = 0;
  let slotChars: [string, string, string, string] = ['A', 'A', 'A', ' '];

  const loadInitialSlotsFromTag = (tag: string): void => {
    const clean = tag.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    slotChars = [
      clean[0] ?? 'A',
      clean[1] ?? 'A',
      clean[2] ?? 'A',
      clean[3] ?? ' ',
    ];
    activeSlot = clean.length >= 4 ? 3 : clean.length;
    renderSlots();
  };

  const renderSlots = (): void => {
    for (let i = 0; i < 4; i++) {
      const el = slotEls[i];
      if (!el) continue;
      el.textContent = slotChars[i] === ' ' ? '—' : slotChars[i];
      el.parentElement?.classList.toggle('pinball-slot--active', i === activeSlot);
    }
  };

  const stepSlot = (idx: number, delta: number): void => {
    const wheel = idx === 3 ? SLOT4_WHEEL : CHAR_WHEEL;
    const current = wheel.indexOf(slotChars[idx]);
    const nextIdx = ((current === -1 ? 0 : current) + delta + wheel.length) % wheel.length;
    slotChars[idx] = wheel[nextIdx];
    activeSlot = idx;
    if (modalErrorEl) modalErrorEl.textContent = '';
    renderSlots();
  };

  const renderLeaderboard = (source: 'live' | 'local'): void => {
    if (lbSourceEl) {
      lbSourceEl.textContent = source === 'live' ? 'Live Global' : 'Local Board';
      lbSourceEl.dataset.source = source;
    }
    if (!lbListEl) return;

    lbListEl.innerHTML = '';
    if (leaderboardEntries.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'pinball-lb__empty';
      empty.textContent = 'No scores yet — launch to claim #1.';
      lbListEl.appendChild(empty);
      return;
    }

    leaderboardEntries.forEach((entry, idx) => {
      const li = document.createElement('li');
      li.className = 'pinball-lb__row';
      if (idx < 3) li.classList.add(`pinball-lb__row--top${idx + 1}`);
      if (entry.id === highlightedEntryId) li.classList.add('pinball-lb__row--highlight');

      const rank = document.createElement('span');
      rank.className = 'pinball-lb__rank';
      rank.textContent = String(idx + 1).padStart(2, '0');

      const tag = document.createElement('span');
      tag.className = 'pinball-lb__tag';
      tag.textContent = entry.tag;

      const pts = document.createElement('span');
      pts.className = 'pinball-lb__score';
      pts.textContent = entry.score.toLocaleString();

      li.append(rank, tag, pts);
      lbListEl.appendChild(li);
    });
  };

  const refreshLeaderboard = async (): Promise<void> => {
    const { entries, source } = await fetchLeaderboard();
    leaderboardEntries = entries;
    renderLeaderboard(source);
  };

  const closeModal = (): void => {
    modalOpen = false;
    modalEl?.setAttribute('hidden', '');
  };

  const openGameOverModal = (finalScore: number): void => {
    pendingScore = finalScore;
    modalQualifies = qualifiesForLeaderboard(finalScore, leaderboardEntries);
    modalOpen = true;

    if (modalScoreEl) modalScoreEl.textContent = finalScore.toLocaleString();
    if (modalErrorEl) modalErrorEl.textContent = '';

    if (modalQualifies) {
      if (modalSubtitleEl) {
        modalSubtitleEl.textContent = 'New High Score! Enter 3–4 initials for the board.';
      }
      pickerSectionEl?.removeAttribute('hidden');
      submitScoreBtn?.removeAttribute('hidden');
      if (submitScoreBtn) {
        submitScoreBtn.disabled = false;
        submitScoreBtn.textContent = 'Save Score';
      }
      loadInitialSlotsFromTag(getSavedLastTag());
    } else {
      if (modalSubtitleEl) {
        const cutoff = leaderboardEntries[leaderboardEntries.length - 1]?.score ?? 0;
        modalSubtitleEl.textContent =
          cutoff > 0
            ? `Beat ${cutoff.toLocaleString()} to crack the Top 10.`
            : 'Launch again to set your first record.';
      }
      pickerSectionEl?.setAttribute('hidden', '');
      submitScoreBtn?.setAttribute('hidden', '');
    }

    modalEl?.removeAttribute('hidden');
  };

  const handleSubmitScore = async (): Promise<void> => {
    if (!modalQualifies || !submitScoreBtn) return;
    const rawTag = slotChars.join('').replace(/\s+/g, '');
    const check = validateTag(rawTag);
    if (!check.valid) {
      if (modalErrorEl) modalErrorEl.textContent = check.error ?? 'Use 3 or 4 characters.';
      return;
    }

    submitScoreBtn.disabled = true;
    submitScoreBtn.textContent = 'Saving...';
    if (modalErrorEl) modalErrorEl.textContent = '';

    try {
      const result = await submitLeaderboardScore(check.tag, pendingScore);
      leaderboardEntries = result.entries;
      highlightedEntryId = result.submittedId;
      renderLeaderboard(result.source);
      modalQualifies = false;
      pickerSectionEl?.setAttribute('hidden', '');
      submitScoreBtn.setAttribute('hidden', '');
      if (modalSubtitleEl) {
        modalSubtitleEl.textContent = `Locked in as ${check.tag}!`;
      }
    } catch (err) {
      submitScoreBtn.disabled = false;
      submitScoreBtn.textContent = 'Save Score';
      if (modalErrorEl) {
        modalErrorEl.textContent =
          err instanceof Error ? err.message : 'Could not save score.';
      }
    }
  };

  const rules = new PinballGameRules(audio, {
    onCallout: spawnCallout,
    onStatusMessage: (text) => {
      if (messageEl) messageEl.textContent = text;
    },
    onGameOver: (finalScore) => {
      openGameOverModal(finalScore);
    },
  });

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

  const input: InputState = {
    leftFlipper: false,
    rightFlipper: false,
    plungerHeld: false,
  };

  const keyState = { left: false, right: false, plunger: false };
  const touchPointers = new Map<number, 'left' | 'right'>();
  let buttonPlungerHeld = false;

  const syncInput = (): void => {
    if (rules.tilted || modalOpen) {
      input.leftFlipper = false;
      input.rightFlipper = false;
      input.plungerHeld = false;
      return;
    }

    let touchLeft = false;
    let touchRight = false;
    for (const side of touchPointers.values()) {
      if (side === 'left') touchLeft = true;
      else touchRight = true;
    }
    const nextLeft = keyState.left || touchLeft;
    const nextRight = keyState.right || touchRight;

    if (nextLeft && !input.leftFlipper) audio.playFlipper();
    if (nextRight && !input.rightFlipper) audio.playFlipper();

    input.leftFlipper = nextLeft;
    input.rightFlipper = nextRight;
    input.plungerHeld = keyState.plunger || buttonPlungerHeld;
  };

  const syncHud = (): void => {
    if (scoreEl) scoreEl.textContent = rules.score.toLocaleString();
    if (multEl) multEl.textContent = `${rules.multiplier}×`;
    if (ballEl) ballEl.textContent = String(rules.ballsLeft);
    renderer.setMultiplierDisplay(rules.multiplier);
    renderer.setWarpShieldTimer(rules.ballSaveTimer);
  };

  const startNewGame = (): void => {
    audio.unlock();
    closeModal();
    keyState.left = false;
    keyState.right = false;
    keyState.plunger = false;
    touchPointers.clear();
    buttonPlungerHeld = false;
    rules.startNewGame(physics);
    syncInput();
    syncHud();
  };

  const triggerNudge = (): void => {
    if (rules.tilted || rules.phase === 'gameOver' || modalOpen) return;
    audio.unlock();
    const nudgeEvents: PhysicsEvent[] = [];
    if (physics.nudge((Math.random() - 0.5) * 2.4, -2.2, nudgeEvents)) {
      renderer.handleEvents(nudgeEvents);
      rules.handleNudge(physics);
      if (rules.tilted) syncInput();
    }
  };

  // Keyboard listeners (paused for game when initial-entry modal is open)
  const onKeyDown = (e: KeyboardEvent): void => {
    if (modalOpen) {
      if (modalQualifies) {
        if (e.key === 'Enter') {
          e.preventDefault();
          void handleSubmitScore();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          stepSlot(activeSlot, 1);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          stepSlot(activeSlot, -1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activeSlot = Math.max(0, activeSlot - 1);
          renderSlots();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activeSlot = Math.min(3, activeSlot + 1);
          renderSlots();
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          if (activeSlot === 3 && slotChars[3] !== ' ') {
            slotChars[3] = ' ';
          } else {
            activeSlot = Math.max(0, activeSlot - 1);
            if (activeSlot === 3) slotChars[3] = ' ';
          }
          renderSlots();
          return;
        }
        const upper = e.key.toUpperCase();
        if (upper.length === 1 && CHAR_WHEEL.includes(upper)) {
          e.preventDefault();
          slotChars[activeSlot] = upper;
          activeSlot = Math.min(3, activeSlot + 1);
          if (modalErrorEl) modalErrorEl.textContent = '';
          renderSlots();
          return;
        }
      } else if (e.key === 'Enter' || e.key === 'Space') {
        e.preventDefault();
        startNewGame();
      }
      return;
    }

    audio.unlock();
    if (e.code === 'ArrowLeft' || e.code === 'KeyZ' || e.code === 'KeyA') {
      e.preventDefault();
      dismissHints();
      if (!keyState.left && !rules.tilted) physics.shiftRollovers(-1);
      keyState.left = true;
      syncInput();
    } else if (e.code === 'ArrowRight' || e.code === 'Slash' || e.code === 'KeyD') {
      e.preventDefault();
      dismissHints();
      if (!keyState.right && !rules.tilted) physics.shiftRollovers(1);
      keyState.right = true;
      syncInput();
    } else if (e.code === 'Space' || e.code === 'ArrowDown') {
      e.preventDefault();
      dismissHints();
      keyState.plunger = true;
      syncInput();
    } else if (e.code === 'ArrowUp' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      triggerNudge();
    } else if (e.code === 'KeyC') {
      cycleCamera();
    } else if (e.code === 'KeyM') {
      toggleSound();
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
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
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Wire arcade stepper buttons for mobile & mouse
  slotButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slot ?? 0);
      const dir = Number(btn.dataset.dir ?? 1);
      stepSlot(idx, dir);
    });
  });

  slotEls.forEach((el, idx) => {
    el.addEventListener('click', () => {
      activeSlot = idx;
      renderSlots();
    });
  });

  submitScoreBtn?.addEventListener('click', () => {
    void handleSubmitScore();
  });
  playAgainBtn?.addEventListener('click', startNewGame);

  // Multi-touch pointer controls directly on the 3D canvas
  const canvasEl = renderer.renderer.domElement;
  canvasEl.style.touchAction = 'none';
  canvasEl.style.userSelect = 'none';
  canvasEl.setAttribute('role', 'application');
  canvasEl.setAttribute('aria-label', 'Space Pinball 3D game table');

  const onPointerDown = (e: PointerEvent): void => {
    if (modalOpen) return;
    e.preventDefault();
    audio.unlock();
    dismissHints();
    canvasEl.setPointerCapture(e.pointerId);
    const rect = canvasEl.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'right' = relX < 0.5 ? 'left' : 'right';
    touchPointers.set(e.pointerId, side);
    if (!rules.tilted) physics.shiftRollovers(side === 'left' ? -1 : 1);
    syncInput();
  };

  const onPointerEnd = (e: PointerEvent): void => {
    if (touchPointers.delete(e.pointerId)) {
      syncInput();
    }
  };

  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointerup', onPointerEnd);
  canvasEl.addEventListener('pointercancel', onPointerEnd);

  // Launch button (hold to compress spring, release to fire)
  const startPlunger = (e: Event): void => {
    if (modalOpen) return;
    e.preventDefault();
    audio.unlock();
    dismissHints();
    buttonPlungerHeld = true;
    syncInput();
  };
  const endPlunger = (): void => {
    if (!buttonPlungerHeld) return;
    buttonPlungerHeld = false;
    syncInput();
  };

  launchBtn?.addEventListener('pointerdown', startPlunger);
  window.addEventListener('pointerup', endPlunger);
  window.addEventListener('pointercancel', endPlunger);

  nudgeBtn?.addEventListener('click', triggerNudge);
  cameraBtn?.addEventListener('click', cycleCamera);
  soundBtn?.addEventListener('click', toggleSound);
  resetBtn?.addEventListener('click', startNewGame);

  const ro = new ResizeObserver(() => {
    renderer.resize(container.clientWidth, container.clientHeight);
  });
  ro.observe(container);

  void refreshLeaderboard();
  startNewGame();

  let rafId = 0;
  let lastTime = performance.now();
  let accumulator = 0;

  const loop = (now: number): void => {
    const rawDt = Math.min(MAX_FRAME_DT, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += rawDt;

    while (accumulator >= FIXED_DT) {
      rules.tick(FIXED_DT);
      const events = physics.step(FIXED_DT, input);
      if (events.length > 0) {
        renderer.handleEvents(events);
        rules.processEvents(events, physics);
        syncHud();
      } else {
        renderer.setWarpShieldTimer(rules.ballSaveTimer);
      }
      accumulator -= FIXED_DT;
    }

    renderer.syncAndRender(physics, rawDt);
    rafId = requestAnimationFrame(loop);
  };

  rafId = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(rafId);
    ro.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pointerup', endPlunger);
    window.removeEventListener('pointercancel', endPlunger);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    canvasEl.removeEventListener('pointerup', onPointerEnd);
    canvasEl.removeEventListener('pointercancel', onPointerEnd);
    audio.dispose();
    renderer.dispose();
  };
}
