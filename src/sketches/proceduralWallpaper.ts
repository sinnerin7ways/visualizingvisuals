import { createPrng, type SeededRandom } from './prng';
import {
  createGrainTile,
  createSketchCanvas,
  debounce,
  formatTimestamp,
  readUrlSeed,
  saveCanvasPng,
  syncUrlSeed,
  type SketchHandle,
} from './utils';
import { WALLPAPER_ENGINES } from './wallpaper/engines';
import { createVectorField2D } from './wallpaper/field';
import { EDITORIAL_PALETTES } from './wallpaper/palettes';
import {
  buildWallpaperRecipe,
  describeRecipe,
  generateRandomHexSeed,
  mutateHexSeed,
  type WallpaperAspect,
  type WallpaperRecipe,
  type WallpaperStyle,
} from './wallpaperRecipe';

export type AspectRatio = WallpaperAspect;

/** Fast crisp preview dimensions for responsive interactive rendering. */
const PREVIEW_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  '9:16': { width: 810, height: 1440 },
  '16:9': { width: 1440, height: 810 },
};

/** Full 4K export dimensions when saving PNG. */
const EXPORT_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  square: { width: 2880, height: 2880 },
  '9:16': { width: 2160, height: 3840 },
  '16:9': { width: 3840, height: 2160 },
};

