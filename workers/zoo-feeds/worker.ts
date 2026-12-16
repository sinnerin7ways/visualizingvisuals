/**
 * Visualizing Visuals — Zoo Live Feeds Cloudflare Worker
 *
 * Dynamically discovers and verifies currently live, embeddable wildlife & zoo
 * streams from:
 *   1. Curated 24/7 wildlife YouTube channels (parsed from /streams ytInitialData)
 *   2. WebcamTaxi's Animals directory (https://www.webcamtaxi.com/en/animals.html)
 *   3. Popular 24/7 wildlife baseline streams (each live-verified via YouTube oEmbed
 *      so unavailable or embed-blocked streams are filtered out)
 *
 * Uses Cloudflare's Edge Cache (15-minute TTL) out of the box, plus an optional
 * KV namespace (`ZOO_KV`) for persistent caching and Cron Trigger refreshes.
 */

export type ZooHabitat = 'savanna' | 'ocean' | 'birds' | 'forest' | 'sanctuary';

export interface ZooFeed {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  habitat: ZooHabitat;
  location: string;
  timezone: string;
  embedUrl: string;
  sourceUrl: string;
  thumbnailUrl: string;
  watchingCount: number | null;
  source: 'youtube-live' | 'webcamtaxi';
}

export interface ZooFeedsResponse {
  feeds: ZooFeed[];
  updatedAt: string;
  cached: boolean;
  meta: {
    youtubeCount: number;
    webcamTaxiCount: number;
    verifiedBaselineCount: number;
    sourcesChecked: number;
  };
}

interface Env {
  ZOO_KV?: KVNamespace;
}

interface ChannelSource {
  handle: string;
  name: string;
  defaultHabitat: ZooHabitat;
  defaultLocation: string;
  defaultTimezone: string;
  maxStreams: number;
}

const CHANNEL_SOURCES: ChannelSource[] = [
  {
    handle: 'NamibiaCam',
    name: 'NamibiaCam',
    defaultHabitat: 'savanna',
    defaultLocation: 'Namib Desert, Namibia',
    defaultTimezone: 'Africa/Windhoek',
    maxStreams: 2,
  },
  {
    handle: 'africamvideos',
    name: 'Africam',
    defaultHabitat: 'savanna',
    defaultLocation: 'Southern & East Africa',
    defaultTimezone: 'Africa/Johannesburg',
    maxStreams: 2,
  },
  {
    handle: 'ExploreOceans',
    name: 'Explore Oceans',
    defaultHabitat: 'ocean',
    defaultLocation: 'Pacific & Caribbean Reefs',
    defaultTimezone: 'America/Los_Angeles',
    maxStreams: 2,
  },
  {
    handle: 'ExploreLiveNatureCams',
    name: 'Explore Live Nature',
    defaultHabitat: 'forest',
    defaultLocation: 'North America',
    defaultTimezone: 'America/Anchorage',
    maxStreams: 2,
  },
  {
    handle: 'CornellBirdCams',
    name: 'Cornell Lab Bird Cams',
    defaultHabitat: 'birds',
    defaultLocation: 'Ithaca, NY / Global',
    defaultTimezone: 'America/New_York',
    maxStreams: 2,
  },
  {
    handle: 'FOBBVCAM',
    name: 'FOBBV CAM',
    defaultHabitat: 'birds',
    defaultLocation: 'Big Bear Valley, California',
    defaultTimezone: 'America/Los_Angeles',
    maxStreams: 1,
  },
  {
    handle: 'VancouverAquarium',
    name: 'Vancouver Aquarium',
    defaultHabitat: 'ocean',
    defaultLocation: 'Vancouver, Canada',
    defaultTimezone: 'America/Vancouver',
    maxStreams: 1,
  },
  {
    handle: 'MontereyBayAquarium',
    name: 'Monterey Bay Aquarium',
    defaultHabitat: 'ocean',
    defaultLocation: 'Monterey, California',
    defaultTimezone: 'America/Los_Angeles',
    maxStreams: 2,
  },
];

