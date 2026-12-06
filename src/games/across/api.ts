import { fetchDailyMetaJson, postDailyJson } from '../dailyShared';
import {
  buildPuzzleMeta,
  evaluateGrid,
  revealFromPuzzle,
  selectPuzzleForDate,
} from './puzzles';
import type {
  AcrossCheckResult,
  AcrossPuzzleMeta,
  AcrossRevealResult,
  PuzzleSource,
} from './types';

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

  return revealFromPuzzle(selectPuzzleForDate(date), date, indices);
}
