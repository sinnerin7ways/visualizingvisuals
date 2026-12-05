import p5 from 'p5';
import { createPrng, hashStringToUint32 } from './prng';
import {
  clamp01,
  debounce,
  formatTimestamp,
  getInputInt,
  labelCanvas,
  syncUrlSeed,
  type RgbTuple,
} from './utils';

const PREVIEW_SIZE = 768;
const EXPORT_SIZE = 2048;

type MapPaletteId = 'natural' | 'parchment' | 'nocturnal';

interface MapPalette {
  deepOcean: RgbTuple;
  midOcean: RgbTuple;
  shallows: RgbTuple;
  beach: RgbTuple;
  desert: RgbTuple;
  savanna: RgbTuple;
  grass: RgbTuple;
  forest: RgbTuple;
  deepForest: RgbTuple;
  rock: RgbTuple;
  mountain: RgbTuple;
  snow: RgbTuple;
  contourLand: RgbTuple;
  contourSea: RgbTuple;
  contourAlpha: number;
}

interface MapParams {
  seed: string;
  seedInt: number;
  paletteId: MapPaletteId;
  seaLevel: number;
  moistureBias: number;
  featureSize: number;
  octaves: number;
  persistence: number;
  islandMode: boolean;
  hillshading: boolean;
  contours: boolean;
}

const PALETTES: Record<MapPaletteId, MapPalette> = {
  natural: {
    deepOcean: [16, 36, 62],
    midOcean: [26, 66, 102],
    shallows: [56, 128, 148],
    beach: [212, 194, 152],
    desert: [200, 174, 126],
    savanna: [158, 166, 104],
    grass: [104, 142, 82],
    forest: [62, 104, 64],
    deepForest: [38, 74, 52],
    rock: [112, 110, 108],
    mountain: [142, 140, 144],
    snow: [236, 240, 244],
    contourLand: [24, 30, 26],
    contourSea: [12, 26, 44],
    contourAlpha: 0.24,
  },
  parchment: {
    deepOcean: [64, 92, 98],
    midOcean: [92, 122, 124],
    shallows: [138, 162, 156],
    beach: [224, 206, 170],
    desert: [216, 192, 148],
    savanna: [194, 182, 138],
    grass: [164, 168, 124],
    forest: [122, 136, 102],
    deepForest: [92, 108, 86],
    rock: [148, 134, 116],
    mountain: [172, 158, 142],
    snow: [238, 232, 218],
    contourLand: [78, 60, 42],
    contourSea: [46, 68, 72],
    contourAlpha: 0.32,
  },
  nocturnal: {
    deepOcean: [10, 14, 22],
    midOcean: [16, 24, 38],
    shallows: [26, 44, 62],
    beach: [52, 68, 78],
    desert: [58, 62, 74],
    savanna: [46, 64, 68],
    grass: [34, 68, 64],
    forest: [24, 54, 54],
    deepForest: [18, 40, 44],
    rock: [64, 70, 84],
    mountain: [96, 106, 124],
    snow: [198, 214, 224],
    contourLand: [75, 241, 172],
    contourSea: [56, 132, 164],
    contourAlpha: 0.28,
  },
};

const PALETTE_LABELS: Record<MapPaletteId, string> = {
  natural: 'Natural Atlas',
  parchment: 'Vintage Parchment',
  nocturnal: 'Nocturnal Topo',
};

