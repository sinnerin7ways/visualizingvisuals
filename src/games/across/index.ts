import {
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
  computeCellNumbers,
  findClueForCell,
  formatDuration,
  fromIndex,
  getClueIndices,
  getWordIndices,
  GRID_SIZE,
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

  const cellEls: HTMLButtonElement[] = [];
  const clueItemEls = new Map<string, HTMLButtonElement>();

  const clueKey = (c: ClueEntry) => `${c.direction}:${c.number}`;

  function updateControlButtons(): void {
    const playing = Boolean(meta && progress && progress.status === 'playing');
    if (controlsEl) controlsEl.hidden = Boolean(progress && progress.status === 'solved');
    const disabled = !playing || isChecking;
    if (checkWordBtn) checkWordBtn.disabled = disabled;
    if (checkAllBtn) checkAllBtn.disabled = disabled;
    if (revealBtn) revealBtn.disabled = disabled;
  }

  function renderLoadingSkeleton(): void {
    const frag = document.createDocumentFragment();
    boardEl!.style.setProperty('--grid-size', String(GRID_SIZE));
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
      const cell = document.createElement('div');
      cell.className = 'across-cell across-cell--skeleton daily-skeleton';
      cell.setAttribute('aria-hidden', 'true');
      frag.appendChild(cell);
    }
    boardEl!.replaceChildren(frag);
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

    // Ensure current direction actually forms a multi-letter word here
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

  function buildBoardDOM(): void {
    if (!meta) return;
    cellNumbers = computeCellNumbers(meta.mask);
    const frag = document.createDocumentFragment();
    cellEls.length = 0;

    boardEl!.style.setProperty('--grid-size', String(meta.size));

    for (let r = 0; r < meta.size; r++) {
      for (let c = 0; c < meta.size; c++) {
        const idx = toIndex(r, c, meta.size);
        const blocked = !isPlayable(meta.mask, r, c);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = blocked ? 'across-cell across-cell--block' : 'across-cell';
        btn.dataset.index = String(idx);

        if (blocked) {
          btn.disabled = true;
          btn.setAttribute('aria-hidden', 'true');
          btn.tabIndex = -1;
        } else {
          const num = cellNumbers.get(idx);
          if (num) {
            const numSpan = document.createElement('span');
            numSpan.className = 'across-cell__num';
            numSpan.setAttribute('aria-hidden', 'true');
            numSpan.textContent = String(num);
            btn.appendChild(numSpan);
          }
          const letterSpan = document.createElement('span');
          letterSpan.className = 'across-cell__letter';
          letterSpan.setAttribute('aria-hidden', 'true');
          btn.appendChild(letterSpan);

          btn.addEventListener('click', () => {
            audio.unlock();
            selectCell(r, c);
          });
        }

        frag.appendChild(btn);
        cellEls.push(btn);
      }
    }
    boardEl!.replaceChildren(frag);
  }

  function buildClueListsDOM(): void {
    if (!meta || !acrossCluesEl || !downCluesEl) return;
    clueItemEls.clear();

    const renderList = (container: HTMLElement, list: readonly ClueEntry[]) => {
      const frag = document.createDocumentFragment();
      for (const clue of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'across-clue-item';

        const num = document.createElement('span');
        num.className = 'across-clue-item__num';
        num.textContent = String(clue.number);

        const text = document.createElement('span');
        text.className = 'across-clue-item__text';
        text.textContent = clue.clue;

        btn.append(num, text);
        btn.addEventListener('click', () => {
          btn.blur();
          audio.unlock();
          selectClue(clue);
        });

        frag.appendChild(btn);
        clueItemEls.set(clueKey(clue), btn);
      }
      container.replaceChildren(frag);
    };

    renderList(acrossCluesEl, meta.clues.across);
    renderList(downCluesEl, meta.clues.down);
  }

  function buildKeyboardDOM(): void {
    const frag = document.createDocumentFragment();
    for (const rowKeys of KEYBOARD_ROWS) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'daily-kb-row';

      for (const key of rowKeys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          key === 'backspace' ? 'daily-key daily-key--wide' : 'daily-key';
        btn.textContent = key === 'backspace' ? '⌫' : key.toUpperCase();
        btn.setAttribute(
          'aria-label',
          key === 'backspace' ? 'Delete letter' : key.toUpperCase()
        );
        btn.addEventListener('click', () => {
          btn.blur();
          audio.unlock();
          void handleKeyInput(key);
        });
        rowDiv.appendChild(btn);
      }
      frag.appendChild(rowDiv);
    }
    keyboardEl!.replaceChildren(frag);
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

  function updateStatsModal(): void {
    const { stats } = store;
    const avgSec = stats.solved > 0 ? Math.round(stats.totalSeconds / stats.solved) : 0;

    const pairs: [string, string | number][] = [
      ['across-stat-solved', stats.solved],
      ['across-stat-streak', stats.currentStreak],
      ['across-stat-best', stats.bestSeconds !== null ? formatDuration(stats.bestSeconds) : '—'],
      ['across-stat-avg', stats.solved > 0 ? formatDuration(avgSec) : '—'],
    ];
    for (const [id, val] of pairs) {
      const el = $(id);
      if (el) el.textContent = String(val);
    }

    if (solveBannerEl) {
      if (progress?.status === 'solved') {
        const strong = document.createElement('strong');
        strong.textContent = formatDuration(progress.elapsedSeconds);
        solveBannerEl.replaceChildren(
          document.createTextNode(
            progress.assisted ? 'Completed (assisted) in ' : 'Solved cleanly in '
          ),
          strong
        );
        solveBannerEl.hidden = false;
      } else {
        solveBannerEl.hidden = true;
      }
    }

    if (shareBtn) shareBtn.hidden = progress?.status !== 'solved';
    if (countdownEl) countdownEl.textContent = formatCountdownToMidnight();
  }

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

  renderLoadingSkeleton();
  buildKeyboardDOM();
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
      if (isFocusedOnInteractiveControl(e.target, '.across-cell, .daily-key')) {
        return;
      }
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

  // Pause-aware solve timer + modal countdown ticker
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

  // Load today's puzzle
  const today = getLocalDateString();
  meta = await fetchAcrossMeta(today);
  progress = getOrCreateDailyProgress(store, meta);

  buildBoardDOM();
  buildClueListsDOM();

  const firstClue = meta.clues.across[0] ?? meta.clues.down[0];
  if (firstClue) {
    direction = firstClue.direction;
    activeRow = firstClue.row;
    activeCol = firstClue.col;
  }

  renderBoardAndClues();
  setDailyHeaderMeta(puzzleMetaEl, sourceBadgeEl, progress.puzzleNumber, progress.date, progress.source);

  if (timerEl) {
    timerEl.textContent = formatDuration(progress.elapsedSeconds);
  }

  if (progress.status === 'solved') {
    window.setTimeout(() => modals.openModal(statsModal, updateStatsModal), 450);
  }
}
