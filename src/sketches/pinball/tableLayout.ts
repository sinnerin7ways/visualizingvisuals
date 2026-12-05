import type {
  BumperDef,
  DropTargetDef,
  FlipperDef,
  RolloverDef,
  SlingshotDef,
  TunnelDef,
  Vec2,
  WallSegment,
  WormholeDef,
} from './types';

/**
 * Single source of truth for table coordinates.
 * Coordinate system:
 *   x in [-4.6, +4.6] (left -> right)
 *   y in [-8.6, +8.6] (top arch -> bottom drain)
 * Gravity acts along +y.
 */
export const TABLE_BOUNDS = {
  left: -4.6,
  right: 4.6,
  top: -8.6,
  bottom: 8.6,
  shooterDividerX: 3.72,
  /** True horizontal center of the main playfield [-4.6, +3.72]. */
  playfieldCenterX: -0.44,
  drainY: 8.45,
} as const;

export const BALL_RADIUS = 0.27;

export const PLUNGER_CONFIG = {
  laneCenterX: (TABLE_BOUNDS.shooterDividerX + TABLE_BOUNDS.right) / 2, // 4.16
  restY: 7.45,
  maxPullY: 8.32,
  spawnY: 7.12,
  maxLaunchSpeed: 27.0,
  minLaunchSpeed: 21.2,
} as const;

/** Discretizes a circular arc into smooth wall segments. */
function buildArcSegments(
  idPrefix: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  steps: number,
  kind: WallSegment['kind'] = 'outer',
  restitution = 0.55
): WallSegment[] {
  const segs: WallSegment[] = [];
  for (let i = 0; i < steps; i++) {
    const t0 = startAngle + ((endAngle - startAngle) * i) / steps;
    const t1 = startAngle + ((endAngle - startAngle) * (i + 1)) / steps;
    segs.push({
      id: `${idPrefix}-${i}`,
      a: { x: cx + Math.cos(t0) * radius, y: cy + Math.sin(t0) * radius },
      b: { x: cx + Math.cos(t1) * radius, y: cy + Math.sin(t1) * radius },
      kind,
      restitution,
    });
  }
  return segs;
}

const CX = TABLE_BOUNDS.playfieldCenterX; // -0.44

export const FLIPPERS: readonly FlipperDef[] = [
  {
    id: 'left',
    pivot: { x: CX - 1.72, y: 6.42 }, // (-2.16, 6.42)
    length: 1.44,
    baseRadius: 0.21,
    tipRadius: 0.13,
    restAngle: (26 * Math.PI) / 180,
    activeAngle: (-28 * Math.PI) / 180,
    upSpeed: 18.5,
    downSpeed: 11.5,
  },
  {
    id: 'right',
    pivot: { x: CX + 1.72, y: 6.42 }, // (1.28, 6.42)
    length: 1.44,
    baseRadius: 0.21,
    tipRadius: 0.13,
    restAngle: Math.PI - (26 * Math.PI) / 180,
    activeAngle: Math.PI + (28 * Math.PI) / 180,
    upSpeed: 18.5,
    downSpeed: 11.5,
  },
];

export const BUMPERS: readonly BumperDef[] = [
  {
    id: 'bumper-emerald',
    x: CX - 1.28, // -1.72
    y: -2.75,
    radius: 0.58,
    kickSpeed: 12.2,
    color: '#4bf1ac',
    points: 150,
  },
  {
    id: 'bumper-violet',
    x: CX + 1.24, // 0.80
    y: -2.65,
    radius: 0.58,
    kickSpeed: 12.2,
    color: '#b45cff',
    points: 150,
  },
  {
    id: 'bumper-coral',
    x: CX + 0.02, // -0.42
    y: -0.95,
    radius: 0.62,
    kickSpeed: 12.8,
    color: '#ff5e7e',
    points: 200,
  },
];

export const SLINGSHOTS: readonly SlingshotDef[] = [
  {
    id: 'sling-left',
    // Active kicker face a -> b faces up-right toward center
    a: { x: -3.12, y: 2.95 },
    b: { x: -2.02, y: 5.08 },
    c: { x: -3.12, y: 4.65 },
    kickSpeed: 10.8,
    color: '#38e8ff',
    points: 75,
  },
  {
    id: 'sling-right',
    // Active kicker face a -> b faces up-left toward center
    a: { x: 2.24, y: 2.95 },
    b: { x: 1.14, y: 5.08 },
    c: { x: 2.24, y: 4.65 },
    kickSpeed: 10.8,
    color: '#38e8ff',
    points: 75,
  },
];

