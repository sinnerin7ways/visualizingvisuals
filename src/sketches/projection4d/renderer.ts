import { clamp01, drawStudioStage, lerp } from '../utils';
import {
  precomputeTrig,
  project4DToScreenInto,
  rotate4DInto,
  type ProjectedPoint,
  type RotationAngles,
  type RotationTrig,
  type Vec4,
} from './math4d';
import type { Polytope4D } from './shapes';

export interface RenderOptions {
  d4: number;
  d3: number;
  zoom: number;
  wColor: boolean;
  showVertices: boolean;
  showAxes: boolean;
  showHud?: boolean;
  dragMode: '3d' | '4d';
}

interface DrawableEdge {
  a: ProjectedPoint;
  b: ProjectedPoint;
  avgZ: number;
  avgW: number;
}

/**
 * Maps a W coordinate in [-1, 1] to an RGB triple matching site accent tokens:
 * -W -> --accent-cyan (#38e8ff), 0 -> --text-primary (#f2f3f5), +W -> --accent-gold (#f5b841).
 */
function wToRgb(w: number, wColor: boolean): [number, number, number] {
  if (!wColor) {
    const t = clamp01((w + 1) * 0.5);
    const v = Math.round(lerp(168, 245, t));
    return [v, Math.min(255, v + 2), Math.min(255, v + 5)];
  }

  const t = clamp01((w + 1) * 0.5);
  if (t < 0.5) {
    const u = t * 2;
    return [
      Math.round(lerp(56, 242, u)),
      Math.round(lerp(232, 243, u)),
      Math.round(lerp(255, 245, u)),
    ];
  }
  const u = (t - 0.5) * 2;
  return [
    Math.round(lerp(242, 245, u)),
    Math.round(lerp(243, 184, u)),
    Math.round(lerp(245, 65, u)),
  ];
}

const AXIS_VECTORS: readonly { label: string; vec: Vec4; color: string }[] = [
  { label: 'X', vec: [1, 0, 0, 0], color: '#cfd3dc' },
  { label: 'Y', vec: [0, 1, 0, 0], color: '#cfd3dc' },
  { label: 'Z', vec: [0, 0, 1, 0], color: '#cfd3dc' },
  { label: 'W', vec: [0, 0, 0, 1], color: '#38e8ff' },
];

