import { fetchDailyMetaJson, postDailyJson } from '../dailyShared';
import { MAX_MISTAKES } from './engine';
import { buildLocalClustersMeta, evaluateLocalClustersGuess } from './puzzles';
import type { ClustersGuessResult, ClustersMeta, PuzzleSource } from './types';

export async function fetchClustersMeta(date: string): Promise<ClustersMeta> {
  const data = await fetchDailyMetaJson<Partial<ClustersMeta>>(
    `/clusters/meta?date=${encodeURIComponent(date)}`
  );
  if (
    data &&
    typeof data.date === 'string' &&
    typeof data.puzzleNumber === 'number' &&
    Array.isArray(data.cards) &&
    data.cards.length === 16
  ) {
    return {
      date: data.date,
      puzzleNumber: data.puzzleNumber,
      cards: data.cards,
      maxMistakes: data.maxMistakes ?? MAX_MISTAKES,
      source: 'official',
    };
  }

  return buildLocalClustersMeta(date);
}

export async function submitClustersGuess(
  date: string,
  words: readonly string[],
  mistakesUsed: number,
  solvedCount: number,
  source: PuzzleSource
): Promise<ClustersGuessResult> {
  if (source === 'official') {
    return postDailyJson<ClustersGuessResult>(
      '/clusters/guess',
      { date, words, mistakesUsed, solvedCount },
      'Could not check selection right now.'
    );
  }

  return evaluateLocalClustersGuess(date, words, mistakesUsed, solvedCount);
}
