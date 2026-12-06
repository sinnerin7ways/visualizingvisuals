import { createFbmNoise2D } from './noise';
import { createPrng, type SeededRandom } from './prng';
import {
  CANVAS_SURFACE_HEX,
  createGrainTile,
  createSketchCanvas,
  debounce,
  formatTimestamp,
  readUrlSeed,
  saveCanvasPng,
  syncUrlSeed,
  type SketchHandle,
} from './utils';
import { drawAtmosphere } from './wallpaper/atmosphere';
import { drawMotif } from './wallpaper/motifs';
import { PATTERN_RENDERERS } from './wallpaper/patterns';
import {
  buildWallpaperRecipe,
  describeRecipe,
  type WallpaperRecipe,
} from './wallpaperRecipe';

export type AspectRatio = 'square' | '9:16' | '16:9';

const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  square: { width: 2880, height: 2880 },
  '9:16': { width: 2160, height: 3840 },
  '16:9': { width: 3840, height: 2160 },
};

const DEFAULT_MESSAGE = 'Seed-driven generative wallpaper.';

export function mountProceduralWallpaper(containerId: string): SketchHandle | null {
  const aspectRadios = document.querySelectorAll<HTMLInputElement>('input[name="aspectRatio"]');
  const seedInput = document.getElementById('seedInput') as HTMLInputElement | null;
  const randomizeBtn = document.getElementById('randomizeBtn') as HTMLButtonElement | null;
  const saveBtn = document.getElementById('savePNG') as HTMLButtonElement | null;
  const messageEl = document.getElementById('message');

  const getSelectedAspect = (): AspectRatio => {
    const val = document.querySelector<HTMLInputElement>('input[name="aspectRatio"]:checked')?.value;
    return val === '9:16' || val === '16:9' ? val : 'square';
  };

  let currentAspect: AspectRatio = getSelectedAspect();
  const { width: initW, height: initH } = ASPECT_DIMENSIONS[currentAspect];

  const stage = createSketchCanvas(containerId, initW, initH, {
    label: 'Procedural Wallpaper generative canvas',
  });
  if (!stage) return null;

  const { container, canvas, ctx, resize } = stage;
  const { drawGrain } = createGrainTile(256);

  const urlSeed = readUrlSeed();
  let currentSeed = urlSeed || (seedInput?.value.trim() ?? '');
  if (urlSeed && seedInput) seedInput.value = urlSeed;
  container.dataset.aspect = currentAspect;

  const drawFinish = (
    w: number,
    h: number,
    recipe: WallpaperRecipe,
    rng: SeededRandom
  ): void => {
    const maxR = Math.hypot(w, h) * 0.55;
    const vig = ctx.createRadialGradient(w / 2, h / 2, maxR * 0.35, w / 2, h / 2, maxR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${recipe.vignetteStrength.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    drawGrain(ctx, w, h, recipe.grainAlpha, rng);
  };

  const renderWallpaper = (): void => {
    const w = canvas.width;
    const h = canvas.height;

    if (!currentSeed) {
      ctx.fillStyle = CANVAS_SURFACE_HEX;
      ctx.fillRect(0, 0, w, h);
      if (messageEl) messageEl.textContent = DEFAULT_MESSAGE;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const unit = Math.min(w, h);
      ctx.fillStyle = '#cfd3dc';
      ctx.font = `500 ${Math.round(unit * 0.036)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText('Type a seed or click Randomize', w / 2, h / 2 - unit * 0.025);
      ctx.fillStyle = 'rgba(207, 211, 220, 0.68)';
      ctx.font = `400 ${Math.round(unit * 0.026)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(`${w} × ${h} (${currentAspect})`, w / 2, h / 2 + unit * 0.025);
      ctx.restore();
      return;
    }

    const recipe = buildWallpaperRecipe(currentSeed);
    if (messageEl) messageEl.textContent = describeRecipe(recipe);

    const noise = createFbmNoise2D(recipe.seedInt, recipe.noiseOctaves, recipe.noiseFalloff);

    drawAtmosphere(ctx, w, h, noise, recipe, createPrng(recipe.seedInt ^ 0x13579bdf));
    PATTERN_RENDERERS[recipe.pattern](ctx, w, h, noise, recipe, createPrng(recipe.seedInt ^ 0x2468ace0));
    drawMotif(ctx, w, h, recipe, createPrng(recipe.seedInt ^ 0x55aa55aa));
    drawFinish(w, h, recipe, createPrng(recipe.seedInt ^ 0x9e3779b9));
  };

  const applyAspect = (aspect: AspectRatio): void => {
    currentAspect = aspect;
    container.dataset.aspect = aspect;
    const { width, height } = ASPECT_DIMENSIONS[aspect];
    resize(width, height);
    renderWallpaper();
  };

  const handleSeedInput = debounce(() => {
    if (!seedInput) return;
    currentSeed = seedInput.value.trim();
    syncUrlSeed(currentSeed);
    renderWallpaper();
  }, 180);

  const randomize = (): void => {
    handleSeedInput.cancel();
    currentSeed = Math.random().toString(36).slice(2, 10);
    if (seedInput) seedInput.value = currentSeed;
    syncUrlSeed(currentSeed);
    renderWallpaper();
  };

  aspectRadios.forEach((radio) =>
    radio.addEventListener('change', () => {
      if (radio.checked) applyAspect(getSelectedAspect());
    })
  );

  seedInput?.addEventListener('input', handleSeedInput);

  seedInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSeedInput.cancel();
      currentSeed = seedInput.value.trim();
      syncUrlSeed(currentSeed);
      renderWallpaper();
    }
  });

  randomizeBtn?.addEventListener('click', randomize);

  saveBtn?.addEventListener('click', () => {
    const safeSeed = currentSeed
      ? currentSeed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
      : 'blank';
    saveCanvasPng(
      canvas,
      `procedural-wallpaper_${safeSeed}_${currentAspect.replace(':', 'x')}_${formatTimestamp()}.png`
    );
  });

  renderWallpaper();

  return {
    canvas,
    ctx,
    destroy: () => handleSeedInput.cancel(),
  };
}
