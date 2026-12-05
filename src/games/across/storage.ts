import type { AcrossPuzzleMeta, AcrossProgress, AcrossStore } from './types';

const STORAGE_KEY = 'vv_across_v1';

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
    settings: {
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

export function loadStore(): AcrossStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultStore();
    const parsed = JSON.parse(raw) as Partial<AcrossStore>;

    return {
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
      settings: {
        muted: Boolean(parsed.settings?.muted),
      },
    };
  } catch {
    return createDefaultStore();
  }
}

export function saveStore(store: AcrossStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function getOrCreateDailyProgress(
  store: AcrossStore,
  meta: AcrossPuzzleMeta
): AcrossProgress {
  const totalCells = meta.size * meta.size;
  const existing = store.daily;

  if (existing && existing.date === meta.date && existing.cells.length === totalCells) {
    if (existing.source === meta.source) {
      existing.puzzleNumber = meta.puzzleNumber;
      return existing;
    }
    if (existing.cells.some(Boolean)) {
      return existing;
    }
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

  store.stats.solved += 1;
  store.stats.totalSeconds += Math.max(1, elapsedSeconds);
  store.stats.bestSeconds =
    store.stats.bestSeconds === null
      ? elapsedSeconds
      : Math.min(store.stats.bestSeconds, elapsedSeconds);

  const continued =
    store.stats.lastSolvedDate !== null &&
    isConsecutiveDay(store.stats.lastSolvedDate, date);
  store.stats.currentStreak = continued ? store.stats.currentStreak + 1 : 1;
  store.stats.maxStreak = Math.max(
    store.stats.maxStreak,
    store.stats.currentStreak
  );
  store.stats.lastSolvedDate = date;
  saveStore(store);
}
