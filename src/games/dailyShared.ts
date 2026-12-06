const DAILY_WORKER_HOST = 'vv-daily-games.pinball-visualization.workers.dev';
export const DEFAULT_DAILY_GAMES_URL = `https://${DAILY_WORKER_HOST}`;

export type DailyPuzzleSource = 'official' | 'local';

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function getDailyApiCandidates(): string[] {
  const configured = import.meta.env.PUBLIC_DAILY_GAMES_URL ?? '';
  return Array.from(
    new Set(
      [configured, DEFAULT_DAILY_GAMES_URL]
        .map(normalizeBaseUrl)
        .filter((u) => u.length > 0)
    )
  );
}

/**
 * Fetches JSON from the first reachable daily-games Worker candidate with a timeout.
 * Returns `null` if all candidates fail or return a non-2xx status.
 */
export async function fetchDailyMetaJson<T>(
  path: string,
  timeoutMs = 5000
): Promise<T | null> {
  for (const baseUrl of getDailyApiCandidates()) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok) {
        return (await res.json()) as T;
      }
    } catch {
      // Try next candidate or fall back to local daily mode.
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Posts JSON to the first reachable daily-games Worker candidate with a timeout.
 * Throws a user-facing error if the live worker rejects or cannot be reached.
 */
export async function postDailyJson<T>(
  path: string,
  body: unknown,
  fallbackError: string,
  timeoutMs = 6000
): Promise<T> {
  let lastError = fallbackError;

  for (const baseUrl of getDailyApiCandidates()) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (res.ok) {
        return (await res.json()) as T;
      }
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      if (errBody.error) lastError = errBody.error;
      if (res.status >= 400 && res.status < 500) {
        throw new Error(lastError);
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError' && err.message === lastError) {
        throw err;
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

export function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isConsecutiveDay(prevDate: string, nextDate: string): boolean {
  const [py, pm, pd] = prevDate.split('-').map(Number);
  const [ny, nm, nd] = nextDate.split('-').map(Number);
  return (
    Date.UTC(ny, (nm || 1) - 1, nd || 1) - Date.UTC(py, (pm || 1) - 1, pd || 1) ===
    86_400_000
  );
}

export function formatCountdownToMidnight(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diffSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(diffSec / 3600))}:${pad(Math.floor((diffSec % 3600) / 60))}:${pad(diffSec % 60)}`;
}

/** Shared toast notification controller with automatic timer replacement. */
export function createToastController(toastEl: HTMLElement | null) {
  let toastTimer: number | null = null;

  return function showToast(message: string, durationMs = 2000): void {
    if (!toastEl) return;
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (durationMs > 0) {
      toastTimer = window.setTimeout(() => {
        toastEl.classList.remove('is-visible');
        toastTimer = null;
      }, durationMs);
    }
  };
}

/** Shared modal controller handling backdrop click, close buttons, and focus restoration. */
export function createModalController(modals: readonly (HTMLElement | null)[]) {
  const validModals = modals.filter((m): m is HTMLElement => Boolean(m));
  let previousFocus: HTMLElement | null = null;

  function closeModal(modal: HTMLElement | null): void {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!isAnyOpen() && previousFocus && document.contains(previousFocus)) {
      previousFocus.focus();
      previousFocus = null;
    }
  }

  function openModal(modal: HTMLElement | null, onBeforeOpen?: () => void): void {
    if (!modal) return;
    if (!isAnyOpen() && document.activeElement instanceof HTMLElement) {
      previousFocus = document.activeElement;
    }
    for (const other of validModals) {
      if (other !== modal) other.hidden = true;
    }
    onBeforeOpen?.();
    modal.hidden = false;
    const closeBtn = modal.querySelector<HTMLElement>('[data-close-modal]');
    closeBtn?.focus();
  }

  function closeAll(): void {
    for (const m of validModals) {
      m.hidden = true;
    }
    if (previousFocus && document.contains(previousFocus)) {
      previousFocus.focus();
      previousFocus = null;
    }
  }

  function isAnyOpen(): boolean {
    return validModals.some((m) => !m.hidden);
  }

  for (const modal of validModals) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal);
    });
    modal.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(modal));
    });
  }

  return { openModal, closeModal, closeAll, isAnyOpen };
}

export function setDailyHeaderMeta(
  metaEl: HTMLElement | null,
  badgeEl: HTMLElement | null,
  puzzleNumber: number,
  date: string,
  source: DailyPuzzleSource
): void {
  if (metaEl) {
    metaEl.textContent = `#${puzzleNumber} · ${date}`;
  }
  if (badgeEl) {
    badgeEl.dataset.source = source;
    badgeEl.textContent = source === 'official' ? 'Official Daily' : 'Local Daily';
  }
}

