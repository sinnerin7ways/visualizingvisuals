import * as THREE from 'three';
import {
  BUMPERS,
  DROP_TARGETS,
  FLIPPERS,
  PLUNGER_CONFIG,
  ROLLOVERS,
  SLINGSHOTS,
  TABLE_BOUNDS,
  TABLE_WALLS,
  WORMHOLE,
} from '../tableLayout';

export interface BumperVisual {
  id: string;
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  flash: number;
}

export interface SlingshotVisual {
  id: string;
  stripMat: THREE.MeshStandardMaterial;
  flash: number;
}

export interface TargetVisual {
  id: string;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
}

export interface RolloverVisual {
  id: string;
  mat: THREE.MeshStandardMaterial;
}

export interface TableMeshRefs {
  flipperGroups: THREE.Group[];
  bumperVisuals: BumperVisual[];
  slingshotVisuals: SlingshotVisual[];
  targetVisuals: TargetVisual[];
  rolloverVisuals: RolloverVisual[];
  multiplierPips: THREE.MeshStandardMaterial[];
  chevronMats: THREE.MeshBasicMaterial[];
  runwayLeds: THREE.MeshStandardMaterial[];
  backboxLeds: THREE.MeshStandardMaterial[];
  warpShieldMat: THREE.MeshStandardMaterial;
  wormholeOuterRing: THREE.Mesh;
  wormholeInnerRing: THREE.Mesh;
  plungerHead: THREE.Mesh;
  plungerSpring: THREE.Mesh;
  cabinetTrimMat: THREE.MeshStandardMaterial;
}

function createHelixGeometry(turns: number, radius: number, length: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const segments = turns * 16;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * turns * Math.PI * 2;
    pts.push(
      new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, (t - 0.5) * length)
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segments, 0.032, 8, false);
}

/**
 * Builds all playable table hardware (cabinet, deck, walls, instanced posts,
 * bumpers, slingshots, drop targets, rollovers, wormhole, flippers, plunger).
 */
