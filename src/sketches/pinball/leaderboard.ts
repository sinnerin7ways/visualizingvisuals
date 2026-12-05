export interface LeaderboardEntry {
  id: string;
  tag: string;
  score: number;
  createdAt: string;
  isLocal?: boolean;
}

const STORAGE_KEY = 'vv_space_pinball_scores_v2';
const LAST_TAG_KEY = 'vv_space_pinball_last_tag_v1';
const MAX_ENTRIES = 10;

const DEFAULT_LIVE_API_URL =
  'https://vv-pinball-leaderboard.pinball-visualization.workers.dev';

/**
 * Live Cloudflare Worker endpoint (overrideable via PUBLIC_PINBALL_LEADERBOARD_URL).
 */
const LIVE_API_URL = (
  import.meta.env.PUBLIC_PINBALL_LEADERBOARD_URL || DEFAULT_LIVE_API_URL
).trim();

const BLOCKED_TAGS = new Set([
  'FUCK', 'SHIT', 'CUNT', 'DICK', 'COCK', 'FAGG', 'NIGG', 'SLUT', 'WHOR',
  'PISS', 'TWAT', 'KYS', 'FUK', 'SHT', 'CNT', 'ASS', 'CUM', 'FAG', 'NIG',
]);

export function sanitizeTag(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

export function validateTag(raw: string): { valid: boolean; tag: string; error?: string } {
  const tag = sanitizeTag(raw);
  if (tag.length < 3 || tag.length > 4) {
    return { valid: false, tag, error: 'Use 3 or 4 letters/numbers.' };
  }
  if (BLOCKED_TAGS.has(tag)) {
    return { valid: false, tag, error: 'Please pick a different tag.' };
  }
  return { valid: true, tag };
}

export function getSavedLastTag(): string {
  try {
    const saved = localStorage.getItem(LAST_TAG_KEY);
    if (saved) {
      const clean = sanitizeTag(saved);
      if (clean.length >= 3) return clean;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return 'AAA';
}

export function saveLastTag(tag: string): void {
  try {
    localStorage.setItem(LAST_TAG_KEY, sanitizeTag(tag));
  } catch {
    // Ignore storage errors
  }
}

export function isLiveBackendConfigured(): boolean {
  return LIVE_API_URL.length > 0;
}

function readLocalEntries(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LeaderboardEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.tag === 'string' &&
        typeof item.score === 'number'
    );
  } catch {
    return [];
  }
}

function writeLocalEntries(entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeAndSort(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const byId = new Map<string, LeaderboardEntry>();
  for (const e of entries) {
    byId.set(e.id, e);
  }
  return Array.from(byId.values())
    .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt))
    .slice(0, MAX_ENTRIES);
}

export function qualifiesForLeaderboard(
  score: number,
  entries: readonly LeaderboardEntry[]
): boolean {
  if (score <= 0) return false;
  if (entries.length < MAX_ENTRIES) return true;
  return score > entries[entries.length - 1].score;
}

export async function fetchLeaderboard(): Promise<{
  entries: LeaderboardEntry[];
  source: 'live' | 'local';
}> {
  if (LIVE_API_URL) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${LIVE_API_URL.replace(/\/$/, '')}/scores`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as { entries?: LeaderboardEntry[] };
        if (Array.isArray(data.entries)) {
          return { entries: mergeAndSort(data.entries), source: 'live' };
        }
      }
    } catch {
      // Fall back gracefully to local cache if offline
    }
  }

  return { entries: mergeAndSort(readLocalEntries()), source: 'local' };
}

export async function submitLeaderboardScore(
  rawTag: string,
  score: number
): Promise<{
  entries: LeaderboardEntry[];
  submittedId: string;
  source: 'live' | 'local';
}> {
  const check = validateTag(rawTag);
  if (!check.valid) {
    throw new Error(check.error ?? 'Invalid tag');
  }
  const cleanScore = Math.max(0, Math.floor(score));
  saveLastTag(check.tag);

  if (LIVE_API_URL) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${LIVE_API_URL.replace(/\/$/, '')}/scores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ tag: check.tag, score: cleanScore }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          entries?: LeaderboardEntry[];
          entry?: LeaderboardEntry;
        };
        if (Array.isArray(data.entries)) {
          return {
            entries: mergeAndSort(data.entries),
            submittedId: data.entry?.id ?? '',
            source: 'live',
          };
        }
      }
    } catch {
      // Fall back to local persistence if network fails
    }
  }

  const newEntry: LeaderboardEntry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tag: check.tag,
    score: cleanScore,
    createdAt: new Date().toISOString(),
    isLocal: true,
  };
  const nextLocal = [...readLocalEntries(), newEntry];
  writeLocalEntries(nextLocal);
  return {
    entries: mergeAndSort(nextLocal),
    submittedId: newEntry.id,
    source: 'local',
  };
}