export const DROP_TARGETS: readonly DropTargetDef[] = [
  {
    id: 'target-1',
    a: { x: -4.22, y: -0.55 },
    b: { x: -4.12, y: 0.15 },
    color: '#4bf1ac',
    points: 500,
  },
  {
    id: 'target-2',
    a: { x: -4.10, y: 0.35 },
    b: { x: -4.00, y: 1.05 },
    color: '#38e8ff',
    points: 500,
  },
  {
    id: 'target-3',
    a: { x: -3.98, y: 1.25 },
    b: { x: -3.88, y: 1.95 },
    color: '#b45cff',
    points: 500,
  },
];

export const ROLLOVERS: readonly RolloverDef[] = [
  { id: 'lane-1', x: CX - 1.35, y: -5.65, radius: 0.34, label: 'S', color: '#4bf1ac' },
  { id: 'lane-2', x: CX, y: -5.85, radius: 0.34, label: 'T', color: '#38e8ff' },
  { id: 'lane-3', x: CX + 1.35, y: -5.65, radius: 0.34, label: 'R', color: '#b45cff' },
];

export const WORMHOLE: WormholeDef = {
  id: 'wormhole-main',
  x: -3.35,
  y: -3.45,
  pullRadius: 1.15,
  captureRadius: 0.42,
  ejectAngleRad: 0.48, // Launches down-right across the center playfield
  ejectSpeed: 14.2,
  color: '#b45cff',
};

/** Sub-surface Hyperspace Tunnel connecting the right upper alley to the upper-left orbit. */
export const HYPERSPACE_TUNNEL: TunnelDef = {
  id: 'hyperspace-tunnel',
  entry: { x: 2.55, y: -2.25 },
  exit: { x: -2.15, y: -4.55 },
  entryRadius: 0.44,
  ejectAngleRad: 1.18, // Launches briskly down-right into the bumper cluster
  ejectSpeed: 13.4,
  durationSec: 0.46,
  color: '#38e8ff',
};

