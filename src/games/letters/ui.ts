import { formatCountdownToMidnight } from '../dailyShared';
import { MAX_GUESSES, WORD_LENGTH } from './engine';
import type { DailyProgress, LettersStore } from './types';

export function buildLettersBoardDOM(boardEl: HTMLElement): {
  rowEls: HTMLDivElement[];
  tileEls: HTMLDivElement[][];
} {
  const frag = document.createDocumentFragment();
  const rowEls: HTMLDivElement[] = [];
  const tileEls: HTMLDivElement[][] = [];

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

  boardEl.replaceChildren(frag);
  return { rowEls, tileEls };
}

export function renderLettersStatsModal(
  store: LettersStore,
  progress: DailyProgress | null,
  els: {
    solutionRevealEl: HTMLElement | null;
    shareBtn: HTMLElement | null;
    countdownEl: HTMLElement | null;
  }
): void {
  const { stats } = store;
  const winPct = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;

  const statPairs: [string, string | number][] = [
    ['letters-stat-played', stats.played],
    ['letters-stat-winpct', `${winPct}%`],
    ['letters-stat-streak', stats.currentStreak],
    ['letters-stat-maxstreak', stats.maxStreak],
  ];
  for (const [id, val] of statPairs) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  const distEl = document.getElementById('letters-distribution');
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

  if (els.solutionRevealEl) {
    const setReveal = (prefix: string, highlight: string) => {
      const strong = document.createElement('strong');
      strong.textContent = highlight;
      els.solutionRevealEl!.replaceChildren(document.createTextNode(prefix), strong);
      els.solutionRevealEl!.hidden = false;
    };

    if (progress?.status === 'lost' && progress.solution) {
      setReveal("Today's word was ", progress.solution.toUpperCase());
    } else if (progress?.status === 'won') {
      setReveal('Solved in ', `${progress.rows.length}/${MAX_GUESSES}`);
    } else {
      els.solutionRevealEl.hidden = true;
    }
  }

  if (els.shareBtn) {
    els.shareBtn.hidden = !(progress && progress.status !== 'playing');
  }
  if (els.countdownEl) {
    els.countdownEl.textContent = formatCountdownToMidnight();
  }
}
