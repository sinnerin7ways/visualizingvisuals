import {
  bindSaveCanvas,
  CANVAS_SURFACE_HEX,
  createAnimationLoop,
  createSketchCanvas,
  getInputInt,
  type SketchHandle,
} from './utils';

const CANVAS_SIZE = 1024;
const PADDING = 28;
const BOARD_SIZE = CANVAS_SIZE - PADDING * 2;
const RADIUS = BOARD_SIZE / 2;
const CENTER = CANVAS_SIZE / 2;
const TWO_PI = Math.PI * 2;

const INSIDE_COLOR = 'rgba(75, 241, 172, 0.78)';
const OUTSIDE_COLOR = 'rgba(255, 118, 92, 0.72)';
const FRAME_COLOR = '#2d313c';
const CIRCLE_COLOR = '#52586a';

const SPEED_STEPS = [1, 5, 20, 75, 200, 500] as const;

export function mountMonteCarloDarts(containerId: string): SketchHandle | null {
  const stage = createSketchCanvas(containerId, CANVAS_SIZE, CANVAS_SIZE, {
    label: 'Monte Carlo Darts pi approximation canvas',
  });
  if (!stage) return null;

  const { canvas, ctx } = stage;
  let total = 0;
  let inside = 0;
  let running = true;
  let dartsPerFrame: number = SPEED_STEPS[2];
  let dotSize = 4;

  // Reusable coordinate buffers to avoid per-frame array allocations
  const hitX = new Float32Array(SPEED_STEPS[SPEED_STEPS.length - 1]);
  const hitY = new Float32Array(SPEED_STEPS[SPEED_STEPS.length - 1]);
  const missX = new Float32Array(SPEED_STEPS[SPEED_STEPS.length - 1]);
  const missY = new Float32Array(SPEED_STEPS[SPEED_STEPS.length - 1]);

  const toggleBtn = document.getElementById('toggleRun') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('resetBtn') as HTMLButtonElement | null;
  const speedSlider = document.getElementById('speedSlider') as HTMLInputElement | null;
  const dotSizeSlider = document.getElementById('dotSizeSlider') as HTMLInputElement | null;
  const speedValue = document.getElementById('speedValue');
  const dotSizeValue = document.getElementById('dotSizeValue');

  const estimateEl = document.getElementById('piEstimate');
  const errorEl = document.getElementById('piError');
  const insideEl = document.getElementById('piInside');
  const totalEl = document.getElementById('piTotal');

  const drawGuides = (): void => {
    ctx.save();
    ctx.strokeStyle = FRAME_COLOR;
    ctx.lineWidth = 3;
    ctx.strokeRect(PADDING, PADDING, BOARD_SIZE, BOARD_SIZE);

    ctx.strokeStyle = CIRCLE_COLOR;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, RADIUS, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();
  };

  const syncReadout = (): void => {
    if (total === 0) {
      if (estimateEl) estimateEl.textContent = '—';
      if (errorEl) errorEl.textContent = '—';
    } else {
      const estimate = (4 * inside) / total;
      const error = Math.abs(estimate - Math.PI);
      if (estimateEl) estimateEl.textContent = estimate.toFixed(6);
      if (errorEl) errorEl.textContent = error.toFixed(6);
    }
    if (insideEl) insideEl.textContent = inside.toLocaleString();
    if (totalEl) totalEl.textContent = total.toLocaleString();
  };

  const syncControls = (): void => {
    const stepIndex = Math.max(
      0,
      Math.min(SPEED_STEPS.length - 1, getInputInt('speedSlider', 2))
    );
    dartsPerFrame = SPEED_STEPS[stepIndex];
    dotSize = getInputInt('dotSizeSlider', 4);

    if (speedValue) speedValue.textContent = String(dartsPerFrame);
    if (dotSizeValue) dotSizeValue.textContent = `${dotSize}px`;
    speedSlider?.setAttribute('aria-valuetext', `${dartsPerFrame} darts per frame`);
    dotSizeSlider?.setAttribute('aria-valuetext', `${dotSize} pixels`);
  };

  const resetBoard = (): void => {
    total = 0;
    inside = 0;
    ctx.fillStyle = CANVAS_SURFACE_HEX;
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    drawGuides();
    syncReadout();
  };

  const drawDotBatch = (
    xs: Float32Array,
    ys: Float32Array,
    count: number,
    radius: number,
    color: string
  ): void => {
    if (count === 0) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = xs[i];
      const y = ys[i];
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, TWO_PI);
    }
    ctx.fill();
  };

  const loop = createAnimationLoop(() => {
    if (!running) return;

    const r = dotSize / 2;
    let hitCount = 0;
    let missCount = 0;

    for (let i = 0; i < dartsPerFrame; i++) {
      const nx = Math.random() * 2 - 1;
      const ny = Math.random() * 2 - 1;
      const px = CENTER + nx * RADIUS;
      const py = CENTER + ny * RADIUS;

      if (nx * nx + ny * ny <= 1) {
        hitX[hitCount] = px;
        hitY[hitCount] = py;
        hitCount++;
      } else {
        missX[missCount] = px;
        missY[missCount] = py;
        missCount++;
      }
    }

    inside += hitCount;
    total += dartsPerFrame;

    // Batch all hits and misses into 2 Canvas 2D draw calls instead of N
    drawDotBatch(hitX, hitY, hitCount, r, INSIDE_COLOR);
    drawDotBatch(missX, missY, missCount, r, OUTSIDE_COLOR);

    drawGuides();
    syncReadout();
  });

  const setRunning = (next: boolean): void => {
    running = next;
    if (toggleBtn) {
      toggleBtn.textContent = running ? 'Pause' : 'Resume';
      toggleBtn.setAttribute('aria-pressed', String(!running));
    }
    if (running) loop.start();
    else loop.stop();
  };

  toggleBtn?.setAttribute('aria-pressed', 'false');
  syncControls();
  resetBoard();
  loop.start();

  speedSlider?.addEventListener('input', syncControls);
  dotSizeSlider?.addEventListener('input', syncControls);
  toggleBtn?.addEventListener('click', () => setRunning(!running));
  resetBtn?.addEventListener('click', () => {
    resetBoard();
    if (!running) setRunning(true);
  });
  bindSaveCanvas(canvas, 'savePNG', 'monte-carlo-darts');

  return {
    canvas,
    ctx,
    destroy: () => loop.stop(),
  };
}
