import type p5 from 'p5';

export type RgbTuple = [number, number, number];

/** Matches --surface-1 (#121317) in src/styles/tokens.css for cohesive dark canvases. */
export const CANVAS_SURFACE_RGB: RgbTuple = [18, 19, 23];
export const CANVAS_SURFACE_HEX = '#121317';

/** Formats current local date/time as YYYY-MM-DD_HH-MM-SS for PNG exports. */
export function formatTimestamp(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `${date}_${time}`;
}

/** Converts a 6-digit hex color string (with or without #) into an RGB tuple. */
export function hexToRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.substring(0, 2), 16),
    parseInt(clean.substring(2, 4), 16),
    parseInt(clean.substring(4, 6), 16),
  ];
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

/** Delays invoking fn until delayMs have elapsed since the last call. */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delayMs: number
): (...args: Parameters<T>) => void {
  let timer: number | null = null;
  return (...args: Parameters<T>) => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      fn(...args);
    }, delayMs);
  };
}
