import type { AcrossProgress, ClueEntry, Direction } from './types';

export const GRID_SIZE = 5;

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getAcrossPuzzleNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const currentUtc = Date.UTC(y, (m || 1) - 1, d || 1);
  const launchUtc = Date.UTC(2026, 11, 1); // Launch epoch 2026-12-01
  return Math.max(1, Math.floor((currentUtc - launchUtc) / 86_400_000) + 1);
}

export function isPlayable(mask: readonly string[], row: number, col: number): boolean {
  if (row < 0 || col < 0 || row >= mask.length || col >= mask[row].length) return false;
  return mask[row][col] !== '#';
}

export function toIndex(row: number, col: number, size = GRID_SIZE): number {
  return row * size + col;
}

export function fromIndex(index: number, size = GRID_SIZE): { row: number; col: number } {
  return { row: Math.floor(index / size), col: index % size };
}

/** Computes standard crossword clue numbers (1-based) for each cell index. */
export function computeCellNumbers(mask: readonly string[]): Map<number, number> {
  const size = mask.length;
  const numbers = new Map<number, number>();
  let nextNum = 1;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isPlayable(mask, r, c)) continue;
      const startsAcross =
        !isPlayable(mask, r, c - 1) && isPlayable(mask, r, c + 1);
      const startsDown =
        !isPlayable(mask, r - 1, c) && isPlayable(mask, r + 1, c);
      if (startsAcross || startsDown) {
        numbers.set(toIndex(r, c, size), nextNum++);
      }
    }
  }
  return numbers;
}

/** Returns all cell indices belonging to the word passing through (row, col) in `dir`. */
export function getWordIndices(
  mask: readonly string[],
  row: number,
  col: number,
  dir: Direction
): number[] {
  const size = mask.length;
  if (!isPlayable(mask, row, col)) return [];

  let r = row;
  let c = col;
  if (dir === 'across') {
    while (isPlayable(mask, r, c - 1)) c--;
  } else {
    while (isPlayable(mask, r - 1, c)) r--;
  }

  const indices: number[] = [];
  while (isPlayable(mask, r, c)) {
    indices.push(toIndex(r, c, size));
    if (dir === 'across') c++;
    else r++;
  }
  return indices;
}

export function findClueForCell(
  clues: { across: readonly ClueEntry[]; down: readonly ClueEntry[] },
  row: number,
  col: number,
  dir: Direction
): ClueEntry | null {
  const list = dir === 'across' ? clues.across : clues.down;
  for (const clue of list) {
    if (dir === 'across') {
      if (clue.row === row && col >= clue.col && col < clue.col + clue.length) {
        return clue;
      }
    } else if (clue.col === col && row >= clue.row && row < clue.row + clue.length) {
      return clue;
    }
  }
  return null;
}

export function getClueIndices(clue: ClueEntry, size = GRID_SIZE): number[] {
  const indices: number[] = [];
  for (let i = 0; i < clue.length; i++) {
    const r = clue.direction === 'across' ? clue.row : clue.row + i;
    const c = clue.direction === 'across' ? clue.col + i : clue.col;
    indices.push(toIndex(r, c, size));
  }
  return indices;
}

export function isClueFilled(clue: ClueEntry, cells: readonly string[], size = GRID_SIZE): boolean {
  return getClueIndices(clue, size).every((idx) => Boolean(cells[idx]));
}

export function isBoardFilled(mask: readonly string[], cells: readonly string[]): boolean {
  const size = mask.length;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isPlayable(mask, r, c) && !cells[toIndex(r, c, size)]) {
        return false;
      }
    }
  }
  return true;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function buildShareText(progress: AcrossProgress, mask: readonly string[]): string {
  const timeStr = formatDuration(progress.elapsedSeconds);
  const tag = progress.assisted ? ' (assisted)' : '';
  const header = `Across #${progress.puzzleNumber} · ${timeStr}${tag}`;

  const revealedSet = new Set(progress.revealedIndices);
  const grid = mask
    .map((rowStr, r) =>
      rowStr
        .split('')
        .map((ch, c) => {
          if (ch === '#') return '⬛';
          const idx = toIndex(r, c, mask.length);
          return revealedSet.has(idx) ? '🟦' : '🟩';
        })
        .join('')
    )
    .join('\n');

  return `${header}\n\n${grid}`;
}
