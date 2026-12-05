import p5 from 'p5';
import { drawLineBackdrop, drawStyledLinePath } from './lineStyle';
import { createPrng } from './prng';
import {
  bindSaveCanvas,
  CANVAS_SURFACE_HEX,
  clamp01,
  easeOutCubic,
  getInputInt,
  labelCanvas,
  prefersReducedMotion,
} from './utils';

const CANVAS_SIZE = 1024;
const MAX_STICKS = 100;

interface Stick {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export function mountDropSticks(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const reducedMotion = prefersReducedMotion();

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let seedInt = (Math.random() * 0xffffffff) >>> 0;
    let sticks: Stick[] = [];
    let bgHex = CANVAS_SURFACE_HEX;
    let fgHex = '#f2f3f5';
    let stickCount = 42;
    let thickness = 6;

    let animating = false;
    let dropStartMs = 0;

    const quantityInput = document.getElementById('quantity') as HTMLInputElement | null;
    const thicknessInput = document.getElementById('thickness') as HTMLInputElement | null;
    const bgInput = document.getElementById('bgColor') as HTMLInputElement | null;
    const fgInput = document.getElementById('fgColor') as HTMLInputElement | null;
    const dropBtn = document.getElementById('dropBtn') as HTMLButtonElement | null;
    const quantityValue = document.getElementById('quantityValue');
    const thicknessValue = document.getElementById('thicknessValue');

    const generateSticks = (): void => {
      const rng = createPrng(seedInt);
      const len = CANVAS_SIZE * 0.62;
      const half = len / 2;
      const margin = CANVAS_SIZE * 0.14;

      sticks = Array.from({ length: MAX_STICKS }, () => {
        const cx = rng.range(margin, CANVAS_SIZE - margin);
        const cy = rng.range(margin, CANVAS_SIZE - margin);
        const angle = rng.range(0, Math.PI * 2);
        const dx = Math.cos(angle) * half;
        const dy = Math.sin(angle) * half;
        return {
          x1: cx - dx,
          y1: cy - dy,
          x2: cx + dx,
          y2: cy + dy,
          alpha: rng.range(0.84, 1.0),
        };
      });
    };

    const syncControls = (): void => {
      stickCount = Math.max(1, Math.min(MAX_STICKS, getInputInt('quantity', 42)));
      thickness = Math.max(3, Math.min(12, getInputInt('thickness', 6)));
      if (bgInput) bgHex = bgInput.value;
      if (fgInput) fgHex = fgInput.value;

      if (quantityValue) quantityValue.textContent = String(stickCount);
      if (thicknessValue) thicknessValue.textContent = `${thickness}px`;
      thicknessInput?.setAttribute('aria-valuetext', `${thickness} pixels`);
    };

    const renderPile = (progress: number): void => {
      if (!ctx) return;
      drawLineBackdrop(ctx, CANVAS_SIZE, CANVAS_SIZE, bgHex);

      const count = Math.min(stickCount, sticks.length);
      for (let i = 0; i < count; i++) {
        const s = sticks[i];
        // Staggered drop cascade from 0..1
        const startAt = (i / Math.max(1, count)) * 0.62;
        const localT = progress >= 1 ? 1 : clamp01((progress - startAt) / 0.38);
        if (localT <= 0) continue;

        const eased = easeOutCubic(localT);
        const lift = (1 - eased) * 34;

        drawStyledLinePath(
          ctx,
          (c) => {
            c.moveTo(s.x1, s.y1 - lift);
            c.lineTo(s.x2, s.y2 - lift);
          },
          fgHex,
          thickness,
          {
            alpha: s.alpha * eased,
            glowAlpha: 0.16,
            highlightAlpha: 0.3,
          }
        );
      }
    };

    const triggerDrop = (animate: boolean): void => {
      seedInt = (Math.random() * 0xffffffff) >>> 0;
      generateSticks();

      if (animate && !reducedMotion) {
        dropStartMs = performance.now();
        animating = true;
        p.loop();
      } else {
        animating = false;
        p.noLoop();
        renderPile(1);
      }
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noLoop();
      ctx = p.drawingContext as CanvasRenderingContext2D;
      ctx.canvas.style.cursor = 'pointer';
      labelCanvas(ctx, 'Drop Sticks canvas — click to drop a new pile');

      syncControls();
      triggerDrop(true);

      const updateInPlace = (): void => {
        syncControls();
        if (!animating) renderPile(1);
      };

      quantityInput?.addEventListener('input', updateInPlace);
      thicknessInput?.addEventListener('input', updateInPlace);
      bgInput?.addEventListener('input', updateInPlace);
      fgInput?.addEventListener('input', updateInPlace);

      dropBtn?.addEventListener('click', () => triggerDrop(true));
      ctx.canvas.addEventListener('click', () => triggerDrop(true));
      bindSaveCanvas(p, 'savePNG', 'drop-sticks');
    };

    p.draw = () => {
      if (!animating) return;
      const elapsed = performance.now() - dropStartMs;
      const duration = 480;
      const progress = clamp01(elapsed / duration);
      renderPile(progress);

      if (progress >= 1) {
        animating = false;
        p.noLoop();
      }
    };
  }, container);
}
