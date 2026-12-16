export interface Env {
  // No KV required; uses Cloudflare edge Cache API for post lookup caching.
}

interface ExtractedGif {
  mp4Url: string;
  posterUrl?: string;
  width?: number;
  height?: number;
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

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  if (
    origin === 'https://visualizingvisuals.com' ||
    origin === 'https://www.visualizingvisuals.com'
  ) {
    return true;
  }
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
}

function corsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin =
    origin && isAllowedOrigin(origin) ? origin : 'https://visualizingvisuals.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin),
    },
  });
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

async function readEdgeCache<T>(cacheUrl: string): Promise<T | null> {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return null;
  try {
    const cached = await cache.match(new Request(cacheUrl));
    if (cached) return (await cached.json()) as T;
  } catch {
    // Ignore edge cache read issues
  }
  return null;
}

async function writeEdgeCache(cacheUrl: string, value: unknown, ttlSeconds = 3600): Promise<void> {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  try {
    await cache.put(
      new Request(cacheUrl),
      new Response(JSON.stringify(value), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${ttlSeconds}`,
        },
      })
    );
  } catch {
    // Ignore edge cache write issues in local dev
  }
}

interface FxVideo {
  type?: string;
  url?: string;
  thumbnail_url?: string;
  width?: number;
  height?: number;
}

interface FxTweetResponse {
  code?: number;
  tweet?: {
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
  };
}

async function lookupViaFxTwitter(postId: string): Promise<LookupResult | null> {
  const res = await fetch(`https://api.fxtwitter.com/status/${postId}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'VisualizingVisuals-XGifGrabber/1.0',
    },
  });
  if (!res.ok) return null;

  const data = (await res.json()) as FxTweetResponse;
  const tweet = data.tweet;
  if (!tweet) return null;

  const candidates = tweet.media?.videos ?? tweet.media?.all ?? [];
  const gifs: ExtractedGif[] = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    const type = (item.type ?? '').toLowerCase();
    const mp4 = item.url ?? '';
    const isGif =
      type === 'gif' ||
      type === 'animated_gif' ||
      mp4.includes('/tweet_video/');
    if (!isGif || !isAllowedMediaUrl(mp4) || seen.has(mp4)) continue;
    seen.add(mp4);
    gifs.push({
      mp4Url: mp4,
      posterUrl: item.thumbnail_url,
      width: typeof item.width === 'number' ? item.width : undefined,
      height: typeof item.height === 'number' ? item.height : undefined,
    });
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
    }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as SyndicationResponse;
  if (!data || !data.id_str) return null;

  const gifs: ExtractedGif[] = [];
  const seen = new Set<string>();

  for (const media of data.mediaDetails ?? []) {
    if (media.type !== 'animated_gif') continue;
    const mp4Variant = (media.video_info?.variants ?? []).find(
      (v) => v.content_type === 'video/mp4' && typeof v.url === 'string'
    );
    const mp4Url = mp4Variant?.url ?? '';
    if (!isAllowedMediaUrl(mp4Url) || seen.has(mp4Url)) continue;
    seen.add(mp4Url);
    gifs.push({
      mp4Url,
      posterUrl: media.media_url_https,
      width: media.original_info?.width,
      height: media.original_info?.height,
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

async function resolvePostGifs(postId: string): Promise<LookupResult | null> {
  const cacheUrl = `https://cache.visualizingvisuals.internal/x-gif/${postId}`;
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
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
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

      const result = await resolvePostGifs(postId);
      if (!result) {
        return jsonResponse(
          { error: 'Post not found, private, or unavailable right now.' },
          404,
          origin
        );
      }

      if (result.gifs.length === 0) {
        return jsonResponse(
          { error: 'That post does not contain a GIF.' },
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
        signal: AbortSignal.timeout(12_000),
      });
      if (!upstream.ok || !upstream.body) {
        return jsonResponse({ error: 'Could not load GIF media.' }, 502, origin);
      }

      const contentLen = Number(upstream.headers.get('Content-Length') ?? '0');
      if (Number.isFinite(contentLen) && contentLen > 40 * 1024 * 1024) {
        return jsonResponse({ error: 'GIF media exceeds maximum size.' }, 413, origin);
      }

      return new Response(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': upstream.headers.get('Content-Type') ?? 'video/mp4',
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
          ...corsHeaders(origin),
        },
      });
    }

    return jsonResponse({ error: 'Not found.' }, 404, origin);
  },
};
