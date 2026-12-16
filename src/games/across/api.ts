import { fetchDailyMetaJson, postDailyJson } from '../dailyShared';
import type {
  AcrossCheckResult,
  AcrossPuzzleMeta,
  AcrossRevealResult,
  PuzzleSource,
} from './types';

let localPuzzlesPromise: Promise<typeof import('./puzzles')> | null = null;

/**
 * Lazily loads the local crossword generator & word bank only when the
 * official Worker is unreachable or the user is resuming a local daily puzzle.
 */
function loadLocalPuzzles(): Promise<typeof import('./puzzles')> {
  if (!localPuzzlesPromise) {
    localPuzzlesPromise = import('./puzzles');
  }
  return localPuzzlesPromise;
}

export async function fetchAcrossMeta(date: string): Promise<AcrossPuzzleMeta> {
  const data = await fetchDailyMetaJson<Partial<AcrossPuzzleMeta>>(
    `/across/meta?date=${encodeURIComponent(date)}`
  );
  if (
    data &&
    typeof data.date === 'string' &&
    typeof data.puzzleNumber === 'number' &&
    Array.isArray(data.mask) &&
    data.clues
  ) {
    return {
      date: data.date,
      puzzleNumber: data.puzzleNumber,
      size: data.size ?? data.mask.length,
      mask: data.mask,
      clues: data.clues,
      source: 'official',
    };
  }

  const { buildPuzzleMeta, selectPuzzleForDate } = await loadLocalPuzzles();
  return buildPuzzleMeta(selectPuzzleForDate(date), date, 'local');
}

export async function checkAcrossCells(
  date: string,
  cells: readonly string[],
  source: PuzzleSource,
  indices?: readonly number[]
): Promise<AcrossCheckResult> {
  if (source === 'official') {
    return postDailyJson<AcrossCheckResult>(
      '/across/check',
      { date, cells, indices },
      'Could not check puzzle right now.'
    );
  }

  const { evaluateGrid, selectPuzzleForDate } = await loadLocalPuzzles();
  return evaluateGrid(selectPuzzleForDate(date), date, cells, indices);
}

export async function revealAcrossCells(
  date: string,
  indices: readonly number[],
  source: PuzzleSource
): Promise<AcrossRevealResult> {
  if (source === 'official') {
    return postDailyJson<AcrossRevealResult>(
      '/across/reveal',
      { date, indices },
      'Could not reveal letters right now.'
    );
  }

  const { revealFromPuzzle, selectPuzzleForDate } = await loadLocalPuzzles();
  return revealFromPuzzle(selectPuzzleForDate(date), date, indices);
}
