import type p5 from 'p5';
import type { SeededRandom } from './prng';

export type RgbTuple = [number, number, number];

/** Matches --surface-1 (#121317) in src/styles/tokens.css for cohesive dark canvases. */
export const CANVAS_SURFACE_HEX = '#121317';

export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** Returns true when the user has requested reduced motion at the OS/browser level. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Formats current local date/time as YYYY-MM-DD_HH-MM-SS for PNG exports. */
export function formatTimestamp(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `${date}_${time}`;
}

/** Converts HSB (h: 0..360, s: 0..100, b: 0..100) to #rrggbb. */
export function hsbToHex(h: number, s: number, b: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const val = clamp(b, 0, 100) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  const rgb: [number, number, number] =
    hue < 60 ? [c, x, 0] :
    hue < 120 ? [x, c, 0] :
    hue < 180 ? [0, c, x] :
    hue < 240 ? [0, x, c] :
    hue < 300 ? [x, 0, c] : [c, 0, x];

  return (
    '#' +
    rgb
      .map((n) => Math.round((n + m) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Converts #rrggbb to rgba(r, g, b, alpha). */
export function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const a = clamp01(alpha).toFixed(3);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Reads an integer value from an <input> element by ID, falling back safely if missing or NaN. */
export function getInputInt(id: string, fallback: number): number {
  const el = document.getElementById(id) as HTMLInputElement | null;
  const parsed = parseInt(el?.value ?? '', 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/** Wires a button click handler to save the p5 canvas as a timestamped PNG. */
export function bindSaveCanvas(p: p5, buttonId: string, prefix: string): void {
  document.getElementById(buttonId)?.addEventListener('click', () => {
    p.saveCanvas(`${prefix}_${formatTimestamp()}`, 'png');
  });
}

/** Sets accessible role and label attributes on a sketch's <canvas> element. */
export function labelCanvas(
  ctx: CanvasRenderingContext2D,
  label: string,
  role: 'img' | 'application' = 'img'
): void {
  ctx.canvas.setAttribute('role', role);
  ctx.canvas.setAttribute('aria-label', label);
}

/** Syncs a `?seed=...` query parameter into the browser URL without adding a history entry. */
export function syncUrlSeed(seed: string): void {
  const url = new URL(window.location.href);
  if (seed) url.searchParams.set('seed', seed);
  else url.searchParams.delete('seed');
  window.history.replaceState({}, '', url.toString());
}

export interface DebouncedFn<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void;
  cancel: () => void;
}

/** Delays invoking fn until delayMs have elapsed since the last call, with .cancel() support. */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delayMs: number
): DebouncedFn<T> {
  let timer: number | null = null;
  const debounced = ((...args: Parameters<T>) => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      fn(...args);
    }, delayMs);
  }) as DebouncedFn<T>;

  debounced.cancel = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };

  return debounced;
}

interface CachedStageGradient {
  width: number;
  height: number;
  focusY: number;
  gradient: CanvasGradient;
}

const stageGradientCache = new WeakMap<CanvasRenderingContext2D, CachedStageGradient>();

/**
 * Draws a subtle dark studio spotlight backdrop matching site tokens,
 * caching the CanvasGradient per context so animation loops avoid per-frame allocations.
 */
export function drawStudioStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  focusY = 0.42
): void {
  let entry = stageGradientCache.get(ctx);
  if (
    !entry ||
    entry.width !== width ||
    entry.height !== height ||
    entry.focusY !== focusY
  ) {
    const unit = Math.min(width, height);
    const gradient = ctx.createRadialGradient(
      width * 0.5,
      height * focusY,
      unit * 0.055,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.51
    );
    gradient.addColorStop(0, '#1c202a');
    gradient.addColorStop(0.55, '#121317');
    gradient.addColorStop(1, '#0b0c0f');
    entry = { width, height, focusY, gradient };
    stageGradientCache.set(ctx, entry);
  }
  ctx.fillStyle = entry.gradient;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Allocates a reusable offscreen film-grain tile once per sketch so redraws
 * never allocate new offscreen canvases or ImageData buffers.
 */
export function createGrainTile(size = 256): {
  drawGrain: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    alpha: number,
    rng: SeededRandom
  ) => void;
} {
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tileCtx = tile.getContext('2d');
  const imgData = tileCtx?.createImageData(size, size) ?? null;

  return {
    drawGrain(ctx, width, height, alpha, rng) {
      if (!tileCtx || !imgData) return;
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = rng.int(0, 255);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = alpha;
      }
      tileCtx.putImageData(imgData, 0, 0);
      const pat = ctx.createPattern(tile, 'repeat');
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, width, height);
      }
    },
  };
}