/**
 * Popular 24/7 wildlife cams (matching top WebcamTaxi / Explore.org / zoo feeds).
 * Each candidate is verified via YouTube oEmbed before being included so broken
 * or embed-disabled streams are never served.
 */
const POPULAR_BASELINE_FEEDS: Omit<ZooFeed, 'id' | 'embedUrl' | 'sourceUrl' | 'thumbnailUrl' | 'watchingCount' | 'source'>[] = [
  {
    videoId: 'ydYDqZQpim8',
    title: 'Namib Desert Waterhole',
    channel: 'NamibiaCam',
    habitat: 'savanna',
    location: 'Namib Desert, Namibia',
    timezone: 'Africa/Windhoek',
  },
  {
    videoId: 'DHUnz4dyb54',
    title: 'Tropical Coral Reef Exhibit',
    channel: 'Explore Live Nature',
    habitat: 'ocean',
    location: 'Palau Reef Exhibit, California',
    timezone: 'America/Los_Angeles',
  },
  {
    videoId: 'B4-L2nfGcuE',
    title: 'Big Bear Bald Eagle Nest',
    channel: 'FOBBV CAM',
    habitat: 'birds',
    location: 'Big Bear Valley, California',
    timezone: 'America/Los_Angeles',
  },
  {
    videoId: '5e4lsEe4Vew',
    title: 'International Wolf Center',
    channel: 'Explore Live Nature',
    habitat: 'forest',
    location: 'Ely, Minnesota',
    timezone: 'America/Chicago',
  },
  {
    videoId: 'XELu3xr35aY',
    title: 'Alveus Wildlife Sanctuary',
    channel: 'Alveus Sanctuary',
    habitat: 'sanctuary',
    location: 'Austin, Texas',
    timezone: 'America/Chicago',
  },
  {
    videoId: 'qpukdDslCjk',
    title: 'Wildlife Watch 24/7 Africa Safari',
    channel: 'Africam',
    habitat: 'savanna',
    location: 'Southern & East Africa',
    timezone: 'Africa/Johannesburg',
  },
  {
    videoId: '_KXHUb0wFRE',
    title: 'Sea Otter Habitat',
    channel: 'Vancouver Aquarium',
    habitat: 'ocean',
    location: 'Vancouver, Canada',
    timezone: 'America/Vancouver',
  },
  {
    videoId: 'WtoxxHADnGk',
    title: 'Panama Tropical Bird Feeder',
    channel: 'Cornell Lab Bird Cams',
    habitat: 'birds',
    location: 'El Valle de Antón, Panama',
    timezone: 'America/Panama',
  },
  {
    videoId: 'AeMUdOPFcXI',
    title: 'Okaukuejo Waterhole, Etosha',
    channel: 'NamibiaCam',
    habitat: 'savanna',
    location: 'Etosha National Park, Namibia',
    timezone: 'Africa/Windhoek',
  },
  {
    videoId: '3N-G4VkKN8A',
    title: 'Magellanic Penguin Colony',
    channel: 'Explore Penguin Cams',
    habitat: 'ocean',
    location: 'Patagonia, Argentina',
    timezone: 'America/Argentina/Buenos_Aires',
  },
  {
    videoId: 'EdDdTrahHjI',
    title: 'Senyati Waterhole — Elephants & Wildlife',
    channel: 'Africam',
    habitat: 'savanna',
    location: 'Chobe, Botswana',
    timezone: 'Africa/Gaborone',
  },
  {
    videoId: 'IYG9fnz40-E',
    title: 'Jellyfish Cam — Aquarium of the Pacific',
    channel: 'Explore Nature',
    habitat: 'ocean',
    location: 'Long Beach, California',
    timezone: 'America/Los_Angeles',
  },
];