export function syncMuteButton(btn: HTMLElement | null, muted: boolean): void {
  if (!btn) return;
  btn.textContent = muted ? 'Sound: Off' : 'Sound: On';
  btn.setAttribute('aria-pressed', String(!muted));
}

export async function copyShareText(
  text: string,
  showToast: (message: string, durationMs?: number) => void
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied results to clipboard');
  } catch {
    showToast('Could not access clipboard');
  }
}

/**
 * Prevents global Enter/Space game shortcuts from firing when focus is on
 * an interactive UI button or input outside the game board.
 */
export function isFocusedOnInteractiveControl(
  target: EventTarget | null,
  allowedButtonSelector?: string
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'A') {
    return true;
  }
  if (tag === 'BUTTON') {
    if (allowedButtonSelector && target.matches(allowedButtonSelector)) {
      return false;
    }
    return true;
  }
  return false;
}

/** Reads and hydrates a JSON store from localStorage, falling back cleanly on error. */
export function readLocalStore<T>(
  key: string,
  createDefault: () => T,
  hydrate: (parsed: Partial<T>) => T
): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return createDefault();
    return hydrate(JSON.parse(raw) as Partial<T>);
  } catch {
    return createDefault();
  }
}

/** Safely writes a JSON store to localStorage, ignoring quota/private-mode errors. */
export function writeLocalStore(key: string, store: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/** Computes updated current/max streaks for a daily game result. */
export function advanceDailyStreak(
  lastDate: string | null,
  nextDate: string,
  currentStreak: number,
  maxStreak: number,
  won: boolean
): { currentStreak: number; maxStreak: number } {
  if (!won) {
    return { currentStreak: 0, maxStreak };
  }
  const continued = lastDate !== null && isConsecutiveDay(lastDate, nextDate);
  const nextCurrent = continued ? currentStreak + 1 : 1;
  return {
    currentStreak: nextCurrent,
    maxStreak: Math.max(maxStreak, nextCurrent),
  };
}

/**
 * Checks whether existing daily progress for today should be reused (syncing
 * puzzleNumber when sources match, or preserving in-progress local play).
 */
export function shouldReuseDailyProgress<
  T extends { date: string; source: DailyPuzzleSource; puzzleNumber: number },
>(
  existing: T | null,
  meta: { date: string; source: DailyPuzzleSource; puzzleNumber: number },
  hasProgress: (entry: T) => boolean
): existing is T {
  if (!existing || existing.date !== meta.date) return false;
  if (existing.source === meta.source) {
    existing.puzzleNumber = meta.puzzleNumber;
    return true;
  }
  return hasProgress(existing);
}

/**
 * Builds an accessible on-screen QWERTY keyboard inside `container` and returns
 * a map of key identifiers to their button elements.
 */
export function buildDailyKeyboard(
  container: HTMLElement,
  rows: readonly (readonly string[])[],
  onKey: (key: string) => void
): Map<string, HTMLButtonElement> {
  const frag = document.createDocumentFragment();
  const keyButtons = new Map<string, HTMLButtonElement>();

  for (const rowKeys of rows) {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'daily-kb-row';

    for (const key of rowKeys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'daily-key';
      btn.dataset.key = key;

      if (key === 'enter' || key === 'backspace') {
        btn.classList.add('daily-key--wide');
        btn.textContent = key === 'enter' ? 'Enter' : '⌫';
        btn.setAttribute('aria-label', key === 'enter' ? 'Submit guess' : 'Delete letter');
      } else {
        const upper = key.toUpperCase();
        btn.textContent = upper;
        btn.setAttribute('aria-label', upper);
      }

      btn.addEventListener('click', () => {
        btn.blur();
        onKey(key);
      });

      rowDiv.appendChild(btn);
      keyButtons.set(key, btn);
    }

    frag.appendChild(rowDiv);
  }

  container.replaceChildren(frag);
  return keyButtons;
}
