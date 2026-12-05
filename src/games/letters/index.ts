import { fetchDailyMeta, loadDictionary, validateGuess } from './api';
import { LettersAudio } from './audio';
import {
  buildShareText,
  getLocalDateString,
  MAX_GUESSES,
  mergeKeyStates,
  validateHardMode,
  WORD_LENGTH,
} from './engine';
import {
  getOrCreateDailyProgress,
  loadStore,
  recordGameResult,
  saveStore,
} from './storage';
import type { DailyProgress, LettersStore, TileState } from './types';

const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['enter', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'backspace'],
];

const WIN_PRAISE = ['Genius!', 'Magnificent!', 'Impressive!', 'Splendid!', 'Great!', 'Phew!'];

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

function formatCountdownToMidnight(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diffSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(diffSec / 3600))}:${pad(Math.floor((diffSec % 3600) / 60))}:${pad(diffSec % 60)}`;
}

export async function mountLettersGame(): Promise<void> {
  const root = $('letters-app');
  const boardEl = $('letters-board');
  const keyboardEl = $('letters-keyboard');
  if (!root || !boardEl || !keyboardEl) return;

  const toastEl = $('letters-toast');
  const puzzleBadgeEl = $('letters-puzzle-meta');
  const sourceBadgeEl = $('letters-source-badge');
  const muteBtn = $('letters-mute-btn');
  const statsModal = $('letters-stats-modal');
  const settingsModal = $('letters-settings-modal');
  const shareBtn = $('letters-share-btn');
  const countdownEl = $('letters-countdown');
  const solutionRevealEl = $('letters-solution-reveal');
  const hardModeToggle = $<HTMLInputElement>('letters-hard-mode');
  const contrastToggle = $<HTMLInputElement>('letters-high-contrast');
  const hardModeNote = $('letters-hard-mode-note');

  const store: LettersStore = loadStore();
  const audio = new LettersAudio();
  audio.setMuted(store.settings.muted);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let progress: DailyProgress | null = null;
  let dictionary: Set<string> = new Set();
  let currentGuess = '';
  let isSubmitting = false;
  let toastTimer: number | null = null;

  const rowEls: HTMLDivElement[] = [];
  const tileEls: HTMLDivElement[][] = [];
  const keyButtons = new Map<string, HTMLButtonElement>();

  function showToast(message: string, durationMs = 1900): void {
    if (!toastEl) return;
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (durationMs > 0) {
      toastTimer = window.setTimeout(() => {
        toastEl.classList.remove('is-visible');
        toastTimer = null;
      }, durationMs);
    }
  }

  function applySettingsUI(): void {
    root?.classList.toggle('letters--high-contrast', store.settings.highContrast);
    if (contrastToggle) contrastToggle.checked = store.settings.highContrast;
    if (hardModeToggle) {
      hardModeToggle.checked = progress ? progress.hardMode : store.settings.hardMode;
      const locked = Boolean(progress && progress.rows.length > 0);
      hardModeToggle.disabled = locked;
      if (hardModeNote) {
        hardModeNote.textContent = locked
          ? 'Hard Mode can only be changed before your first guess.'
          : 'Any revealed hints must be used in subsequent guesses.';
      }
    }
    if (muteBtn) {
      const muted = audio.isMuted();
      muteBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
      muteBtn.setAttribute('aria-pressed', String(!muted));
    }
  }

  function buildBoardDOM(): void {
    const frag = document.createDocumentFragment();
    rowEls.length = 0;
    tileEls.length = 0;

    for (let r = 0; r < MAX_GUESSES; r++) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'letters-row';
      rowDiv.setAttribute('role', 'row');
      rowDiv.setAttribute('aria-label', `Row ${r + 1}`);

      const tiles: HTMLDivElement[] = [];
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = document.createElement('div');
        tile.className = 'letters-tile';
        tile.setAttribute('role', 'gridcell');
        tile.setAttribute('aria-label', 'empty');
        rowDiv.appendChild(tile);
        tiles.push(tile);
      }

      frag.appendChild(rowDiv);
      rowEls.push(rowDiv);
      tileEls.push(tiles);
    }
    boardEl!.replaceChildren(frag);
  }

  function buildKeyboardDOM(): void {
    const frag = document.createDocumentFragment();
    keyButtons.clear();

    for (const rowKeys of KEYBOARD_ROWS) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'letters-kb-row';

      for (const key of rowKeys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'letters-key';
        btn.dataset.key = key;

        if (key === 'enter' || key === 'backspace') {
          btn.classList.add('letters-key--wide');
          btn.textContent = key === 'enter' ? 'Enter' : '⌫';
          btn.setAttribute('aria-label', key === 'enter' ? 'Submit guess' : 'Delete letter');
        } else {
          const upper = key.toUpperCase();
          btn.textContent = upper;
          btn.setAttribute('aria-label', upper);
        }

        btn.addEventListener('click', () => {
          audio.unlock();
          void handleKeyInput(key);
        });

        rowDiv.appendChild(btn);
        keyButtons.set(key, btn);
      }

      frag.appendChild(rowDiv);
    }
    keyboardEl!.replaceChildren(frag);
  }

  function renderKeyboardStates(): void {
    if (!progress) return;
    const states = mergeKeyStates(progress.rows);
    for (const [key, btn] of keyButtons) {
      if (key === 'enter' || key === 'backspace') continue;
      const st = states.get(key);
      if (st) btn.dataset.state = st;
      else delete btn.dataset.state;
    }
  }

  function renderCurrentTypingRow(): void {
    if (!progress || progress.status !== 'playing') return;
    const rowIndex = progress.rows.length;
    if (rowIndex >= MAX_GUESSES) return;

    const tiles = tileEls[rowIndex];
    for (let c = 0; c < WORD_LENGTH; c++) {
      const ch = currentGuess[c] ?? '';
      const tile = tiles[c];
      const hadLetter = Boolean(tile.textContent);
      tile.textContent = ch.toUpperCase();
      tile.dataset.filled = ch ? 'true' : 'false';
      tile.setAttribute('aria-label', ch ? ch.toUpperCase() : 'empty');

      if (ch && !hadLetter && !reducedMotion) {
        tile.classList.remove('letters-tile--pop');
        void tile.offsetWidth;
        tile.classList.add('letters-tile--pop');
      }
    }
  }

  function hydrateCompletedBoard(): void {
    if (!progress) return;
    progress.rows.forEach((row, r) => {
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = tileEls[r][c];
        const ch = (row.guess[c] ?? '').toUpperCase();
        const state = row.states[c];
        tile.textContent = ch;
        tile.dataset.filled = 'true';
        tile.dataset.state = state;
        tile.setAttribute('aria-label', `${ch}, ${state}`);
      }
    });
    renderKeyboardStates();
  }

  function shakeRow(rowIndex: number): void {
    const row = rowEls[rowIndex];
    if (!row || reducedMotion) return;
    row.classList.remove('letters-row--shake');
    void row.offsetWidth;
    row.classList.add('letters-row--shake');
  }

  function animateRevealRow(
    rowIndex: number,
    guess: string,
    states: TileState[],
    won: boolean
  ): Promise<void> {
    const tiles = tileEls[rowIndex];
    if (reducedMotion) {
      for (let c = 0; c < WORD_LENGTH; c++) {
        tiles[c].dataset.state = states[c];
        tiles[c].setAttribute('aria-label', `${guess[c].toUpperCase()}, ${states[c]}`);
      }
      return Promise.resolve();
    }

    const stepDelay = 220;
    const flipHalf = 220;

    return new Promise((resolve) => {
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = tiles[c];
        window.setTimeout(() => {
          tile.classList.add('letters-tile--flip');
          window.setTimeout(() => {
            tile.dataset.state = states[c];
            tile.setAttribute('aria-label', `${guess[c].toUpperCase()}, ${states[c]}`);
            audio.playReveal(states[c], c);
          }, flipHalf);
        }, c * stepDelay);
      }

      const totalMs = (WORD_LENGTH - 1) * stepDelay + flipHalf * 2 + 60;
      window.setTimeout(() => {
        if (won) {
          tiles.forEach((tile, c) => {
            window.setTimeout(() => tile.classList.add('letters-tile--bounce'), c * 75);
          });
        }
        resolve();
      }, totalMs);
    });
  }

  function setSolutionReveal(prefix: string, highlight: string): void {
    if (!solutionRevealEl) return;
    const strong = document.createElement('strong');
    strong.textContent = highlight;
    solutionRevealEl.replaceChildren(document.createTextNode(prefix), strong);
    solutionRevealEl.hidden = false;
  }

  function updateStatsModal(): void {
    const { stats } = store;
    const winPct = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;

    const statPairs: [string, string | number][] = [
      ['letters-stat-played', stats.played],
      ['letters-stat-winpct', `${winPct}%`],
      ['letters-stat-streak', stats.currentStreak],
      ['letters-stat-maxstreak', stats.maxStreak],
    ];
    for (const [id, val] of statPairs) {
      const el = $(id);
      if (el) el.textContent = String(val);
    }

    const distEl = $('letters-distribution');
    if (distEl) {
      const maxBucket = Math.max(1, ...stats.guessDistribution);
      const winningBucket = progress?.status === 'won' ? progress.rows.length - 1 : -1;
      const frag = document.createDocumentFragment();

      stats.guessDistribution.forEach((count, idx) => {
        const row = document.createElement('div');
        row.className = 'letters-dist-row';

        const label = document.createElement('span');
        label.className = 'letters-dist-label';
        label.textContent = String(idx + 1);

        const track = document.createElement('div');
        track.className = 'letters-dist-track';

        const bar = document.createElement('div');
        bar.className =
          idx === winningBucket
            ? 'letters-dist-bar letters-dist-bar--active'
            : 'letters-dist-bar';
        bar.style.width = `${count === 0 ? 8 : Math.max(8, Math.round((count / maxBucket) * 100))}%`;
        bar.textContent = String(count);

        track.appendChild(bar);
        row.append(label, track);
        frag.appendChild(row);
      });
      distEl.replaceChildren(frag);
    }

    if (solutionRevealEl) {
      if (progress?.status === 'lost' && progress.solution) {
        setSolutionReveal("Today's word was ", progress.solution.toUpperCase());
      } else if (progress?.status === 'won') {
        setSolutionReveal('Solved in ', `${progress.rows.length}/${MAX_GUESSES}`);
      } else {
        solutionRevealEl.hidden = true;
      }
    }

    if (shareBtn) {
      shareBtn.hidden = !(progress && progress.status !== 'playing');
    }
    if (countdownEl) {
      countdownEl.textContent = formatCountdownToMidnight();
    }
  }

  function openModal(modal: HTMLElement | null): void {
    if (!modal) return;
    if (modal === statsModal) updateStatsModal();
    if (modal === settingsModal) applySettingsUI();
    modal.hidden = false;
  }

  function closeModal(modal: HTMLElement | null): void {
    if (modal) modal.hidden = true;
  }

  const isAnyModalOpen = (): boolean =>
    Boolean(statsModal && !statsModal.hidden) ||
    Boolean(settingsModal && !settingsModal.hidden);

  async function submitCurrentGuess(): Promise<void> {
    if (!progress || progress.status !== 'playing' || isSubmitting) return;

    const rowIndex = progress.rows.length;
    if (currentGuess.length < WORD_LENGTH) {
      audio.playInvalid();
      shakeRow(rowIndex);
      showToast('Not enough letters');
      return;
    }

    if (dictionary.size > 0 && !dictionary.has(currentGuess)) {
      audio.playInvalid();
      shakeRow(rowIndex);
      showToast('Not in word list');
      return;
    }

    if (progress.hardMode) {
      const hardErr = validateHardMode(currentGuess, progress.rows);
      if (hardErr) {
        audio.playInvalid();
        shakeRow(rowIndex);
        showToast(hardErr);
        return;
      }
    }

    isSubmitting = true;
    const guessToSend = currentGuess;

    try {
      const result = await validateGuess(
        progress.date,
        guessToSend,
        rowIndex + 1,
        progress.source
      );

      progress.rows.push({ guess: guessToSend, states: result.states });
      currentGuess = '';

      if (result.won) {
        progress.status = 'won';
        progress.solution = result.solution ?? guessToSend;
      } else if (progress.rows.length >= MAX_GUESSES) {
        progress.status = 'lost';
        progress.solution = result.solution;
      }

      saveStore(store);
      applySettingsUI();

      await animateRevealRow(rowIndex, guessToSend, result.states, result.won);
      renderKeyboardStates();

      if (progress.status === 'won') {
        recordGameResult(store, progress.date, true, progress.rows.length);
        audio.playWin();
        showToast(WIN_PRAISE[Math.min(WIN_PRAISE.length - 1, progress.rows.length - 1)], 2400);
        window.setTimeout(() => openModal(statsModal), 1100);
      } else if (progress.status === 'lost') {
        recordGameResult(store, progress.date, false, progress.rows.length);
        audio.playLose();
        showToast(progress.solution ? progress.solution.toUpperCase() : 'Out of guesses', 3200);
        window.setTimeout(() => openModal(statsModal), 1200);
      }
    } catch (err) {
      audio.playInvalid();
      shakeRow(rowIndex);
      showToast(err instanceof Error ? err.message : 'Unable to check guess');
    } finally {
      isSubmitting = false;
    }
  }

  async function handleKeyInput(key: string): Promise<void> {
    if (!progress || progress.status !== 'playing' || isSubmitting) return;

    if (key === 'enter') {
      await submitCurrentGuess();
      return;
    }
    if (key === 'backspace') {
      if (currentGuess.length > 0) {
        currentGuess = currentGuess.slice(0, -1);
        audio.playDelete();
        renderCurrentTypingRow();
      }
      return;
    }
    if (/^[a-z]$/.test(key) && currentGuess.length < WORD_LENGTH) {
      currentGuess += key;
      audio.playKeyTap();
      renderCurrentTypingRow();
    }
  }

  buildBoardDOM();
  buildKeyboardDOM();
  applySettingsUI();

  $('letters-stats-btn')?.addEventListener('click', () => openModal(statsModal));
  $('letters-settings-btn')?.addEventListener('click', () => openModal(settingsModal));
  muteBtn?.addEventListener('click', () => {
    store.settings.muted = audio.toggleMute();
    saveStore(store);
    applySettingsUI();
  });

  hardModeToggle?.addEventListener('change', () => {
    if (progress && progress.rows.length > 0) {
      hardModeToggle.checked = progress.hardMode;
      return;
    }
    store.settings.hardMode = hardModeToggle.checked;
    if (progress) progress.hardMode = hardModeToggle.checked;
    saveStore(store);
    applySettingsUI();
  });

  contrastToggle?.addEventListener('change', () => {
    store.settings.highContrast = contrastToggle.checked;
    saveStore(store);
    applySettingsUI();
  });

  shareBtn?.addEventListener('click', async () => {
    if (!progress) return;
    try {
      await navigator.clipboard.writeText(buildShareText(progress, store.settings.highContrast));
      showToast('Copied results to clipboard');
    } catch {
      showToast('Could not access clipboard');
    }
  });

  for (const modal of [statsModal, settingsModal]) {
    if (!modal) continue;
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal);
    });
    modal.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(modal));
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && isAnyModalOpen()) {
      closeModal(statsModal);
      closeModal(settingsModal);
      return;
    }
    if (isAnyModalOpen()) return;

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const lower = e.key.toLowerCase();
    if (lower === 'enter' || lower === 'backspace' || /^[a-z]$/.test(lower)) {
      e.preventDefault();
      audio.unlock();
      void handleKeyInput(lower);
    }
  });

  window.setInterval(() => {
    if (countdownEl && statsModal && !statsModal.hidden) {
      countdownEl.textContent = formatCountdownToMidnight();
    }
  }, 1000);

  const today = getLocalDateString();
  const [meta, dict] = await Promise.all([fetchDailyMeta(today), loadDictionary()]);
  dictionary = dict;

  progress = getOrCreateDailyProgress(store, meta);
  hydrateCompletedBoard();
  applySettingsUI();

  if (puzzleBadgeEl) {
    puzzleBadgeEl.textContent = `#${progress.puzzleNumber} · ${progress.date}`;
  }
  if (sourceBadgeEl) {
    sourceBadgeEl.dataset.source = progress.source;
    sourceBadgeEl.textContent =
      progress.source === 'official' ? 'Official Daily' : 'Local Daily';
  }

  if (progress.status !== 'playing') {
    window.setTimeout(() => openModal(statsModal), 450);
  }
}
