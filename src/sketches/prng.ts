/**
 * Deterministic 32-bit hashing (FNV-1a) and seeded PRNG (Mulberry32).
 * Zero external dependencies — identical seeds always produce identical sequences.
 */

export interface SeededRandom {
  /** Returns a float in [0, 1). */
  next: () => number;
  /** Returns a float in [min, max). */
  range: (min: number, max: number) => number;
  /** Returns an integer in [min, max] (inclusive). */
  int: (min: number, max: number) => number;
  /** Picks a deterministic item from a non-empty array. */
  pick: <T>(items: readonly T[]) => T;
  /** Returns true with the given probability in [0, 1]. */
  chance: (probability: number) => boolean;
}

/** Hashes any string into an unsigned 32-bit integer (0 .. 4,294,967,295). */
export function hashStringToUint32(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Formats a 32-bit unsigned integer as a fixed 8-character lowercase hex string. */
export function formatSeedHex(seedInt: number): string {
  return (seedInt >>> 0).toString(16).padStart(8, '0');
}

/** Creates a deterministic PRNG sequence from a 32-bit unsigned integer seed. */
export function createPrng(seedInt: number): SeededRandom {
  let state = seedInt >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + next() * (max - min);

  const int = (min: number, max: number): number =>
    Math.floor(range(min, max + 1));

  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(next() * items.length)];

  const chance = (probability: number): boolean => next() < probability;

  return { next, range, int, pick, chance };
}
