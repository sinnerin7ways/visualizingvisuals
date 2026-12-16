import { fetchWithTimeout } from '../lib/workerClient';

export interface LeaderboardEntry {
  id: string;
  tag: string;
  score: number;
  createdAt: string;
  isLocal?: boolean;
}

export type SortOrder = 'desc' | 'asc';

export interface LeaderboardClientOptions {
  /** Unique slug for the game (e.g. 'space-pinball', 'orbital-golf'). */
  gameId: string;
  /** Optional override for localStorage key (preserves legacy keys). */
  storageKey?: string;
  /** Optional list of Cloudflare Worker base URLs to try in order. */
  apiUrls?: readonly string[];
  /** 'desc' for high-score games (default), 'asc' for lowest-time / golf games. */
  sortOrder?: SortOrder;
  maxEntries?: number;
  /** Score formatting for display (defaults to toLocaleString()). */
  formatScore?: (score: number) => string;
}

export interface LeaderboardClient {
  fetch: () => Promise<{ entries: LeaderboardEntry[]; source: 'live' | 'local' }>;
  submit: (
    rawTag: string,
    score: number
  ) => Promise<{
    entries: LeaderboardEntry[];
    submittedId: string;
    source: 'live' | 'local';
  }>;
  qualifies: (score: number, entries: readonly LeaderboardEntry[]) => boolean;
  formatScore: (score: number) => string;
}

const LAST_TAG_KEY = 'vv_arcade_last_tag_v1';
const LEGACY_TAG_KEY = 'vv_space_pinball_last_tag_v1';
const CHAR_WHEEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SLOT4_WHEEL = ' ' + CHAR_WHEEL;

export function normalizeApiBaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/scores$/i, '');
}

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
  return { valid: true, tag };
}

export function getSavedLastTag(): string {
  try {
    const saved =
      localStorage.getItem(LAST_TAG_KEY) ?? localStorage.getItem(LEGACY_TAG_KEY);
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

/**
 * Creates a game-agnostic leaderboard client backed by localStorage
 * with optional live Cloudflare Worker sync.
 */
export function createLeaderboardClient(
  options: LeaderboardClientOptions
): LeaderboardClient {
  const {
    gameId,
    storageKey = `vv_${gameId}_scores_v1`,
    sortOrder = 'desc',
    maxEntries = 10,
    formatScore = (s: number) => s.toLocaleString(),
  } = options;

  const apiCandidates = Array.from(
    new Set((options.apiUrls ?? []).map(normalizeApiBaseUrl).filter((u) => u.length > 0))
  );

  const buildUrl = (baseUrl: string): string => {
    const query = gameId && gameId !== 'space-pinball' ? `?game=${encodeURIComponent(gameId)}` : '';
    return `${baseUrl}/scores${query}`;
  };

  const readLocalEntries = (): LeaderboardEntry[] => {
    try {
      const raw = localStorage.getItem(storageKey);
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
  };

  const writeLocalEntries = (entries: LeaderboardEntry[]): void => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(entries.slice(0, 25)));
    } catch {
      // Ignore storage quota errors
    }
  };

  const mergeAndSort = (entries: LeaderboardEntry[]): LeaderboardEntry[] => {
    const byId = new Map<string, LeaderboardEntry>();
    for (const e of entries) byId.set(e.id, e);
    return Array.from(byId.values())
      .sort((a, b) => {
        const diff = sortOrder === 'desc' ? b.score - a.score : a.score - b.score;
        return diff || a.createdAt.localeCompare(b.createdAt);
      })
      .slice(0, maxEntries);
  };

  const qualifies = (score: number, entries: readonly LeaderboardEntry[]): boolean => {
    if (score <= 0) return false;
    if (entries.length < maxEntries) return true;
    const cutoff = entries[entries.length - 1].score;
    return sortOrder === 'desc' ? score > cutoff : score < cutoff;
  };

  return {
    formatScore,
    qualifies,
    async fetch() {
      for (const baseUrl of apiCandidates) {
        try {
          const res = await fetchWithTimeout(
            buildUrl(baseUrl),
            {
              method: 'GET',
              headers: { Accept: 'application/json' },
            },
            5000
          );
          if (res.ok) {
            const data = (await res.json()) as { entries?: LeaderboardEntry[] };
            if (Array.isArray(data.entries)) {
              return { entries: mergeAndSort(data.entries), source: 'live' };
            }
          }
        } catch {
          // Fall through to next candidate or local storage
        }
      }
      return { entries: mergeAndSort(readLocalEntries()), source: 'local' };
    },
    async submit(rawTag: string, score: number) {
      const check = validateTag(rawTag);
      if (!check.valid) {
        throw new Error(check.error ?? 'Invalid tag');
      }
      const cleanScore = Math.max(0, Math.floor(score));
      saveLastTag(check.tag);

      for (const baseUrl of apiCandidates) {
        try {
          const res = await fetchWithTimeout(
            buildUrl(baseUrl),
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ tag: check.tag, score: cleanScore }),
            },
            5000
          );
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
          // Fall through to local storage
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
    },
  };
}