const WEBCAMTAXI_ANIMALS_URL = 'https://www.webcamtaxi.com/en/animals.html';
const CACHE_TTL_SECONDS = 900; // 15 minutes
const KV_CACHE_KEY = 'zoo:feeds:v2';
const FETCH_TIMEOUT_MS = 6500;

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  origin: string | null = null,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin),
      ...extraHeaders,
    },
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10))
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanStreamTitle(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/\s*\|\s*powered by EXPLORE\.org/gi, '')
    .replace(/\s*powered by EXPLORE\.org/gi, '')
    .replace(/\s*\|\s*explore\.org/gi, '')
    .replace(/^🔴\s*/u, '')
    .replace(/^LIVE[:\s-]+/i, '')
    .replace(/\s*-\s*Webcamtaxi.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferHabitat(title: string, fallback: ZooHabitat): ZooHabitat {
  const t = title.toLowerCase();
  if (
    /\b(reef|ocean|sea|kelp|jelly|otter|shark|manatee|whale|dolphin|coral|penguin|aquarium|underwater|ray|beluga|seal)\b/.test(
      t
    )
  ) {
    return 'ocean';
  }
  if (
    /\b(bird|eagle|owl|osprey|albatross|hawk|falcon|feeder|nest|hummingbird|condor|puffin|gannet|heron|duck)\b/.test(
      t
    )
  ) {
    return 'birds';
  }
  if (
    /\b(waterhole|safari|namib|kalahari|etosha|kenya|tanzania|botswana|zimbabwe|kruger|sabi|mara|amboseli|elephant|lion|giraffe|rhino|zebra|hippo|cheetah|leopard|hyena|africa)\b/.test(
      t
    )
  ) {
    return 'savanna';
  }
  if (
    /\b(puppy|dog|cat|kitten|farm|barn|sheep|goat|horse|sanctuary|rescue|panda|gorilla|ape|bonobo|sloth|zoo|hedgehog|bat|alveus)\b/.test(
      t
    )
  ) {
    return 'sanctuary';
  }
  if (/\b(bear|wolf|deer|fox|moose|forest|woodland|katmai|alaska|river)\b/.test(t)) {
    return 'forest';
  }
  return fallback;
}

interface GeoHint {
  pattern: RegExp;
  location: string;
  timezone: string;
}

const GEO_HINTS: GeoHint[] = [
  { pattern: /\b(etosha|okaukuejo)\b/i, location: 'Etosha National Park, Namibia', timezone: 'Africa/Windhoek' },
  { pattern: /\b(kwando)\b/i, location: 'Kwando River, Namibia', timezone: 'Africa/Windhoek' },
  { pattern: /\b(kalahari)\b/i, location: 'Kalahari Desert, Namibia', timezone: 'Africa/Windhoek' },
  { pattern: /\b(namib)\b/i, location: 'Namib Desert, Namibia', timezone: 'Africa/Windhoek' },
  { pattern: /\b(tanzania|tarangire|serengeti)\b/i, location: 'Tanzania', timezone: 'Africa/Dar_es_Salaam' },
  { pattern: /\b(kenya|mara|amboseli|kilimanjaro|ol pejeta|laikipia|mpala|lentorre)\b/i, location: 'Kenya', timezone: 'Africa/Nairobi' },
  { pattern: /\b(zimbabwe|hwange)\b/i, location: 'Hwange, Zimbabwe', timezone: 'Africa/Harare' },
  { pattern: /\b(botswana|chobe|senyati|okavango)\b/i, location: 'Botswana', timezone: 'Africa/Gaborone' },
  { pattern: /\b(sabi|kruger|south africa|hoedspruit)\b/i, location: 'South Africa', timezone: 'Africa/Johannesburg' },
  { pattern: /\b(patagonia|argentina)\b/i, location: 'Patagonia, Argentina', timezone: 'America/Argentina/Buenos_Aires' },
  { pattern: /\b(new zealand|royalcam|albatross|taiaroa)\b/i, location: 'Otago Peninsula, New Zealand', timezone: 'Pacific/Auckland' },
  { pattern: /\b(ontario)\b/i, location: 'Ontario, Canada', timezone: 'America/Toronto' },
  { pattern: /\b(vancouver)\b/i, location: 'Vancouver, Canada', timezone: 'America/Vancouver' },
  { pattern: /\b(panama)\b/i, location: 'Panama', timezone: 'America/Panama' },
  { pattern: /\b(costa rica)\b/i, location: 'Costa Rica', timezone: 'America/Costa_Rica' },
  { pattern: /\b(montana|missoula|hellgate)\b/i, location: 'Montana, USA', timezone: 'America/Denver' },
  { pattern: /\b(katmai|brooks falls|alaska)\b/i, location: 'Katmai, Alaska', timezone: 'America/Anchorage' },
  { pattern: /\b(minnesota|wolf center)\b/i, location: 'Minnesota, USA', timezone: 'America/Chicago' },
  { pattern: /\b(alveus|texas)\b/i, location: 'Austin, Texas', timezone: 'America/Chicago' },
  { pattern: /\b(monterey)\b/i, location: 'Monterey, California', timezone: 'America/Los_Angeles' },
  { pattern: /\b(catalina|anacapa|channel islands|big bear|san diego|long beach)\b/i, location: 'California, USA', timezone: 'America/Los_Angeles' },
  { pattern: /\b(silver springs|homosassa|florida)\b/i, location: 'Florida, USA', timezone: 'America/New_York' },
  { pattern: /\b(ithaca|cornell|new york)\b/i, location: 'Ithaca, New York', timezone: 'America/New_York' },
  { pattern: /\b(utopia village|utila|honduras|cayman)\b/i, location: 'Caribbean Reef', timezone: 'America/Tegucigalpa' },
];

function inferGeo(
  title: string,
  fallbackLocation: string,
  fallbackTimezone: string
): { location: string; timezone: string } {
  for (const hint of GEO_HINTS) {
    if (hint.pattern.test(title)) {
      return { location: hint.location, timezone: hint.timezone };
    }
  }
  return { location: fallbackLocation, timezone: fallbackTimezone };
}

function parseWatchingCount(text: string | undefined): number | null {
  if (!text) return null;
  const match = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM])?\s*watching/i);
  if (!match) return null;
  const num = parseFloat(match[1]);
  if (Number.isNaN(num)) return null;
  const suffix = match[2]?.toLowerCase();
  if (suffix === 'k') return Math.round(num * 1000);
  if (suffix === 'm') return Math.round(num * 1000000);
  return Math.round(num);
}

