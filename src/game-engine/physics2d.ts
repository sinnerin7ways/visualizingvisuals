export interface Vec2 {
  x: number;
  y: number;
}

export interface CircleBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ClosestPointResult {
  x: number;
  y: number;
  t: number;
  distSq: number;
}

export interface SegmentCollisionResult {
  hit: boolean;
  nx: number;
  ny: number;
  contactX: number;
  contactY: number;
  impactSpeed: number;
}

export const vec2 = (x: number, y: number): Vec2 => ({ x, y });
export const vecAdd = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const vecSub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const vecScale = (v: Vec2, s: number): Vec2 => ({ x: v.x * s, y: v.y * s });
export const vecDot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const vecLen = (v: Vec2): number => Math.hypot(v.x, v.y);
export const vecDistSq = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

export function vecNormalize(v: Vec2): Vec2 {
  const l = Math.hypot(v.x, v.y);
  return l > 1e-8 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 };
}

/** Finds the closest point on line segment a -> b to point (px, py). */
export function closestPointOnSegment(
  px: number,
  py: number,
  a: Vec2,
  b: Vec2
): ClosestPointResult {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-8) {
    const dx = px - a.x;
    const dy = py - a.y;
    return { x: a.x, y: a.y, t: 0, distSq: dx * dx + dy * dy };
  }
  const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / abLenSq));
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx, y: cy, t, distSq: dx * dx + dy * dy };
}

const NO_SEGMENT_HIT: SegmentCollisionResult = {
  hit: false,
  nx: 0,
  ny: 0,
  contactX: 0,
  contactY: 0,
  impactSpeed: 0,
};

/**
 * Resolves elastic collision between a moving circle body and a static line segment.
 * Optionally supports a one-way gate normal (only collides when approaching against normal).
 */
export function resolveCircleSegment(
  body: CircleBody,
  a: Vec2,
  b: Vec2,
  restitution = 0.65,
  oneWayNormal?: Vec2
): SegmentCollisionResult {
  const cp = closestPointOnSegment(body.x, body.y, a, b);
  const r = body.radius;
  if (cp.distSq >= r * r) return NO_SEGMENT_HIT;

  const dist = Math.sqrt(cp.distSq);
  let nx: number;
  let ny: number;
  if (dist > 1e-6) {
    nx = (body.x - cp.x) / dist;
    ny = (body.y - cp.y) / dist;
  } else {
    const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    nx = -(b.y - a.y) / segLen;
    ny = (b.x - a.x) / segLen;
  }

  if (oneWayNormal) {
    const sideDot = nx * oneWayNormal.x + ny * oneWayNormal.y;
    const velDot = body.vx * oneWayNormal.x + body.vy * oneWayNormal.y;
    if (sideDot < 0.1 || velDot >= 0) return NO_SEGMENT_HIT;
  }

  const overlap = r - dist;
  body.x += nx * overlap;
  body.y += ny * overlap;

  const vn = body.vx * nx + body.vy * ny;
  if (vn < 0) {
    const impulse = -(1 + restitution) * vn;
    body.vx += nx * impulse;
    body.vy += ny * impulse;
    return { hit: true, nx, ny, contactX: cp.x, contactY: cp.y, impactSpeed: -vn };
  }
  return NO_SEGMENT_HIT;
}

/**
 * Resolves equal-mass elastic collision between two moving circles.
 * Returns true if they overlapped and were separated.
 */
export function resolveCircleCircle(
  a: CircleBody,
  b: CircleBody,
  restitution = 0.85
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist || distSq < 1e-8) return false;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (minDist - dist) * 0.5;

  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const impulse = (-(1 + restitution) * vn) * 0.5;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
  return true;
}

/**
 * Resolves elastic collision between a circle body and an axis-aligned bounding box.
 * Useful for brick-breakers, platformers, and top-down tile games.
 */
export function resolveCircleAABB(
  body: CircleBody,
  box: AABB,
  restitution = 0.85
): boolean {
  const cx = Math.max(box.minX, Math.min(body.x, box.maxX));
  const cy = Math.max(box.minY, Math.min(body.y, box.maxY));
  const dx = body.x - cx;
  const dy = body.y - cy;
  const distSq = dx * dx + dy * dy;
  if (distSq >= body.radius * body.radius) return false;

  const dist = Math.sqrt(distSq);
  let nx = 0;
  let ny = -1;
  if (dist > 1e-6) {
    nx = dx / dist;
    ny = dy / dist;
  }

  const overlap = body.radius - dist;
  body.x += nx * overlap;
  body.y += ny * overlap;

  const vn = body.vx * nx + body.vy * ny;
  if (vn < 0) {
    const impulse = -(1 + restitution) * vn;
    body.vx += nx * impulse;
    body.vy += ny * impulse;
  }
  return true;
}
