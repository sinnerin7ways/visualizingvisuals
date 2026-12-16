import {
  advanceDailyStreak,
  DAILY_GAME_STORAGE_KEYS,
  readLocalStore,
  shouldReuseDailyProgress,
  writeLocalStore,
} from '../dailyShared';
import { MAX_MISTAKES } from './engine';
import type { ClustersMeta, ClustersProgress, ClustersStore } from './types';

const STORAGE_KEY = DAILY_GAME_STORAGE_KEYS.clusters;

function createDefaultStore(): ClustersStore {
  return {
    version: 1,
    daily: null,
    stats: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
      perfectGames: 0,
      lastCompletedDate: null,
    },
    settings: { muted: false },
  };
}

export function loadStore(): ClustersStore {
  return readLocalStore(STORAGE_KEY, createDefaultStore, (parsed) => ({
    version: 1,
    daily: parsed.daily ?? null,
    stats: {
      played: Number(parsed.stats?.played) || 0,
      won: Number(parsed.stats?.won) || 0,
      currentStreak: Number(parsed.stats?.currentStreak) || 0,
      maxStreak: Number(parsed.stats?.maxStreak) || 0,
      perfectGames: Number(parsed.stats?.perfectGames) || 0,
      lastCompletedDate:
        typeof parsed.stats?.lastCompletedDate === 'string'
          ? parsed.stats.lastCompletedDate
          : null,
    },
    settings: { muted: Boolean(parsed.settings?.muted) },
  }));
}

export function saveStore(store: ClustersStore): void {
  writeLocalStore(STORAGE_KEY, store);
}

export function getOrCreateDailyProgress(
  store: ClustersStore,
  meta: ClustersMeta
): ClustersProgress {
  if (shouldReuseDailyProgress(store.daily, meta, (e) => e.guessHistory.length > 0)) {
    return store.daily;
  }

  const fresh: ClustersProgress = {
    date: meta.date,
    puzzleNumber: meta.puzzleNumber,
    source: meta.source,
    remainingCards: [...meta.cards],
    solvedGroups: [],
    guessHistory: [],
    mistakesLeft: meta.maxMistakes ?? MAX_MISTAKES,
    status: 'playing',
  };
  store.daily = fresh;
  saveStore(store);
  return fresh;
}

export function recordGameResult(
  store: ClustersStore,
  date: string,
  won: boolean,
  mistakesLeft: number
): void {
  if (store.stats.lastCompletedDate === date) return;

  store.stats.played += 1;
  if (won) {
    store.stats.won += 1;
    if (mistakesLeft === MAX_MISTAKES) {
      store.stats.perfectGames += 1;
    }
  }

  const streak = advanceDailyStreak(
    store.stats.lastCompletedDate,
    date,
    store.stats.currentStreak,
    store.stats.maxStreak,
    won
  );
  store.stats.currentStreak = streak.currentStreak;
  store.stats.maxStreak = streak.maxStreak;
  store.stats.lastCompletedDate = date;
  saveStore(store);
}
