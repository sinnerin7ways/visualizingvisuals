export type RgbTuple = [number, number, number];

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