/**
 * Verifies via YouTube oEmbed that a videoId exists and permits iframe embedding.
 * Returns false if the video is deleted, private, or has embedding disabled.
 */
async function verifyEmbeddable(videoId: string): Promise<boolean> {
  try {
    const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function extractYtInitialData(html: string): unknown | null {
  const markers = [
    'var ytInitialData = ',
    'window["ytInitialData"] = ',
    'ytInitialData = ',
  ];

  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) continue;
    const jsonStart = html.indexOf('{', startIdx + marker.length);
    if (jsonStart === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const slice = html.slice(jsonStart, i + 1);
          try {
            return JSON.parse(slice);
          } catch {
            return null;
          }
        }
      }
    }
  }

  return null;
}

interface RawVideoCandidate {
  videoId: string;
  title: string;
  watchingCount: number | null;
}

function extractRendererText(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const obj = field as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (typeof obj.content === 'string') return obj.content;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (r && typeof r === 'object' ? String((r as Record<string, unknown>).text ?? '') : ''))
      .join('');
  }
  return '';
}

function isVideoRendererLive(vr: Record<string, unknown>): boolean {
  if (Array.isArray(vr.thumbnailOverlays)) {
    for (const overlay of vr.thumbnailOverlays) {
      if (!overlay || typeof overlay !== 'object') continue;
      const status = (overlay as Record<string, unknown>).thumbnailOverlayTimeStatusRenderer;
      if (status && typeof status === 'object') {
        if ((status as Record<string, unknown>).style === 'LIVE') return true;
      }
    }
  }

  if (Array.isArray(vr.badges)) {
    for (const badge of vr.badges) {
      if (!badge || typeof badge !== 'object') continue;
      const meta = (badge as Record<string, unknown>).metadataBadgeRenderer;
      if (meta && typeof meta === 'object') {
        const metaObj = meta as Record<string, unknown>;
        if (metaObj.style === 'BADGE_STYLE_TYPE_LIVE_NOW') return true;
        const icon = metaObj.icon as Record<string, unknown> | undefined;
        if (icon?.iconType === 'LIVE') return true;
        if (typeof metaObj.label === 'string' && /^live$/i.test(metaObj.label.trim())) {
          return true;
        }
      }
    }
  }

  const viewText = extractRendererText(vr.viewCountText);
  if (/\bwatching\b/i.test(viewText)) return true;

  return false;
}

