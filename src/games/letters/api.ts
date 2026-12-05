import {
  evaluateGuess,
  FALLBACK_SOLUTIONS,
  getDaysSinceLaunch,
  getLocalFallbackSolution,
  MAX_GUESSES,
  WORD_LENGTH,
} from './engine';
import type { DailyMeta, GuessResult, PuzzleSource } from './types';

const WORKER_BASE_URL = (import.meta.env.PUBLIC_DAILY_GAMES_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

let cachedDictionary: Set<string> | null = null;

export async function loadDictionary(): Promise<Set<string>> {
  if (cachedDictionary) return cachedDictionary;

  const words = new Set<string>(FALLBACK_SOLUTIONS);
  try {
    const res = await fetch('/assets/data/letters-words.txt');
    if (res.ok) {
      const text = await res.text();
      for (const line of text.split(/\r?\n/)) {
        const w = line.trim().toLowerCase();
        if (w.length === WORD_LENGTH) words.add(w);
      }
    }
  } catch {
    // Fallback list remains active if dictionary asset fails to load.
  }

  cachedDictionary = words;
  return words;
}

export async function fetchDailyMeta(date: string): Promise<DailyMeta> {
  if (WORKER_BASE_URL) {
    try {
      const res = await fetch(
        `${WORKER_BASE_URL}/letters/meta?date=${encodeURIComponent(date)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (res.ok) {
        const data = (await res.json()) as Partial<DailyMeta>;
        if (
          typeof data.date === 'string' &&
          typeof data.puzzleNumber === 'number'
        ) {
          return {
            date: data.date,
            puzzleNumber: data.puzzleNumber,
            wordLength: data.wordLength ?? WORD_LENGTH,
            maxGuesses: data.maxGuesses ?? MAX_GUESSES,
            source: 'official',
          };
        }
      }
    } catch {
      // Fall through to deterministic local daily mode.
    }
  }

  return {
    date,
    puzzleNumber: getDaysSinceLaunch(date),
    wordLength: WORD_LENGTH,
    maxGuesses: MAX_GUESSES,
    source: 'local',
  };
}

export async function validateGuess(
  date: string,
  guess: string,
  attempt: number,
  source: PuzzleSource
): Promise<GuessResult> {
  if (source === 'official' && WORKER_BASE_URL) {
    const res = await fetch(`${WORKER_BASE_URL}/letters/guess`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ date, guess, attempt }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not validate guess right now.');
    }

    return (await res.json()) as GuessResult;
  }

  // Deterministic local fallback (used when PUBLIC_DAILY_GAMES_URL is not configured)
  const solution = getLocalFallbackSolution(date);
  const states = evaluateGuess(guess, solution);
  const won = states.every((s) => s === 'correct');
  const reveal = won || attempt >= MAX_GUESSES;

  return {
    date,
    puzzleNumber: getDaysSinceLaunch(date),
    guess,
    states,
    won,
    ...(reveal ? { solution } : {}),
  };
}
