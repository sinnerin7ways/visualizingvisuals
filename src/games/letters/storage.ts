import {
  advanceDailyStreak,
  DAILY_GAME_STORAGE_KEYS,
  readLocalStore,
  shouldReuseDailyProgress,
  writeLocalStore,
} from '../dailyShared';
import type { DailyMeta, DailyProgress, LettersStats, LettersStore } from './types';

const STORAGE_KEY = DAILY_GAME_STORAGE_KEYS.letters;

function createDefaultStore(): LettersStore {
  return {
    version: 1,
    daily: null,
    stats: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
      lastCompletedDate: null,
      guessDistribution: [0, 0, 0, 0, 0, 0],
    },
    settings: {
      hardMode: false,
      highContrast: false,
      muted: false,
    },
  };
}

export function loadStore(): LettersStore {
  return readLocalStore(STORAGE_KEY, createDefaultStore, (parsed) => {
    const dist = Array.isArray(parsed.stats?.guessDistribution)
      ? parsed.stats.guessDistribution
      : [];
    const guessDistribution = Array.from(
      { length: 6 },
      (_, i) => Number(dist[i]) || 0
    ) as LettersStats['guessDistribution'];

    return {
      version: 1,
      daily: parsed.daily ?? null,
      stats: {
        played: Number(parsed.stats?.played) || 0,
        won: Number(parsed.stats?.won) || 0,
        currentStreak: Number(parsed.stats?.currentStreak) || 0,
        maxStreak: Number(parsed.stats?.maxStreak) || 0,
        lastCompletedDate:
          typeof parsed.stats?.lastCompletedDate === 'string'
            ? parsed.stats.lastCompletedDate
            : null,
        guessDistribution,
      },
      settings: {
        hardMode: Boolean(parsed.settings?.hardMode),
        highContrast: Boolean(parsed.settings?.highContrast),
        muted: Boolean(parsed.settings?.muted),
      },
    };
  });
}

export function saveStore(store: LettersStore): void {
  writeLocalStore(STORAGE_KEY, store);
}

export function getOrCreateDailyProgress(
  store: LettersStore,
  meta: DailyMeta
): DailyProgress {
  if (shouldReuseDailyProgress(store.daily, meta, (e) => e.rows.length > 0)) {
    return store.daily;
  }

  const fresh: DailyProgress = {
    date: meta.date,
    puzzleNumber: meta.puzzleNumber,
    source: meta.source,
    rows: [],
    status: 'playing',
    hardMode: store.settings.hardMode,
  };
  store.daily = fresh;
  saveStore(store);
  return fresh;
}

export function recordGameResult(
  store: LettersStore,
  date: string,
  won: boolean,
  guessCount: number
): void {
  if (store.stats.lastCompletedDate === date) return;

  store.stats.played += 1;
  if (won) {
    store.stats.won += 1;
    store.stats.guessDistribution[Math.min(5, Math.max(0, guessCount - 1))] += 1;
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