function buildTableWalls(): WallSegment[] {
  const walls: WallSegment[] = [];

  // 1. Smooth semicircular top arch centered at (0, -4.0), radius 4.6
  // Angle PI is left (-4.6, -4.0); Angle 2*PI is right (+4.6, -4.0)
  walls.push(...buildArcSegments('arch', 0, -4.0, 4.6, Math.PI, Math.PI * 2, 32, 'outer', 0.52));

  // 2. Outer left & right vertical rails
  walls.push(
    {
      id: 'outer-left',
      a: { x: -4.6, y: -4.0 },
      b: { x: -4.6, y: 6.15 },
      kind: 'outer',
      restitution: 0.52,
    },
    {
      id: 'outer-right',
      a: { x: 4.6, y: -4.0 },
      b: { x: 4.6, y: 8.55 },
      kind: 'outer',
      restitution: 0.52,
    },
    // Shooter lane floor
    {
      id: 'shooter-floor',
      a: { x: 3.72, y: 8.55 },
      b: { x: 4.6, y: 8.55 },
      kind: 'outer',
      restitution: 0.25,
    }
  );

  // 3. Shooter lane inner divider wall + curved upper inner lip
  walls.push(
    {
      id: 'shooter-divider',
      a: { x: 3.72, y: 8.55 },
      b: { x: 3.72, y: -4.05 },
      kind: 'rail',
      restitution: 0.55,
    },
    // Smooth inner arch guide to steer launched balls cleanly over the rollover lanes
    ...buildArcSegments('inner-arch-right', 0, -4.0, 3.72, Math.PI * 1.88, Math.PI * 2.0, 6, 'rail', 0.5)
  );

  // 4. One-way gate at top of shooter lane:
  // Normal points up-left (-0.78, -0.62) so a ball moving UP from shooter lane passes through,
  // while a ball in the playfield trying to fall DOWN-RIGHT back into the shooter lane bounces off.
  const gateNx = -0.78;
  const gateNy = -0.62;
  const gateLen = Math.hypot(gateNx, gateNy);
  walls.push({
    id: 'shooter-oneway-gate',
    a: { x: 3.72, y: -4.05 },
    b: { x: 4.54, y: -5.1 },
    kind: 'gate',
    restitution: 0.45,
    oneWayNormal: { x: gateNx / gateLen, y: gateNy / gateLen },
  });

  // 5. Top Star-Gate rollover lane dividers (4 short rails creating 3 channels)
  const laneDividerXs = [CX - 2.02, CX - 0.68, CX + 0.68, CX + 2.02];
  laneDividerXs.forEach((lx, idx) => {
    walls.push({
      id: `lane-div-${idx}`,
      a: { x: lx, y: -6.35 },
      b: { x: lx, y: -5.15 },
      kind: 'guide',
      restitution: 0.5,
    });
  });

  // 6. Upper-left orbit kicker wall behind the Wormhole
  walls.push({
    id: 'wormhole-backstop',
    a: { x: -4.58, y: -4.2 },
    b: { x: -3.72, y: -4.85 },
    kind: 'guide',
    restitution: 0.45,
  });

  // 7. Right upper bumper-alley deflector (keeps ball flowing dynamically into center)
  walls.push({
    id: 'right-deflector',
    a: { x: 3.72, y: -1.4 },
    b: { x: 2.95, y: -0.35 },
    kind: 'guide',
    restitution: 0.62,
  });
  walls.push({
    id: 'right-deflector-lower',
    a: { x: 2.95, y: -0.35 },
    b: { x: 3.72, y: 0.85 },
    kind: 'guide',
    restitution: 0.55,
  });

  // 8. Left & right inlane / outlane dividers + sloped flipper feed rails
  const leftFlipper = FLIPPERS[0];
  const rightFlipper = FLIPPERS[1];

  walls.push(
    // Left inlane divider + feed directly onto left flipper pivot
    {
      id: 'inlane-left-vert',
      a: { x: -3.84, y: 2.85 },
      b: { x: -3.84, y: 5.28 },
      kind: 'rail',
      restitution: 0.45,
    },
    {
      id: 'inlane-left-feed',
      a: { x: -3.84, y: 5.28 },
      b: { x: leftFlipper.pivot.x, y: leftFlipper.pivot.y },
      kind: 'rail',
      restitution: 0.35,
    },
    // Right inlane divider + feed directly onto right flipper pivot
    {
      id: 'inlane-right-vert',
      a: { x: 2.96, y: 2.85 },
      b: { x: 2.96, y: 5.28 },
      kind: 'rail',
      restitution: 0.45,
    },
    {
      id: 'inlane-right-feed',
      a: { x: 2.96, y: 5.28 },
      b: { x: rightFlipper.pivot.x, y: rightFlipper.pivot.y },
      kind: 'rail',
      restitution: 0.35,
    }
  );

  // 9. Bottom apron drain funnels (left & right outlanes -> center drain)
  walls.push(
    {
      id: 'apron-left',
      a: { x: -4.6, y: 6.15 },
      b: { x: CX - 0.72, y: 8.6 },
      kind: 'outer',
      restitution: 0.35,
    },
    {
      id: 'apron-right',
      a: { x: 3.72, y: 6.15 },
      b: { x: CX + 0.72, y: 8.6 },
      kind: 'outer',
      restitution: 0.35,
    }
  );

  // 10. Non-kicker back faces of slingshots (the active a->b face is handled in physics)
  for (const s of SLINGSHOTS) {
    walls.push(
      { id: `${s.id}-back1`, a: s.b, b: s.c, kind: 'slingshot-wall', restitution: 0.5 },
      { id: `${s.id}-back2`, a: s.c, b: s.a, kind: 'slingshot-wall', restitution: 0.5 }
    );
  }

  return walls;
}

export const TABLE_WALLS: readonly WallSegment[] = buildTableWalls();

/** Helper to compute the tip position of a flipper at a given angle. */
export function getFlipperTip(def: FlipperDef, angle: number): Vec2 {
  return {
    x: def.pivot.x + Math.cos(angle) * def.length,
    y: def.pivot.y + Math.sin(angle) * def.length,
  };
}
