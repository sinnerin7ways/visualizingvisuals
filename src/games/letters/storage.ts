import type { DailyMeta, DailyProgress, LettersStats, LettersStore } from './types';

const STORAGE_KEY = 'vv_letters_v1';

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

function isConsecutiveDay(prevDate: string, nextDate: string): boolean {
  const [py, pm, pd] = prevDate.split('-').map(Number);
  const [ny, nm, nd] = nextDate.split('-').map(Number);
  return (
    Date.UTC(ny, (nm || 1) - 1, nd || 1) - Date.UTC(py, (pm || 1) - 1, pd || 1) ===
    86_400_000
  );
}

export function loadStore(): LettersStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultStore();

    const parsed = JSON.parse(raw) as Partial<LettersStore>;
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
  } catch {
    return createDefaultStore();
  }
}

export function saveStore(store: LettersStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function getOrCreateDailyProgress(
  store: LettersStore,
  meta: DailyMeta
): DailyProgress {
  const existing = store.daily;
  if (existing && existing.date === meta.date) {
    if (existing.source === meta.source) {
      existing.puzzleNumber = meta.puzzleNumber;
      return existing;
    }
    if (existing.rows.length > 0) {
      return existing;
    }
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
    const continued =
      store.stats.lastCompletedDate !== null &&
      isConsecutiveDay(store.stats.lastCompletedDate, date);
    store.stats.currentStreak = continued ? store.stats.currentStreak + 1 : 1;
    store.stats.maxStreak = Math.max(
      store.stats.maxStreak,
      store.stats.currentStreak
    );
    store.stats.guessDistribution[Math.min(5, Math.max(0, guessCount - 1))] += 1;
  } else {
    store.stats.currentStreak = 0;
  }

  store.stats.lastCompletedDate = date;
  saveStore(store);
}