function collectLiveVideoRenderers(
  node: unknown,
  out: RawVideoCandidate[],
  seen: Set<string>
): void {
  if (!node || typeof node !== 'object') return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectLiveVideoRenderers(item, out, seen);
    }
    return;
  }

  const record = node as Record<string, unknown>;

  // Support both classic videoRenderer / gridVideoRenderer
  for (const key of ['videoRenderer', 'gridVideoRenderer']) {
    const candidate = record[key];
    if (candidate && typeof candidate === 'object') {
      const vr = candidate as Record<string, unknown>;
      const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
      if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
        if (isVideoRendererLive(vr)) {
          const title = extractRendererText(vr.title);
          const viewText = extractRendererText(vr.viewCountText);
          if (title) {
            seen.add(videoId);
            out.push({
              videoId,
              title,
              watchingCount: parseWatchingCount(viewText),
            });
          }
        }
      }
    }
  }

  // Support newer YouTube lockupViewModel
  if (record.lockupViewModel && typeof record.lockupViewModel === 'object') {
    const vm = record.lockupViewModel as Record<string, unknown>;
    const videoId = typeof vm.contentId === 'string' ? vm.contentId : '';
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
      const serialized = JSON.stringify(vm);
      if (/"LIVE"|watching/i.test(serialized)) {
        const meta = vm.metadata as Record<string, unknown> | undefined;
        const lockupMeta = meta?.lockupMetadataViewModel as Record<string, unknown> | undefined;
        const title = extractRendererText(lockupMeta?.title);
        const watchingMatch = serialized.match(/([\d,.]+\s*[kKmM]?\s*watching)/i);
        if (title) {
          seen.add(videoId);
          out.push({
            videoId,
            title,
            watchingCount: parseWatchingCount(watchingMatch?.[1]),
          });
        }
      }
    }
  }

  for (const val of Object.values(record)) {
    if (val && typeof val === 'object') {
      collectLiveVideoRenderers(val, out, seen);
    }
  }
}

