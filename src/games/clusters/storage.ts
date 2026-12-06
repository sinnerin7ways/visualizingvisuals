import { isConsecutiveDay } from '../dailyShared';
import { MAX_MISTAKES } from './engine';
import type { ClustersMeta, ClustersProgress, ClustersStore } from './types';

const STORAGE_KEY = 'vv_clusters_v1';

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
    settings: {
      muted: false,
    },
  };
}

export function loadStore(): ClustersStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultStore();
    const parsed = JSON.parse(raw) as Partial<ClustersStore>;

    return {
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
      settings: {
        muted: Boolean(parsed.settings?.muted),
      },
    };
  } catch {
    return createDefaultStore();
  }
}

export function saveStore(store: ClustersStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function getOrCreateDailyProgress(
  store: ClustersStore,
  meta: ClustersMeta
): ClustersProgress {
  const existing = store.daily;
  if (existing && existing.date === meta.date) {
    if (existing.source === meta.source) {
      existing.puzzleNumber = meta.puzzleNumber;
      return existing;
    }
    if (existing.guessHistory.length > 0) {
      return existing;
    }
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
    const continued =
      store.stats.lastCompletedDate !== null &&
      isConsecutiveDay(store.stats.lastCompletedDate, date);
    store.stats.currentStreak = continued ? store.stats.currentStreak + 1 : 1;
    store.stats.maxStreak = Math.max(
      store.stats.maxStreak,
      store.stats.currentStreak
    );
  } else {
    store.stats.currentStreak = 0;
  }

  store.stats.lastCompletedDate = date;
  saveStore(store);
}
