import { readEdgeCache, writeEdgeCache } from '../_shared/cache';
import {
  corsHeaders,
  handleOptions,
  isAllowedOrigin,
  jsonResponse as sharedJsonResponse,
} from '../_shared/http';

export interface Env {
  // No KV required; uses Cloudflare edge Cache API for post lookup caching.
}

type MediaKind = 'gif' | 'video';

interface ExtractedGif {
  mp4Url: string;
  kind: MediaKind;
  posterUrl?: string;
  width?: number;
  height?: number;
  durationSec?: number;
}

interface LookupResult {
  id: string;
  authorName?: string;
  authorHandle?: string;
  text?: string;
  gifs: ExtractedGif[];
}

const POST_ID_RE = /^\d{5,22}$/;
const STATUS_URL_RE =
  /(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com|fixvx\.com)\/(?:[^/\s]+\/status|i\/(?:web\/)?status)\/(\d{5,22})/i;

const CORS = { methods: 'GET, OPTIONS', allowHeaders: 'Accept' } as const;

function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
  cacheControl = 'no-store'
): Response {
  return sharedJsonResponse(body, status, origin, { cacheControl, cors: CORS });
}

function extractPostId(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (POST_ID_RE.test(trimmed)) return trimmed;
  const match = trimmed.match(STATUS_URL_RE);
  return match?.[1] ?? null;
}

function isAllowedMediaUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'video.twimg.com') return null;
    if (!parsed.pathname.endsWith('.mp4')) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface FxVideoFormat {
  url?: string;
  bitrate?: number;
  container?: string;
}

interface FxVideo {
  type?: string;
  url?: string;
  thumbnail_url?: string;
  width?: number;
  height?: number;
  duration?: number;
  formats?: FxVideoFormat[];
}

interface FxTweet {
  id?: string;
  text?: string;
  author?: {
    name?: string;
    screen_name?: string;
  };
  media?: {
    videos?: FxVideo[];
    all?: FxVideo[];
  };
  quote?: FxTweet;
}

interface FxTweetResponse {
  code?: number;
  tweet?: FxTweet;
}

function pickBestMp4Url(
  candidates: { url?: string; bitrate?: number }[]
): string {
  const mp4s = candidates.filter(
    (v) => typeof v.url === 'string' && isAllowedMediaUrl(v.url) !== null
  );
  if (mp4s.length === 0) return '';
  if (mp4s.length === 1) return mp4s[0].url ?? '';

  // Prefer crisp mid/high quality (<= 2.5 Mbps) to keep browser downloads fast
  const sorted = [...mp4s].sort((a, b) => (a.bitrate ?? 0) - (b.bitrate ?? 0));
  const underCap = sorted.filter((v) => (v.bitrate ?? 0) <= 2_500_000);
  const chosen = underCap.length > 0 ? underCap[underCap.length - 1] : sorted[0];
  return chosen.url ?? '';
}

function extractFxMedia(tweet: FxTweet): ExtractedGif[] {
  const candidates = [
    ...(tweet.media?.videos ?? []),
    ...(tweet.media?.all ?? []),
  ];
  const gifs: ExtractedGif[] = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    const type = (item.type ?? '').toLowerCase();
    const directUrl = item.url ?? '';
    const mp4 = isAllowedMediaUrl(directUrl)
      ? directUrl
      : pickBestMp4Url(item.formats ?? []);

    const isGif =
      type === 'gif' ||
      type === 'animated_gif' ||
      mp4.includes('/tweet_video/');
    const isVideo = !isGif && type === 'video';
    if ((!isGif && !isVideo) || !mp4 || seen.has(mp4)) continue;
    seen.add(mp4);
    gifs.push({
      mp4Url: mp4,
      kind: isGif ? 'gif' : 'video',
      posterUrl: item.thumbnail_url,
      width: typeof item.width === 'number' ? item.width : undefined,
      height: typeof item.height === 'number' ? item.height : undefined,
      durationSec:
        typeof item.duration === 'number' && Number.isFinite(item.duration)
          ? item.duration
          : undefined,
    });
  }

  return gifs;
}

