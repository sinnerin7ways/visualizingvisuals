import p5 from 'p5';
import { bindSaveCanvas, CANVAS_SURFACE_HEX, getInputInt, labelCanvas } from './utils';

const CANVAS_SIZE = 1024;
const PADDING = 28;
const BOARD_SIZE = CANVAS_SIZE - PADDING * 2;
const BAND_COUNT = 8;
const LINE_SPACING = BOARD_SIZE / BAND_COUNT;
const NEEDLE_WIDTH = 2.5;

const CROSS_COLOR = 'rgba(75, 241, 172, 0.82)';
const MISS_COLOR = 'rgba(255, 118, 92, 0.72)';
const FRAME_COLOR = '#2d313c';
const LINE_COLOR = '#52586a';

const SPEED_STEPS = [1, 5, 20, 75, 200, 500] as const;

export function mountBuffonsNeedle(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let total = 0;
    let crossings = 0;
    let running = true;
    let needlesPerFrame: number = SPEED_STEPS[2];
    let lengthRatio = 0.8;

    // Reusable endpoint buffers (x1, y1, x2, y2 per needle) to avoid per-frame allocations
    const maxBatch = SPEED_STEPS[SPEED_STEPS.length - 1];
    const hitCoords = new Float32Array(maxBatch * 4);
    const missCoords = new Float32Array(maxBatch * 4);

    const toggleBtn = document.getElementById('toggleRun') as HTMLButtonElement | null;
    const resetBtn = document.getElementById('resetBtn') as HTMLButtonElement | null;
    const speedSlider = document.getElementById('speedSlider') as HTMLInputElement | null;
    const ratioSlider = document.getElementById('ratioSlider') as HTMLInputElement | null;
    const speedValue = document.getElementById('speedValue');
    const ratioValue = document.getElementById('ratioValue');

    const estimateEl = document.getElementById('piEstimate');
    const errorEl = document.getElementById('piError');
    const crossingsEl = document.getElementById('piCrossings');
    const totalEl = document.getElementById('piTotal');

    const drawGuides = (): void => {
      if (!ctx) return;
      ctx.save();
      ctx.strokeStyle = LINE_COLOR;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 1; i < BAND_COUNT; i++) {
        const x = PADDING + i * LINE_SPACING;
        ctx.moveTo(x, PADDING);
        ctx.lineTo(x, PADDING + BOARD_SIZE);
      }
      ctx.stroke();

      ctx.strokeStyle = FRAME_COLOR;
      ctx.lineWidth = 3;
      ctx.strokeRect(PADDING, PADDING, BOARD_SIZE, BOARD_SIZE);
      ctx.restore();
    };

    const syncReadout = (): void => {
      if (crossings === 0) {
        if (estimateEl) estimateEl.textContent = '—';
        if (errorEl) errorEl.textContent = '—';
      } else {
        const estimate = (2 * lengthRatio * total) / crossings;
        const error = Math.abs(estimate - Math.PI);
        if (estimateEl) estimateEl.textContent = estimate.toFixed(6);
        if (errorEl) errorEl.textContent = error.toFixed(6);
      }
      if (crossingsEl) crossingsEl.textContent = crossings.toLocaleString();
      if (totalEl) totalEl.textContent = total.toLocaleString();
    };

    const syncSpeed = (): void => {
      const stepIndex = Math.max(
        0,
        Math.min(SPEED_STEPS.length - 1, getInputInt('speedSlider', 2))
      );
      needlesPerFrame = SPEED_STEPS[stepIndex];
      if (speedValue) speedValue.textContent = String(needlesPerFrame);
      speedSlider?.setAttribute('aria-valuetext', `${needlesPerFrame} needles per frame`);
    };

    const syncRatio = (): void => {
      const tenths = Math.max(2, Math.min(10, getInputInt('ratioSlider', 8)));
      lengthRatio = tenths / 10;
      if (ratioValue) ratioValue.textContent = `${lengthRatio.toFixed(1)}×`;
      ratioSlider?.setAttribute(
        'aria-valuetext',
        `${Math.round(lengthRatio * 100)} percent of line spacing`
      );
    };

    const resetBoard = (): void => {
      total = 0;
      crossings = 0;
      p.background(CANVAS_SURFACE_HEX);
      drawGuides();
      syncReadout();
    };

    const setRunning = (next: boolean): void => {
      running = next;
      if (toggleBtn) {
        toggleBtn.textContent = running ? 'Pause' : 'Resume';
        toggleBtn.setAttribute('aria-pressed', String(!running));
      }
      if (running) p.loop();
      else p.noLoop();
    };

    const drawNeedleBatch = (
      coords: Float32Array,
      count: number,
      color: string
    ): void => {
      if (!ctx || count === 0) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = NEEDLE_WIDTH;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const base = i * 4;
        ctx.moveTo(coords[base], coords[base + 1]);
        ctx.lineTo(coords[base + 2], coords[base + 3]);
      }
      ctx.stroke();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      ctx = p.drawingContext as CanvasRenderingContext2D;
      labelCanvas(ctx, "Buffon's Needle pi approximation canvas");
      toggleBtn?.setAttribute('aria-pressed', 'false');

      syncSpeed();
      syncRatio();
      resetBoard();

      speedSlider?.addEventListener('input', syncSpeed);
      ratioSlider?.addEventListener('input', () => {
        syncRatio();
        resetBoard();
      });
      toggleBtn?.addEventListener('click', () => setRunning(!running));
      resetBtn?.addEventListener('click', () => {
        resetBoard();
        if (!running) setRunning(true);
      });
      bindSaveCanvas(p, 'savePNG', 'buffons-needle');
    };

    p.draw = () => {
      if (!running || !ctx) return;

      const halfLen = (LINE_SPACING * lengthRatio) / 2;
      let hitCount = 0;
      let missCount = 0;

      for (let i = 0; i < needlesPerFrame; i++) {
        const cx = PADDING + Math.random() * BOARD_SIZE;
        const cy = PADDING + Math.random() * BOARD_SIZE;
        const angle = Math.random() * Math.PI;
        const dx = Math.cos(angle) * halfLen;
        const dy = Math.sin(angle) * halfLen;

        const x1 = cx - dx;
        const y1 = cy - dy;
        const x2 = cx + dx;
        const y2 = cy + dy;

        const strip1 = Math.floor((x1 - PADDING) / LINE_SPACING);
        const strip2 = Math.floor((x2 - PADDING) / LINE_SPACING);

        if (strip1 !== strip2) {
          const base = hitCount * 4;
          hitCoords[base] = x1;
          hitCoords[base + 1] = y1;
          hitCoords[base + 2] = x2;
          hitCoords[base + 3] = y2;
          hitCount++;
        } else {
          const base = missCount * 4;
          missCoords[base] = x1;
          missCoords[base + 1] = y1;
          missCoords[base + 2] = x2;
          missCoords[base + 3] = y2;
          missCount++;
        }
      }

      crossings += hitCount;
      total += needlesPerFrame;

      // Clip needles neatly to the board rectangle, flushed in 2 batched stroke() calls
      ctx.save();
      ctx.beginPath();
      ctx.rect(PADDING, PADDING, BOARD_SIZE, BOARD_SIZE);
      ctx.clip();
      drawNeedleBatch(missCoords, missCount, MISS_COLOR);
      drawNeedleBatch(hitCoords, hitCount, CROSS_COLOR);
      ctx.restore();

      drawGuides();
      syncReadout();
    };
  }, container);
}
