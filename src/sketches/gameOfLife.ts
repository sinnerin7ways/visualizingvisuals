import p5 from 'p5';
import { bindSaveCanvas, CANVAS_SURFACE_HEX, getInputInt, labelCanvas } from './utils';

const CANVAS_SIZE = 768; // Divides cleanly by 32, 48, 64, and 96
const GRID_SIZES = [32, 48, 64, 96] as const;

const GRID_LINE_COLOR = '#1b1e27';
const CELL_NEW_COLOR = '#7affce';
const CELL_ACTIVE_COLOR = '#4bf1ac';
const CELL_MATURE_COLOR = '#2eb89a';

type PresetName = 'gosper' | 'pulsar' | 'r-pentomino' | 'glider' | 'random';

const buildPulsarCoords = (): [number, number][] => {
  const quadrant: [number, number][] = [
    [2, 0], [3, 0], [4, 0],
    [0, 2], [0, 3], [0, 4],
    [5, 2], [5, 3], [5, 4],
    [2, 5], [3, 5], [4, 5],
  ];
  const coords: [number, number][] = [];
  for (const [x, y] of quadrant) {
    coords.push([x, y], [12 - x, y], [x, 12 - y], [12 - x, 12 - y]);
  }
  return coords;
};

const PATTERNS: Record<Exclude<PresetName, 'random'>, { w: number; h: number; cells: [number, number][] }> = {
  glider: {
    w: 3,
    h: 3,
    cells: [
      [1, 0],
      [2, 1],
      [0, 2], [1, 2], [2, 2],
    ],
  },
  'r-pentomino': {
    w: 3,
    h: 3,
    cells: [
      [1, 0], [2, 0],
      [0, 1], [1, 1],
      [1, 2],
    ],
  },
  pulsar: {
    w: 13,
    h: 13,
    cells: buildPulsarCoords(),
  },
  gosper: {
    w: 36,
    h: 9,
    cells: [
      [0, 4], [0, 5], [1, 4], [1, 5],
      [10, 4], [10, 5], [10, 6],
      [11, 3], [11, 7],
      [12, 2], [12, 8],
      [13, 2], [13, 8],
      [14, 5],
      [15, 3], [15, 7],
      [16, 4], [16, 5], [16, 6],
      [17, 5],
      [20, 2], [20, 3], [20, 4],
      [21, 2], [21, 3], [21, 4],
      [22, 1], [22, 5],
      [24, 0], [24, 1], [24, 5], [24, 6],
      [34, 2], [34, 3], [35, 2], [35, 3],
    ],
  },
};

