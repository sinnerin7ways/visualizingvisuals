import type { AcrossPuzzleDef } from './types';
import { WORDS_3, WORDS_4, WORDS_5, type WordClueEntry } from './wordBank';

/**
 * Deterministic seeded 5x5 mini crossword generator.
 * Uses precomputed bitset letter-position indices + Minimum Remaining Values (MRV)
 * backtracking so every calendar date produces a fresh, valid 5x5 mini in < 2ms.
 * Pure TypeScript with zero runtime dependencies (runs identically in browser & Cloudflare Workers).
 */

interface MiniTemplate {
  id: string;
  mask: readonly string[];
}

const MINI_TEMPLATES: readonly MiniTemplate[] = [
  { id: 'stair-a', mask: ['##...', '#....', '.....', '....#', '...##'] },
  { id: 'diamond', mask: ['#...#', '.....', '.....', '.....', '#...#'] },
  { id: 'corners-a', mask: ['#....', '.....', '.....', '.....', '....#'] },
  { id: 'sides-a', mask: ['#....', '#....', '.....', '....#', '....#'] },
  { id: 'caps-a', mask: ['##...', '.....', '.....', '.....', '...##'] },
  { id: 'stair-b', mask: ['...##', '....#', '.....', '#....', '##...'] },
  { id: 'corners-b', mask: ['....#', '.....', '.....', '.....', '#....'] },
  { id: 'sides-b', mask: ['....#', '....#', '.....', '#....', '#....'] },
  { id: 'caps-b', mask: ['...##', '.....', '.....', '.....', '##...'] },
];

const FALLBACK_PUZZLE: AcrossPuzzleDef = {
  id: 'fallback-mini',
  grid: ['HEART', 'EMBER', 'ABUSE', 'RESIN', 'TREND'],
  acrossClues: {
    HEART: 'Card suit alongside spades and clubs',
    EMBER: 'Glowing coal in a dying campfire',
    ABUSE: 'Mistreat or misuse',
    RESIN: 'Sticky sap that hardens in trees',
    TREND: 'Popular direction or viral craze',
  },
  downClues: {
    HEART: 'Vital organ that beats in your chest',
    EMBER: 'Warm spark beneath campfire ash',
    ABUSE: 'Use improperly or harshly',
    RESIN: 'Natural polymer used in varnish',
    TREND: 'General shift in style or data',
  },
};

interface Slot {
  index: number;
  direction: 'across' | 'down';
  length: 3 | 4 | 5;
  cells: number[]; // cell indices 0..24
}

interface LengthIndex {
  entries: readonly WordClueEntry[];
  clueByWord: Map<string, string>;
  wordBuckets: number;
  allMask: Uint32Array;
  /** letterMasks[pos][charIdx] -> Uint32Array of length wordBuckets */
  letterMasks: Uint32Array[][];
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function popcount32(x: number): number {
  let n = x - ((x >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24);
}

function buildLengthIndex(
  rawEntries: readonly WordClueEntry[],
  length: 3 | 4 | 5
): LengthIndex {
  const seen = new Set<string>();
  const entries: WordClueEntry[] = [];
  const clueByWord = new Map<string, string>();

  for (const item of rawEntries) {
    const w = item.word.trim().toUpperCase();
    if (w.length !== length || !/^[A-Z]+$/.test(w) || seen.has(w)) continue;
    seen.add(w);
    entries.push({ word: w, clue: item.clue });
    clueByWord.set(w, item.clue);
  }

  const wordBuckets = Math.ceil(entries.length / 32);
  const allMask = new Uint32Array(wordBuckets);
  const letterMasks: Uint32Array[][] = Array.from({ length }, () =>
    Array.from({ length: 26 }, () => new Uint32Array(wordBuckets))
  );

  for (let i = 0; i < entries.length; i++) {
    const bucket = i >>> 5;
    const bit = 1 << (i & 31);
    allMask[bucket] |= bit;
    const word = entries[i].word;
    for (let pos = 0; pos < length; pos++) {
      const ch = word.charCodeAt(pos) - 65;
      letterMasks[pos][ch][bucket] |= bit;
    }
  }

  return { entries, clueByWord, wordBuckets, allMask, letterMasks };
}

let cachedIndices: Record<3 | 4 | 5, LengthIndex> | null = null;

function getIndices(): Record<3 | 4 | 5, LengthIndex> {
  if (!cachedIndices) {
    cachedIndices = {
      3: buildLengthIndex(WORDS_3, 3),
      4: buildLengthIndex(WORDS_4, 4),
      5: buildLengthIndex(WORDS_5, 5),
    };
  }
  return cachedIndices;
}

function extractSlots(mask: readonly string[]): Slot[] {
  const size = 5;
  const playable = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < size && c < size && mask[r][c] !== '#';

  const slots: Slot[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!playable(r, c)) continue;

      if (!playable(r, c - 1) && playable(r, c + 1)) {
        const cells: number[] = [];
        let cc = c;
        while (playable(r, cc)) {
          cells.push(r * size + cc);
          cc++;
        }
        if (cells.length >= 3 && cells.length <= 5) {
          slots.push({
            index: slots.length,
            direction: 'across',
            length: cells.length as 3 | 4 | 5,
            cells,
          });
        }
      }

      if (!playable(r - 1, c) && playable(r + 1, c)) {
        const cells: number[] = [];
        let rr = r;
        while (playable(rr, c)) {
          cells.push(rr * size + c);
          rr++;
        }
        if (cells.length >= 3 && cells.length <= 5) {
          slots.push({
            index: slots.length,
            direction: 'down',
            length: cells.length as 3 | 4 | 5,
            cells,
          });
        }
      }
    }
  }

