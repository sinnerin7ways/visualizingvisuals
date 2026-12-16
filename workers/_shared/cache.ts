/**
 * Shared Cloudflare Edge Cache JSON read/write helpers.
 */

export async function readEdgeCache<T>(cacheUrl: string): Promise<T | null> {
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

export async function writeEdgeCache(
  cacheUrl: string,
  value: unknown,
  ttlSeconds = 3600
): Promise<void> {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  try {
    await cache.put(
      new Request(cacheUrl),
      new Response(JSON.stringify(value), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSeconds}`,
        },
      })
    );
  } catch {
    // Ignore edge cache write issues in local dev runtimes
  }
}
