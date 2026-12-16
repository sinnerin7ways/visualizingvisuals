import { createPrng, formatSeedHex, hashStringToUint32 } from './prng';
import { EDITORIAL_PALETTES, type EditorialPalette } from './wallpaper/palettes';

export type WallpaperStyle =
  | 'biological'
  | 'cosmic'
  | 'dreamy'
  | 'architectural'
  | 'mathematical'
  | 'trippy';

export type WallpaperAspect = 'square' | '9:16' | '16:9';

export const WALLPAPER_STYLES: readonly WallpaperStyle[] = [
  'biological',
  'cosmic',
  'dreamy',
  'architectural',
  'mathematical',
  'trippy',
];

export const STYLE_LABELS: Record<WallpaperStyle, string> = {
  biological: 'Biological',
  cosmic: 'Cosmic',
  dreamy: 'Dreamy',
  architectural: 'Nonliminal',
  mathematical: 'Mathematical',
  trippy: 'Trippy',
};

export const SUBTYPE_LABELS: Record<WallpaperStyle, readonly string[]> = {
  biological: ['Bioluminescent Jelly', 'Radiolarian Glass', 'Mycelial Coral', 'Cellular Mitosis'],
  cosmic: ['Relativistic Black Hole', 'Nebula Dust Pillars', 'Ringed Exoplanet', 'Spiral Galaxy'],
  dreamy: ['Cloud Archipelago', 'Mirror Lake Lanterns', 'Twilight Sunbeams', 'Dream Window'],
  architectural: ['Sunlit Courtyard', 'Escher Stairways', 'Botanical Conservatory', 'Oculus Atrium'],
  mathematical: ['Strange Attractor', 'Hyperbolic Disk', 'Harmonograph Rose', 'Julia Orbit Trap'],
  trippy: ['Kaleidoscopic Mandala', 'Liquid-Oil Melt', 'Moiré Wormhole', 'Chromatic Echoes'],
};

export interface HexSeedParts {
  styleIndex: number;
  style: WallpaperStyle;
  paletteIndex: number;
  dnaHex: string;
}

export interface WallpaperRecipe {
  seed: string;
  canonicalSeed: string;
  seedInt: number;
  seedHex: string;
  style: WallpaperStyle;
  subtype: number;
  subtypeLabel: string;
  paletteIndex: number;
  palette: EditorialPalette;
  aspect: WallpaperAspect;
  gradientAngle: number;
  lightAngle: number;
  lightElevation: number;
  noiseScale: number;
  warpStrength: number;
  turbulence: number;
  density: number;
  dispersion: number;
  atmosphereMist: number;
  anchorX: number;
  anchorY: number;
  vignetteStrength: number;
  grainAlpha: number;
}

/** Unbroken 10-char hex seed: [0]=style nibble, [1..2]=palette byte, [3..9]=7-char composition DNA. */
const HEX_SEED_RE = /^[0-9a-f]{10}$/i;
const HEX_CHARS = '0123456789abcdef';

export function randomHex(length = 7): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += HEX_CHARS[Math.floor(Math.random() * 16)];
  }
  return out;
}

export function formatHexSeed(
  style: WallpaperStyle,
  paletteIndex: number,
  dnaHex: string
): string {
  const sIdx = Math.max(0, WALLPAPER_STYLES.indexOf(style));
  const sChar = (sIdx & 0xf).toString(16);
  const pByte = (
    ((paletteIndex % EDITORIAL_PALETTES.length) + EDITORIAL_PALETTES.length) %
    EDITORIAL_PALETTES.length
  )
    .toString(16)
    .padStart(2, '0');
  const cleanDna = dnaHex.toLowerCase().replace(/[^0-9a-f]/g, '').padEnd(7, '0').slice(0, 7);
  return `${sChar}${pByte}${cleanDna}`;
}

export function generateRandomHexSeed(): string {
  const style = WALLPAPER_STYLES[Math.floor(Math.random() * WALLPAPER_STYLES.length)];
  const paletteIndex = Math.floor(Math.random() * EDITORIAL_PALETTES.length);
  return formatHexSeed(style, paletteIndex, randomHex(7));
}

/**
 * Parses an unbroken 10-character hex seed directly, or deterministically hashes
 * any arbitrary free-text seed into style, palette, and 7-char hex DNA.
 */
