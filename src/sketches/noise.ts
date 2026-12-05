import { createPrng } from './prng';
import { clamp01 } from './utils';

export type Noise2D = (x: number, y: number) => number;

/**
 * Fast seeded 2D Perlin gradient noise returning values normalized in [0, 1].
 * Deterministic for any given 32-bit integer seed.
 */
export function createPerlin2D(seedInt: number): Noise2D {
  const rng = createPrng(seedInt);
  const p = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];

  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (hash: number, x: number, y: number): number => {
    switch (hash & 7) {
      case 0: return x + y;
      case 1: return -x + y;
      case 2: return x - y;
      case 3: return -x - y;
      case 4: return x;
      case 5: return -x;
      case 6: return y;
      default: return -y;
    }
  };

  return (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;

    const u = fade(xf);
    const v = fade(yf);

    const aa = p[p[X] + Y];
    const ab = p[p[X] + Y + 1];
    const ba = p[p[X + 1] + Y];
    const bb = p[p[X + 1] + Y + 1];

    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf));
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1));
    return clamp01(0.5 + 0.5 * (x1 + v * (x2 - x1)));
  };
}

/** Layers multiple octaves of 2D noise (Fractal Brownian Motion) normalized to [0, 1]. */
export function fbm(
  noise: Noise2D,
  x: number,
  y: number,
  octaves: number,
  persistence: number
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let maxAmp = 0;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * freq, y * freq) * amp;
    maxAmp += amp;
    amp *= persistence;
    freq *= 2;
  }
  return sum / maxAmp;
}

/**
 * Convenience seeded multi-octave 2D noise sampler.
 * Replaces p5.js `noiseSeed()` + `noiseDetail()` + `noise(x, y)`.
 */
export function createFbmNoise2D(
  seedInt: number,
  octaves = 4,
  persistence = 0.5
): (x: number, y?: number) => number {
  const base = createPerlin2D(seedInt);
  const clampedOctaves = Math.max(1, Math.round(octaves));
  return (x: number, y = 0): number => fbm(base, x, y, clampedOctaves, persistence);
}
