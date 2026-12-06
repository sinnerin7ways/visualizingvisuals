import { ACROSS_PUZZLES, type AcrossPuzzleDef } from '../../src/games/across/puzzleBank';

export type WorkerAcrossPuzzle = AcrossPuzzleDef;

export interface WorkerClueEntry {
  number: number;
  direction: 'across' | 'down';
  clue: string;
  row: number;
  col: number;
  length: number;
}

const PUZZLES: readonly WorkerAcrossPuzzle[] = ACROSS_PUZZLES;

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberryNext(state: number): number {
  let s = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function getAcrossPuzzleForDate(dateStr: string): WorkerAcrossPuzzle {
  const idx = Math.floor(mulberryNext(hashSeed(`vv-across:${dateStr}`)) * PUZZLES.length);
  return PUZZLES[idx];
}

export function getAcrossPuzzleNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const currentUtc = Date.UTC(y, (m || 1) - 1, d || 1);
  const launchUtc = Date.UTC(2026, 11, 1);
  return Math.max(1, Math.floor((currentUtc - launchUtc) / 86_400_000) + 1);
}

export function buildWorkerAcrossMeta(puzzle: WorkerAcrossPuzzle, dateStr: string) {
  const size = puzzle.grid.length;
  const mask = puzzle.grid.map((row) =>
    row
      .split('')
      .map((ch) => (ch === '#' ? '#' : '.'))
      .join('')
  );
  const playable = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < size && c < size && mask[r][c] !== '#';

  const across: WorkerClueEntry[] = [];
  const down: WorkerClueEntry[] = [];
  let num = 1;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!playable(r, c)) continue;
      const startsAcross = !playable(r, c - 1) && playable(r, c + 1);
      const startsDown = !playable(r - 1, c) && playable(r + 1, c);
      if (!startsAcross && !startsDown) continue;
      const clueNum = num++;

      if (startsAcross) {
        let word = '';
        let cc = c;
        while (playable(r, cc)) {
          word += puzzle.grid[r][cc];
          cc++;
        }
        across.push({
          number: clueNum,
          direction: 'across',
          clue: puzzle.acrossClues[word] ?? 'Five-letter word',
          row: r,
          col: c,
          length: word.length,
        });
      }

      if (startsDown) {
        let word = '';
        let rr = r;
        while (playable(rr, c)) {
          word += puzzle.grid[rr][c];
          rr++;
        }
        down.push({
          number: clueNum,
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
    source: 'official' as const,
  };
}

export function checkWorkerAcross(
  puzzle: WorkerAcrossPuzzle,
  dateStr: string,
  cells: readonly string[],
  indices?: readonly number[]
) {
  const size = puzzle.grid.length;
  const filter = indices ? new Set(indices) : null;
  const wrongIndices: number[] = [];
  const verifiedIndices: number[] = [];
  let solved = true;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const expected = puzzle.grid[r][c];
      if (expected === '#') continue;
      const idx = r * size + c;
      const actual = (cells[idx] ?? '').trim().toUpperCase();
      if (actual !== expected) solved = false;
      if (filter && !filter.has(idx)) continue;
      if (!actual) continue;

      if (actual === expected) verifiedIndices.push(idx);
      else wrongIndices.push(idx);
    }
  }

  return { date: dateStr, solved, wrongIndices, verifiedIndices };
}

export function revealWorkerAcross(
  puzzle: WorkerAcrossPuzzle,
  dateStr: string,
  indices: readonly number[]
) {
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