export function parseHexSeedParts(rawSeed: string): HexSeedParts {
  const trimmed = rawSeed.trim().toLowerCase();
  if (HEX_SEED_RE.test(trimmed)) {
    const sNibble = parseInt(trimmed.slice(0, 1), 16);
    const pByte = parseInt(trimmed.slice(1, 3), 16);
    const styleIndex = sNibble % WALLPAPER_STYLES.length;
    const paletteIndex = pByte % EDITORIAL_PALETTES.length;
    return {
      styleIndex,
      style: WALLPAPER_STYLES[styleIndex],
      paletteIndex,
      dnaHex: trimmed.slice(3, 10),
    };
  }

  // Arbitrary user text / shorter hex → deterministic mapping
  const hash = hashStringToUint32(trimmed || 'visuals');
  const rng = createPrng(hash);
  const styleIndex = rng.int(0, WALLPAPER_STYLES.length - 1);
  const paletteIndex = rng.int(0, EDITORIAL_PALETTES.length - 1);
  const dnaHex = formatSeedHex(hash ^ 0x5a5a5a5a).toLowerCase().slice(0, 7);
  return {
    styleIndex,
    style: WALLPAPER_STYLES[styleIndex],
    paletteIndex,
    dnaHex,
  };
}

/**
 * Mutates only the unlocked character slices of the unbroken hex seed:
 * char 0 (style), chars 1–2 (palette), chars 3–9 (composition DNA).
 */
export function mutateHexSeed(
  currentSeed: string,
  updates: {
    style?: WallpaperStyle;
    paletteIndex?: number;
    dnaHex?: string;
    rerollStyle?: boolean;
    rerollPalette?: boolean;
    rerollDna?: boolean;
  }
): string {
  const parts = parseHexSeedParts(currentSeed);

  let nextStyle = parts.style;
  if (updates.style) {
    nextStyle = updates.style;
  } else if (updates.rerollStyle) {
    nextStyle = WALLPAPER_STYLES[Math.floor(Math.random() * WALLPAPER_STYLES.length)];
  }

  let nextPalette = parts.paletteIndex;
  if (typeof updates.paletteIndex === 'number') {
    nextPalette = updates.paletteIndex;
  } else if (updates.rerollPalette) {
    nextPalette = Math.floor(Math.random() * EDITORIAL_PALETTES.length);
  }

  let nextDna = parts.dnaHex;
  if (updates.dnaHex) {
    nextDna = updates.dnaHex;
  } else if (updates.rerollDna) {
    nextDna = randomHex(7);
  }

  return formatHexSeed(nextStyle, nextPalette, nextDna);
}

/** Deterministically builds a full multi-plane composition recipe from any seed. */
export function buildWallpaperRecipe(
  rawSeed: string,
  aspect: WallpaperAspect = 'square'
): WallpaperRecipe {
  const parts = parseHexSeedParts(rawSeed);
  const canonicalSeed = formatHexSeed(parts.style, parts.paletteIndex, parts.dnaHex);

  // Hash ONLY style + DNA so changing palette keeps the exact subject & composition
  const dnaHash = hashStringToUint32(`${parts.style}:${parts.dnaHex}`);
  const rng = createPrng(dnaHash);
  const palette = EDITORIAL_PALETTES[parts.paletteIndex];

  const subtypes = SUBTYPE_LABELS[parts.style];
  const subtype = rng.int(0, subtypes.length - 1);

  let anchorX: number;
  let anchorY: number;
  if (aspect === '9:16') {
    anchorX = rng.range(0.42, 0.58);
    anchorY = rng.range(0.52, 0.64);
  } else if (aspect === '16:9') {
    anchorX = rng.pick([0.38, 0.5, 0.62] as const) + rng.range(-0.04, 0.04);
    anchorY = rng.range(0.44, 0.56);
  } else {
    anchorX = rng.range(0.42, 0.58);
    anchorY = rng.range(0.44, 0.56);
  }

  return {
    seed: rawSeed.trim() || canonicalSeed,
    canonicalSeed,
    seedInt: dnaHash,
    seedHex: formatSeedHex(dnaHash),
    style: parts.style,
    subtype,
    subtypeLabel: subtypes[subtype],
    paletteIndex: parts.paletteIndex,
    palette,
    aspect,
    gradientAngle: rng.range(0, Math.PI * 2),
    lightAngle: rng.range(-Math.PI * 0.85, -Math.PI * 0.15),
    lightElevation: rng.range(0.38, 0.78),
    noiseScale: rng.range(1.3, 3.0),
    warpStrength: rng.range(0.75, 1.65),
    turbulence: rng.range(0.5, 1.35),
    density: rng.range(0.8, 1.3),
    dispersion: rng.range(0.35, 1.0),
    atmosphereMist: rng.range(0.28, 0.72),
    anchorX,
    anchorY,
    vignetteStrength: palette.isLight ? rng.range(0.06, 0.12) : rng.range(0.22, 0.38),
    grainAlpha: palette.isLight ? rng.int(7, 11) : rng.int(8, 14),
  };
}

export function describeRecipe(recipe: WallpaperRecipe): string {
  return `${STYLE_LABELS[recipe.style]} · ${recipe.subtypeLabel} · ${recipe.palette.name}`;
}
