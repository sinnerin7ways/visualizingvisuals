import { formatCountdownToMidnight } from '../dailyShared';
import { computeCellNumbers, formatDuration, GRID_SIZE, isPlayable, toIndex } from './engine';
import type { AcrossProgress, AcrossPuzzleMeta, AcrossStore, ClueEntry } from './types';

export const clueKey = (c: ClueEntry): string => `${c.direction}:${c.number}`;

export function renderAcrossSkeleton(boardEl: HTMLElement): void {
  const frag = document.createDocumentFragment();
  boardEl.style.setProperty('--grid-size', String(GRID_SIZE));
  for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
    const cell = document.createElement('div');
    cell.className = 'across-cell across-cell--skeleton daily-skeleton';
    cell.setAttribute('aria-hidden', 'true');
    frag.appendChild(cell);
  }
  boardEl.replaceChildren(frag);
}

export function buildAcrossBoardDOM(
  boardEl: HTMLElement,
  meta: AcrossPuzzleMeta,
  onSelectCell: (row: number, col: number) => void
): { cellEls: HTMLButtonElement[]; cellNumbers: Map<number, number> } {
  const cellNumbers = computeCellNumbers(meta.mask);
  const frag = document.createDocumentFragment();
  const cellEls: HTMLButtonElement[] = [];

  boardEl.style.setProperty('--grid-size', String(meta.size));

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

        btn.addEventListener('click', () => onSelectCell(r, c));
      }

      frag.appendChild(btn);
      cellEls.push(btn);
    }
  }

  boardEl.replaceChildren(frag);
  return { cellEls, cellNumbers };
}

export function buildAcrossCluesDOM(
  acrossCluesEl: HTMLElement | null,
  downCluesEl: HTMLElement | null,
  meta: AcrossPuzzleMeta,
  onSelectClue: (clue: ClueEntry) => void
): Map<string, HTMLButtonElement> {
  const clueItemEls = new Map<string, HTMLButtonElement>();
  if (!acrossCluesEl || !downCluesEl) return clueItemEls;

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
        onSelectClue(clue);
      });

      frag.appendChild(btn);
      clueItemEls.set(clueKey(clue), btn);
    }
    container.replaceChildren(frag);
  };

  renderList(acrossCluesEl, meta.clues.across);
  renderList(downCluesEl, meta.clues.down);
  return clueItemEls;
}

export function renderAcrossStatsModal(
  store: AcrossStore,
  progress: AcrossProgress | null,
  els: {
    solveBannerEl: HTMLElement | null;
    shareBtn: HTMLElement | null;
    countdownEl: HTMLElement | null;
  }
): void {
  const { stats } = store;
  const avgSec = stats.solved > 0 ? Math.round(stats.totalSeconds / stats.solved) : 0;

  const pairs: [string, string | number][] = [
    ['across-stat-solved', stats.solved],
    ['across-stat-streak', stats.currentStreak],
    ['across-stat-best', stats.bestSeconds !== null ? formatDuration(stats.bestSeconds) : '—'],
    ['across-stat-avg', stats.solved > 0 ? formatDuration(avgSec) : '—'],
  ];
  for (const [id, val] of pairs) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  if (els.solveBannerEl) {
    if (progress?.status === 'solved') {
      const strong = document.createElement('strong');
      strong.textContent = formatDuration(progress.elapsedSeconds);
      els.solveBannerEl.replaceChildren(
        document.createTextNode(
          progress.assisted ? 'Completed (assisted) in ' : 'Solved cleanly in '
        ),
        strong
      );
      els.solveBannerEl.hidden = false;
    } else {
      els.solveBannerEl.hidden = true;
    }
  }

  if (els.shareBtn) els.shareBtn.hidden = progress?.status !== 'solved';
  if (els.countdownEl) els.countdownEl.textContent = formatCountdownToMidnight();
}