  return slots;
}

function solveTemplate(
  template: MiniTemplate,
  rand: () => number,
  maxNodes = 6000
): AcrossPuzzleDef | null {
  const indices = getIndices();
  const slots = extractSlots(template.mask);
  const grid = new Int8Array(25).fill(-1); // -1 = empty, 0..25 = A..Z

  // Pre-allocate scratch bitsets per length
  const scratch: Record<3 | 4 | 5, Uint32Array> = {
    3: new Uint32Array(indices[3].wordBuckets),
    4: new Uint32Array(indices[4].wordBuckets),
    5: new Uint32Array(indices[5].wordBuckets),
  };

  const filled = new Uint8Array(slots.length);
  const usedWords = new Set<string>();
  let nodes = 0;

  /** Computes matching bitset into scratch[slot.length] and returns candidate count. */
  const computeCandidates = (slot: Slot): number => {
    const idx = indices[slot.length];
    const buf = scratch[slot.length];
    const buckets = idx.wordBuckets;

    for (let b = 0; b < buckets; b++) {
      buf[b] = idx.allMask[b];
    }

    for (let p = 0; p < slot.length; p++) {
      const ch = grid[slot.cells[p]];
      if (ch >= 0) {
        const mask = idx.letterMasks[p][ch];
        for (let b = 0; b < buckets; b++) {
          buf[b] &= mask[b];
        }
      }
    }

    let count = 0;
    for (let b = 0; b < buckets; b++) {
      const v = buf[b];
      if (v !== 0) count += popcount32(v);
    }
    return count;
  };

  const extractCandidateIds = (slot: Slot): number[] => {
    const idx = indices[slot.length];
    const buf = scratch[slot.length];
    const ids: number[] = [];

    for (let b = 0; b < idx.wordBuckets; b++) {
      let wordBits = buf[b];
      while (wordBits !== 0) {
        const lsb = wordBits & -wordBits;
        const bitIdx = 31 - Math.clz32(lsb);
        const wordId = (b << 5) + bitIdx;
        if (!usedWords.has(idx.entries[wordId].word)) {
          ids.push(wordId);
        }
        wordBits ^= lsb;
      }
    }
    return ids;
  };

  const search = (remaining: number): boolean => {
    if (remaining === 0) return true;
    if (++nodes > maxNodes) return false;

    // MRV: choose unfilled slot with fewest valid candidates
    let bestSlot: Slot | null = null;
    let bestCount = Infinity;

    for (let i = 0; i < slots.length; i++) {
      if (filled[i]) continue;
      const count = computeCandidates(slots[i]);
      if (count === 0) return false;
      if (count < bestCount) {
        bestCount = count;
        bestSlot = slots[i];
        if (count === 1) break;
      }
    }

    if (!bestSlot) return false;

    // Recompute candidate list for the chosen MRV slot
    computeCandidates(bestSlot);
    const candidates = extractCandidateIds(bestSlot);
    if (candidates.length === 0) return false;

    // Fisher-Yates partial/full shuffle with seeded PRNG for daily variety
    const tryLimit = Math.min(candidates.length, 48);
    for (let i = 0; i < tryLimit; i++) {
      const j = i + Math.floor(rand() * (candidates.length - i));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    const idx = indices[bestSlot.length];
    filled[bestSlot.index] = 1;

    const placedPositions: number[] = [];
    for (let c = 0; c < tryLimit; c++) {
      const word = idx.entries[candidates[c]].word;
      placedPositions.length = 0;

      for (let p = 0; p < bestSlot.length; p++) {
        const cell = bestSlot.cells[p];
        if (grid[cell] === -1) {
          grid[cell] = word.charCodeAt(p) - 65;
          placedPositions.push(cell);
        }
      }

      usedWords.add(word);
      if (search(remaining - 1)) {
        return true;
      }
      usedWords.delete(word);

      for (let k = 0; k < placedPositions.length; k++) {
        grid[placedPositions[k]] = -1;
      }

      if (nodes > maxNodes) break;
    }

    filled[bestSlot.index] = 0;
    return false;
  };

  if (!search(slots.length)) return null;

  // Build final 5x5 grid rows and clue maps
  const rows: string[] = [];
  for (let r = 0; r < 5; r++) {
    let row = '';
    for (let c = 0; c < 5; c++) {
      if (template.mask[r][c] === '#') {
        row += '#';
      } else {
        row += String.fromCharCode(65 + grid[r * 5 + c]);
      }
    }
    rows.push(row);
  }

  const acrossClues: Record<string, string> = {};
  const downClues: Record<string, string> = {};

  for (const slot of slots) {
    let word = '';
    for (const cell of slot.cells) {
      word += String.fromCharCode(65 + grid[cell]);
    }
    const clue = indices[slot.length].clueByWord.get(word) ?? `${slot.length}-letter word`;
    if (slot.direction === 'across') {
      acrossClues[word] = clue;
    } else {
      downClues[word] = clue;
    }
  }

  return {
    id: `gen-${template.id}`,
    grid: rows,
    acrossClues,
    downClues,
  };
}

function getDayIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y || 2026, (m || 1) - 1, d || 1) / 86_400_000);
}

