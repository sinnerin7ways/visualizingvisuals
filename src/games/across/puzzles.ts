import { createPrng, hashStringToUint32 } from '../../sketches/prng';
import { computeCellNumbers, getAcrossPuzzleNumber, isPlayable, toIndex } from './engine';
import { ACROSS_PUZZLES, type AcrossPuzzleDef } from './puzzleBank';
import type {
  AcrossCheckResult,
  AcrossPuzzleMeta,
  AcrossRevealResult,
  ClueEntry,
  PuzzleSource,
} from './types';

export { ACROSS_PUZZLES, type AcrossPuzzleDef };

export function selectPuzzleForDate(dateStr: string): AcrossPuzzleDef {
  const prng = createPrng(hashStringToUint32(`vv-across:${dateStr}`));
  return prng.pick(ACROSS_PUZZLES);
}

export function buildPuzzleMeta(
  puzzle: AcrossPuzzleDef,
  dateStr: string,
  source: PuzzleSource
): AcrossPuzzleMeta {
  const size = puzzle.grid.length;
  const mask = puzzle.grid.map((row) =>
    row
      .split('')
      .map((ch) => (ch === '#' ? '#' : '.'))
      .join('')
  );
  const numbers = computeCellNumbers(mask);

  const across: ClueEntry[] = [];
  const down: ClueEntry[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isPlayable(mask, r, c)) continue;
      const num = numbers.get(toIndex(r, c, size));
      if (!num) continue;

      if (!isPlayable(mask, r, c - 1) && isPlayable(mask, r, c + 1)) {
        let word = '';
        let cc = c;
        while (isPlayable(mask, r, cc)) {
          word += puzzle.grid[r][cc];
          cc++;
        }
        across.push({
          number: num,
          direction: 'across',
          clue: puzzle.acrossClues[word] ?? 'Five-letter word',
          row: r,
          col: c,
          length: word.length,
        });
      }

      if (!isPlayable(mask, r - 1, c) && isPlayable(mask, r + 1, c)) {
        let word = '';
        let rr = r;
        while (isPlayable(mask, rr, c)) {
          word += puzzle.grid[rr][c];
          rr++;
        }
        down.push({
          number: num,
          direction: 'down',
          clue: puzzle.downClues[word] ?? 'Five-letter word',
          row: r,
          col: c,
          length: word.length,
        });
      }
    }
  }

  return {
    date: dateStr,
    puzzleNumber: getAcrossPuzzleNumber(dateStr),
    size,
    mask,
    clues: { across, down },
    source,
  };
}

export function evaluateGrid(
  puzzle: AcrossPuzzleDef,
  dateStr: string,
  cells: readonly string[],
  checkIndices?: readonly number[]
): AcrossCheckResult {
  const size = puzzle.grid.length;
  const targetSet = checkIndices ? new Set(checkIndices) : null;
  const wrongIndices: number[] = [];
  const verifiedIndices: number[] = [];
  let allCorrect = true;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const expected = puzzle.grid[r][c];
      if (expected === '#') continue;
      const idx = toIndex(r, c, size);
      const actual = (cells[idx] ?? '').trim().toUpperCase();
      if (actual !== expected) allCorrect = false;

      if (targetSet && !targetSet.has(idx)) continue;
      if (!actual) continue;

      if (actual === expected) {
        verifiedIndices.push(idx);
      } else {
        wrongIndices.push(idx);
      }
    }
  }

  return {
    date: dateStr,
    solved: allCorrect,
    wrongIndices,
    verifiedIndices,
  };
}

export function revealFromPuzzle(
  puzzle: AcrossPuzzleDef,
  dateStr: string,
  indices: readonly number[]
): AcrossRevealResult {
  const size = puzzle.grid.length;
  const revealed: Record<number, string> = {};

  for (const idx of indices) {
    const r = Math.floor(idx / size);
    const c = idx % size;
    if (r >= 0 && r < size && c >= 0 && c < size && puzzle.grid[r][c] !== '#') {
      revealed[idx] = puzzle.grid[r][c];
    }
  }

  return { date: dateStr, revealed };
}
