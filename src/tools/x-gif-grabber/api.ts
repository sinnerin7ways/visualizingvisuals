import {
  fetchWithTimeout,
  resolveWorkerCandidates,
  WORKER_DEFAULTS,
} from '../../lib/workerClient';
import type { GifLookupResult } from './types';

export const DEFAULT_X_GIF_GRABBER_URL = WORKER_DEFAULTS.xGifGrabber;

const POST_ID_RE = /^\d{5,22}$/;
const STATUS_URL_RE =
  /(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com|fixvx\.com)\/(?:[^/\s]+\/status|i\/(?:web\/)?status)\/(\d{5,22})/i;

export function getWorkerCandidates(): string[] {
  return resolveWorkerCandidates(
    import.meta.env.PUBLIC_X_GIF_GRABBER_URL,
    DEFAULT_X_GIF_GRABBER_URL
  );
}

/** Extracts a numeric X/Twitter post ID from a link or bare ID. */
export function parsePostId(raw: string): string | null {
  const trimmed = raw.trim();
  if (POST_ID_RE.test(trimmed)) return trimmed;
  const match = trimmed.match(STATUS_URL_RE);
  return match?.[1] ?? null;
}

/**
 * Looks up GIF or video media metadata for a public X post via the Cloudflare Worker.
 * Returns both the lookup payload and the responsive worker base URL for media proxying.
 */
export async function lookupPostGifs(
  rawInput: string,
  timeoutMs = 10_000
): Promise<{ data: GifLookupResult; workerBase: string }> {
  const postId = parsePostId(rawInput);
  if (!postId) {
    throw new Error('Paste a valid X or Twitter post link.');
  }

  let lastError = 'Could not reach the GIF lookup service right now.';

  for (const baseUrl of getWorkerCandidates()) {
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/lookup?id=${encodeURIComponent(postId)}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
        },
        timeoutMs
      );

      if (res.ok) {
        const data = (await res.json()) as GifLookupResult;
        if (!Array.isArray(data.gifs) || data.gifs.length === 0) {
          throw new Error('That post does not contain a GIF or video.');
        }
        return { data, workerBase: baseUrl };
      }

      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (body.error) lastError = body.error;
      if (res.status >= 400 && res.status < 500) {
        throw new Error(lastError);
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError' && err.message === lastError) {
        throw err;
      }
      if (err instanceof Error && err.message === 'That post does not contain a GIF or video.') {
        throw err;
      }
    }
  }

  throw new Error(lastError);
}

/** Fetches the proxied MP4 as a same-origin Blob so `<canvas>` frame reads never taint. */
export async function fetchProxiedMp4(
  workerBase: string,
  mp4Url: string,
  signal?: AbortSignal
): Promise<Blob> {
  const res = await fetch(
    `${workerBase}/media?url=${encodeURIComponent(mp4Url)}`,
    { method: 'GET', signal }
  );
  if (!res.ok) {
    throw new Error('Could not download the media from X.');
  }
  return res.blob();
}
