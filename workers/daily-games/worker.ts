import {
  buildWorkerAcrossMeta,
  checkWorkerAcross,
  getAcrossPuzzleForDate,
  revealWorkerAcross,
} from './acrossPuzzles';

export interface Env {
  // No KV required; uses Cloudflare edge Cache API for NYT daily puzzle caching.
}

type TileState = 'correct' | 'present' | 'absent';
type ClusterLevel = 0 | 1 | 2 | 3;

interface NytWordleResponse {
  id: number;
  solution: string;
  print_date: string;
  days_since_launch: number;
  editor?: string;
}

interface DailyWordlePuzzle {
  date: string;
  puzzleNumber: number;
  solution: string;
}

interface NytConnectionsCard {
  content?: string;
  position?: number;
}

interface NytConnectionsCategory {
  title?: string;
  cards?: NytConnectionsCard[];
}

interface NytConnectionsResponse {
  status?: string;
  id?: number;
  print_date?: string;
  categories?: NytConnectionsCategory[];
}

interface WorkerClusterGroup {
  level: ClusterLevel;
  title: string;
  words: string[];
}

interface DailyConnectionsPuzzle {
  date: string;
  puzzleNumber: number;
  cards: string[];
  groups: WorkerClusterGroup[];
}

const MAX_GUESSES = 6;
const WORD_LENGTH = 5;
const CLUSTERS_MAX_MISTAKES = 4;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GUESS_RE = /^[a-z]{5}$/;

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

function getUtcDateString(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveAllowedDate(rawDate: string | null): string | null {
  const date = rawDate?.trim() || getUtcDateString(0);
  if (!DATE_RE.test(date)) return null;
  if (date < getUtcDateString(-1) || date > getUtcDateString(1)) return null;
  return date;
}

async function readEdgeCache<T>(cacheUrl: string): Promise<T | null> {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return null;
  try {
    const cached = await cache.match(new Request(cacheUrl));
    if (cached) return (await cached.json()) as T;
  } catch {
    // Ignore cache read issues
  }
  return null;
}

async function writeEdgeCache(cacheUrl: string, value: unknown): Promise<void> {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return;
  try {
    await cache.put(
      new Request(cacheUrl),
      new Response(JSON.stringify(value), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=43200',
        },
      })
    );
  } catch {
    // Ignore cache write errors in local dev runtimes
  }
}

async function fetchOfficialWordle(date: string): Promise<DailyWordlePuzzle | null> {
  const cacheUrl = `https://cache.visualizingvisuals.internal/wordle/${date}`;
  const cached = await readEdgeCache<DailyWordlePuzzle>(cacheUrl);
  if (cached) return cached;

  const upstream = await fetch(`https://www.nytimes.com/svc/wordle/v2/${date}.json`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'VisualizingVisuals-DailyGames/1.0',
    },
  });
  if (!upstream.ok) return null;

  const data = (await upstream.json()) as Partial<NytWordleResponse>;
  if (
    typeof data.solution !== 'string' ||
    !GUESS_RE.test(data.solution.toLowerCase()) ||
    typeof data.days_since_launch !== 'number'
  ) {
    return null;
  }

  const puzzle: DailyWordlePuzzle = {
    date: typeof data.print_date === 'string' ? data.print_date : date,
    puzzleNumber: data.days_since_launch,
    solution: data.solution.toLowerCase(),
  };
  await writeEdgeCache(cacheUrl, puzzle);
  return puzzle;
}

async function fetchOfficialConnections(
  date: string
): Promise<DailyConnectionsPuzzle | null> {
  const cacheUrl = `https://cache.visualizingvisuals.internal/connections/${date}`;
  const cached = await readEdgeCache<DailyConnectionsPuzzle>(cacheUrl);
  if (cached) return cached;

  const upstream = await fetch(
    `https://www.nytimes.com/svc/connections/v2/${date}.json`,
    {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'VisualizingVisuals-DailyGames/1.0',
      },
    }
  );
  if (!upstream.ok) return null;

  const data = (await upstream.json()) as NytConnectionsResponse;
  if (!Array.isArray(data.categories) || data.categories.length !== 4) {
    return null;
  }

  const groups: WorkerClusterGroup[] = [];
  const positionedCards: { content: string; position: number }[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < 4; i++) {
    const cat = data.categories[i];
    if (
      typeof cat?.title !== 'string' ||
      !Array.isArray(cat.cards) ||
      cat.cards.length !== 4
    ) {
      return null;
    }

    const words: string[] = [];
    for (let j = 0; j < 4; j++) {
      const card = cat.cards[j];
      const text = typeof card?.content === 'string' ? card.content.trim() : '';
      // Skip image-only Connections puzzles gracefully so client falls back cleanly
      if (!text) return null;
      const upper = text.toUpperCase();
      if (seen.has(upper)) return null;
      seen.add(upper);
      words.push(text);
      positionedCards.push({
        content: text,
        position: typeof card.position === 'number' ? card.position : i * 4 + j,
      });
    }

    groups.push({
      level: i as ClusterLevel,
      title: cat.title.trim(),
      words,
    });
  }

  positionedCards.sort((a, b) => a.position - b.position);

  const puzzle: DailyConnectionsPuzzle = {
    date: typeof data.print_date === 'string' ? data.print_date : date,
    puzzleNumber: typeof data.id === 'number' ? data.id : 1,
    cards: positionedCards.map((c) => c.content),
    groups,
  };
  await writeEdgeCache(cacheUrl, puzzle);
  return puzzle;
}