export function buildTableMeshes(
  scene: THREE.Scene,
  playfieldTex: THREE.CanvasTexture
): TableMeshRefs {
  const flipperGroups: THREE.Group[] = [];
  const bumperVisuals: BumperVisual[] = [];
  const slingshotVisuals: SlingshotVisual[] = [];
  const targetVisuals: TargetVisual[] = [];
  const rolloverVisuals: RolloverVisual[] = [];
  const multiplierPips: THREE.MeshStandardMaterial[] = [];
  const chevronMats: THREE.MeshBasicMaterial[] = [];
  const runwayLeds: THREE.MeshStandardMaterial[] = [];
  const backboxLeds: THREE.MeshStandardMaterial[] = [];

  const cabinetTrimMat = new THREE.MeshStandardMaterial({
    color: 0x35b884,
    emissive: 0x4bf1ac,
    emissiveIntensity: 0.42,
    roughness: 0.3,
  });

  // 1. Playfield deck & cabinet
  const width = TABLE_BOUNDS.right - TABLE_BOUNDS.left + 0.72;
  const length = TABLE_BOUNDS.bottom - TABLE_BOUNDS.top + 0.72;
  const cx = TABLE_BOUNDS.playfieldCenterX;

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.14, length),
    new THREE.MeshStandardMaterial({
      map: playfieldTex,
      roughness: 0.36,
      metalness: 0.25,
      transparent: true,
      opacity: 0.84,
    })
  );
  deck.position.set(0, -0.07, 0);
  scene.add(deck);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x151822,
    metalness: 0.7,
    roughness: 0.38,
  });
  const sideWallGeo = new THREE.BoxGeometry(0.42, 1.05, length + 0.65);
  const leftCabinet = new THREE.Mesh(sideWallGeo, frameMat);
  leftCabinet.position.set(TABLE_BOUNDS.left - 0.38, 0.24, 0);
  const rightCabinet = new THREE.Mesh(sideWallGeo, frameMat);
  rightCabinet.position.set(TABLE_BOUNDS.right + 0.38, 0.24, 0);
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.7, 1.25, 0.45), frameMat);
  topBar.position.set(0, 0.34, TABLE_BOUNDS.top - 0.36);
  scene.add(leftCabinet, rightCabinet, topBar);

  // Backbox equalizer LEDs
  const ledColors = [
    0x4bf1ac, 0x38e8ff, 0x38e8ff, 0xb45cff, 0xff5e7e, 0xb45cff, 0x38e8ff, 0x38e8ff, 0x4bf1ac,
  ];
  const ledGeo = new THREE.BoxGeometry(0.55, 0.16, 0.14);
  for (let i = 0; i < 9; i++) {
    const col = new THREE.Color(ledColors[i]);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    const led = new THREE.Mesh(ledGeo, mat);
    led.position.set((i - 4) * 0.92, 0.72, TABLE_BOUNDS.top - 0.16);
    scene.add(led);
    backboxLeds.push(mat);
  }

  // Bottom metallic apron wings
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x171b26,
    metalness: 0.75,
    roughness: 0.32,
  });
  const makeApronWing = (pts: [number, number][]): THREE.Mesh => {
    const shape = new THREE.Shape();
    pts.forEach(([x, y], i) => {
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, apronMat);
    m.position.y = 0.55;
    return m;
  };
  scene.add(
    makeApronWing([
      [-4.6, 6.2],
      [cx - 0.75, 8.6],
      [-4.6, 8.6],
    ]),
    makeApronWing([
      [3.72, 6.2],
      [3.72, 8.6],
      [cx + 0.75, 8.6],
    ])
  );

  // Neon side trim strips
  const trimGeo = new THREE.BoxGeometry(0.06, 0.06, length + 0.2);
  const leftTrim = new THREE.Mesh(trimGeo, cabinetTrimMat);
  leftTrim.position.set(TABLE_BOUNDS.left - 0.2, 0.78, 0);
  const rightTrim = new THREE.Mesh(trimGeo, cabinetTrimMat);
  rightTrim.position.set(TABLE_BOUNDS.right + 0.2, 0.78, 0);
  scene.add(leftTrim, rightTrim);

  // 2. Playfield LED graphics (multiplier pips, chevrons, runway LEDs, warp shield)
  const pipColors = [0x4bf1ac, 0x38e8ff, 0xb45cff, 0xff5e7e];
  const pipGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.025, 16);
  for (let i = 0; i < 4; i++) {
    const col = new THREE.Color(pipColors[i]);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      emissive: col,
      emissiveIntensity: 0.1,
      roughness: 0.3,
    });
    const mesh = new THREE.Mesh(pipGeo, mat);
    const offsetX = (i - 1.5) * 0.56;
    const arcZ = 3.55 + Math.abs(i - 1.5) * 0.16;
    mesh.position.set(cx + offsetX, 0.015, arcZ);
    scene.add(mesh);
    multiplierPips.push(mat);
  }

  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, 0.2);
  chevShape.lineTo(0.22, -0.12);
  chevShape.lineTo(0.11, -0.12);
  chevShape.lineTo(0, 0.05);
  chevShape.lineTo(-0.11, -0.12);
  chevShape.lineTo(-0.22, -0.12);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);

  const guides: { x: number; z: number; rotZ: number; color: number }[] = [
    { x: -2.4, z: -1.75, rotZ: 0.55, color: 0xb45cff },
    { x: -2.72, z: -2.35, rotZ: 0.55, color: 0xb45cff },
    { x: -3.05, z: 0.72, rotZ: Math.PI / 2, color: 0x4bf1ac },
  ];
  for (const g of guides) {
    const mat = new THREE.MeshBasicMaterial({
      color: g.color,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(chevGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = g.rotZ;
    mesh.position.set(g.x, 0.016, g.z);
    scene.add(mesh);
    chevronMats.push(mat);
  }

  const runwayGeo = new THREE.BoxGeometry(0.26, 0.02, 0.09);
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x182622,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    const led = new THREE.Mesh(runwayGeo, mat);
    led.position.set(PLUNGER_CONFIG.laneCenterX, 0.015, 4.6 - i * 1.05);
    scene.add(led);
    runwayLeds.push(mat);
  }

  const warpShieldMat = new THREE.MeshStandardMaterial({
    color: 0x4bf1ac,
    emissive: 0x4bf1ac,
    emissiveIntensity: 0.08,
    roughness: 0.25,
  });
  const shieldRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 10, 28), warpShieldMat);
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.set(cx, 0.022, 7.15);
  scene.add(shieldRing);

  // 3. Static walls (sharing 4 materials across all segments)
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f2c,
    metalness: 0.72,
    roughness: 0.3,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x293142,
    metalness: 0.78,
    roughness: 0.26,
    emissive: 0x0d211f,
    emissiveIntensity: 0.32,
  });
  const guideMat = new THREE.MeshStandardMaterial({
    color: 0x333f56,
    metalness: 0.68,
    roughness: 0.28,
    emissive: 0x142038,
    emissiveIntensity: 0.38,
  });
  const gateMat = new THREE.MeshStandardMaterial({
    color: 0x4bf1ac,
    emissive: 0x4bf1ac,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.55,
  });

  for (const wall of TABLE_WALLS) {
    const dx = wall.b.x - wall.a.x;
    const dy = wall.b.y - wall.a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;

    const isGate = wall.kind === 'gate';
    const thickness = wall.kind === 'outer' ? 0.22 : isGate ? 0.055 : 0.12;
    const height = wall.kind === 'outer' ? 0.7 : isGate ? 0.32 : 0.44;
    const geo = new THREE.BoxGeometry(len + thickness * 0.4, height, thickness);
    const mat =
      wall.kind === 'outer'
        ? outerMat
        : wall.kind === 'gate'
          ? gateMat
          : wall.kind === 'guide'
            ? guideMat
            : railMat;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((wall.a.x + wall.b.x) / 2, height / 2, (wall.a.y + wall.b.y) / 2);
    mesh.rotation.y = -Math.atan2(dy, dx);
    scene.add(mesh);
  }

  // 4. Instanced corner posts + glowing collar caps (2 draw calls instead of 26)
  const postCoords: [number, number][] = [
    [-3.04, 2.95], [-1.98, 5.05], [-3.04, 4.62],
    [2.16, 2.95], [1.10, 5.05], [2.16, 4.62],
    [-3.84, 2.85], [2.96, 2.85],
    [2.95, -0.35],
    [-2.46, -5.15], [-1.12, -5.15], [0.24, -5.15], [1.58, -5.15],
  ];
  const postInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.56, 14),
    new THREE.MeshStandardMaterial({ color: 0x7b879e, metalness: 0.85, roughness: 0.22 }),
    postCoords.length
  );
  const capInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14),
    new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.75,
      roughness: 0.2,
    }),
    postCoords.length
  );
  const dummy = new THREE.Object3D();
  postCoords.forEach(([px, pz], i) => {
    dummy.position.set(px, 0.28, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 0.58, pz);
    dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);
  });
  postInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  scene.add(postInst, capInst);

  // 5. Overhead brushed-chrome wireform rails
  const wirePts = [
    new THREE.Vector3(-4.4, 1.05, -2.5),
    new THREE.Vector3(-3.8, 1.32, -5.4),
    new THREE.Vector3(-1.4, 1.42, -7.8),
    new THREE.Vector3(1.5, 1.38, -7.6),
    new THREE.Vector3(3.8, 1.15, -5.2),
  ];
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x8594b0,
    metalness: 0.9,
    roughness: 0.2,
  });
  scene.add(
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 44, 0.042, 8, false), wireMat),
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(wirePts.map((p) => new THREE.Vector3(p.x, p.y - 0.14, p.z + 0.18))),
        44,
        0.032,
        8,
        false
      ),
      wireMat
    )
  );

  // 6. Pop bumpers (sharing skirt & reactor base materials across all bumpers)
  const bumperSkirtMat = new THREE.MeshStandardMaterial({
    color: 0x262d3d,
    metalness: 0.8,
    roughness: 0.25,
  });
  const bumperBaseMat = new THREE.MeshStandardMaterial({
    color: 0x161a26,
    metalness: 0.72,
    roughness: 0.28,
  });
  for (const b of BUMPERS) {
    const group = new THREE.Group();
    group.position.set(b.x, 0, b.y);
    const color = new THREE.Color(b.color);

    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(b.radius * 0.96, b.radius * 1.04, 0.14, 28),
      bumperSkirtMat
    );
    skirt.position.y = 0.07;

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(b.radius * 0.88, b.radius * 0.94, 0.36, 28),
      bumperBaseMat
    );
    base.position.y = 0.3;

    const ringMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.78,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(b.radius * 0.86, 0.07, 14, 36), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.49;

    const coreMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.55,
      roughness: 0.24,
    });
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(b.radius * 0.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      coreMat
    );
    core.position.y = 0.48;

    group.add(skirt, base, ring, core);
    scene.add(group);
    bumperVisuals.push({ id: b.id, group, ringMat, coreMat, flash: 0 });
  }

  // 7. Slingshots (sharing dark metallic cap material)
  const slingshotCapMat = new THREE.MeshStandardMaterial({
    color: 0x1a2030,
    metalness: 0.7,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  for (const s of SLINGSHOTS) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy);
    const color = new THREE.Color(s.color);

    const stripMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.68,
      roughness: 0.25,
    });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.42, 0.1), stripMat);
    strip.position.set((s.a.x + s.b.x) / 2, 0.22, (s.a.y + s.b.y) / 2);
    strip.rotation.y = -Math.atan2(dy, dx);
    scene.add(strip);

    const capShape = new THREE.Shape();
    capShape.moveTo(s.a.x, s.a.y);
    capShape.lineTo(s.b.x, s.b.y);
    capShape.lineTo(s.c.x, s.c.y);
    capShape.closePath();
    const capGeo = new THREE.ShapeGeometry(capShape);
    capGeo.rotateX(Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, slingshotCapMat);
    cap.position.y = 0.44;
    scene.add(cap);

    slingshotVisuals.push({ id: s.id, stripMat, flash: 0 });
  }

  // 8. Drop targets
  for (const t of DROP_TARGETS) {
    const dx = t.b.x - t.a.x;
    const dy = t.b.y - t.a.y;
    const len = Math.hypot(dx, dy);
    const color = new THREE.Color(t.color);

    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.78,
      roughness: 0.24,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.44, 0.14), mat);
    mesh.position.set((t.a.x + t.b.x) / 2, 0.22, (t.a.y + t.b.y) / 2);
    mesh.rotation.y = -Math.atan2(dy, dx);
    scene.add(mesh);
    targetVisuals.push({ id: t.id, mesh, mat });
  }

  // 9. Rollover lane LEDs
  for (const lane of ROLLOVERS) {
    const color = new THREE.Color(lane.color);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x181d29,
      emissive: color,
      emissiveIntensity: 0.15,
      roughness: 0.35,
    });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(lane.radius, lane.radius, 0.035, 24), mat);
    mesh.position.set(lane.x, 0.018, lane.y);
    scene.add(mesh);
    rolloverVisuals.push({ id: lane.id, mat });
  }

  // 10. Wormhole rings
  const whColor = new THREE.Color(WORMHOLE.color);
  const whCore = new THREE.Mesh(
    new THREE.CircleGeometry(WORMHOLE.captureRadius * 1.12, 32),
    new THREE.MeshBasicMaterial({ color: 0x020106 })
  );
  whCore.rotation.x = -Math.PI / 2;
  whCore.position.set(WORMHOLE.x, 0.02, WORMHOLE.y);

  const wormholeOuterRing = new THREE.Mesh(
    new THREE.TorusGeometry(WORMHOLE.captureRadius * 1.32, 0.05, 12, 36),
    new THREE.MeshStandardMaterial({
      color: whColor,
      emissive: whColor,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    })
  );
  wormholeOuterRing.rotation.x = Math.PI / 2;
  wormholeOuterRing.position.set(WORMHOLE.x, 0.06, WORMHOLE.y);

  const wormholeInnerRing = new THREE.Mesh(
    new THREE.TorusGeometry(WORMHOLE.captureRadius * 0.82, 0.032, 10, 28),
    new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    })
  );
  wormholeInnerRing.rotation.x = Math.PI / 2;
  wormholeInnerRing.position.set(WORMHOLE.x, 0.09, WORMHOLE.y);
  scene.add(whCore, wormholeOuterRing, wormholeInnerRing);

  // 11. Flippers
  const flipperMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0ec,
    metalness: 0.55,
    roughness: 0.26,
    emissive: 0x4bf1ac,
    emissiveIntensity: 0.24,
  });
  for (const def of FLIPPERS) {
    const group = new THREE.Group();
    group.position.set(def.pivot.x, 0.24, def.pivot.y);

    const shape = new THREE.Shape();
    shape.absarc(0, 0, def.baseRadius, Math.PI / 2, -Math.PI / 2, false);
    shape.absarc(def.length, 0, def.tipRadius, -Math.PI / 2, Math.PI / 2, false);
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    extrudeGeo.rotateX(Math.PI / 2);
    extrudeGeo.translate(0, 0.18, 0);

    group.add(new THREE.Mesh(extrudeGeo, flipperMat));
    scene.add(group);
    flipperGroups.push(group);
  }

  // 12. Plunger head & helical spring
  const plungerHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.42, 0.22),
    new THREE.MeshStandardMaterial({
      color: 0x3ec990,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.6,
      metalness: 0.4,
      roughness: 0.28,
    })
  );
  plungerHead.position.set(PLUNGER_CONFIG.laneCenterX, 0.24, PLUNGER_CONFIG.restY + 0.12);

  const plungerSpring = new THREE.Mesh(
    createHelixGeometry(6, 0.16, 1.0),
    new THREE.MeshStandardMaterial({
      color: 0x7a869e,
      metalness: 0.85,
      roughness: 0.26,
    })
  );
  plungerSpring.position.set(PLUNGER_CONFIG.laneCenterX, 0.22, PLUNGER_CONFIG.restY + 0.65);
  scene.add(plungerHead, plungerSpring);

  return {
    flipperGroups,
    bumperVisuals,
    slingshotVisuals,
    targetVisuals,
    rolloverVisuals,
    multiplierPips,
    chevronMats,
    runwayLeds,
    backboxLeds,
    warpShieldMat,
    wormholeOuterRing,
    wormholeInnerRing,
    plungerHead,
    plungerSpring,
    cabinetTrimMat,
  };
}