export function mountGameOfLife(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let gridSize: number = GRID_SIZES[1]; // 48x48 default
    let current = new Uint8Array(gridSize * gridSize);
    let next = new Uint8Array(gridSize * gridSize);

    let generation = 0;
    let liveCount = 0;
    let running = true;
    let wrapEdges = true;
    let speed = 12; // generations per second
    let lastTick = 0;
    let dirty = true;

    // Pointer drawing state
    let isDrawing = false;
    let paintValue = 1;
    let lastCol = -1;
    let lastRow = -1;

    const toggleBtn = document.getElementById('toggleRun') as HTMLButtonElement | null;
    const stepBtn = document.getElementById('stepBtn') as HTMLButtonElement | null;
    const randomBtn = document.getElementById('randomBtn') as HTMLButtonElement | null;
    const clearBtn = document.getElementById('clearBtn') as HTMLButtonElement | null;
    const presetSelect = document.getElementById('presetSelect') as HTMLSelectElement | null;
    const speedSlider = document.getElementById('speedSlider') as HTMLInputElement | null;
    const gridSlider = document.getElementById('gridSlider') as HTMLInputElement | null;
    const wrapCheckbox = document.getElementById('wrapEdges') as HTMLInputElement | null;

    const speedValue = document.getElementById('speedValue');
    const gridValue = document.getElementById('gridValue');
    const genEl = document.getElementById('golGen');
    const liveEl = document.getElementById('golLive');

    const syncStats = (): void => {
      if (genEl) genEl.textContent = generation.toLocaleString();
      if (liveEl) liveEl.textContent = liveCount.toLocaleString();
    };

    const recountLive = (): void => {
      let count = 0;
      for (let i = 0; i < current.length; i++) {
        if (current[i] > 0) count++;
      }
      liveCount = count;
    };

    const setRunning = (nextRunning: boolean): void => {
      running = nextRunning;
      if (toggleBtn) {
        toggleBtn.textContent = running ? 'Pause' : 'Play';
        toggleBtn.setAttribute('aria-pressed', String(!running));
      }
      lastTick = performance.now();
    };

    const allocateGrid = (size: number): void => {
      gridSize = size;
      current = new Uint8Array(size * size);
      next = new Uint8Array(size * size);
      generation = 0;
      liveCount = 0;
      dirty = true;
    };

    const seedRandom = (): void => {
      current.fill(0);
      let count = 0;
      for (let i = 0; i < current.length; i++) {
        if (Math.random() < 0.28) {
          current[i] = 1;
          count++;
        }
      }
      generation = 0;
      liveCount = count;
      dirty = true;
      syncStats();
    };

    const loadPreset = (preset: PresetName): void => {
      if (preset === 'random') {
        seedRandom();
        return;
      }

      const pattern = PATTERNS[preset];
      // Ensure the grid is large enough to fit wide patterns like Gosper Glider Gun
      if (pattern.w + 4 > gridSize) {
        const minIdx = GRID_SIZES.findIndex((s) => s >= pattern.w + 4);
        const targetIdx = minIdx === -1 ? GRID_SIZES.length - 1 : minIdx;
        allocateGrid(GRID_SIZES[targetIdx]);
        if (gridSlider) gridSlider.value = String(targetIdx);
        if (gridValue) gridValue.textContent = `${gridSize}×${gridSize}`;
      } else {
        current.fill(0);
        generation = 0;
      }

      const ox = Math.floor((gridSize - pattern.w) / 2);
      const oy = Math.floor((gridSize - pattern.h) / 2);
      for (const [cx, cy] of pattern.cells) {
        const x = ox + cx;
        const y = oy + cy;
        if (x >= 0 && x < gridSize && y >= 0 && y < gridSize) {
          current[y * gridSize + x] = 1;
        }
      }

      recountLive();
      dirty = true;
      syncStats();
    };

    const stepSimulation = (): void => {
      const n = gridSize;
      let nextLive = 0;

      for (let y = 0; y < n; y++) {
        const row = y * n;
        for (let x = 0; x < n; x++) {
          let neighbors = 0;

          for (let dy = -1; dy <= 1; dy++) {
            let ny = y + dy;
            if (wrapEdges) {
              if (ny < 0) ny = n - 1;
              else if (ny >= n) ny = 0;
            } else if (ny < 0 || ny >= n) {
              continue;
            }
            const nRow = ny * n;

            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              let nx = x + dx;
              if (wrapEdges) {
                if (nx < 0) nx = n - 1;
                else if (nx >= n) nx = 0;
              } else if (nx < 0 || nx >= n) {
                continue;
              }
              if (current[nRow + nx] > 0) neighbors++;
            }
          }

          const idx = row + x;
          const age = current[idx];
          if (age > 0) {
            if (neighbors === 2 || neighbors === 3) {
              next[idx] = age < 255 ? age + 1 : 255;
              nextLive++;
            } else {
              next[idx] = 0;
            }
          } else if (neighbors === 3) {
            next[idx] = 1;
            nextLive++;
          } else {
            next[idx] = 0;
          }
        }
      }

      // Swap typed-array buffers with zero heap allocation
      const swap = current;
      current = next;
      next = swap;

      generation++;
      liveCount = nextLive;
      dirty = true;
      syncStats();
    };

    const renderBoard = (): void => {
      if (!ctx) return;
      const cellSize = CANVAS_SIZE / gridSize;
      const inset = cellSize >= 12 ? 1 : 0;

      ctx.fillStyle = CANVAS_SURFACE_HEX;
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Subtle grid lines when cells are large enough to keep them crisp
      if (cellSize >= 10) {
        ctx.strokeStyle = GRID_LINE_COLOR;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < gridSize; i++) {
          const pos = i * cellSize + 0.5;
          ctx.moveTo(pos, 0);
          ctx.lineTo(pos, CANVAS_SIZE);
          ctx.moveTo(0, pos);
          ctx.lineTo(CANVAS_SIZE, pos);
        }
        ctx.stroke();
      }

      // Draw live cells with subtle age-based emerald shading (skip redundant fillStyle assignments)
      const drawSize = cellSize - inset * 2;
      let lastFill = '';
      for (let y = 0; y < gridSize; y++) {
        const row = y * gridSize;
        const py = y * cellSize + inset;
        for (let x = 0; x < gridSize; x++) {
          const age = current[row + x];
          if (age === 0) continue;

          const fill =
            age === 1
              ? CELL_NEW_COLOR
              : age <= 5
                ? CELL_ACTIVE_COLOR
                : CELL_MATURE_COLOR;
          if (fill !== lastFill) {
            ctx.fillStyle = fill;
            lastFill = fill;
          }
          ctx.fillRect(x * cellSize + inset, py, drawSize, drawSize);
        }
      }

      dirty = false;
    };

    const setCell = (col: number, row: number, val: number): void => {
      if (col < 0 || col >= gridSize || row < 0 || row >= gridSize) return;
      const idx = row * gridSize + col;
      const prev = current[idx] > 0 ? 1 : 0;
      if (prev === val) return;
      current[idx] = val;
      liveCount += val === 1 ? 1 : -1;
      dirty = true;
    };

    // Bresenham line interpolation so fast touch/mouse swipes leave no gaps
    const paintLine = (x0: number, y0: number, x1: number, y1: number, val: number): void => {
      let cx = x0;
      let cy = y0;
      const dx = Math.abs(x1 - x0);
      const dy = Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1;
      const sy = y0 < y1 ? 1 : -1;
      let err = dx - dy;

      while (true) {
        setCell(cx, cy, val);
        if (cx === x1 && cy === y1) break;
        const e2 = 2 * err;
        if (e2 > -dy) {
          err -= dy;
          cx += sx;
        }
        if (e2 < dx) {
          err += dx;
          cy += sy;
        }
      }
      syncStats();
    };

    const getCellFromEvent = (e: PointerEvent, canvasEl: HTMLCanvasElement): [number, number] => {
      const rect = canvasEl.getBoundingClientRect();
      const col = Math.floor(((e.clientX - rect.left) / rect.width) * gridSize);
      const row = Math.floor(((e.clientY - rect.top) / rect.height) * gridSize);
      return [
        Math.max(0, Math.min(gridSize - 1, col)),
        Math.max(0, Math.min(gridSize - 1, row)),
      ];
    };

    const syncControls = (): void => {
      speed = Math.max(1, Math.min(30, getInputInt('speedSlider', 12)));
      if (speedValue) speedValue.textContent = `${speed} /s`;
      speedSlider?.setAttribute('aria-valuetext', `${speed} generations per second`);

      const gridIdx = Math.max(
        0,
        Math.min(GRID_SIZES.length - 1, getInputInt('gridSlider', 1))
      );
      if (gridValue) gridValue.textContent = `${GRID_SIZES[gridIdx]}×${GRID_SIZES[gridIdx]}`;
      gridSlider?.setAttribute(
        'aria-valuetext',
        `${GRID_SIZES[gridIdx]} by ${GRID_SIZES[gridIdx]} grid`
      );
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      ctx = p.drawingContext as CanvasRenderingContext2D;
      const canvasEl = ctx.canvas;
      labelCanvas(ctx, "Conway's Game of Life interactive grid", 'application');
      toggleBtn?.setAttribute('aria-pressed', 'false');

      syncControls();
      wrapEdges = wrapCheckbox ? wrapCheckbox.checked : true;
      loadPreset((presetSelect?.value as PresetName) || 'gosper');
      lastTick = performance.now();

      canvasEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        canvasEl.setPointerCapture(e.pointerId);
        const [col, row] = getCellFromEvent(e, canvasEl);
        isDrawing = true;
        paintValue = current[row * gridSize + col] > 0 ? 0 : 1;
        lastCol = col;
        lastRow = row;
        setCell(col, row, paintValue);
        syncStats();
      });

      canvasEl.addEventListener('pointermove', (e) => {
        if (!isDrawing) return;
        const [col, row] = getCellFromEvent(e, canvasEl);
        if (col === lastCol && row === lastRow) return;
        paintLine(lastCol, lastRow, col, row, paintValue);
        lastCol = col;
        lastRow = row;
      });

      const stopDrawing = (): void => {
        isDrawing = false;
        lastCol = -1;
        lastRow = -1;
      };
      canvasEl.addEventListener('pointerup', stopDrawing);
      canvasEl.addEventListener('pointercancel', stopDrawing);

      toggleBtn?.addEventListener('click', () => setRunning(!running));
      stepBtn?.addEventListener('click', () => {
        if (running) setRunning(false);
        stepSimulation();
      });
      randomBtn?.addEventListener('click', () => {
        if (presetSelect) presetSelect.value = 'random';
        seedRandom();
      });
      clearBtn?.addEventListener('click', () => {
        current.fill(0);
        generation = 0;
        liveCount = 0;
        dirty = true;
        syncStats();
        if (running) setRunning(false);
      });

      presetSelect?.addEventListener('change', () => {
        loadPreset(presetSelect.value as PresetName);
      });

      speedSlider?.addEventListener('input', syncControls);

      gridSlider?.addEventListener('input', () => {
        const idx = Math.max(
          0,
          Math.min(GRID_SIZES.length - 1, getInputInt('gridSlider', 1))
        );
        allocateGrid(GRID_SIZES[idx]);
        syncControls();
        loadPreset((presetSelect?.value as PresetName) || 'gosper');
      });

      wrapCheckbox?.addEventListener('change', () => {
        wrapEdges = wrapCheckbox.checked;
      });

      bindSaveCanvas(p, 'savePNG', 'game-of-life');
    };

    p.draw = () => {
      if (running) {
        const now = performance.now();
        const interval = 1000 / speed;
        if (now - lastTick >= interval) {
          stepSimulation();
          lastTick = now;
        }
      }

      if (dirty) {
        renderBoard();
      }
    };
  }, container);
}