const mixRgb = (a: RgbTuple, b: RgbTuple, t: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Fast seeded 2D Perlin gradient noise returning values normalized roughly in [0, 1]. */
function createPerlin2D(seedInt: number): (x: number, y: number) => number {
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

function fbm(
  noise: (x: number, y: number) => number,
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

function computeFields(
  size: number,
  params: MapParams,
  elevOut: Float32Array,
  moistOut: Float32Array
): void {
  const elevNoise = createPerlin2D(params.seedInt ^ 0x1a2b3c4d);
  const moistNoise = createPerlin2D(params.seedInt ^ 0x5e6f7a8b);

  // Scale inversely with featureSize so larger featureSize = broader continents
  const baseFreq = 9.5 / (params.featureSize + 1.2);
  const moistFreq = baseFreq * 0.65;
  const moistOctaves = Math.max(2, Math.min(4, params.octaves));

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const dy = ny * 2 - 1;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      let e = fbm(elevNoise, nx * baseFreq, ny * baseFreq, params.octaves, params.persistence);

      if (params.islandMode) {
        const dx = nx * 2 - 1;
        const dist = Math.hypot(dx, dy);
        // Smooth radial falloff toward edges to form natural islands/archipelagos
        const falloff = Math.pow(clamp01(dist * 1.05), 2.15) * 0.58;
        e = clamp01(e * 1.15 - falloff);
      }

      const m = fbm(moistNoise, nx * moistFreq + 13.7, ny * moistFreq + 7.3, moistOctaves, 0.52);

      elevOut[row + x] = e;
      moistOut[row + x] = m;
    }
  }
}

function pickBiomeColor(
  e: number,
  m: number,
  sea: number,
  pal: MapPalette,
  speckle: number
): [number, number, number] {
  if (e < sea) {
    const depth = e / Math.max(0.01, sea); // 0 = deepest, 1 = shoreline
    if (depth < 0.55) {
      return mixRgb(pal.deepOcean, pal.midOcean, depth / 0.55);
    }
    return mixRgb(pal.midOcean, pal.shallows, (depth - 0.55) / 0.45);
  }

  // Normalized land altitude: 0 at shoreline -> 1 at highest peaks
  const alt = clamp01((e - sea) / Math.max(0.05, 1 - sea));

  if (alt < 0.065) {
    return mixRgb(pal.beach, m > 0.5 ? pal.grass : pal.desert, (alt / 0.065) * 0.25);
  }

  if (alt > 0.78) {
    return mixRgb(pal.mountain, pal.snow, clamp01((alt - 0.78) / 0.14));
  }

  if (alt > 0.6) {
    const rockCol = mixRgb(pal.rock, pal.mountain, (alt - 0.6) / 0.18);
    // Subtle craggy rock texture
    const rockGrain = 0.94 + speckle * 0.12;
    return [rockCol[0] * rockGrain, rockCol[1] * rockGrain, rockCol[2] * rockGrain];
  }

  // Lowland & midland biomes driven by moisture
  if (m < 0.28) {
    return mixRgb(pal.desert, pal.savanna, m / 0.28);
  }
  if (m < 0.52) {
    return mixRgb(pal.savanna, pal.grass, (m - 0.28) / 0.24);
  }
  if (m < 0.74) {
    const col = mixRgb(pal.grass, pal.forest, (m - 0.52) / 0.22);
    const canopy = 0.94 + speckle * 0.12;
    return [col[0] * canopy, col[1] * canopy, col[2] * canopy];
  }
  const deep = mixRgb(pal.forest, pal.deepForest, clamp01((m - 0.74) / 0.26));
  const canopy = 0.92 + speckle * 0.16;
  return [deep[0] * canopy, deep[1] * canopy, deep[2] * canopy];
}

function shadeMapToPixels(
  size: number,
  elevField: Float32Array,
  moistField: Float32Array,
  params: MapParams,
  pixels: Uint8ClampedArray
): void {
  const pal = PALETTES[params.paletteId];
  const sea = params.seaLevel;
  const moistBias = params.moistureBias;
  const doHillshade = params.hillshading;
  const doContours = params.contours;
  const contourSteps = 18;
  const cAlpha = pal.contourAlpha;

  for (let y = 0; y < size; y++) {
    const row = y * size;
    const yUp = y > 0 ? (y - 1) * size : row;
    const yDown = y < size - 1 ? (y + 1) * size : row;

    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const e = elevField[idx];
      const m = clamp01(moistField[idx] + moistBias);

      // Fast deterministic per-pixel micro-speckle for forest canopies & rocky scree
      const h = Math.imul(x * 374761393 + y * 668265263, 1274126177);
      const speckle = ((h ^ (h >>> 13)) & 255) / 255;

      let [r, g, b] = pickBiomeColor(e, m, sea, pal, speckle);

      // 3D directional hillshading on land
      if (doHillshade && e >= sea) {
        const xL = x > 0 ? x - 1 : x;
        const xR = x < size - 1 ? x + 1 : x;
        const dzdx = (elevField[row + xR] - elevField[row + xL]) * (size * 0.16);
        const dzdy = (elevField[yDown + x] - elevField[yUp + x]) * (size * 0.16);
        // Dot surface normal (-dzdx, -dzdy, 1) with NW sun direction
        const invLen = 1 / Math.hypot(dzdx, dzdy, 1);
        const ndotl = (-dzdx * -0.62 - dzdy * -0.62 + 0.48) * invLen;
        const shade = 0.74 + clamp01((ndotl + 0.35) / 1.35) * 0.44;
        r *= shade;
        g *= shade;
        b *= shade;
      }

      // Crisp 1px topographic / bathymetric contour lines via band-transition check
      if (doContours && x < size - 1 && y < size - 1) {
        const band = Math.floor(e * contourSteps);
        const bandR = Math.floor(elevField[idx + 1] * contourSteps);
        const bandD = Math.floor(elevField[yDown + x] * contourSteps);
        if (band !== bandR || band !== bandD) {
          const cCol = e < sea ? pal.contourSea : pal.contourLand;
          const inv = 1 - cAlpha;
          r = r * inv + cCol[0] * cAlpha;
          g = g * inv + cCol[1] * cAlpha;
          b = b * inv + cCol[2] * cAlpha;
        }
      }

      const pIdx = idx * 4;
      pixels[pIdx] = r < 0 ? 0 : r > 255 ? 255 : r;
      pixels[pIdx + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      pixels[pIdx + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      pixels[pIdx + 3] = 255;
    }
  }
}

export function mountPerlinMap(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let imgData: ImageData | null = null;
    const elevField = new Float32Array(PREVIEW_SIZE * PREVIEW_SIZE);
    const moistField = new Float32Array(PREVIEW_SIZE * PREVIEW_SIZE);
    let fieldsDirty = true;

    const params: MapParams = {
      seed: '',
      seedInt: 0,
      paletteId: 'natural',
      seaLevel: 0.46,
      moistureBias: 0,
      featureSize: 5,
      octaves: 5,
      persistence: 0.5,
      islandMode: true,
      hillshading: true,
      contours: true,
    };

    const seedInput = document.getElementById('seedInput') as HTMLInputElement | null;
    const paletteSelect = document.getElementById('paletteSelect') as HTMLSelectElement | null;
    const islandCheck = document.getElementById('islandMode') as HTMLInputElement | null;
    const hillshadeCheck = document.getElementById('hillshadeMode') as HTMLInputElement | null;
    const contourCheck = document.getElementById('contourMode') as HTMLInputElement | null;
    const saveBtn = document.getElementById('savePNG') as HTMLButtonElement | null;
    const messageEl = document.getElementById('message');

    const seaLevelSlider = document.getElementById('seaLevelSlider') as HTMLInputElement | null;
    const moistureSlider = document.getElementById('moistureSlider') as HTMLInputElement | null;
    const sizeSlider = document.getElementById('sizeSlider') as HTMLInputElement | null;
    const depthSlider = document.getElementById('depthSlider') as HTMLInputElement | null;
    const persistSlider = document.getElementById('persistSlider') as HTMLInputElement | null;

    const seaLevelValueEl = document.getElementById('seaLevelValue');
    const moistureValueEl = document.getElementById('moistureValue');
    const sizeValueEl = document.getElementById('sizeValue');
    const depthValueEl = document.getElementById('depthValue');
    const persistValueEl = document.getElementById('persistValue');

    const setSeed = (seed: string): void => {
      const clean = seed.trim() || 'atlas';
      params.seed = clean;
      params.seedInt = hashStringToUint32(clean);
      if (seedInput && seedInput.value !== clean) seedInput.value = clean;
      syncUrlSeed(clean);
      fieldsDirty = true;
    };

    const syncReadouts = (): void => {
      params.seaLevel = getInputInt('seaLevelSlider', 46) / 100;
      params.moistureBias = getInputInt('moistureSlider', 0) / 100;
      params.featureSize = getInputInt('sizeSlider', 5);
      params.octaves = getInputInt('depthSlider', 5);
      params.persistence = getInputInt('persistSlider', 5) / 10;

      const palVal = paletteSelect?.value;
      params.paletteId =
        palVal === 'parchment' || palVal === 'nocturnal' ? palVal : 'natural';
      params.islandMode = islandCheck ? islandCheck.checked : true;
      params.hillshading = hillshadeCheck ? hillshadeCheck.checked : true;
      params.contours = contourCheck ? contourCheck.checked : true;

      const climateLabel =
        params.moistureBias > 0.08
          ? 'Lush'
          : params.moistureBias < -0.08
            ? 'Arid'
            : 'Temperate';

      if (seaLevelValueEl) seaLevelValueEl.textContent = params.seaLevel.toFixed(2);
      if (moistureValueEl) moistureValueEl.textContent = climateLabel;
      if (sizeValueEl) sizeValueEl.textContent = String(params.featureSize);
      if (depthValueEl) depthValueEl.textContent = String(params.octaves);
      if (persistValueEl) persistValueEl.textContent = params.persistence.toFixed(1);

      seaLevelSlider?.setAttribute('aria-valuetext', params.seaLevel.toFixed(2));
      moistureSlider?.setAttribute('aria-valuetext', climateLabel);
      persistSlider?.setAttribute('aria-valuetext', params.persistence.toFixed(1));

      if (messageEl) {
        const mode = params.islandMode ? 'Archipelago' : 'Continent';
        messageEl.textContent = `${PALETTE_LABELS[params.paletteId]} · ${mode} · #${params.seed}`;
      }
    };

    const redrawMap = (): void => {
      if (!ctx || !imgData) return;
      if (fieldsDirty) {
        computeFields(PREVIEW_SIZE, params, elevField, moistField);
        fieldsDirty = false;
      }
      shadeMapToPixels(PREVIEW_SIZE, elevField, moistField, params, imgData.data);
      ctx.putImageData(imgData, 0, 0);
    };

    const scheduleNoiseRebuild = debounce(() => {
      fieldsDirty = true;
      redrawMap();
    }, 120);

    const exportHighResPng = (): void => {
      if (!saveBtn) return;
      const originalLabel = saveBtn.textContent;
      saveBtn.textContent = 'Exporting...';
      saveBtn.disabled = true;

      // Yield a frame so the button label updates before computing the 2048x2048 export
      window.setTimeout(() => {
        try {
          const off = document.createElement('canvas');
          off.width = EXPORT_SIZE;
          off.height = EXPORT_SIZE;
          const offCtx = off.getContext('2d');
          if (!offCtx) return;

          const outData = offCtx.createImageData(EXPORT_SIZE, EXPORT_SIZE);
          const hiElev = new Float32Array(EXPORT_SIZE * EXPORT_SIZE);
          const hiMoist = new Float32Array(EXPORT_SIZE * EXPORT_SIZE);
          computeFields(EXPORT_SIZE, params, hiElev, hiMoist);
          shadeMapToPixels(EXPORT_SIZE, hiElev, hiMoist, params, outData.data);
          offCtx.putImageData(outData, 0, 0);

          const safeSeed = params.seed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'map';
          const link = document.createElement('a');
          link.download = `perlin-map_${safeSeed}_${formatTimestamp()}.png`;
          link.href = off.toDataURL('image/png');
          link.click();
        } finally {
          saveBtn.textContent = originalLabel;
          saveBtn.disabled = false;
        }
      }, 20);
    };

    p.setup = () => {
      p.createCanvas(PREVIEW_SIZE, PREVIEW_SIZE);
      p.pixelDensity(1);
      p.noLoop();
      ctx = p.drawingContext as CanvasRenderingContext2D;
      labelCanvas(ctx, 'Perlin Map procedural terrain canvas');
      imgData = ctx.createImageData(PREVIEW_SIZE, PREVIEW_SIZE);

      const urlSeed = new URLSearchParams(window.location.search).get('seed')?.trim();
      setSeed(urlSeed || Math.random().toString(36).slice(2, 8));
      syncReadouts();
      redrawMap();

      // Instant re-shading sliders (zero noise recomputation!)
      [seaLevelSlider, moistureSlider].forEach((slider) => {
        slider?.addEventListener('input', () => {
          syncReadouts();
          redrawMap();
        });
      });

      // Noise-rebuilding sliders (debounced 120ms for smooth dragging)
      [sizeSlider, depthSlider, persistSlider].forEach((slider) => {
        slider?.addEventListener('input', () => {
          syncReadouts();
          scheduleNoiseRebuild();
        });
      });

      paletteSelect?.addEventListener('change', () => {
        syncReadouts();
        redrawMap();
      });

      islandCheck?.addEventListener('change', () => {
        scheduleNoiseRebuild.cancel();
        syncReadouts();
        fieldsDirty = true;
        redrawMap();
      });

      [hillshadeCheck, contourCheck].forEach((el) => {
        el?.addEventListener('change', () => {
          syncReadouts();
          redrawMap();
        });
      });

      const handleSeedInput = debounce(() => {
        if (!seedInput) return;
        setSeed(seedInput.value);
        syncReadouts();
        redrawMap();
      }, 180);

      seedInput?.addEventListener('input', handleSeedInput);
      seedInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleSeedInput.cancel();
          scheduleNoiseRebuild.cancel();
          setSeed(seedInput.value);
          syncReadouts();
          redrawMap();
        }
      });

      document.getElementById('paintFrame')?.addEventListener('click', () => {
        handleSeedInput.cancel();
        scheduleNoiseRebuild.cancel();
        setSeed(Math.random().toString(36).slice(2, 8));
        syncReadouts();
        redrawMap();
      });

      saveBtn?.addEventListener('click', exportHighResPng);
    };
  }, container);
}
