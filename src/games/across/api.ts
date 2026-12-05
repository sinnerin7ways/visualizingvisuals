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

const WORKER_BASE_URL = (import.meta.env.PUBLIC_DAILY_GAMES_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

export async function fetchAcrossMeta(date: string): Promise<AcrossPuzzleMeta> {
  if (WORKER_BASE_URL) {
    try {
      const res = await fetch(
        `${WORKER_BASE_URL}/across/meta?date=${encodeURIComponent(date)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (res.ok) {
        const data = (await res.json()) as Partial<AcrossPuzzleMeta>;
        if (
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
      }
    } catch {
      // Fall through to local daily mode.
    }
  }

  return buildPuzzleMeta(selectPuzzleForDate(date), date, 'local');
}

export async function checkAcrossCells(
  date: string,
  cells: readonly string[],
  source: PuzzleSource,
  indices?: readonly number[]
): Promise<AcrossCheckResult> {
  if (source === 'official' && WORKER_BASE_URL) {
    const res = await fetch(`${WORKER_BASE_URL}/across/check`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ date, cells, indices }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not check puzzle right now.');
    }

    return (await res.json()) as AcrossCheckResult;
  }

  return evaluateGrid(selectPuzzleForDate(date), date, cells, indices);
}

export async function revealAcrossCells(
  date: string,
  indices: readonly number[],
  source: PuzzleSource
): Promise<AcrossRevealResult> {
  if (source === 'official' && WORKER_BASE_URL) {
    const res = await fetch(`${WORKER_BASE_URL}/across/reveal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ date, indices }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not reveal letters right now.');
    }

    return (await res.json()) as AcrossRevealResult;
  }

  return revealFromPuzzle(selectPuzzleForDate(date), date, indices);
}
