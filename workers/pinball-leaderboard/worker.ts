export interface Env {
  LEADERBOARD_KV: KVNamespace;
}

interface LeaderboardEntry {
  id: string;
  tag: string;
  score: number;
  createdAt: string;
}

const DEFAULT_GAME_ID = 'space-pinball';
const DEFAULT_KV_SCORES_KEY = 'top_scores_v2';
const KV_BLOCKED_KEY = 'blocked_tags_v1';
const MAX_ENTRIES = 10;
const MAX_SCORE = 25_000_000;
const RATE_LIMIT_WINDOW_SEC = 60;
const RATE_LIMIT_MAX_REQUESTS = 5;

function resolveGameScoresKey(url: URL): string | null {
  const raw = url.searchParams.get('game')?.trim().toLowerCase() ?? '';
  if (!raw || raw === DEFAULT_GAME_ID) return DEFAULT_KV_SCORES_KEY;
  if (!/^[a-z0-9-]{2,32}$/.test(raw)) return null;
  return `top_scores_${raw}_v1`;
}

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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin),
    },
  });
}

async function readScores(kv: KVNamespace, scoresKey: string): Promise<LeaderboardEntry[]> {
  const raw = await kv.get(scoresKey, 'json');
  if (Array.isArray(raw)) {
    return raw as LeaderboardEntry[];
  }
  return [];
}

async function isTagBlocked(kv: KVNamespace, tag: string): Promise<boolean> {
  const raw = await kv.get(KV_BLOCKED_KEY, 'json');
  if (!Array.isArray(raw)) return false;
  return raw.includes(tag);
}

function sortAndTrim(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt))
    .slice(0, MAX_ENTRIES);
}

async function checkRateLimit(kv: KVNamespace, keySuffix: string): Promise<boolean> {
  const key = `rl:${keySuffix}`;
  const now = Date.now();
  const raw = await kv.get<{ count?: number; resetAt?: number }>(key, 'json');
  const active =
    raw && typeof raw.resetAt === 'number' && raw.resetAt > now
      ? { count: typeof raw.count === 'number' ? raw.count : 0, resetAt: raw.resetAt }
      : { count: 0, resetAt: now + RATE_LIMIT_WINDOW_SEC * 1000 };

  if (active.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }

  const remainingSec = Math.max(60, Math.ceil((active.resetAt - now) / 1000));
  await kv.put(key, JSON.stringify({ count: active.count + 1, resetAt: active.resetAt }), {
    expirationTtl: remainingSec,
  });
  return true;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname !== '/scores') {
      return jsonResponse({ error: 'Not found' }, 404, origin);
    }

    const scoresKey = resolveGameScoresKey(url);
    if (!scoresKey) {
      return jsonResponse({ error: 'Invalid game identifier.' }, 400, origin);
    }

    if (request.method === 'GET') {
      const entries = sortAndTrim(await readScores(env.LEADERBOARD_KV, scoresKey));
      return jsonResponse({ entries }, 200, origin);
    }

    if (request.method === 'POST') {
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'Origin not allowed' }, 403, origin);
      }

      const clientKey = request.headers.get('CF-Connecting-IP') ?? 'anonymous';
      const allowed = await checkRateLimit(env.LEADERBOARD_KV, clientKey);
      if (!allowed) {
        return jsonResponse(
          { error: 'Too many submissions. Please wait a minute.' },
          429,
          origin
        );
      }

      let payload: { tag?: unknown; score?: unknown };
      try {
        payload = (await request.json()) as { tag?: unknown; score?: unknown };
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400, origin);
      }

      const rawTag = typeof payload.tag === 'string' ? payload.tag.trim().toUpperCase() : '';
      if (!/^[A-Z0-9]{3,4}$/.test(rawTag) || (await isTagBlocked(env.LEADERBOARD_KV, rawTag))) {
        return jsonResponse({ error: 'Tag must be 3–4 letters or numbers.' }, 400, origin);
      }

      const score =
        typeof payload.score === 'number' && Number.isFinite(payload.score)
          ? Math.floor(payload.score)
          : -1;
      if (score <= 0 || score > MAX_SCORE) {
        return jsonResponse({ error: 'Invalid score value.' }, 400, origin);
      }

      const existing = await readScores(env.LEADERBOARD_KV, scoresKey);
      const entry: LeaderboardEntry = {
        id: crypto.randomUUID(),
        tag: rawTag,
        score,
        createdAt: new Date().toISOString(),
      };

      const updated = sortAndTrim([...existing, entry]);
      await env.LEADERBOARD_KV.put(scoresKey, JSON.stringify(updated));

      return jsonResponse({ entry, entries: updated }, 201, origin);
    }

    return jsonResponse({ error: 'Method not allowed' }, 405, origin);
  },
};
