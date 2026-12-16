import type { CropRect } from './types';

type DragKind = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const MIN_CROP_FRAC = 0.06;

export interface CropOverlayController {
  setActive: (active: boolean) => void;
  setRect: (rect: CropRect) => void;
  getRect: () => CropRect;
  reset: () => void;
  constrainToAspect: (aspectWidthOverHeight: number, naturalWidth: number, naturalHeight: number) => CropRect;
  destroy: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createCropOverlay(
  overlayEl: HTMLElement,
  boxEl: HTMLElement,
  getAspectLock: () => { locked: boolean; targetRatio: number; naturalRatio: number },
  onChange: (rect: CropRect) => void
): CropOverlayController {
  let rect: CropRect = { x: 0, y: 0, w: 1, h: 1 };
  let active = false;

  const renderBox = (): void => {
    boxEl.style.left = `${(rect.x * 100).toFixed(3)}%`;
    boxEl.style.top = `${(rect.y * 100).toFixed(3)}%`;
    boxEl.style.width = `${(rect.w * 100).toFixed(3)}%`;
    boxEl.style.height = `${(rect.h * 100).toFixed(3)}%`;
  };

  const setRect = (next: CropRect): void => {
    const w = clamp(next.w, MIN_CROP_FRAC, 1);
    const h = clamp(next.h, MIN_CROP_FRAC, 1);
    const x = clamp(next.x, 0, 1 - w);
    const y = clamp(next.y, 0, 1 - h);
    rect = { x, y, w, h };
    renderBox();
  };

  const constrainToAspect = (
    targetAspect: number,
    naturalWidth: number,
    naturalHeight: number
  ): CropRect => {
    const natRatio = naturalWidth / Math.max(1, naturalHeight);
    // In normalized [0,1] coords: (w * naturalWidth) / (h * naturalHeight) = targetAspect
    // => w / h = targetAspect / natRatio
    const normRatio = targetAspect / natRatio;
    const cx = rect.x + rect.w * 0.5;
    const cy = rect.y + rect.h * 0.5;

    let nw = rect.w;
    let nh = nw / normRatio;
    if (nh > 1) {
      nh = 1;
      nw = nh * normRatio;
    }
    if (nw > 1) {
      nw = 1;
      nh = nw / normRatio;
    }
    nw = clamp(nw, MIN_CROP_FRAC, 1);
    nh = clamp(nh, MIN_CROP_FRAC, 1);
    const nx = clamp(cx - nw * 0.5, 0, 1 - nw);
    const ny = clamp(cy - nh * 0.5, 0, 1 - nh);
    rect = { x: nx, y: ny, w: nw, h: nh };
    renderBox();
    return { ...rect };
  };

  let dragKind: DragKind | null = null;
  let startClientX = 0;
  let startClientY = 0;
  let startRect: CropRect = { ...rect };
  let boundsW = 1;
  let boundsH = 1;

  const ac = new AbortController();
  const { signal } = ac;

  const onPointerDown = (e: PointerEvent): void => {
    if (!active) return;
    const target = e.target as HTMLElement | null;
    const handleAttr = target?.dataset.handle as DragKind | undefined;
    if (handleAttr) {
      dragKind = handleAttr;
    } else if (target === boxEl || boxEl.contains(target)) {
      dragKind = 'move';
    } else {
      return;
    }

    const bounds = overlayEl.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    e.preventDefault();
    boundsW = bounds.width;
    boundsH = bounds.height;
    startClientX = e.clientX;
    startClientY = e.clientY;
    startRect = { ...rect };
    overlayEl.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!dragKind) return;
    e.preventDefault();

    const dx = (e.clientX - startClientX) / boundsW;
    const dy = (e.clientY - startClientY) / boundsH;
    const { locked, targetRatio, naturalRatio } = getAspectLock();
    const normRatio = targetRatio / Math.max(0.0001, naturalRatio);

    if (dragKind === 'move') {
      const nx = clamp(startRect.x + dx, 0, 1 - startRect.w);
      const ny = clamp(startRect.y + dy, 0, 1 - startRect.h);
      setRect({ x: nx, y: ny, w: startRect.w, h: startRect.h });
      onChange({ ...rect });
      return;
    }

    let left = startRect.x;
    let top = startRect.y;
    let right = startRect.x + startRect.w;
    let bottom = startRect.y + startRect.h;

    const hasW = dragKind.includes('w');
    const hasE = dragKind.includes('e');
    const hasN = dragKind.includes('n');
    const hasS = dragKind.includes('s');

    if (hasW) left = clamp(startRect.x + dx, 0, right - MIN_CROP_FRAC);
    if (hasE) right = clamp(startRect.x + startRect.w + dx, left + MIN_CROP_FRAC, 1);
    if (hasN) top = clamp(startRect.y + dy, 0, bottom - MIN_CROP_FRAC);
    if (hasS) bottom = clamp(startRect.y + startRect.h + dy, top + MIN_CROP_FRAC, 1);

    let w = right - left;
    let h = bottom - top;

    if (locked && Number.isFinite(normRatio) && normRatio > 0) {
      // Drive the secondary axis from the primary dragged axis
      if (hasN || hasS) {
        if (!hasW && !hasE) {
          const cx = (left + right) * 0.5;
          w = h * normRatio;
          if (w > 1) {
            w = 1;
            h = w / normRatio;
          }
          left = clamp(cx - w * 0.5, 0, 1 - w);
          right = left + w;
          if (hasN) top = bottom - h;
          else bottom = top + h;
        } else {
          // Corner handle: fit height to width, clamped to [0, 1]
          h = w / normRatio;
          if (hasN) {
            top = bottom - h;
            if (top < 0) {
              top = 0;
              h = bottom;
              w = h * normRatio;
              if (hasW) left = right - w;
              else right = left + w;
            }
          } else {
            bottom = top + h;
            if (bottom > 1) {
              bottom = 1;
              h = 1 - top;
              w = h * normRatio;
              if (hasW) left = right - w;
              else right = left + w;
            }
          }
        }
      } else {
        // Pure horizontal handle (w or e)
        const cy = (top + bottom) * 0.5;
        h = w / normRatio;
        if (h > 1) {
          h = 1;
          w = h * normRatio;
          if (hasW) left = right - w;
          else right = left + w;
        }
        top = clamp(cy - h * 0.5, 0, 1 - h);
        bottom = top + h;
      }
    }

    setRect({ x: left, y: top, w: right - left, h: bottom - top });
    onChange({ ...rect });
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!dragKind) return;
    dragKind = null;
    if (overlayEl.hasPointerCapture(e.pointerId)) {
      overlayEl.releasePointerCapture(e.pointerId);
    }
  };

  overlayEl.addEventListener('pointerdown', onPointerDown, { signal });
  overlayEl.addEventListener('pointermove', onPointerMove, { signal });
  overlayEl.addEventListener('pointerup', onPointerUp, { signal });
  overlayEl.addEventListener('pointercancel', onPointerUp, { signal });

  renderBox();

  return {
    setActive: (nextActive: boolean) => {
      active = nextActive;
      overlayEl.hidden = !active;
    },
    setRect,
    getRect: () => ({ ...rect }),
    reset: () => {
      setRect({ x: 0, y: 0, w: 1, h: 1 });
    },
    constrainToAspect,
    destroy: () => ac.abort(),
  };
}