export interface ArcadeLeaderboardUIOptions {
  emptyText?: string;
  onPlayAgain: () => void;
  onModalOpen?: () => void;
}

export interface ArcadeLeaderboardUI {
  isModalOpen: () => boolean;
  refresh: () => Promise<void>;
  openGameOver: (finalScore: number) => void;
  closeModal: () => void;
  handleKeyDown: (e: KeyboardEvent) => boolean;
  destroy: () => void;
}

/**
 * Wires GameLayout.astro's Top-10 leaderboard list and Game Over 3–4 character
 * initial-picker modal to a LeaderboardClient.
 */
export function createArcadeLeaderboardUI(
  client: LeaderboardClient,
  options: ArcadeLeaderboardUIOptions
): ArcadeLeaderboardUI {
  const { emptyText = 'No scores yet — play to claim #1.', onPlayAgain, onModalOpen } = options;

  const lbListEl = document.getElementById('gameLeaderboardList');
  const lbSourceEl = document.getElementById('gameLeaderboardSource');
  const modalEl = document.getElementById('gameModal');
  const modalScoreEl = document.getElementById('gameModalScore');
  const modalSubtitleEl = document.getElementById('gameModalSubtitle');
  const modalErrorEl = document.getElementById('gameModalError');
  const pickerSectionEl = document.getElementById('gameInitialPicker');
  const slotEls = Array.from(document.querySelectorAll<HTMLElement>('.game-slot__char'));
  const slotButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.game-slot__btn')
  );
  const submitScoreBtn = document.getElementById('submitScoreBtn') as HTMLButtonElement | null;
  const playAgainBtn = document.getElementById('playAgainBtn') as HTMLButtonElement | null;

  let entries: LeaderboardEntry[] = [];
  let highlightedId = '';
  let modalOpen = false;
  let modalQualifies = false;
  let pendingScore = 0;
  let activeSlot = 0;
  let slotChars: [string, string, string, string] = ['A', 'A', 'A', ' '];
  let previousFocus: HTMLElement | null = null;

  const renderSlots = (): void => {
    for (let i = 0; i < 4; i++) {
      const el = slotEls[i];
      if (!el) continue;
      el.textContent = slotChars[i] === ' ' ? '—' : slotChars[i];
      el.parentElement?.classList.toggle('game-slot--active', i === activeSlot);
    }
  };

  const loadSlotsFromTag = (tag: string): void => {
    const clean = sanitizeTag(tag);
    slotChars = [
      clean[0] ?? 'A',
      clean[1] ?? 'A',
      clean[2] ?? 'A',
      clean[3] ?? ' ',
    ];
    activeSlot = clean.length >= 4 ? 3 : clean.length;
    renderSlots();
  };

  const stepSlot = (idx: number, delta: number): void => {
    const wheel = idx === 3 ? SLOT4_WHEEL : CHAR_WHEEL;
    const current = wheel.indexOf(slotChars[idx]);
    const nextIdx = ((current === -1 ? 0 : current) + delta + wheel.length) % wheel.length;
    slotChars[idx] = wheel[nextIdx];
    activeSlot = idx;
    if (modalErrorEl) modalErrorEl.textContent = '';
    renderSlots();
  };

  const renderBoard = (source: 'live' | 'local'): void => {
    if (lbSourceEl) {
      lbSourceEl.textContent = source === 'live' ? 'Live Global' : 'Local Board';
      lbSourceEl.dataset.source = source;
    }
    if (!lbListEl) return;

    lbListEl.innerHTML = '';
    if (entries.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'game-lb__empty';
      empty.textContent = emptyText;
      lbListEl.appendChild(empty);
      return;
    }

    entries.forEach((entry, idx) => {
      const li = document.createElement('li');
      li.className = 'game-lb__row';
      if (idx < 3) li.classList.add(`game-lb__row--top${idx + 1}`);
      if (entry.id === highlightedId) li.classList.add('game-lb__row--highlight');

      const rank = document.createElement('span');
      rank.className = 'game-lb__rank';
      rank.textContent = String(idx + 1).padStart(2, '0');

      const tag = document.createElement('span');
      tag.className = 'game-lb__tag';
      tag.textContent = entry.tag;

      const pts = document.createElement('span');
      pts.className = 'game-lb__score';
      pts.textContent = client.formatScore(entry.score);

      li.append(rank, tag, pts);
      lbListEl.appendChild(li);
    });
  };

  const closeModal = (): void => {
    modalOpen = false;
    modalEl?.setAttribute('hidden', '');
    if (previousFocus && document.contains(previousFocus)) {
      previousFocus.focus();
      previousFocus = null;
    }
  };

  const handleSubmit = async (): Promise<void> => {
    if (!modalQualifies || !submitScoreBtn) return;
    const rawTag = slotChars.join('').replace(/\s+/g, '');
    const check = validateTag(rawTag);
    if (!check.valid) {
      if (modalErrorEl) modalErrorEl.textContent = check.error ?? 'Use 3 or 4 characters.';
      return;
    }

    submitScoreBtn.disabled = true;
    submitScoreBtn.textContent = 'Saving...';
    if (modalErrorEl) modalErrorEl.textContent = '';

    try {
      const result = await client.submit(check.tag, pendingScore);
      entries = result.entries;
      highlightedId = result.submittedId;
      renderBoard(result.source);
      modalQualifies = false;
      pickerSectionEl?.setAttribute('hidden', '');
      submitScoreBtn.setAttribute('hidden', '');
      if (modalSubtitleEl) {
        modalSubtitleEl.textContent = `Locked in as ${check.tag}!`;
      }
    } catch (err) {
      submitScoreBtn.disabled = false;
      submitScoreBtn.textContent = 'Save Score';
      if (modalErrorEl) {
        modalErrorEl.textContent =
          err instanceof Error ? err.message : 'Could not save score.';
      }
    }
  };

  const cleanups: (() => void)[] = [];
  slotButtons.forEach((btn) => {
    const fn = (): void => {
      stepSlot(Number(btn.dataset.slot ?? 0), Number(btn.dataset.dir ?? 1));
    };
    btn.addEventListener('click', fn);
    cleanups.push(() => btn.removeEventListener('click', fn));
  });

  slotEls.forEach((el, idx) => {
    const fn = (): void => {
      activeSlot = idx;
      renderSlots();
    };
    el.addEventListener('click', fn);
    cleanups.push(() => el.removeEventListener('click', fn));
  });

  const onSubmitClick = (): void => {
    void handleSubmit();
  };
  submitScoreBtn?.addEventListener('click', onSubmitClick);
  cleanups.push(() => submitScoreBtn?.removeEventListener('click', onSubmitClick));

  playAgainBtn?.addEventListener('click', onPlayAgain);
  cleanups.push(() => playAgainBtn?.removeEventListener('click', onPlayAgain));

  return {
    isModalOpen: () => modalOpen,
    async refresh() {
      const res = await client.fetch();
      entries = res.entries;
      renderBoard(res.source);
    },
    openGameOver(finalScore: number) {
      if (!modalOpen && document.activeElement instanceof HTMLElement) {
        previousFocus = document.activeElement;
      }
      onModalOpen?.();
      pendingScore = finalScore;
      modalQualifies = client.qualifies(finalScore, entries);
      modalOpen = true;

      if (modalScoreEl) modalScoreEl.textContent = client.formatScore(finalScore);
      if (modalErrorEl) modalErrorEl.textContent = '';

      if (modalQualifies) {
        if (modalSubtitleEl) {
          modalSubtitleEl.textContent =
            'New High Score! Enter 3–4 initials for the board.';
        }
        pickerSectionEl?.removeAttribute('hidden');
        submitScoreBtn?.removeAttribute('hidden');
        if (submitScoreBtn) {
          submitScoreBtn.disabled = false;
          submitScoreBtn.textContent = 'Save Score';
        }
        loadSlotsFromTag(getSavedLastTag());
      } else {
        if (modalSubtitleEl) {
          const cutoff = entries[entries.length - 1]?.score ?? 0;
          modalSubtitleEl.textContent =
            cutoff > 0
              ? `Beat ${client.formatScore(cutoff)} to crack the Top 10.`
              : 'Play again to set your first record.';
        }
        pickerSectionEl?.setAttribute('hidden', '');
        submitScoreBtn?.setAttribute('hidden', '');
      }

      modalEl?.removeAttribute('hidden');
      if (modalQualifies) {
        slotEls[0]?.focus();
      } else {
        playAgainBtn?.focus();
      }
    },
    closeModal,
    handleKeyDown(e: KeyboardEvent): boolean {
      if (!modalOpen) return false;
      if (modalQualifies) {
        if (e.key === 'Enter') {
          e.preventDefault();
          void handleSubmit();
          return true;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal();
          return true;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          stepSlot(activeSlot, 1);
          return true;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          stepSlot(activeSlot, -1);
          return true;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activeSlot = Math.max(0, activeSlot - 1);
          renderSlots();
          return true;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activeSlot = Math.min(3, activeSlot + 1);
          renderSlots();
          return true;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          if (activeSlot === 3 && slotChars[3] !== ' ') {
            slotChars[3] = ' ';
          } else {
            activeSlot = Math.max(0, activeSlot - 1);
            if (activeSlot === 3) slotChars[3] = ' ';
          }
          renderSlots();
          return true;
        }
        const upper = e.key.toUpperCase();
        if (upper.length === 1 && CHAR_WHEEL.includes(upper)) {
          e.preventDefault();
          slotChars[activeSlot] = upper;
          activeSlot = Math.min(3, activeSlot + 1);
          if (modalErrorEl) modalErrorEl.textContent = '';
          renderSlots();
          return true;
        }
        return true;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        return true;
      }
      if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onPlayAgain();
      }
      return true;
    },
    destroy() {
      for (const fn of cleanups) fn();
    },
  };
}