const DAILY_CACHE = new Map<string, AcrossPuzzleDef>();
const MAX_CACHE_ENTRIES = 16;

/**
 * Deterministically generates a fresh, valid 5x5 mini crossword for `dateStr` (YYYY-MM-DD).
 * Rotates grid templates sequentially by day so consecutive days never repeat the same shape.
 */
export function generateAcrossPuzzleForDate(dateStr: string): AcrossPuzzleDef {
  const cached = DAILY_CACHE.get(dateStr);
  if (cached) return cached;

  const dayIdx = getDayIndex(dateStr);
  const startTemplate =
    ((dayIdx % MINI_TEMPLATES.length) + MINI_TEMPLATES.length) % MINI_TEMPLATES.length;

  let result: AcrossPuzzleDef | null = null;

  // Try up to 4 attempts per template across all templates (usually succeeds on attempt 0)
  for (let offset = 0; offset < MINI_TEMPLATES.length && !result; offset++) {
    const template = MINI_TEMPLATES[(startTemplate + offset) % MINI_TEMPLATES.length];
    for (let attempt = 0; attempt < 4 && !result; attempt++) {
      const rand = createMulberry(
        hashSeed(`vv-across-v2:${dateStr}:${template.id}:${attempt}`)
      );
      result = solveTemplate(template, rand, 6000);
    }
  }

  const puzzle = result
    ? { ...result, id: `${dateStr}-${result.id}` }
    : FALLBACK_PUZZLE;

  if (DAILY_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = DAILY_CACHE.keys().next().value;
    if (oldestKey) DAILY_CACHE.delete(oldestKey);
  }
  DAILY_CACHE.set(dateStr, puzzle);
  return puzzle;
}
