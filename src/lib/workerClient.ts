/**
 * Shared Cloudflare Worker URL resolution and timeout fetch helpers.
 * All public Worker endpoints live here so overrides stay minimal and consistent.
 */

export const WORKER_DEFAULTS = {
  dailyGames: 'https://vv-daily-games.pinball-visualization.workers.dev',
  pinballLeaderboard: 'https://vv-pinball-leaderboard.pinball-visualization.workers.dev',
  xGifGrabber: 'https://vv-x-gif-grabber.pinball-visualization.workers.dev',
} as const;

export function normalizeWorkerUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Returns a deduplicated list of Worker base URLs, preferring an explicit
 * environment override and falling back to the default deployed Worker.
 */
export function resolveWorkerCandidates(
  configuredUrl: string | undefined,
  defaultUrl: string
): string[] {
  return Array.from(
    new Set(
      [configuredUrl ?? '', defaultUrl]
        .map(normalizeWorkerUrl)
        .filter((u) => u.length > 0)
    )
  );
}

/** Performs a fetch with an automatic AbortController timeout. */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}
