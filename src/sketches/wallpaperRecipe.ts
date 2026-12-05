import { createPrng, formatSeedHex, hashStringToUint32, type SeededRandom } from './prng';

export type WallpaperTheme = 'nocturne' | 'dusk' | 'paper' | 'neon' | 'earth';
export type ColorHarmony = 'analogous' | 'split-complementary' | 'triadic' | 'monochrome' | 'duotone';
export type AtmosphereStyle = 'gradient' | 'aura' | 'ridges' | 'spotlight';
export type PatternStyle =
  | 'flow-field'
  | 'topo-contours'
  | 'geometric-grid'
  | 'wave-ribbons'
  | 'spiral-vortex'
  | 'crystalline'
  | 'horizon-strata';
export type MotifStyle = 'celestial' | 'orbits' | 'constellation' | 'prism' | 'portal' | 'none';

export interface WallpaperPalette {
  bgStart: string;
  bgEnd: string;
  colors: string[];
  accent: string;
  ink: string;
  isLight: boolean;
}

export interface WallpaperRecipe {
  seed: string;
  seedInt: number;
  seedHex: string;
  theme: WallpaperTheme;
  harmony: ColorHarmony;
  palette: WallpaperPalette;
  atmosphere: AtmosphereStyle;
  pattern: PatternStyle;
  motif: MotifStyle;
  gradientAngle: number;
  noiseOctaves: number;
  noiseFalloff: number;
  noiseScale: number;
  density: number;
  anchorX: number;
  anchorY: number;
  vignetteStrength: number;
  grainAlpha: number;
}

/** Converts HSB (h: 0..360, s: 0..100, b: 0..100) to #rrggbb. */
export function hsbToHex(h: number, s: number, b: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const val = Math.max(0, Math.min(100, b)) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  const rgb: [number, number, number] =
    hue < 60 ? [c, x, 0] :
    hue < 120 ? [x, c, 0] :
    hue < 180 ? [0, c, x] :
    hue < 240 ? [0, x, c] :
    hue < 300 ? [x, 0, c] : [c, 0, x];

  return '#' + rgb.map((n) => Math.round((n + m) * 255).toString(16).padStart(2, '0')).join('');
}

/** Converts #rrggbb to rgba(r, g, b, alpha). */
export function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const a = Math.max(0, Math.min(1, alpha)).toFixed(3);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const HARMONY_OFFSETS: Record<ColorHarmony, readonly [number, number, number, number]> = {
  analogous: [0, 26, -26, 52],
  'split-complementary': [0, 150, 210, 22],
  triadic: [0, 120, 240, 32],
  monochrome: [0, 5, -5, 10],
  duotone: [0, 180, 14, 194],
};

function buildPalette(
  rng: SeededRandom,
  theme: WallpaperTheme,
  harmony: ColorHarmony
): WallpaperPalette {
  const baseHue = theme === 'earth' ? rng.pick([18, 28, 38, 95, 145, 205]) : rng.range(0, 360);
  const hues = HARMONY_OFFSETS[harmony].map((d) => baseHue + d);
  const makeColors = (sMin: number, sMax: number, bMin: number, bMax: number): string[] =>
    hues.map((h) => hsbToHex(h, rng.range(sMin, sMax), rng.range(bMin, bMax)));

  if (theme === 'paper') {
    const paperHue = rng.range(30, 48);
    return {
      bgStart: hsbToHex(paperHue, rng.range(6, 13), rng.range(93, 97)),
      bgEnd: hsbToHex(paperHue - 6, rng.range(10, 18), rng.range(86, 91)),
      colors: makeColors(40, 72, 30, 66),
      accent: hsbToHex(hues[1], rng.range(72, 92), rng.range(52, 74)),
      ink: hsbToHex(hues[0], 18, 16),
      isLight: true,
    };
  }

  if (theme === 'neon') {
    return {
      bgStart: hsbToHex(hues[0], rng.range(48, 70), rng.range(4, 8)),
      bgEnd: hsbToHex(hues[2], rng.range(52, 74), rng.range(9, 16)),
      colors: makeColors(78, 98, 72, 98),
      accent: hsbToHex(hues[1], rng.range(88, 100), rng.range(92, 100)),
      ink: '#f4f7ff',
      isLight: false,
    };
  }

  if (theme === 'earth') {
    return {
      bgStart: hsbToHex(hues[0], rng.range(24, 40), rng.range(12, 20)),
      bgEnd: hsbToHex(hues[2], rng.range(22, 36), rng.range(20, 32)),
      colors: makeColors(28, 52, 46, 76),
      accent: hsbToHex(hues[1], rng.range(52, 72), rng.range(76, 90)),
      ink: '#f3ede2',
      isLight: false,
    };
  }

  if (theme === 'dusk') {
    return {
      bgStart: hsbToHex(hues[0], rng.range(45, 65), rng.range(15, 25)),
      bgEnd: hsbToHex(hues[1], rng.range(50, 72), rng.range(32, 46)),
      colors: makeColors(52, 84, 54, 92),
      accent: hsbToHex(hues[1], rng.range(76, 92), rng.range(86, 98)),
      ink: '#f6f4ef',
      isLight: false,
    };
  }

  // Nocturne
  return {
    bgStart: hsbToHex(hues[0], rng.range(36, 58), rng.range(5, 11)),
    bgEnd: hsbToHex(hues[2], rng.range(32, 52), rng.range(12, 20)),
    colors: makeColors(48, 84, 48, 90),
    accent: hsbToHex(hues[1], rng.range(70, 92), rng.range(88, 99)),
    ink: '#f2f4f8',
    isLight: false,
  };
}