export function mountProceduralWallpaper(containerId: string): SketchHandle | null {
  const aspectRadios = document.querySelectorAll<HTMLInputElement>('input[name="aspectRatio"]');
  const styleSelect = document.getElementById('styleSelect') as HTMLSelectElement | null;
  const styleLockBtn = document.getElementById('styleLockBtn') as HTMLButtonElement | null;
  const seedInput = document.getElementById('seedInput') as HTMLInputElement | null;
  const paletteSelect = document.getElementById('paletteSelect') as HTMLSelectElement | null;
  const paletteLockBtn = document.getElementById('paletteLockBtn') as HTMLButtonElement | null;
  const randomizeBtn = document.getElementById('randomizeBtn') as HTMLButtonElement | null;
  const saveBtn = document.getElementById('savePNG') as HTMLButtonElement | null;
  const recipeTextEl = document.getElementById('recipeText');
  const recipeSwatchesEl = document.getElementById('recipeSwatches');

  const getSelectedAspect = (): AspectRatio => {
    const val = document.querySelector<HTMLInputElement>('input[name="aspectRatio"]:checked')?.value;
    return val === '9:16' || val === '16:9' ? val : 'square';
  };

  let currentAspect: AspectRatio = getSelectedAspect();
  let styleLocked = false;
  let paletteLocked = false;

  // Populate palette dropdown from curated editorial palettes (hex index matches chars 1–2 of seed)
  if (paletteSelect && paletteSelect.options.length === 0) {
    EDITORIAL_PALETTES.forEach((pal, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${idx.toString(16).padStart(2, '0')} · ${pal.name}`;
      paletteSelect.appendChild(opt);
    });
  }

  const { width: initW, height: initH } = PREVIEW_DIMENSIONS[currentAspect];

  const stage = createSketchCanvas(containerId, initW, initH, {
    label: 'Procedural Wallpaper generative canvas',
  });
  if (!stage) return null;

  const { container, canvas, ctx, resize } = stage;
  const { drawGrain } = createGrainTile(256);

  const urlSeed = readUrlSeed();
  let currentSeed = urlSeed || (seedInput?.value.trim() || generateRandomHexSeed());
  container.dataset.aspect = currentAspect;

  const syncLockButton = (btn: HTMLButtonElement | null, locked: boolean, label: string): void => {
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(locked));
    btn.classList.toggle('is-locked', locked);
    btn.title = locked ? `Unlock ${label}` : `Lock ${label}`;
    btn.setAttribute('aria-label', locked ? `Unlock ${label}` : `Lock ${label}`);
  };

  const drawFinish = (
    targetCtx: CanvasRenderingContext2D,
    w: number,
    h: number,
    recipe: WallpaperRecipe,
    rng: SeededRandom
  ): void => {
    const maxR = Math.hypot(w, h) * 0.56;
    const vig = targetCtx.createRadialGradient(w / 2, h / 2, maxR * 0.36, w / 2, h / 2, maxR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${recipe.vignetteStrength.toFixed(3)})`);
    targetCtx.fillStyle = vig;
    targetCtx.fillRect(0, 0, w, h);

    drawGrain(targetCtx, w, h, recipe.grainAlpha, rng);
  };

  const renderToContext = (
    targetCtx: CanvasRenderingContext2D,
    w: number,
    h: number,
    recipe: WallpaperRecipe
  ): void => {
    const field = createVectorField2D(recipe.seedInt);
    const engineRng = createPrng(recipe.seedInt ^ 0x2468ace0);
    WALLPAPER_ENGINES[recipe.style](targetCtx, w, h, field, recipe, engineRng);
    drawFinish(targetCtx, w, h, recipe, createPrng(recipe.seedInt ^ 0x9e3779b9));
  };

  const syncControlsToRecipe = (recipe: WallpaperRecipe, updateSeedField = true): void => {
    if (updateSeedField && seedInput && seedInput.value !== currentSeed) {
      seedInput.value = currentSeed;
    }
    if (styleSelect && styleSelect.value !== recipe.style) {
      styleSelect.value = recipe.style;
    }
    if (paletteSelect && paletteSelect.value !== String(recipe.paletteIndex)) {
      paletteSelect.value = String(recipe.paletteIndex);
    }
    if (recipeTextEl) {
      recipeTextEl.textContent = describeRecipe(recipe);
    }
    if (recipeSwatchesEl) {
      const swatches = [
        recipe.palette.bgDeep,
        recipe.palette.secondary,
        recipe.palette.primary,
        recipe.palette.accent,
      ];
      recipeSwatchesEl.replaceChildren(
        ...swatches.map((hex) => {
          const dot = document.createElement('span');
          dot.className = 'recipe-swatch';
          dot.style.backgroundColor = hex;
          return dot;
        })
      );
    }
  };

  const renderPreview = (updateSeedField = true): void => {
    const recipe = buildWallpaperRecipe(currentSeed || 'visuals', currentAspect);
    syncControlsToRecipe(recipe, updateSeedField);
    renderToContext(ctx, canvas.width, canvas.height, recipe);
  };

  const applyAspect = (aspect: AspectRatio): void => {
    currentAspect = aspect;
    container.dataset.aspect = aspect;
    const { width, height } = PREVIEW_DIMENSIONS[aspect];
    resize(width, height);
    renderPreview(false);
  };

  const handleSeedInput = debounce(() => {
    if (!seedInput) return;
    const raw = seedInput.value.trim();
    if (!raw) return;
    currentSeed = raw;
    syncUrlSeed(currentSeed);
    renderPreview(false);
  }, 180);

  const randomize = (): void => {
    handleSeedInput.cancel();
    currentSeed = mutateHexSeed(currentSeed, {
      rerollStyle: !styleLocked,
      rerollPalette: !paletteLocked,
      rerollDna: true,
    });
    syncUrlSeed(currentSeed);
    renderPreview(true);
  };

  const export4K = (): void => {
    if (!saveBtn) return;
    const recipe = buildWallpaperRecipe(currentSeed || 'visuals', currentAspect);
    const { width, height } = EXPORT_DIMENSIONS[currentAspect];

    const prevLabel = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Rendering 4K…';

    // Double-yield so the browser paints the "Rendering 4K…" state before synchronous export
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        try {
          const exportCanvas = document.createElement('canvas');
          exportCanvas.width = width;
          exportCanvas.height = height;
          const exportCtx = exportCanvas.getContext('2d');
          if (exportCtx) {
            renderToContext(exportCtx, width, height, recipe);
            const safeSeed =
              recipe.canonicalSeed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'seed';
            saveCanvasPng(
              exportCanvas,
              `vv-wallpaper_${safeSeed}_${currentAspect.replace(':', 'x')}_${formatTimestamp()}.png`
            );
          }
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = prevLabel ?? 'Save 4K PNG';
        }
      }, 16);
    });
  };

  const ac = new AbortController();
  const { signal } = ac;

  aspectRadios.forEach((radio) =>
    radio.addEventListener(
      'change',
      () => {
        if (radio.checked) applyAspect(getSelectedAspect());
      },
      { signal }
    )
  );

  styleSelect?.addEventListener(
    'change',
    () => {
      const nextStyle = styleSelect.value as WallpaperStyle;
      currentSeed = mutateHexSeed(currentSeed, { style: nextStyle });
      syncUrlSeed(currentSeed);
      renderPreview(true);
    },
    { signal }
  );

  paletteSelect?.addEventListener(
    'change',
    () => {
      const idx = parseInt(paletteSelect.value, 10);
      if (!Number.isFinite(idx)) return;
      currentSeed = mutateHexSeed(currentSeed, { paletteIndex: idx });
      syncUrlSeed(currentSeed);
      renderPreview(true);
    },
    { signal }
  );

  styleLockBtn?.addEventListener(
    'click',
    () => {
      styleLocked = !styleLocked;
      syncLockButton(styleLockBtn, styleLocked, 'style');
    },
    { signal }
  );

  paletteLockBtn?.addEventListener(
    'click',
    () => {
      paletteLocked = !paletteLocked;
      syncLockButton(paletteLockBtn, paletteLocked, 'color palette');
    },
    { signal }
  );

  seedInput?.addEventListener('input', handleSeedInput, { signal });

  seedInput?.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSeedInput.cancel();
        const raw = seedInput.value.trim();
        if (raw) {
          currentSeed = raw;
          syncUrlSeed(currentSeed);
          renderPreview(false);
        }
      }
    },
    { signal }
  );

  randomizeBtn?.addEventListener('click', randomize, { signal });
  saveBtn?.addEventListener('click', export4K, { signal });

  syncLockButton(styleLockBtn, styleLocked, 'style');
  syncLockButton(paletteLockBtn, paletteLocked, 'color palette');
  renderPreview(true);

  return {
    canvas,
    ctx,
    destroy: () => {
      handleSeedInput.cancel();
      ac.abort();
    },
  };
}
