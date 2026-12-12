import { fetchDailyMetaJson, postDailyJson } from '../dailyShared';
import {
  evaluateGuess,
  FALLBACK_SOLUTIONS,
  getDaysSinceLaunch,
  getLocalFallbackSolution,
  MAX_GUESSES,
  WORD_LENGTH,
} from './engine';
import type { DailyMeta, GuessResult, PuzzleSource } from './types';

let cachedDictionary: Set<string> | null = null;
const WORD_RE = /^[a-z]{5}$/;

export async function loadDictionary(): Promise<Set<string>> {
  if (cachedDictionary) return cachedDictionary;

  const words = new Set<string>(FALLBACK_SOLUTIONS);
  let loadedAsset = false;
  try {
    const res = await fetch('/assets/data/letters-words.txt');
    if (res.ok) {
      const text = await res.text();
      for (const line of text.split(/\r?\n/)) {
        const w = line.trim().toLowerCase();
        if (WORD_RE.test(w)) words.add(w);
      }
      loadedAsset = words.size > FALLBACK_SOLUTIONS.length;
    }
  } catch {
    // Fallback list remains active if dictionary asset fails to load.
  }

  if (loadedAsset) {
    cachedDictionary = words;
  }
  return words;
}

export async function fetchDailyMeta(date: string): Promise<DailyMeta> {
  const data = await fetchDailyMetaJson<Partial<DailyMeta>>(
    `/letters/meta?date=${encodeURIComponent(date)}`
  );
  if (data && typeof data.date === 'string' && typeof data.puzzleNumber === 'number') {
    return {
      date: data.date,
      puzzleNumber: data.puzzleNumber,
      wordLength: data.wordLength ?? WORD_LENGTH,
      maxGuesses: data.maxGuesses ?? MAX_GUESSES,
      source: 'official',
    };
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
  if (source === 'official') {
    return postDailyJson<GuessResult>(
      '/letters/guess',
      { date, guess, attempt },
      'Could not validate guess right now.'
    );
  }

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

/**
 * Fallback check for a guess missing from the static client word bank.
 * Only accepts the guess if it exactly matches today's solution (never leaks
 * tile feedback for non-solution unlisted words).
 */
export async function validateUnlistedGuess(
  date: string,
  guess: string,
  attempt: number,
  source: PuzzleSource
): Promise<GuessResult | null> {
  if (source === 'official') {
    try {
      const data = await postDailyJson<{ valid?: boolean; result?: GuessResult }>(
        '/letters/guess-unlisted',
        { date, guess, attempt },
        'Not in word list'
      );
      if (data.valid && data.result) {
        return data.result;
      }
      return null;
    } catch {
      return null;
    }
  }

  const solution = getLocalFallbackSolution(date);
  if (guess !== solution) return null;

  return {
    date,
    puzzleNumber: getDaysSinceLaunch(date),
    guess,
    states: evaluateGuess(guess, solution),
    won: true,
    solution,
  };
}