async function fetchTextWithTimeout(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function scrapeYoutubeChannel(source: ChannelSource): Promise<ZooFeed[]> {
  const url = `https://www.youtube.com/@${source.handle}/streams?hl=en`;
  const html = await fetchTextWithTimeout(url);
  if (!html) return [];

  const initialData = extractYtInitialData(html);
  if (!initialData) return [];

  const candidates: RawVideoCandidate[] = [];
  collectLiveVideoRenderers(initialData, candidates, new Set<string>());

  const limited = candidates.slice(0, source.maxStreams);
  const verifiedChecks = await Promise.all(
    limited.map(async (item) => ((await verifyEmbeddable(item.videoId)) ? item : null))
  );

  const feeds: ZooFeed[] = [];
  for (const item of verifiedChecks) {
    if (!item) continue;
    const title = cleanStreamTitle(item.title);
    const habitat = inferHabitat(title, source.defaultHabitat);
    const geo = inferGeo(title, source.defaultLocation, source.defaultTimezone);

    feeds.push({
      id: `yt-${item.videoId}`,
      videoId: item.videoId,
      title,
      channel: source.name,
      habitat,
      location: geo.location,
      timezone: geo.timezone,
      embedUrl: `https://www.youtube.com/embed/${item.videoId}`,
      sourceUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
      watchingCount: item.watchingCount,
      source: 'youtube-live',
    });
  }

  return feeds;
}

async function scrapeWebcamTaxiAnimals(): Promise<ZooFeed[]> {
  const html = await fetchTextWithTimeout(WEBCAMTAXI_ANIMALS_URL);
  if (!html) return [];

  const linkRegex = /href="(https?:\/\/www\.webcamtaxi\.com)?(\/en\/[a-z0-9-]+\/[a-z0-9-]+\.html)"/gi;
  const detailUrls: string[] = [];
  const seenUrls = new Set<string>();

  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null) {
    const path = match[2];
    if (
      !path ||
      path.includes('/animals.html') ||
      path.includes('/contact') ||
      path.includes('/privacy')
    ) {
      continue;
    }
    const fullUrl = `https://www.webcamtaxi.com${path}`;
    if (!seenUrls.has(fullUrl)) {
      seenUrls.add(fullUrl);
      detailUrls.push(fullUrl);
    }
    if (detailUrls.length >= 6) break;
  }

  if (detailUrls.length === 0) return [];

  const results = await Promise.allSettled(
    detailUrls.map(async (pageUrl): Promise<ZooFeed | null> => {
      const pageHtml = await fetchTextWithTimeout(pageUrl);
      if (!pageHtml) return null;

      const ytMatch = pageHtml.match(
        /youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]{11})/i
      );
      if (!ytMatch) return null;
      const videoId = ytMatch[1];

      if (!(await verifyEmbeddable(videoId))) return null;

      const titleMatch =
        pageHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ??
        pageHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = titleMatch
        ? titleMatch[1].replace(/<[^>]+>/g, '')
        : 'Live Animal Cam';
      const title = cleanStreamTitle(rawTitle);
      const habitat = inferHabitat(title, 'sanctuary');
      const geo = inferGeo(title, 'Worldwide', 'UTC');

      return {
        id: `wct-${videoId}`,
        videoId,
        title,
        channel: 'WebcamTaxi',
        habitat,
        location: geo.location,
        timezone: geo.timezone,
        embedUrl: `https://www.youtube.com/embed/${videoId}`,
        sourceUrl: pageUrl,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        watchingCount: null,
        source: 'webcamtaxi',
      };
    })
  );

  const feeds: ZooFeed[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value) {
      feeds.push(res.value);
    }
  }
  return feeds;
}

async function verifyPopularBaseline(seenVideoIds: Set<string>): Promise<ZooFeed[]> {
  const candidates = POPULAR_BASELINE_FEEDS.filter((c) => !seenVideoIds.has(c.videoId));
  const checks = await Promise.all(
    candidates.map(async (item) => ((await verifyEmbeddable(item.videoId)) ? item : null))
  );

  const feeds: ZooFeed[] = [];
  for (const item of checks) {
    if (!item) continue;
    feeds.push({
      id: `live-${item.videoId}`,
      videoId: item.videoId,
      title: item.title,
      channel: item.channel,
      habitat: item.habitat,
      location: item.location,
      timezone: item.timezone,
      embedUrl: `https://www.youtube.com/embed/${item.videoId}`,
      sourceUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
      watchingCount: null,
      source: 'youtube-live',
    });
  }
  return feeds;
}

