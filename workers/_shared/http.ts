/**
 * Shared origin-allowlist, CORS, and JSON response helpers for all
 * Visualizing Visuals Cloudflare Workers.
 */

export interface CorsConfig {
  methods?: string;
  allowHeaders?: string;
}

export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  if (
    origin === 'https://visualizingvisuals.com' ||
    origin === 'https://www.visualizingvisuals.com'
  ) {
    return true;
  }
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
}

export function corsHeaders(
  origin: string | null,
  config: CorsConfig = {}
): Record<string, string> {
  const allowOrigin =
    origin && isAllowedOrigin(origin) ? origin : 'https://visualizingvisuals.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': config.methods ?? 'GET, OPTIONS',
    'Access-Control-Allow-Headers': config.allowHeaders ?? 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function handleOptions(
  origin: string | null,
  config: CorsConfig = {}
): Response {
  if (origin && !isAllowedOrigin(origin)) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin, config) });
}

export function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
  options: {
    cacheControl?: string;
    cors?: CorsConfig;
    extraHeaders?: Record<string, string>;
  } = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': options.cacheControl ?? 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin, options.cors),
      ...options.extraHeaders,
    },
  });
}
