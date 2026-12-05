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

  // Floating overlay inside the canvas stage (callouts, launch prompt, nudge flash, fullscreen HUD)
  const overlay = document.createElement('div');
  overlay.className = 'pinball-overlay';
  container.appendChild(overlay);

  // Fullscreen mini-HUD + floating fullscreen toggle button
  const stageBar = document.createElement('div');
  stageBar.className = 'pinball-stage-bar';
  stageBar.innerHTML = `
    <div class="pinball-fs-hud" aria-hidden="true">
      <span id="fsScore" class="pinball-fs-hud__score">0</span>
      <span id="fsMult" class="pinball-fs-hud__meta">1×</span>
      <span id="fsBalls" class="pinball-fs-hud__meta">● ● ●</span>
    </div>
    <button type="button" id="stageFullscreenBtn" class="pinball-fs-btn" aria-label="Toggle Fullscreen" title="Fullscreen (F)">⛶</button>
  `;
  overlay.appendChild(stageBar);

  const fsScoreEl = stageBar.querySelector('#fsScore');
  const fsMultEl = stageBar.querySelector('#fsMult');
  const fsBallsEl = stageBar.querySelector('#fsBalls');
  const stageFsBtn = stageBar.querySelector('#stageFullscreenBtn') as HTMLButtonElement | null;

  // Top-edge nudge ripple bar
  const nudgeFlash = document.createElement('div');
  nudgeFlash.className = 'pinball-nudge-flash';
  nudgeFlash.setAttribute('aria-hidden', 'true');
  overlay.appendChild(nudgeFlash);

  // Pulsing on-canvas Launch prompt + live spring charge bar (shown whenever launch is ready)
  const launchPrompt = document.createElement('div');
  launchPrompt.className = 'pinball-launch-prompt';
  launchPrompt.setAttribute('aria-hidden', 'true');
  launchPrompt.innerHTML = `
    <span class="pinball-launch-prompt__label">HOLD ANYWHERE TO LAUNCH</span>
    <div class="pinball-launch-prompt__track">
      <div id="plungerMeterFill" class="pinball-launch-prompt__fill"></div>
    </div>
  `;
  overlay.appendChild(launchPrompt);
  const plungerMeterFill = launchPrompt.querySelector('#plungerMeterFill') as HTMLElement | null;

  // Subtle mobile zone hints (fade out after first flipper tap)
  const touchHints = document.createElement('div');
  touchHints.className = 'pinball-touch-hints';
  touchHints.setAttribute('aria-hidden', 'true');
  touchHints.innerHTML =
    '<span class="pinball-touch-hints__top">TAP TOP EDGE TO NUDGE</span><div class="pinball-touch-hints__bottom"><span>TAP LEFT</span><span>TAP RIGHT</span></div>';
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
      el.style.top = `${Math.max(42, Math.min(container.clientHeight - 36, py))}px`;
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
  const fullscreenBtn = document.getElementById('fullscreenBtn') as HTMLButtonElement | null;

  const lbListEl = document.getElementById('pinballLeaderboardList');
  const lbSourceEl = document.getElementById('pinballLeaderboardSource');

  // Game Over & 3–4 char initial picker modal
  const modalEl = document.getElementById('pinballModal');
  const modalScoreEl = document.getElementById('pinballModalScore');
  const modalSubtitleEl = document.getElementById('pinballModalSubtitle');
  const modalErrorEl = document.getElementById('pinballModalError');
  const pickerSectionEl = document.getElementById('pinballInitialPicker');
  const slotEls = Array.from(document.querySelectorAll<HTMLElement>('.pinball-slot__char'));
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
  let isCssFullscreen = false;

  const syncFullscreenUI = (): void => {
    const active = isCssFullscreen || document.fullscreenElement === container;
    container.classList.toggle('pinball-stage--fullscreen', active);
    document.body.classList.toggle('pinball-body-lock', active);
    if (stageFsBtn) {
      stageFsBtn.textContent = active ? '✕' : '⛶';
      stageFsBtn.setAttribute('aria-label', active ? 'Exit Fullscreen' : 'Enter Fullscreen');
    }
    if (fullscreenBtn) {
      fullscreenBtn.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
    }
    renderer.setFullscreen(active);
    requestAnimationFrame(() => {
      renderer.resize(container.clientWidth, container.clientHeight);
    });
  };

  const toggleFullscreen = async (): Promise<void> => {
    const nativeFs = document.fullscreenElement === container;
    if (nativeFs) {
      isCssFullscreen = false;
      try {
        await document.exitFullscreen();
      } catch {
        // Fallback already handled
      }
      syncFullscreenUI();
      return;
    }

    if (isCssFullscreen) {
      isCssFullscreen = false;
      syncFullscreenUI();
      return;
    }

    // Try native Fullscreen API first; gracefully fall back to CSS viewport fullscreen (iOS Safari)
    if (typeof container.requestFullscreen === 'function') {
      try {
        await container.requestFullscreen();
        syncFullscreenUI();
        return;
      } catch {
        // Fall through to CSS fullscreen
      }
    }
    isCssFullscreen = true;
    syncFullscreenUI();
  };

  const onFullscreenChange = (): void => {
    if (document.fullscreenElement !== container) {
      isCssFullscreen = false;
    }
    syncFullscreenUI();
  };
  document.addEventListener('fullscreenchange', onFullscreenChange);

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
    if (isCssFullscreen || document.fullscreenElement === container) {
      void toggleFullscreen();
    }
    keyState.left = false;
    keyState.right = false;
    keyState.plunger = false;
    touchPointers.clear();
    buttonPlungerHeld = false;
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
  const touchPointers = new Map<number, 'left' | 'right' | 'launch'>();
  let buttonPlungerHeld = false;

  /** True when the only active ball is resting in the shooter lane waiting to launch. */
  const isLaunchMode = (): boolean =>
    rules.phase !== 'gameOver' &&
    physics.balls.length === 1 &&
    physics.hasBallReadyToLaunch();

  const syncInput = (): void => {
    if (rules.tilted || modalOpen) {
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

    // While launch is ready, disable flippers so tapping/holding anywhere cleanly launches
    if (isLaunchMode()) {
      input.leftFlipper = false;
      input.rightFlipper = false;
      input.plungerHeld = keyState.plunger || buttonPlungerHeld || touchLaunch;
      return;
    }

    const nextLeft = keyState.left || touchLeft;
    const nextRight = keyState.right || touchRight;

    if (nextLeft && !input.leftFlipper) audio.playFlipper();
    if (nextRight && !input.rightFlipper) audio.playFlipper();

    input.leftFlipper = nextLeft;
    input.rightFlipper = nextRight;
    input.plungerHeld = keyState.plunger || buttonPlungerHeld || touchLaunch;
  };

  const syncHud = (): void => {
    const scoreStr = rules.score.toLocaleString();
    if (scoreEl) scoreEl.textContent = scoreStr;
    if (multEl) multEl.textContent = `${rules.multiplier}×`;
    if (ballEl) ballEl.textContent = String(rules.ballsLeft);

    if (fsScoreEl) fsScoreEl.textContent = scoreStr;
    if (fsMultEl) fsMultEl.textContent = `${rules.multiplier}×`;
    if (fsBallsEl) {
      fsBallsEl.textContent =
        rules.ballsLeft > 0 ? Array(rules.ballsLeft).fill('●').join(' ') : '—';
    }

    renderer.setMultiplierDisplay(rules.multiplier);
    renderer.setWarpShieldTimer(rules.ballSaveTimer);
    renderer.setTilted(rules.tilted);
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
      renderer.setTilted(rules.tilted);
      nudgeFlash.classList.remove('pinball-nudge-flash--active');
      void nudgeFlash.offsetWidth;
      nudgeFlash.classList.add('pinball-nudge-flash--active');
      if (rules.tilted) syncInput();
    }
  };

  // Keyboard listeners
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
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      void toggleFullscreen();
    } else if (e.code === 'Escape' && isCssFullscreen) {
      void toggleFullscreen();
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

  const clearHeldInputs = (): void => {
    keyState.left = false;
    keyState.right = false;
    keyState.plunger = false;
    touchPointers.clear();
    buttonPlungerHeld = false;
    syncInput();
  };
  const onVisibilityChange = (): void => {
    if (document.hidden) clearHeldInputs();
    lastTime = performance.now();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearHeldInputs);
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Arcade initial picker steppers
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

  // Smart multi-touch controls directly on the 3D canvas:
  // 1) Launch ready -> hold anywhere to charge plunger, release to launch (paddles paused)
  // 2) In play -> top 22% nudges the table, lower-left/lower-right control flippers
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
    if (modalOpen) return;
    e.preventDefault();
    audio.unlock();
    canvasEl.setPointerCapture(e.pointerId);

    if (isLaunchMode()) {
      touchPointers.set(e.pointerId, 'launch');
      syncInput();
      return;
    }

    dismissHints();
    const rect = canvasEl.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);

    // Top 22% of the canvas taps to nudge!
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
    if (touchPointers.delete(e.pointerId)) {
      syncInput();
    }
  };

  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointerup', onPointerEnd);
  canvasEl.addEventListener('pointercancel', onPointerEnd);

  // Controls panel buttons
  const startPlunger = (e: Event): void => {
    if (modalOpen) return;
    e.preventDefault();
    audio.unlock();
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
  fullscreenBtn?.addEventListener('click', () => {
    void toggleFullscreen();
  });
  stageFsBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    void toggleFullscreen();
  });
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

    // Update on-canvas launch prompt & charge meter bar
    const readyToLaunch = isLaunchMode() && !modalOpen;
    launchPrompt.classList.toggle('pinball-launch-prompt--visible', readyToLaunch);
    if (plungerMeterFill) {
      plungerMeterFill.style.transform = `scaleX(${physics.plungerCompression.toFixed(3)})`;
    }

    renderer.syncAndRender(physics, rawDt);
    rafId = requestAnimationFrame(loop);
  };

  rafId = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(rafId);
    ro.disconnect();
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.body.classList.remove('pinball-body-lock');
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clearHeldInputs);
    window.removeEventListener('pointerup', endPlunger);
    window.removeEventListener('pointercancel', endPlunger);
    canvasEl.removeEventListener('contextmenu', preventDefaultEvent);
    canvasEl.removeEventListener('selectstart', preventDefaultEvent);
    canvasEl.removeEventListener('touchstart', preventDefaultEvent);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    canvasEl.removeEventListener('pointerup', onPointerEnd);
    canvasEl.removeEventListener('pointercancel', onPointerEnd);
    audio.dispose();
    renderer.dispose();
  };
}