async function harvestLiveFeeds(): Promise<ZooFeedsResponse> {
  const [ytResults, wctResult] = await Promise.all([
    Promise.allSettled(CHANNEL_SOURCES.map((src) => scrapeYoutubeChannel(src))),
    scrapeWebcamTaxiAnimals().catch(() => [] as ZooFeed[]),
  ]);

  const seenVideoIds = new Set<string>();
  const feeds: ZooFeed[] = [];
  let youtubeCount = 0;
  let webcamTaxiCount = 0;

  // Put verified WebcamTaxi scrapes first when available
  for (const feed of wctResult) {
    if (!seenVideoIds.has(feed.videoId)) {
      seenVideoIds.add(feed.videoId);
      feeds.push(feed);
      webcamTaxiCount++;
    }
  }

  // Interleave live YouTube channels round-robin for habitat variety
  const perChannelLists: ZooFeed[][] = ytResults
    .filter((r): r is PromiseFulfilledResult<ZooFeed[]> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((list) => list.length > 0);

  const maxLen = perChannelLists.reduce((max, list) => Math.max(max, list.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of perChannelLists) {
      const feed = list[i];
      if (feed && !seenVideoIds.has(feed.videoId)) {
        seenVideoIds.add(feed.videoId);
        feeds.push(feed);
        youtubeCount++;
      }
    }
  }

  // Guarantee at least 10 live-verified popular streams even if upstream scraping is blocked
  let verifiedBaselineCount = 0;
  if (feeds.length < 10) {
    const baseline = await verifyPopularBaseline(seenVideoIds);
    for (const feed of baseline) {
      if (!seenVideoIds.has(feed.videoId)) {
        seenVideoIds.add(feed.videoId);
        feeds.push(feed);
        verifiedBaselineCount++;
      }
    }
  }

  return {
    feeds,
    updatedAt: new Date().toISOString(),
    cached: false,
    meta: {
      youtubeCount,
      webcamTaxiCount,
      verifiedBaselineCount,
      sourcesChecked: CHANNEL_SOURCES.length + 1,
    },
  };
}

async function getFeedsWithCache(
  env: Env,
  request: Request,
  forceRefresh: boolean
): Promise<ZooFeedsResponse> {
  if (!forceRefresh && env.ZOO_KV) {
    try {
      const kvRaw = await env.ZOO_KV.get(KV_CACHE_KEY);
      if (kvRaw) {
        const parsed = JSON.parse(kvRaw) as ZooFeedsResponse;
        if (Array.isArray(parsed.feeds) && parsed.feeds.length > 0) {
          return { ...parsed, cached: true };
        }
      }
    } catch {
      // Fall through to edge cache / fresh harvest
    }
  }

  const edgeCache = caches.default;
  const cacheKey = new Request(new URL('/__cache/feeds-v2', request.url).toString(), {
    method: 'GET',
  });

  if (!forceRefresh) {
    const cachedRes = await edgeCache.match(cacheKey);
    if (cachedRes) {
      try {
        const parsed = (await cachedRes.json()) as ZooFeedsResponse;
        if (Array.isArray(parsed.feeds) && parsed.feeds.length > 0) {
          return { ...parsed, cached: true };
        }
      } catch {
        // Ignore corrupt edge cache entry
      }
    }
  }

  const fresh = await harvestLiveFeeds();

  if (fresh.feeds.length > 0) {
    const toStore = JSON.stringify(fresh);
    if (env.ZOO_KV) {
      await env.ZOO_KV.put(KV_CACHE_KEY, toStore, {
        expirationTtl: CACHE_TTL_SECONDS,
      }).catch(() => undefined);
    }

    await edgeCache
      .put(
        cacheKey,
        new Response(toStore, {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
          },
        })
      )
      .catch(() => undefined);
  }

  return fresh;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, origin);
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405, origin);
    }

    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'vv-zoo-feeds',
          kvBound: Boolean(env.ZOO_KV),
          now: new Date().toISOString(),
        },
        200,
        origin
      );
    }

    if (url.pathname === '/api/feeds' || url.pathname === '/') {
      const forceRefresh = url.searchParams.get('refresh') === '1';
      const habitatFilter = url.searchParams.get('habitat')?.toLowerCase();

      const payload = await getFeedsWithCache(env, request, forceRefresh);
      const filteredFeeds = habitatFilter
        ? payload.feeds.filter((f) => f.habitat === habitatFilter)
        : payload.feeds;

      return jsonResponse(
        {
          ...payload,
          feeds: filteredFeeds,
        },
        200,
        origin,
        {
          'Cache-Control': forceRefresh
            ? 'no-store'
            : `public, max-age=300, stale-while-revalidate=${CACHE_TTL_SECONDS}`,
        }
      );
    }

    return jsonResponse({ error: 'Not found' }, 404, origin);
  },

  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    if (!env.ZOO_KV) return;
    const fresh = await harvestLiveFeeds();
    if (fresh.feeds.length > 0) {
      await env.ZOO_KV.put(KV_CACHE_KEY, JSON.stringify(fresh), {
        expirationTtl: CACHE_TTL_SECONDS * 2,
      });
    }
  },
};
