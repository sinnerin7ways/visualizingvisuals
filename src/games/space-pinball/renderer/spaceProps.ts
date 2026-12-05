import * as THREE from 'three';
import { HYPERSPACE_TUNNEL, PLUNGER_CONFIG } from '../tableLayout';

interface AsteroidData {
  x: number;
  baseY: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rx: number;
  ry: number;
  rz: number;
  rotSpeedX: number;
  rotSpeedY: number;
  phase: number;
}

export interface SpacePropsController {
  tunnelTubeMat: THREE.MeshStandardMaterial;
  alienAntennaMat: THREE.MeshStandardMaterial;
  setTilted: (tilted: boolean) => void;
  boostTurbine: (delta: number) => void;
  exciteAlien: (amount: number, spinRad?: number) => void;
  exciteUfo: (amount: number) => void;
  boostRadar: (amount: number) => void;
  flashTunnel: (intensity: number) => void;
  update: (dt: number, elapsed: number, reducedMotion: boolean) => void;
}

/**
 * Builds all kinetic Space Pinball diorama scenery (starfield, nebula,
 * instanced under-glass asteroids, orbiting planet, radar dish, turbine,
 * hyperspace tunnel, instanced shooter hoops, crystals, alien mascot, UFO).
 */
export function buildSpaceProps(scene: THREE.Scene): SpacePropsController {
  // 1. Starfield
  const starCount = 640;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const starPalette = [
    new THREE.Color(0x9fb2d8),
    new THREE.Color(0x4bf1ac),
    new THREE.Color(0x38e8ff),
    new THREE.Color(0xb45cff),
    new THREE.Color(0xdce6f5),
  ];
  for (let i = 0; i < starCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 56;
    positions[i * 3 + 1] = -1.4 - Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    const c = starPalette[Math.floor(Math.random() * starPalette.length)];
    const b = 0.3 + Math.random() * 0.45;
    colors[i * 3] = c.r * b;
    colors[i * 3 + 1] = c.g * b;
    colors[i * 3 + 2] = c.b * b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const starField = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(starField);

  // 2. Nebula backdrop planes
  const makeGlowTexture = (innerRgba: string, midRgba: string): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
      g.addColorStop(0, innerRgba);
      g.addColorStop(0.45, midRgba);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(canvas);
  };
  const nebulaConfigs = [
    { x: -3.2, y: -3.6, z: -2.8, size: 11, inner: 'rgba(180, 92, 255, 0.20)', mid: 'rgba(180, 92, 255, 0.06)' },
    { x: 2.6, y: -4.4, z: 2.2, size: 12, inner: 'rgba(56, 232, 255, 0.18)', mid: 'rgba(56, 232, 255, 0.05)' },
    { x: -0.5, y: -5.2, z: -5.5, size: 13, inner: 'rgba(75, 241, 172, 0.16)', mid: 'rgba(75, 241, 172, 0.05)' },
  ];
  const nebulaPlanes: THREE.Mesh[] = [];
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  for (const cfg of nebulaConfigs) {
    const mesh = new THREE.Mesh(
      planeGeo,
      new THREE.MeshBasicMaterial({
        map: makeGlowTexture(cfg.inner, cfg.mid),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.scale.set(cfg.size, cfg.size, 1);
    scene.add(mesh);
    nebulaPlanes.push(mesh);
  }

  // 3. Instanced under-glass asteroids (1 draw call instead of 10)
  const asteroidCoords: [number, number, number, number][] = [
    [-2.8, -2.0, -5.2, 1.1],
    [2.1, -2.6, -4.4, 0.8],
    [-0.8, -3.2, -1.6, 1.3],
    [1.9, -2.2, 1.5, 0.9],
    [-2.6, -2.8, 3.4, 1.0],
    [0.4, -3.6, 5.2, 1.2],
    [-5.8, -1.5, -1.2, 1.1],
    [6.2, -1.8, -3.0, 0.95],
    [5.9, -2.4, 4.1, 1.25],
    [-6.1, -2.2, 4.8, 0.85],
  ];
  const asteroidInst = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({
      color: 0x202636,
      metalness: 0.45,
      roughness: 0.72,
      flatShading: true,
    }),
    asteroidCoords.length
  );
  const asteroids: AsteroidData[] = [];
  const scratchObj = new THREE.Object3D();
  asteroidCoords.forEach(([x, y, z, s], i) => {
    const item: AsteroidData = {
      x,
      baseY: y,
      z,
      scaleX: s * 1.15,
      scaleY: s * 0.8,
      scaleZ: s,
      rx: i * 0.7,
      ry: i * 1.1,
      rz: i * 0.5,
      rotSpeedX: 0.2 + (i % 3) * 0.1,
      rotSpeedY: 0.18 + (i % 4) * 0.08,
      phase: i * 1.3,
    };
    asteroids.push(item);
    scratchObj.position.set(item.x, item.baseY, item.z);
    scratchObj.rotation.set(item.rx, item.ry, item.rz);
    scratchObj.scale.set(item.scaleX, item.scaleY, item.scaleZ);
    scratchObj.updateMatrix();
    asteroidInst.setMatrixAt(i, scratchObj.matrix);
  });
  asteroidInst.instanceMatrix.needsUpdate = true;
  scene.add(asteroidInst);

  // 4. Orbiting planet + moon
  const planetGroup = new THREE.Group();
  planetGroup.position.set(-6.1, 1.6, -5.4);
  planetGroup.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0x262044,
        emissive: 0x4c2b85,
        emissiveIntensity: 0.35,
        roughness: 0.5,
        metalness: 0.3,
      })
    )
  );
  const planetRing = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.58, 40),
    new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    })
  );
  planetRing.rotation.x = Math.PI * 0.42;
  planetRing.rotation.y = 0.28;
  planetGroup.add(planetRing);

  const moonPivot = new THREE.Group();
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    })
  );
  moon.position.set(1.9, 0.25, 0);
  moonPivot.add(moon);
  planetGroup.add(moonPivot);
  scene.add(planetGroup);

  // 5. Radar dish
  const radarBase = new THREE.Group();
  radarBase.position.set(5.45, 0.9, -6.2);
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 0.8, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b4459, metalness: 0.8, roughness: 0.28 })
  );
  mast.position.y = 0.4;
  radarBase.add(mast);

  const radarDish = new THREE.Group();
  radarDish.position.y = 0.85;
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    new THREE.MeshStandardMaterial({
      color: 0x293247,
      metalness: 0.75,
      roughness: 0.3,
      side: THREE.DoubleSide,
    })
  );
  dish.rotation.x = Math.PI * 0.72;
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 10, 10),
    new THREE.MeshStandardMaterial({
      color: 0xff5e7e,
      emissive: 0xff5e7e,
      emissiveIntensity: 1.2,
    })
  );
  tip.position.set(0, 0.28, 0.25);
  radarDish.add(dish, tip);
  radarBase.add(radarDish);
  scene.add(radarBase);

  // 6. Space turbine
  const turbineMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x38e8ff,
    emissiveIntensity: 0.55,
    metalness: 0.6,
    roughness: 0.25,
  });
  const turbineBladeGeo = new THREE.BoxGeometry(0.85, 0.05, 0.12);
  const turbineMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 16), turbineMat);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(turbineBladeGeo, turbineMat);
    b.rotation.y = (i * Math.PI) / 3;
    turbineMesh.add(b);
  }
  turbineMesh.position.set(2.85, 0.06, -3.55);
  scene.add(turbineMesh);

  // 7. Hyperspace tunnel
  const tunColor = new THREE.Color(HYPERSPACE_TUNNEL.color);
  const archGeo = new THREE.TorusGeometry(0.42, 0.055, 12, 24, Math.PI);
  const archMat = new THREE.MeshStandardMaterial({
    color: tunColor,
    emissive: tunColor,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  const entryArch = new THREE.Mesh(archGeo, archMat);
  entryArch.position.set(HYPERSPACE_TUNNEL.entry.x, 0.04, HYPERSPACE_TUNNEL.entry.y);
  entryArch.rotation.y = 0.45;
  const exitArch = new THREE.Mesh(archGeo, archMat);
  exitArch.position.set(HYPERSPACE_TUNNEL.exit.x, 0.04, HYPERSPACE_TUNNEL.exit.y);
  exitArch.rotation.y = -0.55;
  scene.add(entryArch, exitArch);

  const padGeo = new THREE.CircleGeometry(0.36, 20);
  const padMat = new THREE.MeshBasicMaterial({ color: 0x030812 });
  for (const pt of [HYPERSPACE_TUNNEL.entry, HYPERSPACE_TUNNEL.exit]) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(pt.x, 0.015, pt.y);
    scene.add(pad);
  }

  const tunnelCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(HYPERSPACE_TUNNEL.entry.x, -0.34, HYPERSPACE_TUNNEL.entry.y),
    new THREE.Vector3(0.25, -0.52, -3.75),
    new THREE.Vector3(HYPERSPACE_TUNNEL.exit.x, -0.34, HYPERSPACE_TUNNEL.exit.y)
  );
  const tunnelTubeMat = new THREE.MeshStandardMaterial({
    color: 0x1e607a,
    emissive: tunColor,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.38,
    roughness: 0.2,
  });
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(tunnelCurve, 32, 0.3, 14, false), tunnelTubeMat));

  // 8. Instanced shooter tunnel hoops (1 draw call instead of 3)
  const hoopZs = [-1.2, -2.3, -3.4];
  const hoopInst = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.46, 0.04, 10, 22, Math.PI),
    new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.65,
      roughness: 0.22,
    }),
    hoopZs.length
  );
  hoopZs.forEach((z, i) => {
    scratchObj.position.set(PLUNGER_CONFIG.laneCenterX, 0.32, z);
    scratchObj.rotation.set(0, 0, 0);
    scratchObj.scale.set(1, 1, 1);
    scratchObj.updateMatrix();
    hoopInst.setMatrixAt(i, scratchObj.matrix);
  });
  hoopInst.instanceMatrix.needsUpdate = true;
  scene.add(hoopInst);

  // 9. Space crystals
  const shardGeo = new THREE.ConeGeometry(0.18, 0.72, 5);
  const clusters: { x: number; z: number; color: number }[] = [
    { x: -5.1, z: 4.9, color: 0xb45cff },
    { x: 5.15, z: 3.9, color: 0x38e8ff },
    { x: -5.05, z: -2.2, color: 0xff5e7e },
  ];
  for (const c of clusters) {
    const col = new THREE.Color(c.color);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.52,
      roughness: 0.25,
      metalness: 0.3,
      flatShading: true,
    });
    const grp = new THREE.Group();
    grp.position.set(c.x, 0.72, c.z);
    const offsets: [number, number, number, number, number][] = [
      [0, 0.35, 0, 0.1, 1.0],
      [0.16, 0.24, 0.12, -0.28, 0.72],
      [-0.14, 0.22, -0.1, 0.32, 0.68],
    ];
    for (const [ox, oy, oz, tilt, s] of offsets) {
      const m = new THREE.Mesh(shardGeo, mat);
      m.position.set(ox, oy, oz);
      m.rotation.z = tilt;
      m.scale.set(s, s, s);
      grp.add(m);
    }
    scene.add(grp);
  }

  // 10. Standing 3D Alien mascot
  const alienGroup = new THREE.Group();
  alienGroup.position.set(-5.15, 0.82, 0.45);
  alienGroup.rotation.y = Math.PI * 0.38;

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x3ed694,
    emissive: 0x1a6e4a,
    emissiveIntensity: 0.35,
    roughness: 0.38,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x262d42,
    metalness: 0.55,
    roughness: 0.35,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x05060a,
    roughness: 0.08,
    metalness: 0.5,
  });
  const alienAntennaMat = new THREE.MeshStandardMaterial({
    color: 0x4bf1ac,
    emissive: 0x4bf1ac,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  const legGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.34, 10);
  const leftLeg = new THREE.Mesh(legGeo, suitMat);
  leftLeg.position.set(-0.14, 0.17, 0);
  const rightLeg = new THREE.Mesh(legGeo, suitMat);
  rightLeg.position.set(0.14, 0.17, 0);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.28, 6, 12), suitMat);
  torso.position.y = 0.58;

  const armGeo = new THREE.CapsuleGeometry(0.065, 0.32, 4, 8);
  armGeo.translate(0, 0.16, 0);
  const alienLeftArm = new THREE.Mesh(armGeo, skinMat);
  alienLeftArm.position.set(-0.27, 0.68, 0);
  alienLeftArm.rotation.z = 0.55;
  const alienRightArm = new THREE.Mesh(armGeo, skinMat);
  alienRightArm.position.set(0.27, 0.68, 0);
  alienRightArm.rotation.z = -0.55;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), skinMat);
  head.scale.set(1.06, 0.92, 0.96);
  head.position.y = 1.15;

  const eyeGeo = new THREE.SphereGeometry(0.12, 12, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.scale.set(0.85, 1.3, 0.55);
  leftEye.position.set(-0.14, 1.17, 0.29);
  leftEye.rotation.z = 0.25;
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.scale.set(0.85, 1.3, 0.55);
  rightEye.position.set(0.14, 1.17, 0.29);
  rightEye.rotation.z = -0.25;

  alienGroup.add(leftLeg, rightLeg, torso, alienLeftArm, alienRightArm, head, leftEye, rightEye);

  const stalkGeo = new THREE.CylinderGeometry(0.02, 0.025, 0.34, 8);
  const tipGeo = new THREE.SphereGeometry(0.075, 10, 10);
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(stalkGeo, skinMat);
    stalk.position.set(side * 0.18, 1.56, 0);
    stalk.rotation.z = -side * 0.34;
    const antTip = new THREE.Mesh(tipGeo, alienAntennaMat);
    antTip.position.set(side * 0.24, 1.72, 0);
    alienGroup.add(stalk, antTip);
  }
  scene.add(alienGroup);

  // 11. Hovering UFO
  const ufoGroup = new THREE.Group();
  ufoGroup.position.set(0, 2.45, -7.85);
  ufoGroup.add(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.95, 0.22, 24),
      new THREE.MeshStandardMaterial({ color: 0x5c6882, metalness: 0.85, roughness: 0.22 })
    )
  );
  const ufoDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.75,
      roughness: 0.15,
    })
  );
  ufoDome.position.y = 0.08;
  const ufoRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.84, 0.04, 8, 28),
    new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.9,
    })
  );
  ufoRim.rotation.x = Math.PI / 2;
  const ufoBeamMat = new THREE.MeshBasicMaterial({
    color: 0x4bf1ac,
    transparent: true,
    opacity: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ufoBeam = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.5, 20, 1, true), ufoBeamMat);
  ufoBeam.position.y = -1.3;
  ufoGroup.add(ufoDome, ufoRim, ufoBeam);
  scene.add(ufoGroup);

  let radarSpinBoost = 0;
  let turbineSpin = 1.2;
  let alienExcite = 0;
  let alienSpin = 0;
  let alienTilted = false;
  let ufoExcite = 0;
  let tunnelFlash = 0;

  return {
    tunnelTubeMat,
    alienAntennaMat,
    setTilted(tilted: boolean) {
      alienTilted = tilted;
    },
    boostTurbine(delta: number) {
      turbineSpin = Math.min(14, turbineSpin + delta);
    },
    exciteAlien(amount: number, spinRad?: number) {
      alienExcite = Math.min(1.5, Math.max(alienExcite + amount * 0.5, amount));
      if (spinRad !== undefined) alienSpin = spinRad;
    },
    exciteUfo(amount: number) {
      ufoExcite = Math.min(1.5, Math.max(ufoExcite + amount * 0.5, amount));
    },
    boostRadar(amount: number) {
      radarSpinBoost = Math.max(radarSpinBoost, amount);
    },
    flashTunnel(intensity: number) {
      tunnelFlash = Math.max(tunnelFlash, intensity);
    },
    update(dt: number, elapsed: number, reducedMotion: boolean) {
      if (reducedMotion) return;

      starField.rotation.y = Math.sin(elapsed * 0.04) * 0.08;
      starField.position.z = ((elapsed * 0.3) % 6) - 3;

      for (let i = 0; i < nebulaPlanes.length; i++) {
        nebulaPlanes[i].rotation.z = elapsed * (i % 2 === 0 ? 0.035 : -0.025);
      }

      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        a.rx += a.rotSpeedX * dt;
        a.ry += a.rotSpeedY * dt;
        scratchObj.position.set(a.x, a.baseY + Math.sin(elapsed * 0.7 + a.phase) * 0.14, a.z);
        scratchObj.rotation.set(a.rx, a.ry, a.rz);
        scratchObj.scale.set(a.scaleX, a.scaleY, a.scaleZ);
        scratchObj.updateMatrix();
        asteroidInst.setMatrixAt(i, scratchObj.matrix);
      }
      asteroidInst.instanceMatrix.needsUpdate = true;

      planetGroup.rotation.y += dt * 0.22;
      moonPivot.rotation.y += dt * 0.95;

      radarSpinBoost = Math.max(0, radarSpinBoost - dt * 1.8);
      radarDish.rotation.y = Math.sin(elapsed * 0.9) * 0.85 + radarSpinBoost * elapsed * 0.15;

      turbineSpin = Math.max(1.2, turbineSpin - dt * 1.6);
      turbineMesh.rotation.y += dt * turbineSpin;

      alienExcite = Math.max(0, alienExcite - dt * 1.5);
      const jumpY = alienExcite > 0.05 ? Math.abs(Math.sin(elapsed * 14)) * 0.42 * alienExcite : 0;
      const idleBob = Math.sin(elapsed * 2.6) * 0.05;
      alienGroup.position.y = 0.82 + idleBob + jumpY;

      if (alienSpin > 0.01) {
        const spinStep = Math.min(alienSpin, dt * 11);
        alienGroup.rotation.y += spinStep;
        alienSpin -= spinStep;
      } else {
        const targetRotY = alienTilted
          ? Math.PI * 0.38 + Math.sin(elapsed * 22) * 0.35
          : Math.PI * 0.38 + Math.sin(elapsed * 1.4) * 0.14;
        alienGroup.rotation.y += (targetRotY - alienGroup.rotation.y) * Math.min(1, dt * 8);
      }

      const waveSpeed = 3.2 + alienExcite * 14;
      const waveAmp = 0.25 + alienExcite * 0.95;
      alienLeftArm.rotation.z = 0.55 + Math.sin(elapsed * waveSpeed) * waveAmp;
      alienRightArm.rotation.z = -0.55 - Math.sin(elapsed * waveSpeed + 0.8) * waveAmp;
      alienAntennaMat.color.setHex(alienTilted ? 0xff5e7e : 0x4bf1ac);
      alienAntennaMat.emissive.setHex(alienTilted ? 0xff5e7e : 0x4bf1ac);
      alienAntennaMat.emissiveIntensity = 0.7 + alienExcite * 1.3;

      ufoExcite = Math.max(0, ufoExcite - dt * 1.2);
      ufoGroup.position.x = Math.sin(elapsed * (0.55 + ufoExcite * 1.2)) * 3.1;
      ufoGroup.position.y = 2.45 + Math.sin(elapsed * 2.4) * 0.16;
      ufoGroup.rotation.y += dt * (1.4 + ufoExcite * 5);
      ufoGroup.rotation.z = Math.cos(elapsed * 0.55) * 0.14;
      ufoBeamMat.opacity =
        0.08 + ufoExcite * 0.22 + (0.5 + 0.5 * Math.sin(elapsed * 4)) * 0.04;

      if (tunnelFlash > 0) tunnelFlash = Math.max(0, tunnelFlash - dt * 2.2);
      tunnelTubeMat.emissiveIntensity = 0.45 + tunnelFlash * 1.5;
    },
  };
}
