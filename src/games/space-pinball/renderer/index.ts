import * as THREE from 'three';
import { CameraRig } from '../../../game-engine/render3d/cameraRig';
import { Stage3D } from '../../../game-engine/render3d/stage3d';
import { VfxPool } from '../../../game-engine/render3d/vfxPool';
import type { PinballPhysics } from '../physics';
import { BALL_RADIUS, PLUNGER_CONFIG, TABLE_BOUNDS } from '../tableLayout';
import type { PhysicsEvent } from '../types';
import { createPlayfieldArtTexture } from './playfieldArt';
import { buildSpaceProps, type SpacePropsController } from './spaceProps';
import { buildTableMeshes, type TableMeshRefs } from './tableMesh';

export type CameraMode = 'angled' | 'follow' | 'top';

interface BallTrail {
  points: THREE.Vector3[];
  meshes: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
}

const TRAIL_LENGTH = 10;

export class PinballRenderer3D {
  readonly stage: Stage3D;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private cameraRig: CameraRig;
  private vfx: VfxPool;
  private table: TableMeshRefs;
  private props: SpacePropsController;
  private playfieldTex: THREE.CanvasTexture;

  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballTrails = new Map<number, BallTrail>();
  private ballGeo: THREE.SphereGeometry;
  private ballMat: THREE.MeshStandardMaterial;
  private trailGeo: THREE.SphereGeometry;

  private warpShieldTimer = 0;
  private wormholeFlash = 0;
  private cabinetPulse = 0;
  private cameraMode: CameraMode = 'angled';
  private isFullscreen = false;
  private elapsed = 0;