function evaluateGuess(guess: string, solution: string): TileState[] {
  const states: TileState[] = new Array(WORD_LENGTH).fill('absent');
  const remaining = new Map<string, number>();

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === solution[i]) {
      states[i] = 'correct';
    } else {
      const ch = solution[i];
      remaining.set(ch, (remaining.get(ch) ?? 0) + 1);
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (states[i] === 'correct') continue;
    const ch = guess[i];
    const count = remaining.get(ch) ?? 0;
    if (count > 0) {
      states[i] = 'present';
      remaining.set(ch, count - 1);
    }
  }

  return states;
}

function sanitizeIndices(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 25)
    .slice(0, 25);
}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ error: 'Origin not allowed' }, 403, origin);
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse(
        { ok: true, games: ['letters', 'clusters', 'across'], utcDate: getUtcDateString(0) },
        200,
        origin
      );
    }

    // --- Letters (Official NYT Wordle) ---
    if (url.pathname === '/letters/meta' && request.method === 'GET') {
      const date = resolveAllowedDate(url.searchParams.get('date'));
      if (!date) {
        return jsonResponse({ error: 'Date must be within today’s window (YYYY-MM-DD).' }, 400, origin);
      }

      const puzzle = await fetchOfficialWordle(date);
      if (!puzzle) return jsonResponse({ error: 'Daily puzzle unavailable.' }, 502, origin);

      return jsonResponse(
        {
          date: puzzle.date,
          puzzleNumber: puzzle.puzzleNumber,
          wordLength: WORD_LENGTH,
          maxGuesses: MAX_GUESSES,
          source: 'official',
        },
        200,
        origin,
        'public, max-age=300'
      );
    }

    if (
      (url.pathname === '/letters/guess' || url.pathname === '/letters/guess-unlisted') &&
      request.method === 'POST'
    ) {
      let payload: { date?: unknown; guess?: unknown; attempt?: unknown };
      try {
        payload = (await request.json()) as { date?: unknown; guess?: unknown; attempt?: unknown };
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin);
      }

      const date = resolveAllowedDate(typeof payload.date === 'string' ? payload.date : null);
      if (!date) return jsonResponse({ error: 'Invalid or out-of-range date.' }, 400, origin);

      const guess = typeof payload.guess === 'string' ? payload.guess.trim().toLowerCase() : '';
      if (!GUESS_RE.test(guess)) return jsonResponse({ error: 'Guess must be 5 letters.' }, 400, origin);

      const attempt =
        typeof payload.attempt === 'number' && Number.isInteger(payload.attempt)
          ? payload.attempt
          : 1;
      if (attempt < 1 || attempt > MAX_GUESSES) {
        return jsonResponse({ error: 'Attempt must be between 1 and 6.' }, 400, origin);
      }

      const puzzle = await fetchOfficialWordle(date);
      if (!puzzle) return jsonResponse({ error: 'Daily puzzle unavailable.' }, 502, origin);

      if (url.pathname === '/letters/guess-unlisted') {
        if (guess !== puzzle.solution) {
          return jsonResponse({ valid: false }, 200, origin);
        }

        const states = evaluateGuess(guess, puzzle.solution);
        return jsonResponse(
          {
            valid: true,
            result: {
              date: puzzle.date,
              puzzleNumber: puzzle.puzzleNumber,
              guess,
              states,
              won: true,
              solution: puzzle.solution,
            },
          },
          200,
          origin
        );
      }

      const states = evaluateGuess(guess, puzzle.solution);
      const won = states.every((s) => s === 'correct');
      const revealSolution = won || attempt >= MAX_GUESSES;

      return jsonResponse(
        {
          date: puzzle.date,
          puzzleNumber: puzzle.puzzleNumber,
          guess,
          states,
          won,
          ...(revealSolution ? { solution: puzzle.solution } : {}),
        },
        200,
        origin
      );
    }

    // --- Clusters (Official NYT Connections) ---
    if (url.pathname === '/clusters/meta' && request.method === 'GET') {
      const date = resolveAllowedDate(url.searchParams.get('date'));
      if (!date) {
        return jsonResponse({ error: 'Date must be within today’s window (YYYY-MM-DD).' }, 400, origin);
      }

      const puzzle = await fetchOfficialConnections(date);
      if (!puzzle) return jsonResponse({ error: 'Daily puzzle unavailable.' }, 502, origin);

      return jsonResponse(
        {
          date: puzzle.date,
          puzzleNumber: puzzle.puzzleNumber,
          cards: puzzle.cards,
          maxMistakes: CLUSTERS_MAX_MISTAKES,
          source: 'official',
        },
        200,
        origin,
        'public, max-age=300'
      );
    }

    if (url.pathname === '/clusters/guess' && request.method === 'POST') {
      let payload: {
        date?: unknown;
        words?: unknown;
        mistakesUsed?: unknown;
        solvedCount?: unknown;
      };
      try {
        payload = (await request.json()) as {
          date?: unknown;
          words?: unknown;
          mistakesUsed?: unknown;
          solvedCount?: unknown;
        };
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin);
      }

      const date = resolveAllowedDate(typeof payload.date === 'string' ? payload.date : null);
      if (!date) return jsonResponse({ error: 'Invalid or out-of-range date.' }, 400, origin);

      if (!Array.isArray(payload.words) || payload.words.length !== 4) {
        return jsonResponse({ error: 'Select exactly 4 cards.' }, 400, origin);
      }
      const submittedList = payload.words
        .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        .map((w) => w.trim().toUpperCase());
      const submitted = new Set(submittedList);
      if (submitted.size !== 4) {
        return jsonResponse({ error: 'Select 4 distinct cards.' }, 400, origin);
      }

      const mistakesUsed =
        typeof payload.mistakesUsed === 'number' && Number.isInteger(payload.mistakesUsed)
          ? Math.max(0, Math.min(CLUSTERS_MAX_MISTAKES, payload.mistakesUsed))
          : 0;
      const solvedCount =
        typeof payload.solvedCount === 'number' && Number.isInteger(payload.solvedCount)
          ? Math.max(0, Math.min(4, payload.solvedCount))
          : 0;

      const puzzle = await fetchOfficialConnections(date);
      if (!puzzle) return jsonResponse({ error: 'Daily puzzle unavailable.' }, 502, origin);

      let matchedGroup: WorkerClusterGroup | undefined;
      let maxOverlap = 0;

      for (const group of puzzle.groups) {
        let overlap = 0;
        for (const w of group.words) {
          if (submitted.has(w.trim().toUpperCase())) overlap++;
        }
        if (overlap === 4) {
          matchedGroup = group;
          break;
        }
        if (overlap > maxOverlap) maxOverlap = overlap;
      }

      if (matchedGroup) {
        const solved = solvedCount + 1 >= 4;
        return jsonResponse(
          {
            date: puzzle.date,
            matched: true,
            oneAway: false,
            solved,
            group: matchedGroup,
            ...(solved ? { allGroups: puzzle.groups } : {}),
          },
          200,
          origin
        );
      }

      const lost = mistakesUsed + 1 >= CLUSTERS_MAX_MISTAKES;
      return jsonResponse(
        {
          date: puzzle.date,
          matched: false,
          oneAway: maxOverlap === 3,
          solved: false,
          ...(lost ? { allGroups: puzzle.groups } : {}),
        },
        200,
        origin
      );
    }

    // --- Across (5x5 Daily Mini Crossword) ---
    if (url.pathname === '/across/meta' && request.method === 'GET') {
      const date = resolveAllowedDate(url.searchParams.get('date'));
      if (!date) {
        return jsonResponse({ error: 'Date must be within today’s window (YYYY-MM-DD).' }, 400, origin);
      }
      const puzzle = getAcrossPuzzleForDate(date);
      return jsonResponse(buildWorkerAcrossMeta(puzzle, date), 200, origin, 'public, max-age=300');
    }

    if (url.pathname === '/across/check' && request.method === 'POST') {
      let payload: { date?: unknown; cells?: unknown; indices?: unknown };
      try {
        payload = (await request.json()) as { date?: unknown; cells?: unknown; indices?: unknown };
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin);
      }

      const date = resolveAllowedDate(typeof payload.date === 'string' ? payload.date : null);
      if (!date) return jsonResponse({ error: 'Invalid or out-of-range date.' }, 400, origin);

      if (!Array.isArray(payload.cells) || payload.cells.length !== 25) {
        return jsonResponse({ error: 'Cells must be a 25-element array.' }, 400, origin);
      }
      const cells = payload.cells.map((v) => (typeof v === 'string' ? v.slice(0, 1) : ''));
      const indices = sanitizeIndices(payload.indices);

      const puzzle = getAcrossPuzzleForDate(date);
      return jsonResponse(checkWorkerAcross(puzzle, date, cells, indices), 200, origin);
    }

    if (url.pathname === '/across/reveal' && request.method === 'POST') {
      let payload: { date?: unknown; indices?: unknown };
      try {
        payload = (await request.json()) as { date?: unknown; indices?: unknown };
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin);
      }

      const date = resolveAllowedDate(typeof payload.date === 'string' ? payload.date : null);
      if (!date) return jsonResponse({ error: 'Invalid or out-of-range date.' }, 400, origin);

      const indices = sanitizeIndices(payload.indices);
      if (!indices || indices.length === 0) {
        return jsonResponse({ error: 'Provide at least one cell index to reveal.' }, 400, origin);
      }

      const puzzle = getAcrossPuzzleForDate(date);
      return jsonResponse(revealWorkerAcross(puzzle, date, indices), 200, origin);
    }

    return jsonResponse({ error: 'Not found' }, 404, origin);
  },
};