/** Draws a compact 4-axis orientation gizmo in the bottom-left corner. */
function drawAxesGizmo(
  ctx: CanvasRenderingContext2D,
  trig: RotationTrig,
  scratchVec: Vec4,
  width: number,
  height: number,
  wColor: boolean
): void {
  const pad = Math.round(Math.min(width, height) * 0.085);
  const cx = pad + 26;
  const cy = height - pad - 22;
  const radius = Math.round(Math.min(width, height) * 0.058);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 16, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(11, 12, 15, 0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(207, 211, 220, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const items = AXIS_VECTORS.map((axis) => {
    rotate4DInto(axis.vec, trig, scratchVec);
    return {
      label: axis.label,
      color: axis.color,
      dx: scratchVec[0] * radius,
      dy: -scratchVec[1] * radius,
      depth: scratchVec[2] + scratchVec[3] * 0.35,
    };
  }).sort((a, b) => a.depth - b.depth);

  ctx.font = `600 ${Math.max(18, Math.round(width * 0.02))}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const item of items) {
    const isW = item.label === 'W';
    const strokeColor = isW && wColor ? '#38e8ff' : isW ? '#f2f3f5' : item.color;
    const alpha = clamp01(0.45 + (item.depth + 1) * 0.28);

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + item.dx, cy + item.dy);
    ctx.strokeStyle = strokeColor;
    ctx.globalAlpha = isW ? Math.max(0.75, alpha) : alpha * 0.85;
    ctx.lineWidth = isW ? 3 : 2;
    ctx.lineCap = 'round';
    ctx.stroke();

    const lx = cx + item.dx * 1.28;
    const ly = cy + item.dy * 1.28;
    ctx.fillStyle = strokeColor;
    ctx.globalAlpha = isW ? 0.95 : alpha;
    ctx.fillText(item.label, lx, ly);
  }
  ctx.restore();
}

/** Draws a subtle mode indicator pill in the top-left corner of the stage. */
function drawModeBadge(
  ctx: CanvasRenderingContext2D,
  dragMode: '3d' | '4d',
  width: number
): void {
  const label =
    dragMode === '4d' ? 'DRAG: 4D SPIN (XW / YW)' : 'DRAG: 3D ORBIT (XZ / YZ)';
  const fontSize = Math.max(18, Math.round(width * 0.02));
  ctx.save();
  ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const textW = ctx.measureText(label).width;
  const padX = 18;
  const padY = 10;
  const x = 28;
  const y = 28;
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;

  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 999);
  ctx.fillStyle = 'rgba(11, 12, 15, 0.62)';
  ctx.fill();
  ctx.strokeStyle =
    dragMode === '4d'
      ? 'rgba(56, 232, 255, 0.45)'
      : 'rgba(207, 211, 220, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = dragMode === '4d' ? '#38e8ff' : '#cfd3dc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX, y + boxH / 2 + 1);
  ctx.restore();
}

export interface Renderer4D {
  render: (
    ctx: CanvasRenderingContext2D,
    shape: Polytope4D,
    angles: RotationAngles,
    options: RenderOptions
  ) => void;
}

/**
 * Creates a stateful Canvas 2D renderer that reuses vertex/edge buffers across frames
 * to avoid per-frame garbage collection on dense 4D meshes like the Clifford torus.
 */
export function createRenderer4D(): Renderer4D {
  const scratchVec: Vec4 = [0, 0, 0, 0];
  let projected: ProjectedPoint[] = [];
  let sortedVerts: ProjectedPoint[] = [];
  let edges: DrawableEdge[] = [];

  const ensureCapacity = (vertCount: number, edgeCount: number): void => {
    while (projected.length < vertCount) {
      projected.push({ sx: 0, sy: 0, z3: 0, w4: 0, scale: 1 });
    }
    if (sortedVerts.length !== vertCount) {
      sortedVerts = new Array(vertCount);
    }
    while (edges.length < edgeCount) {
      edges.push({ a: projected[0], b: projected[0], avgZ: 0, avgW: 0 });
    }
  };

  return {
    render(ctx, shape, angles, options) {
      const { width, height } = ctx.canvas;
      drawStudioStage(ctx, width, height, 0.48);

      const vertCount = shape.vertices.length;
      const edgeCount = shape.edges.length;
      ensureCapacity(vertCount, edgeCount);

      const cx = width * 0.5;
      const cy = height * 0.5;
      // Keep framing balanced across the full d4 slider range without edge clipping
      const baseUnit = Math.min(width, height) * 0.35 * options.zoom;
      const focalScale = baseUnit * (options.d4 - 0.15) * (options.d3 - 0.15);
      // Scale depth normalization with d4 so contrast stays crisp even at flat perspective
      const zRange = 1 / Math.max(0.8, options.d4 - 0.45);

      const trig = precomputeTrig(angles);

      for (let i = 0; i < vertCount; i++) {
        rotate4DInto(shape.vertices[i], trig, scratchVec);
        project4DToScreenInto(
          scratchVec,
          options.d4,
          options.d3,
          cx,
          cy,
          focalScale,
          projected[i]
        );
      }

      for (let i = 0; i < edgeCount; i++) {
        const [ia, ib] = shape.edges[i];
        const a = projected[ia];
        const b = projected[ib];
        const e = edges[i];
        e.a = a;
        e.b = b;
        e.avgZ = (a.z3 + b.z3) * 0.5;
        e.avgW = (a.w4 + b.w4) * 0.5;
      }

      // Sort active slice back-to-front by 3D depth (painter's algorithm)
      const activeEdges = edges.slice(0, edgeCount);
      activeEdges.sort((e1, e2) => e1.avgZ - e2.avgZ);

      const isDense = edgeCount > 120;
      const baseLineWidth = isDense ? 1.8 : 2.8;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let i = 0; i < edgeCount; i++) {
        const e = activeEdges[i];
        const depthNorm = clamp01((e.avgZ / zRange + 1) * 0.5);
        const alpha = lerp(isDense ? 0.16 : 0.24, isDense ? 0.78 : 0.94, depthNorm);
        const [r, g, b] = wToRgb(e.avgW, options.wColor);

        ctx.beginPath();
        ctx.moveTo(e.a.sx, e.a.sy);
        ctx.lineTo(e.b.sx, e.b.sy);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = baseLineWidth * lerp(0.65, 1.45, depthNorm);
        ctx.stroke();
      }

      if (options.showVertices) {
        for (let i = 0; i < vertCount; i++) {
          sortedVerts[i] = projected[i];
        }
        sortedVerts.sort((a, b) => a.z3 - b.z3);
        const nodeBase = isDense ? 2.6 : 5.2;

        for (let i = 0; i < vertCount; i++) {
          const p = sortedVerts[i];
          const depthNorm = clamp01((p.z3 / zRange + 1) * 0.5);
          const radius = nodeBase * lerp(0.65, 1.45, depthNorm);
          const [r, g, b] = wToRgb(p.w4, options.wColor);
          const alpha = lerp(0.35, 0.98, depthNorm);

          ctx.beginPath();
          ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
          ctx.fill();
        }
      }

      ctx.restore();

      const showHud = options.showHud !== false;
      if (options.showAxes) {
        drawAxesGizmo(ctx, trig, scratchVec, width, height, options.wColor);
      }
      if (showHud) {
        drawModeBadge(ctx, options.dragMode, width);
      }
    },
  };
}