  constructor(container: HTMLElement) {
    this.stage = new Stage3D(container, {
      clearColor: 0x06070b,
      fogDensity: 0.017,
      exposure: 0.86,
      fov: 42,
      maxDpr: 1.75,
      proceduralEnvMap: true,
      bloom: {
        strength: 0.3,
        radius: 0.32,
        threshold: 0.86,
        halfResOnMobile: true,
      },
    });

    this.renderer = this.stage.renderer;
    this.scene = this.stage.scene;
    this.camera = this.stage.camera;

    this.cameraRig = new CameraRig(this.camera, {
      baseFov: 42,
      portraitAspectThreshold: 0.62,
      maxPortraitFov: 58,
      reducedMotion: this.stage.reducedMotion,
    });
    this.cameraRig.snapTo([0, 18.4, 12.2], [0, -0.4, 0.7]);

    // Nocturnal studio lighting
    this.scene.add(new THREE.AmbientLight(0x526385, 0.24));
    const keyLight = new THREE.DirectionalLight(0xd2e0f7, 0.56);
    keyLight.position.set(4, 22, 9);
    const cyanRim = new THREE.DirectionalLight(0x38e8ff, 0.26);
    cyanRim.position.set(-10, 9, -8);
    const violetRim = new THREE.DirectionalLight(0xb45cff, 0.24);
    violetRim.position.set(10, 8, -10);
    this.scene.add(keyLight, cyanRim, violetRim);

    this.vfx = new VfxPool(this.scene, {
      maxShockwaves: 14,
      maxSparks: 48,
      sparkRadius: 0.055,
      reducedMotion: this.stage.reducedMotion,
    });

    this.playfieldTex = createPlayfieldArtTexture();
    this.table = buildTableMeshes(this.scene, this.playfieldTex);
    this.props = buildSpaceProps(this.scene);

    // Satin-polished steel ball
    this.ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 28, 28);
    this.ballMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0ec,
      metalness: 0.86,
      roughness: 0.2,
      envMapIntensity: 0.82,
    });
    this.trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.52, 10, 10);

    this.resize(container.clientWidth || 480, container.clientHeight || 740);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  setMultiplierDisplay(multiplier: number): void {
    const thresholds = [2, 3, 4, 5];
    for (let i = 0; i < this.table.multiplierPips.length; i++) {
      this.table.multiplierPips[i].emissiveIntensity = multiplier >= thresholds[i] ? 1.35 : 0.1;
    }
  }

  setWarpShieldTimer(seconds: number): void {
    this.warpShieldTimer = seconds;
  }

  setTilted(tilted: boolean): void {
    this.props.setTilted(tilted);
  }

  setFullscreen(active: boolean): void {
    this.isFullscreen = active;
    if (this.stage.width > 0 && this.stage.height > 0) {
      this.resize(this.stage.width, this.stage.height);
    }
  }

  projectToScreen(x: number, y: number): { px: number; py: number } {
    return this.stage.projectToScreen(x, 0.55, y);
  }

  private createBallTrail(colorHex: number): BallTrail {
    const points: THREE.Vector3[] = [];
    const meshes: THREE.Mesh[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];

    for (let i = 0; i < TRAIL_LENGTH; i++) {
      const t = 1 - i / TRAIL_LENGTH;
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.trailGeo, mat);
      const s = 0.28 + t * 0.52;
      mesh.scale.set(s, s, s);
      mesh.visible = false;
      this.scene.add(mesh);
      points.push(new THREE.Vector3(0, BALL_RADIUS, 0));
      meshes.push(mesh);
      mats.push(mat);
    }

    return { points, meshes, mats };
  }

  private disposeBallTrail(trail: BallTrail): void {
    for (let i = 0; i < trail.meshes.length; i++) {
      this.scene.remove(trail.meshes[i]);
      trail.mats[i].dispose();
    }
  }

  handleEvents(events: PhysicsEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'bumperHit') {
        const b = this.table.bumperVisuals.find((item) => item.id === ev.id);
        if (b) b.flash = 1;
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, ev.color, 3.0);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 0.55, 2.0, 0.34);
        this.vfx.spawnSparks(ev.x, 0.35, ev.y, ev.color, 9);
        this.props.boostTurbine(3.5);
        this.props.exciteAlien(0.55);
        this.cameraRig.addShake(0.11 * ev.intensity);
      } else if (ev.type === 'slingshotHit') {
        const s = this.table.slingshotVisuals.find((item) => item.id === ev.id);
        if (s) s.flash = 1;
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, ev.color, 2.4);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 0.3, 1.35, 0.28);
        this.vfx.spawnSparks(ev.x, 0.35, ev.y, ev.color, 6);
        this.props.exciteAlien(0.35);
        this.cameraRig.addShake(0.07);
      } else if (ev.type === 'targetHit') {
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, ev.color, 2.8);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 0.35, 1.7, 0.34);
        this.vfx.spawnSparks(ev.x, 0.35, ev.y, ev.color, ev.allDown ? 16 : 7);
        this.props.exciteAlien(1.4, ev.allDown ? Math.PI * 4 : undefined);
        this.cameraRig.addShake(ev.allDown ? 0.2 : 0.06);
        if (ev.allDown) {
          this.cabinetPulse = 1.0;
          this.props.boostRadar(5.0);
          this.props.exciteUfo(1.5);
        }
      } else if (ev.type === 'rollover') {
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 0.3, 1.15, 0.26);
        this.vfx.spawnSparks(ev.x, 0.35, ev.y, ev.color, 5);
        this.props.exciteUfo(0.6);
      } else if (ev.type === 'wormholeCapture') {
        this.wormholeFlash = 1.0;
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, ev.color, 3.2);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 1.5, 0.25, 0.38);
      } else if (ev.type === 'wormholeEject') {
        this.wormholeFlash = 1.2;
        this.cabinetPulse = 0.8;
        this.props.boostRadar(6.0);
        this.props.exciteAlien(1.5, Math.PI * 2);
        this.props.exciteUfo(1.2);
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, '#38e8ff', 3.6);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, '#38e8ff', 0.4, 2.5, 0.42);
        this.vfx.spawnSparks(ev.x, 0.35, ev.y, '#38e8ff', 14);
        this.cameraRig.addShake(0.16);
      } else if (ev.type === 'tunnelEnter') {
        this.props.flashTunnel(1.2);
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, ev.color, 3.2);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 1.2, 0.25, 0.32);
      } else if (ev.type === 'tunnelExit') {
        this.props.flashTunnel(1.4);
        this.cabinetPulse = 0.75;
        this.props.exciteAlien(1.5, Math.PI * 2);
        this.vfx.triggerFlash(ev.x, 1.1, ev.y, ev.color, 3.8);
        this.vfx.spawnShockwave(ev.x, 0.08, ev.y, ev.color, 0.35, 2.3, 0.4);
        this.vfx.spawnSparks(ev.x, 0.35, ev.y, ev.color, 14);
        this.cameraRig.addShake(0.15);
      } else if (ev.type === 'nudge') {
        this.cameraRig.addShake(0.18);
      }
    }
  }

  syncAndRender(physics: PinballPhysics, dt: number): void {
    this.elapsed += dt;
    this.props.update(dt, this.elapsed, this.stage.reducedMotion);

    // Pulse playfield guide chevrons
    for (let i = 0; i < this.table.chevronMats.length; i++) {
      this.table.chevronMats[i].opacity =
        0.2 + 0.32 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.5 - i * 0.9));
    }

    // Chasing shooter-lane runway LEDs
    const chaseSpeed = 4.5 + physics.plungerCompression * 14;
    const runwayLen = this.table.runwayLeds.length;
    for (let i = 0; i < runwayLen; i++) {
      const phase = (((this.elapsed * chaseSpeed - i * 0.55) % runwayLen) + runwayLen) % runwayLen;
      const lit = phase < 1.6 ? 1 - phase / 1.6 : 0;
      this.table.runwayLeds[i].emissiveIntensity =
        0.1 + lit * (0.65 + physics.plungerCompression * 0.65);
    }

    // Backbox equalizer LEDs
    for (let i = 0; i < this.table.backboxLeds.length; i++) {
      const wave =
        0.5 +
        0.5 * Math.sin(this.elapsed * (2.6 + this.cabinetPulse * 8) - Math.abs(i - 4) * 0.75);
      this.table.backboxLeds[i].emissiveIntensity = 0.22 + wave * (0.55 + this.cabinetPulse * 0.9);
    }

    // Sync balls & comet trails
    const activeIds = new Set<number>();
    let leadBall = physics.balls[0] ?? null;

    for (let idx = 0; idx < physics.balls.length; idx++) {
      const ball = physics.balls[idx];
      activeIds.add(ball.id);

      let mesh = this.ballMeshes.get(ball.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.ballGeo, this.ballMat);
        this.scene.add(mesh);
        this.ballMeshes.set(ball.id, mesh);
      }
      const ballY = ball.tunnelTimer > 0 ? -0.34 : ball.radius;
      mesh.position.set(ball.x, ballY, ball.y);

      const speed = Math.hypot(ball.vx, ball.vy);
      let trail = this.ballTrails.get(ball.id);
      if (!trail) {
        trail = this.createBallTrail(idx === 0 ? 0x38e8ff : 0xff5e7e);
        for (const p of trail.points) p.set(ball.x, ball.radius, ball.y);
        this.ballTrails.set(ball.id, trail);
      }

      for (let i = TRAIL_LENGTH - 1; i > 0; i--) {
        trail.points[i].copy(trail.points[i - 1]);
      }
      trail.points[0].set(ball.x, ballY, ball.y);

      const speedFactor = Math.min(1, Math.max(0, (speed - 3.5) / 14));
      for (let i = 0; i < TRAIL_LENGTH; i++) {
        const m = trail.meshes[i];
        if (i === 0) {
          m.visible = false;
          continue;
        }
        const t = 1 - i / TRAIL_LENGTH;
        m.position.copy(trail.points[i]);
        const alpha = speedFactor * t * t * 0.34;
        m.visible = alpha > 0.015;
        trail.mats[i].opacity = alpha;
      }

      if (leadBall && ball.y > leadBall.y) leadBall = ball;
    }

    for (const [id, mesh] of this.ballMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.ballMeshes.delete(id);
        const trail = this.ballTrails.get(id);
        if (trail) {
          this.disposeBallTrail(trail);
          this.ballTrails.delete(id);
        }
      }
    }

    // Sync flippers & plunger
    for (let i = 0; i < physics.flippers.length; i++) {
      const group = this.table.flipperGroups[i];
      if (group) group.rotation.y = -physics.flippers[i].angle;
    }

    const plungerY =
      PLUNGER_CONFIG.restY +
      physics.plungerCompression * (PLUNGER_CONFIG.maxPullY - PLUNGER_CONFIG.restY);
    this.table.plungerHead.position.z = plungerY + 0.12;
    const springLen = Math.max(0.18, TABLE_BOUNDS.bottom - plungerY);
    this.table.plungerSpring.scale.set(1, 1, springLen);
    this.table.plungerSpring.position.z = plungerY + 0.12 + springLen / 2;

    // Sync bumpers, slingshots, drop targets, rollovers
    for (const b of this.table.bumperVisuals) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 5.5);
      const scale = 1 + b.flash * 0.14;
      b.group.scale.set(scale, 1 + b.flash * 0.16, scale);
      b.ringMat.emissiveIntensity = 0.78 + b.flash * 1.45;
      b.coreMat.emissiveIntensity = 0.55 + b.flash * 1.2;
    }

    for (const s of this.table.slingshotVisuals) {
      if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 6.5);
      s.stripMat.emissiveIntensity = 0.68 + s.flash * 1.4;
    }

    for (let i = 0; i < physics.dropTargets.length; i++) {
      const state = physics.dropTargets[i];
      const vis = this.table.targetVisuals[i];
      if (!vis) continue;
      const targetY = state.down ? -0.15 : 0.22;
      vis.mesh.position.y += (targetY - vis.mesh.position.y) * Math.min(1, dt * 16);
      vis.mat.emissiveIntensity = state.down ? 0.06 : 0.78;
    }

    for (let i = 0; i < physics.rollovers.length; i++) {
      const vis = this.table.rolloverVisuals[i];
      if (vis) vis.mat.emissiveIntensity = physics.rollovers[i].lit ? 1.45 : 0.15;
    }

    // Wormhole, warp shield, cabinet trim
    this.table.wormholeOuterRing.rotation.z += dt * (2.0 + this.wormholeFlash * 6);
    this.table.wormholeInnerRing.rotation.z -= dt * (3.2 + this.wormholeFlash * 8);
    if (this.wormholeFlash > 0) {
      this.wormholeFlash = Math.max(0, this.wormholeFlash - dt * 2.4);
      const s = 1 + this.wormholeFlash * 0.2;
      this.table.wormholeOuterRing.scale.set(s, s, 1);
    }

    if (this.warpShieldTimer > 0) {
      const freq = this.warpShieldTimer < 2.5 ? 18 : 6;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * freq);
      this.table.warpShieldMat.emissiveIntensity = 0.55 + pulse * 1.1;
    } else {
      this.table.warpShieldMat.emissiveIntensity = 0.06;
    }

    if (this.cabinetPulse > 0) this.cabinetPulse = Math.max(0, this.cabinetPulse - dt * 2.2);
    this.table.cabinetTrimMat.emissiveIntensity = 0.42 + this.cabinetPulse * 1.15;

    this.vfx.update(dt);
    this.stage.syncSizeIfNeeded((w, h) => this.cameraRig.applyResponsiveFov(w / h));

    // Update camera preset target & render
    if (this.cameraMode === 'top') {
      this.cameraRig.setTarget(0, 23.2, 0.55, 0, 0, 0.15);
    } else if (this.cameraMode === 'follow' && leadBall) {
      const clampedX = Math.max(-1.6, Math.min(1.6, leadBall.x * 0.35));
      const clampedZ = Math.max(-2.5, Math.min(4.0, leadBall.y * 0.38));
      this.cameraRig.setTarget(
        clampedX,
        15.6,
        10.6 + clampedZ * 0.65,
        clampedX * 0.5,
        -0.3,
        clampedZ * 0.55 + 0.5
      );
    } else {
      const isWideFs = this.isFullscreen && this.camera.aspect > 1.15;
      this.cameraRig.setTarget(0, isWideFs ? 17.4 : 18.4, isWideFs ? 11.4 : 12.2, 0, -0.4, 0.65);
    }
    this.cameraRig.update(dt);
    this.stage.render();
  }

  resize(width: number, height: number): void {
    this.stage.resize(width, height);
    this.cameraRig.applyResponsiveFov(this.stage.width / Math.max(1, this.stage.height));
  }

  dispose(): void {
    for (const trail of this.ballTrails.values()) {
      this.disposeBallTrail(trail);
    }
    this.ballGeo.dispose();
    this.ballMat.dispose();
    this.trailGeo.dispose();
    this.playfieldTex.dispose();
    this.vfx.dispose();
    this.stage.dispose();
  }
}