/** Deterministically rolls every visual trait for a wallpaper from a seed string. */
export function buildWallpaperRecipe(seed: string): WallpaperRecipe {
  const seedInt = hashStringToUint32(seed);
  const rng = createPrng(seedInt);

  const theme = rng.pick<WallpaperTheme>(['nocturne', 'dusk', 'paper', 'neon', 'earth']);
  const harmony = rng.pick<ColorHarmony>([
    'analogous',
    'split-complementary',
    'triadic',
    'monochrome',
    'duotone',
  ]);
  const palette = buildPalette(rng, theme, harmony);

  return {
    seed,
    seedInt,
    seedHex: formatSeedHex(seedInt),
    theme,
    harmony,
    palette,
    atmosphere: rng.pick<AtmosphereStyle>(['gradient', 'aura', 'ridges', 'spotlight']),
    pattern: rng.pick<PatternStyle>([
      'flow-field',
      'topo-contours',
      'geometric-grid',
      'wave-ribbons',
      'spiral-vortex',
      'crystalline',
      'horizon-strata',
    ]),
    motif: rng.pick<MotifStyle>(['celestial', 'orbits', 'constellation', 'prism', 'portal', 'none']),
    gradientAngle: rng.range(0, Math.PI * 2),
    noiseOctaves: rng.int(2, 5),
    noiseFalloff: rng.range(0.42, 0.62),
    noiseScale: rng.range(1.5, 3.8),
    density: rng.range(0.68, 1.35),
    anchorX: rng.pick([0.33, 0.5, 0.67] as const),
    anchorY: rng.pick([0.34, 0.46, 0.5, 0.62] as const),
    vignetteStrength: palette.isLight ? rng.range(0.08, 0.16) : rng.range(0.22, 0.4),
    grainAlpha: palette.isLight ? rng.int(8, 14) : rng.int(9, 17),
  };
}

const LABELS: Record<string, string> = {
  nocturne: 'Nocturne',
  dusk: 'Dusk',
  paper: 'Paper',
  neon: 'Neon',
  earth: 'Earth',
  analogous: 'Analogous',
  'split-complementary': 'Split-Comp',
  triadic: 'Triadic',
  monochrome: 'Monochrome',
  duotone: 'Duotone',
  'flow-field': 'Flow Field',
  'topo-contours': 'Topo Contours',
  'geometric-grid': 'Geometric Grid',
  'wave-ribbons': 'Wave Ribbons',
  'spiral-vortex': 'Spiral Vortex',
  crystalline: 'Crystalline',
  'horizon-strata': 'Horizon Strata',
  celestial: 'Celestial',
  orbits: 'Orbits',
  constellation: 'Constellation',
  prism: 'Prism',
  portal: 'Portal',
  none: 'Minimal',
};

export function describeRecipe(recipe: WallpaperRecipe): string {
  return [
    LABELS[recipe.theme],
    LABELS[recipe.harmony],
    LABELS[recipe.pattern],
    LABELS[recipe.motif],
    `#${recipe.seedHex}`,
  ].join(' · ');
}
