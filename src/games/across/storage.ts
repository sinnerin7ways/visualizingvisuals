import {
  advanceDailyStreak,
  DAILY_GAME_STORAGE_KEYS,
  readLocalStore,
  shouldReuseDailyProgress,
  writeLocalStore,
} from '../dailyShared';
import type { AcrossPuzzleMeta, AcrossProgress, AcrossStore } from './types';

const STORAGE_KEY = DAILY_GAME_STORAGE_KEYS.across;

function createDefaultStore(): AcrossStore {
  return {
    version: 1,
    daily: null,
    stats: {
      solved: 0,
      currentStreak: 0,
      maxStreak: 0,
      bestSeconds: null,
      totalSeconds: 0,
      lastSolvedDate: null,
    },
    settings: { muted: false },
  };
}

export function loadStore(): AcrossStore {
  return readLocalStore(STORAGE_KEY, createDefaultStore, (parsed) => ({
    version: 1,
    daily: parsed.daily ?? null,
    stats: {
      solved: Number(parsed.stats?.solved) || 0,
      currentStreak: Number(parsed.stats?.currentStreak) || 0,
      maxStreak: Number(parsed.stats?.maxStreak) || 0,
      bestSeconds:
        typeof parsed.stats?.bestSeconds === 'number'
          ? parsed.stats.bestSeconds
          : null,
      totalSeconds: Number(parsed.stats?.totalSeconds) || 0,
      lastSolvedDate:
        typeof parsed.stats?.lastSolvedDate === 'string'
          ? parsed.stats.lastSolvedDate
          : null,
    },
    settings: { muted: Boolean(parsed.settings?.muted) },
  }));
}

export function saveStore(store: AcrossStore): void {
  writeLocalStore(STORAGE_KEY, store);
}

export function getOrCreateDailyProgress(
  store: AcrossStore,
  meta: AcrossPuzzleMeta
): AcrossProgress {
  const totalCells = meta.size * meta.size;
  const existing = store.daily;

  if (
    existing &&
    existing.cells.length === totalCells &&
    shouldReuseDailyProgress(existing, meta, (e) => e.cells.some(Boolean))
  ) {
    return existing;
  }

  const fresh: AcrossProgress = {
    date: meta.date,
    puzzleNumber: meta.puzzleNumber,
    source: meta.source,
    cells: new Array(totalCells).fill(''),
    wrongIndices: [],
    verifiedIndices: [],
    revealedIndices: [],
    elapsedSeconds: 0,
    assisted: false,
    status: 'playing',
  };
  store.daily = fresh;
  saveStore(store);
  return fresh;
}

export function recordSolve(
  store: AcrossStore,
  date: string,
  elapsedSeconds: number
): void {
  if (store.stats.lastSolvedDate === date) return;

  const safeSeconds = Math.max(1, elapsedSeconds);
  store.stats.solved += 1;
  store.stats.totalSeconds += safeSeconds;
  store.stats.bestSeconds =
    store.stats.bestSeconds === null
      ? safeSeconds
      : Math.min(store.stats.bestSeconds, safeSeconds);

  const streak = advanceDailyStreak(
    store.stats.lastSolvedDate,
    date,
    store.stats.currentStreak,
    store.stats.maxStreak,
    true
  );
  store.stats.currentStreak = streak.currentStreak;
  store.stats.maxStreak = streak.maxStreak;
  store.stats.lastSolvedDate = date;
  saveStore(store);
}
