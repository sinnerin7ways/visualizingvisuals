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

/** Sets accessible role and label attributes on a sketch's <canvas> element. */
export function labelCanvas(
  ctx: CanvasRenderingContext2D,
  label: string,
  role: 'img' | 'application' = 'img'
): void {
  ctx.canvas.setAttribute('role', role);
  ctx.canvas.setAttribute('aria-label', label);
}

export interface SketchHandle {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  destroy: () => void;
}

export interface SketchCanvasOptions {
  label?: string;
  role?: 'img' | 'application';
  pixelated?: boolean;
}

export interface SketchCanvas {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  resize: (width: number, height: number) => void;
}

/**
 * Mounts a native 2D <canvas> inside `containerId` with crisp 1:1 logical pixel backing
 * and accessible labeling. Replaces `new p5(...)` + `p.createCanvas(...)`.
 */
export function createSketchCanvas(
  containerId: string,
  width: number,
  height: number,
  options: SketchCanvasOptions = {}
): SketchCanvas | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  if (width > 0 && height > 0) {
    canvas.style.setProperty('--canvas-ratio', String(width / height));
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (options.pixelated) {
    ctx.imageSmoothingEnabled = false;
  }
  if (options.label) {
    labelCanvas(ctx, options.label, options.role ?? 'img');
  }

  container.replaceChildren(canvas);

  const resize = (nextWidth: number, nextHeight: number): void => {
    canvas.width = nextWidth;
    canvas.height = nextHeight;
    if (nextWidth > 0 && nextHeight > 0) {
      canvas.style.setProperty('--canvas-ratio', String(nextWidth / nextHeight));
    }
    if (options.pixelated) {
      ctx.imageSmoothingEnabled = false;
    }
  };

  return { container, canvas, ctx, resize };
}

/** Downloads a <canvas> element as a PNG file. */
export function saveCanvasPng(canvas: HTMLCanvasElement, filename: string): void {
  const link = document.createElement('a');
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/** Wires a button click handler to save a <canvas> as a timestamped PNG. */
export function bindSaveCanvas(
  canvas: HTMLCanvasElement,
  buttonId: string,
  prefix: string
): void {
  document.getElementById(buttonId)?.addEventListener('click', () => {
    saveCanvasPng(canvas, `${prefix}_${formatTimestamp()}.png`);
  });
}

export interface AnimationLoop {
  start: () => void;
  stop: () => void;
  isRunning: () => boolean;
  getFrameCount: () => number;
}

/**
 * Lightweight requestAnimationFrame loop controller with optional FPS capping.
 * Replaces `p.loop()` / `p.noLoop()` / `p.frameRate()`.
 */
export function createAnimationLoop(
  onFrame: (frameCount: number, now: number) => void,
  options: { fps?: number } = {}
): AnimationLoop {
  let rafId: number | null = null;
  let running = false;
  let frameCount = 0;
  let lastTick = 0;
  const minInterval = options.fps ? 1000 / options.fps : 0;

  const tick = (now: number): void => {
    if (!running || document.hidden) {
      rafId = null;
      return;
    }
    rafId = window.requestAnimationFrame(tick);

    if (minInterval > 0 && lastTick !== 0 && now - lastTick < minInterval) {
      return;
    }
    lastTick = now;
    frameCount++;
    onFrame(frameCount, now);
  };

  const onVisibilityChange = (): void => {
    if (!running) return;
    if (document.hidden) {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (rafId === null) {
      lastTick = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      lastTick = 0;
      document.addEventListener('visibilitychange', onVisibilityChange);
      if (!document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    },
    stop() {
      running = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
    isRunning() {
      return running;
    },
    getFrameCount() {
      return frameCount;
    },
  };
}

/** Loads a single image from a URL and resolves once decoded. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

/** Loads a named map of image URLs in parallel. */
export async function loadImages<T extends Record<string, string>>(
  sources: T
): Promise<Record<keyof T, HTMLImageElement>> {
  const entries = await Promise.all(
    (Object.keys(sources) as (keyof T)[]).map(async (key) => {
      const img = await loadImage(sources[key]);
      return [key, img] as const;
    })
  );
  return Object.fromEntries(entries) as Record<keyof T, HTMLImageElement>;
}

/** Reads the `?seed=` query parameter from the current URL, trimmed. */
export function readUrlSeed(): string {
  return new URLSearchParams(window.location.search).get('seed')?.trim() ?? '';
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
