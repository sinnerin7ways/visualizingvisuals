import { createPrng, type SeededRandom } from '../prng';
import { hexToRgba } from '../utils';
import type { WallpaperRecipe } from '../wallpaperRecipe';

/**
 * Fast, deterministic 2D gradient noise with quintic smoothing, fBm,
 * 2-stage domain warping, and divergence-free curl noise.
 */
export interface VectorField2D {
  noise: (x: number, y: number) => number;
  fbm: (x: number, y: number, octaves?: number, falloff?: number) => number;
  warpedFbm: (x: number, y: number, warpStrength?: number, octaves?: number) => number;
  curl: (x: number, y: number, eps?: number) => [number, number];
}

const GRADS: readonly [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071],
];

export function createVectorField2D(seed: number): VectorField2D {
  const rng = createPrng(seed);
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];

  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

  const noise = (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = fade(xf);
    const v = fade(yf);

    const X = xi & 255;
    const Y = yi & 255;

    const g00 = GRADS[perm[perm[X] + Y] & 7];
    const g10 = GRADS[perm[perm[X + 1] + Y] & 7];
    const g01 = GRADS[perm[perm[X] + Y + 1] & 7];
    const g11 = GRADS[perm[perm[X + 1] + Y + 1] & 7];

    const n00 = g00[0] * xf + g00[1] * yf;
    const n10 = g10[0] * (xf - 1) + g10[1] * yf;
    const n01 = g01[0] * xf + g01[1] * (yf - 1);
    const n11 = g11[0] * (xf - 1) + g11[1] * (yf - 1);

    const nx0 = n00 + (n10 - n00) * u;
    const nx1 = n01 + (n11 - n01) * u;
    // Normalized to ~[0, 1]
    return Math.max(0, Math.min(1, 0.5 + 0.5 * (nx0 + (nx1 - nx0) * v)));
  };

  const fbm = (x: number, y: number, octaves = 4, falloff = 0.52): number => {
    let sum = 0;
    let amp = 1;
    let maxAmp = 0;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x * freq, y * freq) * amp;
      maxAmp += amp;
      amp *= falloff;
      freq *= 2.03;
    }
    return sum / maxAmp;
  };

  const warpedFbm = (x: number, y: number, warpStrength = 1.15, octaves = 4): number => {
    const qx = fbm(x + 1.7, y + 9.2, 3, 0.5) - 0.5;
    const qy = fbm(x + 8.3, y + 2.8, 3, 0.5) - 0.5;
    const rx = fbm(x + qx * warpStrength * 2.0 + 3.1, y + qy * warpStrength * 2.0 + 5.4, 3, 0.5) - 0.5;
    const ry = fbm(x + qx * warpStrength * 2.0 + 6.7, y + qy * warpStrength * 2.0 + 1.3, 3, 0.5) - 0.5;
    return fbm(x + rx * warpStrength * 1.8, y + ry * warpStrength * 1.8, octaves, 0.52);
  };

  const curl = (x: number, y: number, eps = 0.015): [number, number] => {
    const n1 = warpedFbm(x, y + eps, 0.85, 3);
    const n2 = warpedFbm(x, y - eps, 0.85, 3);
    const n3 = warpedFbm(x + eps, y, 0.85, 3);
    const n4 = warpedFbm(x - eps, y, 0.85, 3);
    const dy = (n1 - n2) / (2 * eps);
    const dx = (n3 - n4) / (2 * eps);
    const len = Math.hypot(dy, -dx) || 1;
    return [dy / len, -dx / len];
  };

  return { noise, fbm, warpedFbm, curl };
}

/**
 * Adds a genuine optical bloom pass by downsampling the current canvas,
 * applying Gaussian blur, and compositing back with 'screen' (or 'soft-light' on paper).
 */
export function applyBloomPass(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isLight: boolean,
  strength = 0.28,
  blurPx = 22
): void {
  const scale = 0.25;
  const bw = Math.max(64, Math.round(w * scale));
  const bh = Math.max(64, Math.round(h * scale));

  const buf = document.createElement('canvas');
  buf.width = bw;
  buf.height = bh;
  const bctx = buf.getContext('2d');
  if (!bctx) return;

  bctx.drawImage(ctx.canvas, 0, 0, bw, bh);

  ctx.save();
  ctx.globalCompositeOperation = isLight ? 'soft-light' : 'screen';
  ctx.globalAlpha = strength;
  ctx.filter = `blur(${Math.max(4, Math.round(blurPx * (Math.min(w, h) / 1000)))}px)`;
  ctx.drawImage(buf, 0, 0, w, h);
  ctx.restore();
}

/**
 * Draws a rich directional base gradient with subtle ambient glow.
 */
export function drawBaseBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  recipe: WallpaperRecipe
): void {
  const { palette, gradientAngle } = recipe;
  const halfDiag = Math.hypot(w, h) * 0.55;
  const dx = Math.cos(gradientAngle) * halfDiag;
  const dy = Math.sin(gradientAngle) * halfDiag;

  const grad = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
  grad.addColorStop(0, palette.bgDeep);
  grad.addColorStop(0.55, palette.bgMid);
  grad.addColorStop(1, palette.surface);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

/**
 * Draws fine tactile starlight / mineral dust speckles.
 */
export function drawMicroSpeckles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  count: number,
  alphaMax: number,
  rng: SeededRandom
): void {
  const unit = Math.min(w, h);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const r = unit * rng.range(0.0005, 0.0018);
    ctx.fillStyle = hexToRgba(color, rng.range(alphaMax * 0.25, alphaMax));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