async function lookupViaFxTwitter(postId: string): Promise<LookupResult | null> {
  const res = await fetch(`https://api.fxtwitter.com/status/${postId}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'VisualizingVisuals-XGifGrabber/1.0',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;

  const data = (await res.json()) as FxTweetResponse;
  const tweet = data.tweet;
  if (!tweet) return null;

  let gifs = extractFxMedia(tweet);
  if (gifs.length === 0 && tweet.quote) {
    gifs = extractFxMedia(tweet.quote);
  }

  return {
    id: tweet.id ?? postId,
    authorName: tweet.author?.name,
    authorHandle: tweet.author?.screen_name,
    text: tweet.text,
    gifs,
  };
}

interface SyndicationMedia {
  type?: string;
  media_url_https?: string;
  original_info?: { width?: number; height?: number };
  video_info?: {
    duration_millis?: number;
    variants?: { content_type?: string; url?: string; bitrate?: number }[];
  };
}

interface SyndicationResponse {
  id_str?: string;
  text?: string;
  user?: {
    name?: string;
    screen_name?: string;
  };
  mediaDetails?: SyndicationMedia[];
}

function computeSyndicationToken(id: string): string {
  const num = Number(id);
  if (!Number.isFinite(num)) return '0';
  return ((num / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

async function lookupViaSyndication(postId: string): Promise<LookupResult | null> {
  const token = computeSyndicationToken(postId);
  const res = await fetch(
    `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(postId)}&lang=en&token=${encodeURIComponent(token)}`,
    {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'VisualizingVisuals-XGifGrabber/1.0',
      },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as SyndicationResponse;
  if (!data || !data.id_str) return null;

  const gifs: ExtractedGif[] = [];
  const seen = new Set<string>();

  for (const media of data.mediaDetails ?? []) {
    if (media.type !== 'animated_gif' && media.type !== 'video') continue;
    const mp4Variants = (media.video_info?.variants ?? []).filter(
      (v) => v.content_type === 'video/mp4'
    );
    const mp4Url = pickBestMp4Url(mp4Variants);
    if (!mp4Url || seen.has(mp4Url)) continue;
    seen.add(mp4Url);
    const durationMs = media.video_info?.duration_millis;
    gifs.push({
      mp4Url,
      kind: media.type === 'animated_gif' ? 'gif' : 'video',
      posterUrl: media.media_url_https,
      width: media.original_info?.width,
      height: media.original_info?.height,
      durationSec:
        typeof durationMs === 'number' && Number.isFinite(durationMs)
          ? durationMs / 1000
          : undefined,
    });
  }

  return {
    id: data.id_str,
    authorName: data.user?.name,
    authorHandle: data.user?.screen_name,
    text: data.text,
    gifs,
  };
}

async function resolvePostMedia(postId: string): Promise<LookupResult | null> {
  const cacheUrl = `https://cache.visualizingvisuals.internal/x-gif-v2/${postId}`;
  const cached = await readEdgeCache<LookupResult>(cacheUrl);
  if (cached) return cached;

  const primary = await lookupViaFxTwitter(postId).catch(() => null);
  const result =
    primary && primary.gifs.length > 0
      ? primary
      : (await lookupViaSyndication(postId).catch(() => null)) ?? primary;

  if (result && result.gifs.length > 0) {
    await writeEdgeCache(cacheUrl, result, 3600);
  }
  return result;
}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      return handleOptions(origin, CORS);
    }

    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ error: 'Origin not allowed.' }, 403, origin);
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, service: 'x-gif-grabber' }, 200, origin);
    }

    if (url.pathname === '/lookup' && request.method === 'GET') {
      const rawInput = url.searchParams.get('url') ?? url.searchParams.get('id');
      const postId = extractPostId(rawInput);
      if (!postId) {
        return jsonResponse(
          { error: 'Paste a valid X or Twitter post link (or numeric post ID).' },
          400,
          origin
        );
      }

      const result = await resolvePostMedia(postId);
      if (!result) {
        return jsonResponse(
          { error: 'Post not found, private, or unavailable right now.' },
          404,
          origin
        );
      }

      if (result.gifs.length === 0) {
        return jsonResponse(
          { error: 'That post does not contain a GIF or video.' },
          404,
          origin
        );
      }

      return jsonResponse(result, 200, origin, 'public, max-age=300');
    }

    if (url.pathname === '/media' && request.method === 'GET') {
      const rawUrl = url.searchParams.get('url') ?? '';
      const mediaUrl = isAllowedMediaUrl(rawUrl);
      if (!mediaUrl) {
        return jsonResponse({ error: 'Invalid media URL.' }, 400, origin);
      }

      const upstream = await fetch(mediaUrl.toString(), {
        headers: {
          'User-Agent': 'VisualizingVisuals-XGifGrabber/1.0',
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!upstream.ok || !upstream.body) {
        return jsonResponse({ error: 'Could not load media from X.' }, 502, origin);
      }

      const contentLen = Number(upstream.headers.get('Content-Length') ?? '0');
      if (Number.isFinite(contentLen) && contentLen > 40 * 1024 * 1024) {
        return jsonResponse({ error: 'Video exceeds the 40 MB limit.' }, 413, origin);
      }

      const headers: Record<string, string> = {
        'Content-Type': upstream.headers.get('Content-Type') ?? 'video/mp4',
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
        ...corsHeaders(origin, CORS),
      };

      if (url.searchParams.get('download') === '1') {
        headers['Content-Disposition'] = 'attachment; filename="x-video.mp4"';
      }

      return new Response(upstream.body, {
        status: 200,
        headers,
      });
    }

    return jsonResponse({ error: 'Not found.' }, 404, origin);
  },
};
