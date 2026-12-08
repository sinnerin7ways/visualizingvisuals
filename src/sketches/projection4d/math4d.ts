/**
 * Pure 4D vector math, 6-plane rotations, and double perspective projection.
 * Renderer-agnostic so the same math can drive Canvas 2D or Three.js.
 */

export type Vec4 = [number, number, number, number];
export type Vec3 = [number, number, number];

export type RotationPlane = 'xy' | 'xz' | 'yz' | 'xw' | 'yw' | 'zw';

export interface RotationAngles {
  xy: number;
  xz: number;
  yz: number;
  xw: number;
  yw: number;
  zw: number;
}

/** Precomputed sin/cos table for all 6 rotation planes (computed once per frame). */
export interface RotationTrig {
  cxw: number;
  sxw: number;
  cyw: number;
  syw: number;
  czw: number;
  szw: number;
  cxy: number;
  sxy: number;
  cxz: number;
  sxz: number;
  cyz: number;
  syz: number;
}

export interface ProjectedPoint {
  /** Screen X coordinate in canvas pixels. */
  sx: number;
  /** Screen Y coordinate in canvas pixels. */
  sy: number;
  /** Projected 3D depth (higher = closer to viewer). */
  z3: number;
  /** Rotated 4D W coordinate (roughly in [-1, 1] for unit polytopes). */
  w4: number;
  /** Combined perspective scale factor for sizing vertices and strokes. */
  scale: number;
}

export function createZeroAngles(): RotationAngles {
  return { xy: 0, xz: 0, yz: 0, xw: 0, yw: 0, zw: 0 };
}

/** Precomputes cos/sin values for all 6 rotation planes once per frame. */
export function precomputeTrig(angles: RotationAngles): RotationTrig {
  return {
    cxw: Math.cos(angles.xw),
    sxw: Math.sin(angles.xw),
    cyw: Math.cos(angles.yw),
    syw: Math.sin(angles.yw),
    czw: Math.cos(angles.zw),
    szw: Math.sin(angles.zw),
    cxy: Math.cos(angles.xy),
    sxy: Math.sin(angles.xy),
    cxz: Math.cos(angles.xz),
    sxz: Math.sin(angles.xz),
    cyz: Math.cos(angles.yz),
    syz: Math.sin(angles.yz),
  };
}

/** Normalizes a 4D vector to unit length. */
export function normalize4(v: Vec4): Vec4 {
  const len = Math.hypot(v[0], v[1], v[2], v[3]);
  if (len === 0) return [0, 0, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len, v[3] / len];
}

/**
 * Applies all six 4D rotation planes into a caller-supplied output vector
 * using precomputed trig values (zero per-vertex allocations).
 */
export function rotate4DInto(
  v: Vec4,
  t: RotationTrig,
  out: Vec4
): Vec4 {
  let x = v[0];
  let y = v[1];
  let z = v[2];
  let w = v[3];

  // 4D W-planes first: XW, YW, ZW
  let a = x * t.cxw - w * t.sxw;
  w = x * t.sxw + w * t.cxw;
  x = a;

  a = y * t.cyw - w * t.syw;
  w = y * t.syw + w * t.cyw;
  y = a;

  a = z * t.czw - w * t.szw;
  w = z * t.szw + w * t.czw;
  z = a;

  // 3D orientation planes: XY, XZ, YZ
  a = x * t.cxy - y * t.sxy;
  y = x * t.sxy + y * t.cxy;
  x = a;

  a = x * t.cxz - z * t.sxz;
  z = x * t.sxz + z * t.cxz;
  x = a;

  a = y * t.cyz - z * t.syz;
  z = y * t.syz + z * t.cyz;
  y = a;

  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}

/**
 * Projects a rotated 4D point into a caller-supplied ProjectedPoint object:
 * 4D -> 3D perspective division along W, then 3D -> 2D along Z.
 */
export function project4DToScreenInto(
  v: Vec4,
  d4: number,
  d3: number,
  centerX: number,
  centerY: number,
  focalScale: number,
  out: ProjectedPoint
): void {
  const denom4 = Math.max(0.35, d4 - v[3]);
  const k4 = 1 / denom4;
  const x3 = v[0] * k4;
  const y3 = v[1] * k4;
  const z3 = v[2] * k4;

  const denom3 = Math.max(0.35, d3 - z3);
  const k3 = 1 / denom3;

  out.sx = centerX + x3 * k3 * focalScale;
  out.sy = centerY - y3 * k3 * focalScale;
  out.z3 = z3;
  out.w4 = v[3];
  out.scale = k4 * k3;
}
