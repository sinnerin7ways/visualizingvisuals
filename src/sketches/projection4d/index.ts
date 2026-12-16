import {
  clamp,
  createAnimationLoop,
  createSketchCanvas,
  formatTimestamp,
  prefersReducedMotion,
  saveCanvasPng,
  type SketchHandle,
} from '../utils';
import type { RotationAngles } from './math4d';
import { createRenderer4D, type RenderOptions } from './renderer';
import { getShape4D, type ShapeId } from './shapes';

type MotionPreset = 'inside-out' | 'double' | 'tumble' | 'manual';

const CANVAS_SIZE = 1080;
const TAU = Math.PI * 2;

const INITIAL_ANGLES: RotationAngles = {
  xy: 0.18,
  xz: 0.52,
  yz: 0.34,
  xw: 0.35,
  yw: 0.0,
  zw: 0.0,
};

function wrapAngle(a: number): number {
  return a % TAU;
}

export function mountProjection4D(containerId: string): SketchHandle | null {
  const sketch = createSketchCanvas(containerId, CANVAS_SIZE, CANVAS_SIZE, {
    label: 'Interactive 4D object projection. Drag to rotate in 3D or 4D planes.',
    role: 'application',
  });
  if (!sketch) return null;

  const { canvas, ctx } = sketch;
  const renderer = createRenderer4D();

  let shapeId: ShapeId = 'tesseract';
  let motionPreset: MotionPreset = prefersReducedMotion() ? 'manual' : 'inside-out';
  let isPlaying = motionPreset !== 'manual';
  let spinSpeed = 1.0;

  const angles: RotationAngles = { ...INITIAL_ANGLES };
  const velocity = { h: 0, v: 0 };
  let lastDragMode: '3d' | '4d' = '4d';

  const renderOpts: RenderOptions = {
    d4: 2.5,
    d3: 3.2,
    zoom: 1.0,
    wColor: true,
    showVertices: true,
    showAxes: true,
    showHud: true,
    dragMode: '4d',
  };

  // DOM references
  const shapeSubtitleEl = document.getElementById('shapeSubtitle');
  const vertCountEl = document.getElementById('statVertices');
  const edgeCountEl = document.getElementById('statEdges');
  const dragModeBtn = document.getElementById('dragModeBtn') as HTMLButtonElement | null;
  const togglePlayBtn = document.getElementById('togglePlayBtn') as HTMLButtonElement | null;
  const resetViewBtn = document.getElementById('resetViewBtn') as HTMLButtonElement | null;
  const savePngBtn = document.getElementById('savePNG') as HTMLButtonElement | null;
  const shapeSelect = document.getElementById('shapeSelect') as HTMLSelectElement | null;
  const motionSelect = document.getElementById('motionSelect') as HTMLSelectElement | null;
  const d4Slider = document.getElementById('d4Slider') as HTMLInputElement | null;
  const d4Value = document.getElementById('d4Value');
  const speedSlider = document.getElementById('speedSlider') as HTMLInputElement | null;
  const speedValue = document.getElementById('speedValue');
  const wColorCheck = document.getElementById('wColorCheck') as HTMLInputElement | null;
  const verticesCheck = document.getElementById('verticesCheck') as HTMLInputElement | null;
  const axesCheck = document.getElementById('axesCheck') as HTMLInputElement | null;

  const updateShapeStats = (): void => {
    const shape = getShape4D(shapeId);
    if (vertCountEl) vertCountEl.textContent = String(shape.vertices.length);
    if (edgeCountEl) edgeCountEl.textContent = String(shape.edges.length);
    if (shapeSubtitleEl) shapeSubtitleEl.textContent = shape.subtitle;
  };

  const syncControlLabels = (): void => {
    if (dragModeBtn) {
      dragModeBtn.textContent =
        renderOpts.dragMode === '4d' ? 'Mode: 4D Spin' : 'Mode: 3D Orbit';
      dragModeBtn.setAttribute(
        'aria-pressed',
        renderOpts.dragMode === '4d' ? 'true' : 'false'
      );
    }
    if (togglePlayBtn) {
      togglePlayBtn.textContent = isPlaying ? 'Pause' : 'Spin';
    }
    if (motionSelect) {
      motionSelect.value = motionPreset;
    }
    if (d4Value) d4Value.textContent = renderOpts.d4.toFixed(1);
    if (speedValue) speedValue.textContent = `${spinSpeed.toFixed(1)}×`;
  };

  // Pointer & touch interaction (single-finger drag + two-finger pinch zoom)
  const activePointers = new Map<number, { x: number; y: number }>();
  let isDragging = false;
  let lastDragX = 0;
  let lastDragY = 0;
  let lastPinchDist = 0;

  const getPinchDistance = (): number => {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  const onPointerDown = (e: PointerEvent): void => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/non-capturable pointer events
    }
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      isDragging = true;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      velocity.h = 0;
      velocity.v = 0;
      canvas.style.cursor = 'grabbing';
    } else if (activePointers.size === 2) {
      isDragging = false;
      lastPinchDist = getPinchDistance();
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const dist = getPinchDistance();
      if (lastPinchDist > 0 && dist > 0) {
        renderOpts.zoom = clamp(renderOpts.zoom * (dist / lastPinchDist), 0.55, 1.85);
      }
      lastPinchDist = dist;
      return;
    }

    if (!isDragging) return;
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;

    const sensitivity = 0.0085;
    const dH = dx * sensitivity;
    const dV = dy * sensitivity;

    // Holding Shift on desktop temporarily flips between 4D and 3D drag
    const effectiveMode: '3d' | '4d' = e.shiftKey
      ? renderOpts.dragMode === '4d'
        ? '3d'
        : '4d'
      : renderOpts.dragMode;

    lastDragMode = effectiveMode;
    if (effectiveMode === '4d') {
      angles.xw = wrapAngle(angles.xw + dH);
      angles.yw = wrapAngle(angles.yw + dV);
    } else {
      angles.xz = wrapAngle(angles.xz + dH);
      angles.yz = wrapAngle(angles.yz + dV);
    }

    velocity.h = dH;
    velocity.v = dV;
  };

  const onPointerEnd = (e: PointerEvent): void => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    if (activePointers.size === 0) {
      isDragging = false;
      canvas.style.cursor = 'grab';
    }
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.94 : 1.06;
    renderOpts.zoom = clamp(renderOpts.zoom * factor, 0.55, 1.85);
  };

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // Wire controls
  const onDragModeClick = (): void => {
    renderOpts.dragMode = renderOpts.dragMode === '4d' ? '3d' : '4d';
    syncControlLabels();
  };

  const onTogglePlayClick = (): void => {
    if (!isPlaying && motionPreset === 'manual') {
      motionPreset = 'inside-out';
    }
    isPlaying = !isPlaying;
    syncControlLabels();
  };

  const onResetClick = (): void => {
    Object.assign(angles, INITIAL_ANGLES);
    velocity.h = 0;
    velocity.v = 0;
    renderOpts.zoom = 1.0;
    renderOpts.d4 = 2.5;
    if (d4Slider) d4Slider.value = '25';
    syncControlLabels();
  };

  const onSavePngClick = (): void => {
    const shape = getShape4D(shapeId);
    // Export a clean frame without the drag-mode UI badge
    renderer.render(ctx, shape, angles, { ...renderOpts, showHud: false });
    saveCanvasPng(canvas, `4d-projection-${shapeId}_${formatTimestamp()}.png`);
    renderer.render(ctx, shape, angles, renderOpts);
  };

  const onShapeChange = (): void => {
    if (!shapeSelect) return;
    shapeId = shapeSelect.value as ShapeId;
    updateShapeStats();
  };

  const onMotionChange = (): void => {
    if (!motionSelect) return;
    motionPreset = motionSelect.value as MotionPreset;
    isPlaying = motionPreset !== 'manual';
    syncControlLabels();
  };

  const onD4Input = (): void => {
    if (!d4Slider) return;
    renderOpts.d4 = parseInt(d4Slider.value, 10) / 10;
    syncControlLabels();
  };

  const onSpeedInput = (): void => {
    if (!speedSlider) return;
    spinSpeed = parseInt(speedSlider.value, 10) / 10;
    syncControlLabels();
  };

  const onWColorChange = (): void => {
    renderOpts.wColor = Boolean(wColorCheck?.checked);
  };

  const onVerticesChange = (): void => {
    renderOpts.showVertices = Boolean(verticesCheck?.checked);
  };

  const onAxesChange = (): void => {
    renderOpts.showAxes = Boolean(axesCheck?.checked);
  };

  dragModeBtn?.addEventListener('click', onDragModeClick);
  togglePlayBtn?.addEventListener('click', onTogglePlayClick);
  resetViewBtn?.addEventListener('click', onResetClick);
  savePngBtn?.addEventListener('click', onSavePngClick);
  shapeSelect?.addEventListener('change', onShapeChange);
  motionSelect?.addEventListener('change', onMotionChange);
  d4Slider?.addEventListener('input', onD4Input);
  speedSlider?.addEventListener('input', onSpeedInput);
  wColorCheck?.addEventListener('change', onWColorChange);
  verticesCheck?.addEventListener('change', onVerticesChange);
  axesCheck?.addEventListener('change', onAxesChange);

  // Animation loop with delta-time clamping
  let lastNow = 0;
  const loop = createAnimationLoop((_frame, now) => {
    const dt = lastNow === 0 ? 1 / 60 : Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    if (!isDragging) {
      // Apply smooth release inertia to whichever plane the user actually dragged
      if (Math.abs(velocity.h) > 0.0001 || Math.abs(velocity.v) > 0.0001) {
        if (lastDragMode === '4d') {
          angles.xw = wrapAngle(angles.xw + velocity.h);
          angles.yw = wrapAngle(angles.yw + velocity.v);
        } else {
          angles.xz = wrapAngle(angles.xz + velocity.h);
          angles.yz = wrapAngle(angles.yz + velocity.v);
        }
        const damping = Math.pow(0.92, dt * 60);
        velocity.h *= damping;
        velocity.v *= damping;
      }

      if (isPlaying) {
        const rate = dt * spinSpeed;
        if (motionPreset === 'inside-out') {
          angles.xw = wrapAngle(angles.xw + 0.65 * rate);
          angles.xz = wrapAngle(angles.xz + 0.22 * rate);
        } else if (motionPreset === 'double') {
          // True 4D double rotation across two completely orthogonal planes
          angles.xy = wrapAngle(angles.xy + 0.55 * rate);
          angles.zw = wrapAngle(angles.zw + 0.55 * rate);
        } else if (motionPreset === 'tumble') {
          angles.xw = wrapAngle(angles.xw + 0.42 * rate);
          angles.yw = wrapAngle(angles.yw + 0.31 * rate);
          angles.xz = wrapAngle(angles.xz + 0.27 * rate);
          angles.yz = wrapAngle(angles.yz + 0.16 * rate);
        }
      }
    }

    renderer.render(ctx, getShape4D(shapeId), angles, renderOpts);
  });

  updateShapeStats();
  syncControlLabels();
  renderer.render(ctx, getShape4D(shapeId), angles, renderOpts);
  loop.start();

  return {
    canvas,
    ctx,
    destroy() {
      loop.stop();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('wheel', onWheel);
      dragModeBtn?.removeEventListener('click', onDragModeClick);
      togglePlayBtn?.removeEventListener('click', onTogglePlayClick);
      resetViewBtn?.removeEventListener('click', onResetClick);
      savePngBtn?.removeEventListener('click', onSavePngClick);
      shapeSelect?.removeEventListener('change', onShapeChange);
      motionSelect?.removeEventListener('change', onMotionChange);
      d4Slider?.removeEventListener('input', onD4Input);
      speedSlider?.removeEventListener('input', onSpeedInput);
      wColorCheck?.removeEventListener('change', onWColorChange);
      verticesCheck?.removeEventListener('change', onVerticesChange);
      axesCheck?.removeEventListener('change', onAxesChange);
    },
  };
}
