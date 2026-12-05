import { createPrng, hashStringToUint32 } from '../../sketches/prng';
import type { DailyProgress, EvaluatedRow, TileState } from './types';

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;

const KEY_PRIORITY: Record<TileState, number> = {
  absent: 1,
  present: 2,
  correct: 3,
};

export const FALLBACK_SOLUTIONS: readonly string[] = [
  'amber', 'apple', 'beach', 'bloom', 'board', 'brain', 'brave', 'brick', 'chair', 'chalk',
  'charm', 'clear', 'clock', 'cloud', 'comet', 'coral', 'craft', 'crane', 'crisp', 'crown',
  'curve', 'cycle', 'daily', 'delta', 'dream', 'drift', 'eagle', 'earth', 'ember', 'field',
  'flame', 'flare', 'flash', 'float', 'flute', 'focus', 'forge', 'frame', 'fresh', 'frost',
  'glade', 'glass', 'gleam', 'glide', 'globe', 'glyph', 'grace', 'grain', 'graph', 'green',
  'grove', 'heart', 'helix', 'honey', 'house', 'ivory', 'jewel', 'laser', 'lemon', 'light',
  'lilac', 'logic', 'lotus', 'lumen', 'lunar', 'lyric', 'magic', 'maple', 'match', 'medal',
  'melon', 'metal', 'mocha', 'model', 'motif', 'music', 'nexus', 'night', 'noble', 'north',
  'novel', 'ocean', 'olive', 'opera', 'optic', 'orbit', 'otter', 'ozone', 'paint', 'paper',
  'patch', 'peace', 'peach', 'pearl', 'petal', 'phase', 'piano', 'pilot', 'pixel', 'place',
  'plane', 'plant', 'plate', 'plaza', 'plume', 'point', 'poise', 'polar', 'power', 'prism',
  'pulse', 'quark', 'quart', 'queen', 'quest', 'queue', 'quick', 'quiet', 'quilt', 'radar',
];

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysSinceLaunch(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const currentUtc = Date.UTC(y, (m || 1) - 1, d || 1);
  const launchUtc = Date.UTC(2021, 5, 19);
  return Math.max(1, Math.floor((currentUtc - launchUtc) / 86_400_000));
}

export function getLocalFallbackSolution(dateStr: string): string {
  const prng = createPrng(hashStringToUint32(`vv-letters:${dateStr}`));
  return prng.pick(FALLBACK_SOLUTIONS);
}

/** Exact two-pass duplicate-letter evaluation. */
export function evaluateGuess(guess: string, solution: string): TileState[] {
  const states: TileState[] = new Array(WORD_LENGTH).fill('absent');
  const remaining = new Map<string, number>();

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === solution[i]) {
      states[i] = 'correct';
    } else {
      const ch = solution[i];
      remaining.set(ch, (remaining.get(ch) ?? 0) + 1);
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (states[i] === 'correct') continue;
    const ch = guess[i];
    const count = remaining.get(ch) ?? 0;
    if (count > 0) {
      states[i] = 'present';
      remaining.set(ch, count - 1);
    }
  }

  return states;
}

export function validateHardMode(
  guess: string,
  previousRows: readonly EvaluatedRow[]
): string | null {
  if (previousRows.length === 0) return null;
  const last = previousRows[previousRows.length - 1];

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (last.states[i] === 'correct' && guess[i] !== last.guess[i]) {
      const ordinal = ['1st', '2nd', '3rd', '4th', '5th'][i];
      return `${ordinal} letter must be ${last.guess[i].toUpperCase()}`;
    }
  }

  const requiredCounts = new Map<string, number>();
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (last.states[i] === 'correct' || last.states[i] === 'present') {
      const ch = last.guess[i];
      requiredCounts.set(ch, (requiredCounts.get(ch) ?? 0) + 1);
    }
  }

  const guessCounts = new Map<string, number>();
  for (const ch of guess) {
    guessCounts.set(ch, (guessCounts.get(ch) ?? 0) + 1);
  }

  for (const [ch, needed] of requiredCounts) {
    if ((guessCounts.get(ch) ?? 0) < needed) {
      return `Guess must contain ${ch.toUpperCase()}`;
    }
  }

  return null;
}

export function mergeKeyStates(rows: readonly EvaluatedRow[]): Map<string, TileState> {
  const map = new Map<string, TileState>();
  for (const row of rows) {
    for (let i = 0; i < row.guess.length; i++) {
      const ch = row.guess[i];
      const next = row.states[i];
      const prev = map.get(ch);
      if (!prev || KEY_PRIORITY[next] > KEY_PRIORITY[prev]) {
        map.set(ch, next);
      }
    }
  }
  return map;
}

export function buildShareText(progress: DailyProgress, highContrast: boolean): string {
  const score =
    progress.status === 'won'
      ? `${progress.rows.length}/${MAX_GUESSES}`
      : `X/${MAX_GUESSES}`;
  const hardMark = progress.hardMode ? '*' : '';
  const header = `Letters #${progress.puzzleNumber} ${score}${hardMark}`;

  const grid = progress.rows
    .map((row) =>
      row.states
        .map((state) => {
          if (state === 'correct') return highContrast ? '🟦' : '🟩';
          if (state === 'present') return highContrast ? '🟧' : '🟨';
          return '⬛';
        })
        .join('')
    )
    .join('\n');

  return `${header}\n\n${grid}`;
}
