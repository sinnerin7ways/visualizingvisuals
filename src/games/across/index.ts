import {
  buildDailyKeyboard,
  copyShareText,
  createModalController,
  createToastController,
  formatCountdownToMidnight,
  getLocalDateString,
  isFocusedOnInteractiveControl,
  setDailyHeaderMeta,
  syncMuteButton,
} from '../dailyShared';
import { checkAcrossCells, fetchAcrossMeta, revealAcrossCells } from './api';
import { AcrossAudio } from './audio';
import {
  buildShareText,
  findClueForCell,
  formatDuration,
  fromIndex,
  getClueIndices,
  getWordIndices,
  isBoardFilled,
  isClueFilled,
  isPlayable,
  toIndex,
} from './engine';
import {
  getOrCreateDailyProgress,
  loadStore,
  recordSolve,
  saveStore,
} from './storage';
import type {
  AcrossProgress,
  AcrossPuzzleMeta,
  AcrossStore,
  ClueEntry,
  Direction,
} from './types';
import {
  buildAcrossBoardDOM,
  buildAcrossCluesDOM,
  clueKey,
  renderAcrossSkeleton,
  renderAcrossStatsModal,
} from './ui';

const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'backspace'],
];

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

export async function mountAcrossGame(): Promise<void> {
  const root = $('across-app');
  const boardEl = $('across-board');
  const keyboardEl = $('across-keyboard');
  const acrossCluesEl = $('across-clues-across');
  const downCluesEl = $('across-clues-down');
  if (!root || !boardEl || !keyboardEl) return;

  const showToast = createToastController($('across-toast'));
  const puzzleMetaEl = $('across-puzzle-meta');
  const sourceBadgeEl = $('across-source-badge');
  const timerEl = $('across-timer');
  const muteBtn = $('across-mute-btn');
  const activeClueLabelEl = $('across-active-clue-label');
  const activeClueTextEl = $('across-active-clue-text');
  const controlsEl = $('across-controls');
  const checkWordBtn = $<HTMLButtonElement>('across-check-word-btn');
  const checkAllBtn = $<HTMLButtonElement>('across-check-all-btn');
  const revealBtn = $<HTMLButtonElement>('across-reveal-btn');
  const helpModal = $('across-help-modal');
  const statsModal = $('across-stats-modal');
  const shareBtn = $('across-share-btn');
  const countdownEl = $('across-countdown');
  const solveBannerEl = $('across-solve-banner');

  const modals = createModalController([helpModal, statsModal]);

  const store: AcrossStore = loadStore();
  const audio = new AcrossAudio();
  audio.setMuted(store.settings.muted);

  let meta: AcrossPuzzleMeta | null = null;
  let progress: AcrossProgress | null = null;
  let cellNumbers = new Map<number, number>();
  let activeRow = 0;
  let activeCol = 0;
  let direction: Direction = 'across';
  let isChecking = false;

  let cellEls: HTMLButtonElement[] = [];
  let clueItemEls = new Map<string, HTMLButtonElement>();

  function updateControlButtons(): void {
    const playing = Boolean(meta && progress && progress.status === 'playing');
    if (controlsEl) controlsEl.hidden = Boolean(progress && progress.status === 'solved');
    const disabled = !playing || isChecking;
    if (checkWordBtn) checkWordBtn.disabled = disabled;
    if (checkAllBtn) checkAllBtn.disabled = disabled;
    if (revealBtn) revealBtn.disabled = disabled;
  }

  function getOrderedClues(): ClueEntry[] {
    if (!meta) return [];
    return [...meta.clues.across, ...meta.clues.down];
  }

  function getActiveClue(): ClueEntry | null {
    if (!meta) return null;
    return (
      findClueForCell(meta.clues, activeRow, activeCol, direction) ??
      findClueForCell(meta.clues, activeRow, activeCol, direction === 'across' ? 'down' : 'across')
    );
  }

  function selectCell(row: number, col: number, nextDir?: Direction): void {
    if (!meta || !isPlayable(meta.mask, row, col)) return;

    if (nextDir) {
      direction = nextDir;
    } else if (row === activeRow && col === activeCol) {
      const toggled: Direction = direction === 'across' ? 'down' : 'across';
      if (getWordIndices(meta.mask, row, col, toggled).length > 1) {
        direction = toggled;
      }
    }

    activeRow = row;
    activeCol = col;

    if (getWordIndices(meta.mask, activeRow, activeCol, direction).length <= 1) {
      const alt: Direction = direction === 'across' ? 'down' : 'across';
      if (getWordIndices(meta.mask, activeRow, activeCol, alt).length > 1) {
        direction = alt;
      }
    }

    renderBoardAndClues();
  }

  function selectClue(clue: ClueEntry): void {
    if (!meta || !progress) return;
    direction = clue.direction;
    const indices = getClueIndices(clue, meta.size);
    const firstEmpty = indices.find((idx) => !progress!.cells[idx]);
    const target = fromIndex(firstEmpty ?? indices[0], meta.size);
    activeRow = target.row;
    activeCol = target.col;
    renderBoardAndClues();
  }

  function stepClue(delta: 1 | -1): void {
    const all = getOrderedClues();
    if (all.length === 0) return;
    const current = getActiveClue();
    const curIdx = current ? all.findIndex((c) => clueKey(c) === clueKey(current)) : -1;
    const nextIdx = (curIdx + delta + all.length) % all.length;
    selectClue(all[nextIdx]);
  }

  function renderBoardAndClues(): void {
    if (!meta || !progress) return;

    const activeIdx = toIndex(activeRow, activeCol, meta.size);
    const wordSet = new Set(getWordIndices(meta.mask, activeRow, activeCol, direction));
    const wrongSet = new Set(progress.wrongIndices);
    const verifiedSet = new Set(progress.verifiedIndices);
    const revealedSet = new Set(progress.revealedIndices);

    for (let i = 0; i < cellEls.length; i++) {
      const btn = cellEls[i];
      if (btn.disabled) continue;

      const letter = progress.cells[i] || '';
      const letterEl = btn.querySelector('.across-cell__letter');
      if (letterEl) letterEl.textContent = letter;

      const isVerified = verifiedSet.has(i) || progress.status === 'solved';
      const isRevealed = revealedSet.has(i);
      const isWrong = wrongSet.has(i);

      btn.classList.toggle('across-cell--active', i === activeIdx && progress.status === 'playing');
      btn.classList.toggle('across-cell--word', wordSet.has(i) && i !== activeIdx && progress.status === 'playing');
      btn.classList.toggle('across-cell--wrong', isWrong);
      btn.classList.toggle('across-cell--verified', isVerified);
      btn.classList.toggle('across-cell--revealed', isRevealed);

      const { row, col } = fromIndex(i, meta.size);
      const num = cellNumbers.get(i);
      const parts = [`Row ${row + 1}, Column ${col + 1}`];
      if (num) parts.push(`clue ${num}`);
      parts.push(letter ? `letter ${letter}` : 'empty');
      if (isRevealed) parts.push('revealed');
      else if (isVerified) parts.push('verified');
      else if (isWrong) parts.push('incorrect');
      btn.setAttribute('aria-label', parts.join(', '));
    }

    const activeClue = getActiveClue();
    if (activeClueLabelEl && activeClueTextEl) {
      if (activeClue) {
        activeClueLabelEl.textContent = `${activeClue.number}${activeClue.direction === 'across' ? 'A' : 'D'}`;
        activeClueTextEl.textContent = activeClue.clue;
      } else {
        activeClueLabelEl.textContent = '';
        activeClueTextEl.textContent = '';
      }
    }

    const activeKey = activeClue ? clueKey(activeClue) : '';
    for (const clue of getOrderedClues()) {
      const btn = clueItemEls.get(clueKey(clue));
      if (!btn) continue;
      btn.classList.toggle('across-clue-item--active', clueKey(clue) === activeKey);
      btn.classList.toggle('across-clue-item--filled', isClueFilled(clue, progress.cells, meta.size));
    }

    updateControlButtons();
  }

  const updateStatsModal = (): void =>
    renderAcrossStatsModal(store, progress, { solveBannerEl, shareBtn, countdownEl });

  async function runCheck(indices?: number[], silentOnIncomplete = false): Promise<void> {
    if (!meta || !progress || progress.status === 'solved' || isChecking) return;
    isChecking = true;
    updateControlButtons();
    try {
      const result = await checkAcrossCells(progress.date, progress.cells, progress.source, indices);

      if (result.solved) {
        progress.status = 'solved';
        progress.wrongIndices = [];
        saveStore(store);
        recordSolve(store, progress.date, progress.elapsedSeconds);
        audio.playSolve();
        renderBoardAndClues();
        showToast(`Solved in ${formatDuration(progress.elapsedSeconds)}!`, 2600);
        window.setTimeout(() => modals.openModal(statsModal, updateStatsModal), 950);
        return;
      }

      if (!silentOnIncomplete) {
        if (result.wrongIndices.length === 0 && result.verifiedIndices.length === 0) {
          showToast('Type some letters first');
          return;
        }

        const wrongSet = new Set(progress.wrongIndices);
        const verifiedSet = new Set(progress.verifiedIndices);
        for (const idx of result.wrongIndices) {
          wrongSet.add(idx);
          verifiedSet.delete(idx);
        }
        for (const idx of result.verifiedIndices) {
          verifiedSet.add(idx);
          wrongSet.delete(idx);
        }
        progress.wrongIndices = [...wrongSet];
        progress.verifiedIndices = [...verifiedSet];
        saveStore(store);
        renderBoardAndClues();

        if (result.wrongIndices.length > 0) {
          audio.playCheckWrong();
          showToast(
            result.wrongIndices.length === 1
              ? '1 letter is incorrect'
              : `${result.wrongIndices.length} letters are incorrect`
          );
        } else {
          audio.playCheckOk();
          showToast('Looking good so far!');
        }
      } else {
        audio.playCheckWrong();
        showToast('Almost there — at least one letter is off');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to check puzzle');
    } finally {
      isChecking = false;
      updateControlButtons();
    }
  }

  async function runReveal(indices: number[]): Promise<void> {
    if (!meta || !progress || progress.status === 'solved' || isChecking || indices.length === 0) {
      return;
    }
    isChecking = true;
    updateControlButtons();
    try {
      const res = await revealAcrossCells(progress.date, indices, progress.source);
      const revealedSet = new Set(progress.revealedIndices);
      const verifiedSet = new Set(progress.verifiedIndices);
      const wrongSet = new Set(progress.wrongIndices);

      for (const [k, letter] of Object.entries(res.revealed)) {
        const idx = Number(k);
        progress.cells[idx] = letter;
        revealedSet.add(idx);
        verifiedSet.add(idx);
        wrongSet.delete(idx);
      }

      progress.revealedIndices = [...revealedSet];
      progress.verifiedIndices = [...verifiedSet];
      progress.wrongIndices = [...wrongSet];
      progress.assisted = true;
      saveStore(store);
      audio.playCheckOk();
      renderBoardAndClues();

      if (isBoardFilled(meta.mask, progress.cells)) {
        isChecking = false;
        await runCheck(undefined, true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reveal letters');
    } finally {
      isChecking = false;
      updateControlButtons();
    }
  }

  function moveInWord(step: 1 | -1, preferEmpty = false): void {
    if (!meta || !progress) return;
    const word = getWordIndices(meta.mask, activeRow, activeCol, direction);
    const curIdx = toIndex(activeRow, activeCol, meta.size);
    const pos = word.indexOf(curIdx);
    if (pos === -1) return;

    if (preferEmpty && step === 1) {
      for (let i = pos + 1; i < word.length; i++) {
        if (!progress.cells[word[i]]) {
          const next = fromIndex(word[i], meta.size);
          activeRow = next.row;
          activeCol = next.col;
          return;
        }
      }
    }

    const targetPos = pos + step;
    if (targetPos >= 0 && targetPos < word.length) {
      const next = fromIndex(word[targetPos], meta.size);
      activeRow = next.row;
      activeCol = next.col;
    }
  }

  function moveSpatial(dr: number, dc: number): void {
    if (!meta) return;
    let r = activeRow + dr;
    let c = activeCol + dc;
    while (r >= 0 && r < meta.size && c >= 0 && c < meta.size) {
      if (isPlayable(meta.mask, r, c)) {
        activeRow = r;
        activeCol = c;
        renderBoardAndClues();
        return;
      }
      r += dr;
      c += dc;
    }
  }

  async function handleKeyInput(key: string): Promise<void> {
    if (!meta || !progress || progress.status === 'solved' || isChecking) return;

    const idx = toIndex(activeRow, activeCol, meta.size);
    const locked =
      progress.verifiedIndices.includes(idx) || progress.revealedIndices.includes(idx);

    if (key === 'backspace') {
      if (progress.cells[idx] && !locked) {
        progress.cells[idx] = '';
        progress.wrongIndices = progress.wrongIndices.filter((i) => i !== idx);
        audio.playDelete();
        saveStore(store);
        renderBoardAndClues();
      } else {
        moveInWord(-1);
        const prevIdx = toIndex(activeRow, activeCol, meta.size);
        const prevLocked =
          progress.verifiedIndices.includes(prevIdx) ||
          progress.revealedIndices.includes(prevIdx);
        if (!prevLocked && progress.cells[prevIdx]) {
          progress.cells[prevIdx] = '';
          progress.wrongIndices = progress.wrongIndices.filter((i) => i !== prevIdx);
        }
        audio.playDelete();
        saveStore(store);
        renderBoardAndClues();
      }
      return;
    }

    if (/^[a-z]$/.test(key)) {
      const nextLetter = key.toUpperCase();
      let changed = false;
      if (!locked && progress.cells[idx] !== nextLetter) {
        progress.cells[idx] = nextLetter;
        progress.wrongIndices = progress.wrongIndices.filter((i) => i !== idx);
        saveStore(store);
        changed = true;
      }
      audio.playKeyTap();
      moveInWord(1, true);
      renderBoardAndClues();

      if (changed && isBoardFilled(meta.mask, progress.cells)) {
        await runCheck(undefined, true);
      }
    }
  }

  renderAcrossSkeleton(boardEl);
  buildDailyKeyboard(keyboardEl, KEYBOARD_ROWS, (key) => {
    audio.unlock();
    void handleKeyInput(key);
  });
  syncMuteButton(muteBtn, audio.isMuted());
  updateControlButtons();

  $('across-prev-clue')?.addEventListener('click', () => stepClue(-1));
  $('across-next-clue')?.addEventListener('click', () => stepClue(1));
  $('across-help-btn')?.addEventListener('click', () => modals.openModal(helpModal));
  $('across-stats-btn')?.addEventListener('click', () =>
    modals.openModal(statsModal, updateStatsModal)
  );

  checkWordBtn?.addEventListener('click', () => {
    if (!meta) return;
    audio.unlock();
    const word = getWordIndices(meta.mask, activeRow, activeCol, direction);
    void runCheck(word);
  });

  checkAllBtn?.addEventListener('click', () => {
    audio.unlock();
    void runCheck();
  });

  revealBtn?.addEventListener('click', () => {
    if (!meta || !progress) return;
    audio.unlock();
    const idx = toIndex(activeRow, activeCol, meta.size);
    if (progress.verifiedIndices.includes(idx) || progress.revealedIndices.includes(idx)) {
      showToast('Square already verified');
      return;
    }
    void runReveal([idx]);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && progress && progress.status === 'playing') {
      saveStore(store);
    }
  });

  muteBtn?.addEventListener('click', () => {
    store.settings.muted = audio.toggleMute();
    saveStore(store);
    syncMuteButton(muteBtn, audio.isMuted());
  });

  shareBtn?.addEventListener('click', () => {
    if (!meta || !progress) return;
    void copyShareText(buildShareText(progress, meta.mask), showToast);
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && modals.isAnyOpen()) {
      modals.closeAll();
      return;
    }
    if (modals.isAnyOpen()) return;

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Tab') {
      e.preventDefault();
      stepClue(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key === ' ') {
      if (isFocusedOnInteractiveControl(e.target, '.across-cell, .daily-key')) return;
      e.preventDefault();
      selectCell(activeRow, activeCol);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (direction !== 'across') selectCell(activeRow, activeCol, 'across');
      else moveSpatial(0, 1);
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (direction !== 'across') selectCell(activeRow, activeCol, 'across');
      else moveSpatial(0, -1);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (direction !== 'down') selectCell(activeRow, activeCol, 'down');
      else moveSpatial(1, 0);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (direction !== 'down') selectCell(activeRow, activeCol, 'down');
      else moveSpatial(-1, 0);
      return;
    }

    const lower = e.key.toLowerCase();
    if (lower === 'backspace' || /^[a-z]$/.test(lower)) {
      e.preventDefault();
      audio.unlock();
      void handleKeyInput(lower);
    }
  });

  window.setInterval(() => {
    if (statsModal && !statsModal.hidden && countdownEl) {
      countdownEl.textContent = formatCountdownToMidnight();
    }
    if (
      progress &&
      progress.status === 'playing' &&
      !document.hidden &&
      !modals.isAnyOpen()
    ) {
      progress.elapsedSeconds += 1;
      if (timerEl) timerEl.textContent = formatDuration(progress.elapsedSeconds);
      if (progress.elapsedSeconds % 5 === 0) saveStore(store);
    }
  }, 1000);

  const today = getLocalDateString();
  meta = await fetchAcrossMeta(today);
  progress = getOrCreateDailyProgress(store, meta);

  const built = buildAcrossBoardDOM(boardEl, meta, (r, c) => {
    audio.unlock();
    selectCell(r, c);
  });
  cellEls = built.cellEls;
  cellNumbers = built.cellNumbers;
  clueItemEls = buildAcrossCluesDOM(acrossCluesEl, downCluesEl, meta, (clue) => {
    audio.unlock();
    selectClue(clue);
  });

  const firstClue = meta.clues.across[0] ?? meta.clues.down[0];
  if (firstClue) {
    direction = firstClue.direction;
    activeRow = firstClue.row;
    activeCol = firstClue.col;
  }

  renderBoardAndClues();
  setDailyHeaderMeta(puzzleMetaEl, sourceBadgeEl, progress.puzzleNumber, progress.date, progress.source);

  if (timerEl) timerEl.textContent = formatDuration(progress.elapsedSeconds);

  if (progress.status === 'solved') {
    window.setTimeout(() => modals.openModal(statsModal, updateStatsModal), 450);
  }
}
