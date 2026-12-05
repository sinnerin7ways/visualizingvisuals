import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  BALL_RADIUS,
  BUMPERS,
  DROP_TARGETS,
  FLIPPERS,
  HYPERSPACE_TUNNEL,
  PLUNGER_CONFIG,
  ROLLOVERS,
  SLINGSHOTS,
  TABLE_BOUNDS,
  TABLE_WALLS,
  WORMHOLE,
} from './tableLayout';
import type { PinballPhysics } from './physics';
import type { PhysicsEvent } from './types';

export type CameraMode = 'angled' | 'follow' | 'top';

interface BumperVisual {
  id: string;
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  flash: number;
}

interface SlingshotVisual {
  id: string;
  stripMat: THREE.MeshStandardMaterial;
  flash: number;
}

interface TargetVisual {
  id: string;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
}

interface RolloverVisual {
  id: string;
  mat: THREE.MeshStandardMaterial;
}

interface Shockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

interface Spark {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  active: boolean;
}

interface BallTrail {
  points: THREE.Vector3[];
  meshes: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
}

interface AsteroidItem {
  mesh: THREE.Mesh;
  rotSpeed: THREE.Vector3;
  baseY: number;
  phase: number;
}

const TRAIL_LENGTH = 10;
const MAX_SHOCKWAVES = 14;
const MAX_SPARKS = 48;

/**
 * Soft, diffused procedural studio reflection map.
 * Broad low-contrast panels give the steel ball realistic metallic sheen without strobing.
 */
function createProceduralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e16);

  const panels: { pos: [number, number, number]; scale: [number, number, number]; color: number }[] = [
    { pos: [0, 14, 0], scale: [20, 0.5, 20], color: 0x3b4863 },
    { pos: [-12, 8, -4], scale: [4, 6, 18], color: 0x245e55 },
    { pos: [12, 8, -4], scale: [4, 6, 18], color: 0x3f2966 },
    { pos: [0, 10, 12], scale: [18, 4, 4], color: 0x45354f },
  ];

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({ color: p.color });
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.set(...p.pos);
    mesh.scale.set(...p.scale);
    envScene.add(mesh);
  }

  const renderTarget = pmrem.fromScene(envScene, 0.14);
  boxGeo.dispose();
  pmrem.dispose();
  return renderTarget.texture;
}

/** Paints a crisp high-res sci-fi star-chart & circuit playfield texture. */
function createPlayfieldArtTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 1800;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const deckW = TABLE_BOUNDS.right - TABLE_BOUNDS.left + 0.72;
  const deckH = TABLE_BOUNDS.bottom - TABLE_BOUNDS.top + 0.72;
  const toU = (tx: number): number => ((tx + deckW / 2) / deckW) * W;
  const toV = (ty: number): number => ((ty + deckH / 2) / deckH) * H;
  const scaleX = W / deckW;

  // Base dark obsidian gradient
  const bg = ctx.createRadialGradient(toU(-0.44), toV(-1.5), 40, toU(-0.44), toV(0), H * 0.65);
  bg.addColorStop(0, '#141824');
  bg.addColorStop(0.55, '#0e1018');
  bg.addColorStop(1, '#090b10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle coordinate grid lines
  ctx.strokeStyle = 'rgba(130, 155, 195, 0.045)';
  ctx.lineWidth = 1.5;
  for (let gx = -4; gx <= 4; gx += 1) {
    const u = toU(gx);
    ctx.beginPath();
    ctx.moveTo(u, 0);
    ctx.lineTo(u, H);
    ctx.stroke();
  }
  for (let gy = -8; gy <= 8; gy += 1) {
    const v = toV(gy);
    ctx.beginPath();
    ctx.moveTo(0, v);
    ctx.lineTo(W, v);
    ctx.stroke();
  }

  // Deep-space radial star-chart arcs centered around bumper cluster
  const cx = toU(TABLE_BOUNDS.playfieldCenterX);
  const cy = toV(-1.85);
  const radii = [1.45, 2.55, 3.65, 4.75];
  radii.forEach((r, idx) => {
    ctx.save();
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(75, 241, 172, 0.11)' : 'rgba(56, 232, 255, 0.08)';
    ctx.lineWidth = idx === 1 ? 2.5 : 1.5;
    if (idx === 2) ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * scaleX, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  // Diagonal constellation/circuit traces linking Wormhole -> Bumpers -> Flippers
  const traces: [number, number][][] = [
    [[-3.35, -3.45], [-1.72, -2.75], [-0.42, -0.95], [0.8, -2.65]],
    [[-3.8, 0.7], [-2.5, 0.7], [-1.8, 1.8], [-0.44, 1.8]],
    [[2.5, -1.2], [1.6, 0.6], [1.6, 2.3], [0.8, 3.1]],
  ];
  ctx.strokeStyle = 'rgba(180, 92, 255, 0.14)';
  ctx.lineWidth = 2;
  for (const path of traces) {
    ctx.beginPath();
    path.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(toU(px), toV(py));
      else ctx.lineTo(toU(px), toV(py));
    });
    ctx.stroke();
    for (const [px, py] of path) {
      ctx.fillStyle = 'rgba(56, 232, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(toU(px), toV(py), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Center table emblem ("EVENT HORIZON") between bumpers and multiplier arc
  ctx.save();
  ctx.translate(cx, toV(1.9));
  ctx.strokeStyle = 'rgba(75, 241, 172, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(180, 92, 255, 0.15)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 155, 42, -0.22, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(207, 211, 220, 0.22)';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EVENT', 0, -14);
  ctx.fillStyle = 'rgba(75, 241, 172, 0.28)';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('HORIZON', 0, 15);
  ctx.restore();

  // Multiplier pip labels (2X, 3X, 4X, 5X)
  ctx.font = '700 17px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(207, 211, 220, 0.34)';
  const labels = ['2×', '3×', '4×', '5×'];
  for (let i = 0; i < 4; i++) {
    const ox = TABLE_BOUNDS.playfieldCenterX + (i - 1.5) * 0.56;
    const oz = 3.55 + Math.abs(i - 1.5) * 0.16 + 0.42;
    ctx.fillText(labels[i], toU(ox), toV(oz));
  }

  // Subtle zone decals
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(180, 92, 255, 0.32)';
  ctx.fillText('WORMHOLE', toU(WORMHOLE.x + 0.15), toV(WORMHOLE.y + 0.88));

  ctx.fillStyle = 'rgba(75, 241, 172, 0.28)';
  ctx.fillText('WARP SHIELD', cx, toV(7.72));

  // Shooter lane calibration ticks
  ctx.strokeStyle = 'rgba(75, 241, 172, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 5.2; y <= 8.2; y += 0.35) {
    const v = toV(y);
    ctx.beginPath();
    ctx.moveTo(toU(3.85), v);
    ctx.lineTo(toU(4.02), v);
    ctx.moveTo(toU(4.3), v);
    ctx.lineTo(toU(4.47), v);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function createHelixGeometry(turns: number, radius: number, length: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const segments = turns * 16;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, (t - 0.5) * length));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segments, 0.032, 8, false);
}

export class PinballRenderer3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private envTexture: THREE.Texture;
  private playfieldTex: THREE.CanvasTexture;

  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballTrails = new Map<number, BallTrail>();
  private ballGeo: THREE.SphereGeometry;
  private ballMat: THREE.MeshStandardMaterial;
  private trailGeo: THREE.SphereGeometry;

  private flipperGroups: THREE.Group[] = [];
  private bumperVisuals: BumperVisual[] = [];
  private slingshotVisuals: SlingshotVisual[] = [];
  private targetVisuals: TargetVisual[] = [];
  private rolloverVisuals: RolloverVisual[] = [];
  private multiplierPips: THREE.MeshStandardMaterial[] = [];
  private chevronMats: THREE.MeshBasicMaterial[] = [];
  private runwayLeds: THREE.MeshStandardMaterial[] = [];
  private backboxLeds: THREE.MeshStandardMaterial[] = [];
  private warpShieldMat: THREE.MeshStandardMaterial | null = null;
  private warpShieldTimer = 0;

  private wormholeOuterRing: THREE.Mesh;
  private wormholeInnerRing: THREE.Mesh;
  private wormholeFlash = 0;
  private plungerHead: THREE.Mesh;
  private plungerSpring: THREE.Mesh;
  private cabinetTrimMat: THREE.MeshStandardMaterial;
  private cabinetPulse = 0;

  // Kinetic space decor
  private starField: THREE.Points;
  private nebulaPlanes: THREE.Mesh[] = [];
  private asteroids: AsteroidItem[] = [];
  private planetGroup: THREE.Group;
  private moonPivot: THREE.Group;
  private radarDish: THREE.Group;
  private radarSpinBoost = 0;
  private turbineMesh: THREE.Mesh;
  private turbineSpin = 1.2;

  // Wacky space mascot, UFO, and Hyperspace Tunnel
  private alienGroup: THREE.Group;
  private alienLeftArm: THREE.Mesh;
  private alienRightArm: THREE.Mesh;
  private alienAntennaMat: THREE.MeshStandardMaterial;
  private alienExcite = 0;
  private alienSpin = 0;
  private alienTilted = false;
  private ufoGroup: THREE.Group;
  private ufoBeamMat: THREE.MeshBasicMaterial;
  private ufoExcite = 0;
  private tunnelTubeMat: THREE.MeshStandardMaterial;
  private tunnelFlash = 0;

  private shockwaves: Shockwave[] = [];
  private shockwaveGeo: THREE.RingGeometry;
  private sparks: Spark[] = [];
  private sparkGeo: THREE.SphereGeometry;

  private hitLight: THREE.PointLight;
  private hitLightIntensity = 0;

  private cameraMode: CameraMode = 'angled';
  private cameraTargetPos = new THREE.Vector3(0, 18.4, 12.2);
  private cameraLookTarget = new THREE.Vector3(0, -0.4, 0.7);
  private shakeStrength = 0;
  private elapsed = 0;
  private reducedMotion = false;
  private lastWidth = 0;
  private lastHeight = 0;
  private isFullscreen = false;
  private projVec = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x06070b, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x06070b, 0.017);
    this.envTexture = createProceduralEnvMap(this.renderer);
    this.scene.environment = this.envTexture;
    this.playfieldTex = createPlayfieldArtTexture();

    this.camera = new THREE.PerspectiveCamera(42, 9 / 14, 0.1, 140);
    this.camera.position.copy(this.cameraTargetPos);
    this.camera.lookAt(this.cameraLookTarget);

    // Restrained moody neon bloom (tight glow only on bright emissive accents)
    const initW = container.clientWidth || 480;
    const initH = container.clientHeight || 740;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW, initH),
      0.3,  // subtle strength
      0.32, // tight radius
      0.86  // high threshold so the steel ball & deck never strobe or wash out
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Dimmed nocturnal studio lighting
    const ambient = new THREE.AmbientLight(0x526385, 0.24);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xd2e0f7, 0.56);
    keyLight.position.set(4, 22, 9);
    this.scene.add(keyLight);

    const cyanRim = new THREE.DirectionalLight(0x38e8ff, 0.26);
    cyanRim.position.set(-10, 9, -8);
    this.scene.add(cyanRim);

    const violetRim = new THREE.DirectionalLight(0xb45cff, 0.24);
    violetRim.position.set(10, 8, -10);
    this.scene.add(violetRim);

    this.hitLight = new THREE.PointLight(0x4bf1ac, 0, 7.5, 2.0);
    this.hitLight.position.set(0, 1.1, 0);
    this.scene.add(this.hitLight);

    // Satin-polished steel ball (zero specular strobing while rolling)
    this.ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 28, 28);
    this.ballMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0ec,
      metalness: 0.86,
      roughness: 0.2,
      envMapIntensity: 0.82,
    });
    this.trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.52, 10, 10);

    this.cabinetTrimMat = new THREE.MeshStandardMaterial({
      color: 0x35b884,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.42,
      roughness: 0.3,
    });

    this.starField = this.buildStarfield();
    this.buildNebulaBackdrop();
    this.buildUnderGlassAsteroids();
    this.buildPlayfieldAndCabinet();
    this.buildPlayfieldGraphics();
    this.buildWalls();
    this.buildCornerPosts();
    this.buildOverheadWireform();
    this.buildBumpers();
    this.buildSlingshots();
    this.buildDropTargets();
    this.buildRollovers();
    const wormholeRings = this.buildWormhole();
    this.wormholeOuterRing = wormholeRings.outer;
    this.wormholeInnerRing = wormholeRings.inner;
    this.buildFlippers();
    const { head, spring } = this.buildPlunger();
    this.plungerHead = head;
    this.plungerSpring = spring;

    const planet = this.buildOrbitingPlanet();
    this.planetGroup = planet.planetGroup;
    this.moonPivot = planet.moonPivot;
    this.radarDish = this.buildRadarDish();
    this.turbineMesh = this.buildSpaceTurbine();
    this.tunnelTubeMat = this.buildHyperspaceTunnel();
    this.buildShooterTunnelHoops();
    this.buildSpaceCrystals();
    const alien = this.buildStandingAlien();
    this.alienGroup = alien.group;
    this.alienLeftArm = alien.leftArm;
    this.alienRightArm = alien.rightArm;
    this.alienAntennaMat = alien.antennaMat;
    const ufo = this.buildHoveringUfo();
    this.ufoGroup = ufo.group;
    this.ufoBeamMat = ufo.beamMat;

    this.shockwaveGeo = new THREE.RingGeometry(0.84, 1.0, 36);
    this.initShockwavePool();
    this.sparkGeo = new THREE.SphereGeometry(0.055, 6, 6);
    this.initSparkPool();

    this.resize(initW, initH);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  setMultiplierDisplay(multiplier: number): void {
    const thresholds = [2, 3, 4, 5];
    for (let i = 0; i < this.multiplierPips.length; i++) {
      const lit = multiplier >= thresholds[i];
      this.multiplierPips[i].emissiveIntensity = lit ? 1.35 : 0.1;
    }
  }

  setWarpShieldTimer(seconds: number): void {
    this.warpShieldTimer = seconds;
  }

  setTilted(tilted: boolean): void {
    this.alienTilted = tilted;
  }

  setFullscreen(active: boolean): void {
    this.isFullscreen = active;
    if (this.lastWidth > 0 && this.lastHeight > 0) {
      this.resize(this.lastWidth, this.lastHeight);
    }
  }

  private isLandscapeFullscreen(): boolean {
    return this.isFullscreen && this.camera.aspect > 1.15;
  }

  /** Projects a 2D table coordinate (x, y) into pixel coordinates inside the canvas. */
  projectToScreen(x: number, y: number): { px: number; py: number } {
    this.projVec.set(x, 0.55, y);
    this.projVec.project(this.camera);
    const w = this.renderer.domElement.clientWidth || 1;
    const h = this.renderer.domElement.clientHeight || 1;
    return {
      px: (this.projVec.x * 0.5 + 0.5) * w,
      py: (-this.projVec.y * 0.5 + 0.5) * h,
    };
  }

  private buildStarfield(): THREE.Points {
    const count = 460;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0x9fb2d8),
      new THREE.Color(0x4bf1ac),
      new THREE.Color(0x38e8ff),
      new THREE.Color(0xb45cff),
      new THREE.Color(0xdce6f5),
    ];

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 36;
      positions[i * 3 + 1] = -1.4 - Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 44;

      const c = palette[Math.floor(Math.random() * palette.length)];
      const brightness = 0.3 + Math.random() * 0.45;
      colors[i * 3] = c.r * brightness;
      colors[i * 3 + 1] = c.g * brightness;
      colors[i * 3 + 2] = c.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return points;
  }

  private buildNebulaBackdrop(): void {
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

    const configs = [
      { x: -3.2, y: -3.6, z: -2.8, size: 11, inner: 'rgba(180, 92, 255, 0.20)', mid: 'rgba(180, 92, 255, 0.06)' },
      { x: 2.6, y: -4.4, z: 2.2, size: 12, inner: 'rgba(56, 232, 255, 0.18)', mid: 'rgba(56, 232, 255, 0.05)' },
      { x: -0.5, y: -5.2, z: -5.5, size: 13, inner: 'rgba(75, 241, 172, 0.16)', mid: 'rgba(75, 241, 172, 0.05)' },
    ];

    const planeGeo = new THREE.PlaneGeometry(1, 1);
    for (const cfg of configs) {
      const mat = new THREE.MeshBasicMaterial({
        map: makeGlowTexture(cfg.inner, cfg.mid),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cfg.x, cfg.y, cfg.z);
      mesh.scale.set(cfg.size, cfg.size, 1);
      this.scene.add(mesh);
      this.nebulaPlanes.push(mesh);
    }
  }

  /** Slowly tumbling low-poly dark asteroids drifting beneath the smoked-glass playfield. */
  private buildUnderGlassAsteroids(): void {
    const geo = new THREE.IcosahedronGeometry(0.32, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x202636,
      metalness: 0.45,
      roughness: 0.72,
      flatShading: true,
    });

    const coords: [number, number, number, number][] = [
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

    for (let i = 0; i < coords.length; i++) {
      const [x, y, z, s] = coords[i];
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(s * 1.15, s * 0.8, s);
      mesh.rotation.set(i * 0.7, i * 1.1, i * 0.5);
      this.scene.add(mesh);
      this.asteroids.push({
        mesh,
        rotSpeed: new THREE.Vector3(0.2 + (i % 3) * 0.1, 0.18 + (i % 4) * 0.08, 0.15),
        baseY: y,
        phase: i * 1.3,
      });
    }
  }

  private buildPlayfieldAndCabinet(): void {
    const width = TABLE_BOUNDS.right - TABLE_BOUNDS.left + 0.72;
    const length = TABLE_BOUNDS.bottom - TABLE_BOUNDS.top + 0.72;

    // Translucent smoked-glass playfield with painted sci-fi star-chart art
    const deckGeo = new THREE.BoxGeometry(width, 0.14, length);
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.playfieldTex,
      roughness: 0.36,
      metalness: 0.25,
      transparent: true,
      opacity: 0.84,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, -0.07, 0);
    this.scene.add(deck);

    // Outer dark gunmetal cabinet frame walls (framing the playfield)
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x151822,
      metalness: 0.7,
      roughness: 0.38,
    });
    const sideWallGeo = new THREE.BoxGeometry(0.42, 1.05, length + 0.65);
    const leftCabinet = new THREE.Mesh(sideWallGeo, frameMat);
    leftCabinet.position.set(TABLE_BOUNDS.left - 0.38, 0.24, 0);
    this.scene.add(leftCabinet);

    const rightCabinet = new THREE.Mesh(sideWallGeo, frameMat);
    rightCabinet.position.set(TABLE_BOUNDS.right + 0.38, 0.24, 0);
    this.scene.add(rightCabinet);

    // Top headboard / backbox lightbar
    const topBarGeo = new THREE.BoxGeometry(width + 0.7, 1.25, 0.45);
    const topBar = new THREE.Mesh(topBarGeo, frameMat);
    topBar.position.set(0, 0.34, TABLE_BOUNDS.top - 0.36);
    this.scene.add(topBar);

    // Row of 9 rhythmic backbox equalizer LEDs along the top headboard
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
      this.scene.add(led);
      this.backboxLeds.push(mat);
    }

    // Bottom metallic apron covering the lower drain corners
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

    const cx = TABLE_BOUNDS.playfieldCenterX;
    this.scene.add(
      makeApronWing([
        [-4.6, 6.2],
        [cx - 0.75, 8.6],
        [-4.6, 8.6],
      ])
    );
    this.scene.add(
      makeApronWing([
        [3.72, 6.2],
        [3.72, 8.6],
        [cx + 0.75, 8.6],
      ])
    );

    // Subtle neon side trim strips along cabinet top edge
    const trimGeo = new THREE.BoxGeometry(0.06, 0.06, length + 0.2);
    const leftTrim = new THREE.Mesh(trimGeo, this.cabinetTrimMat);
    leftTrim.position.set(TABLE_BOUNDS.left - 0.2, 0.78, 0);
    this.scene.add(leftTrim);

    const rightTrim = new THREE.Mesh(trimGeo, this.cabinetTrimMat);
    rightTrim.position.set(TABLE_BOUNDS.right + 0.2, 0.78, 0);
    this.scene.add(rightTrim);
  }

  private buildPlayfieldGraphics(): void {
    const cx = TABLE_BOUNDS.playfieldCenterX;

    // Recessed Multiplier LED pips (2x, 3x, 4x, 5x)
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
      this.scene.add(mesh);
      this.multiplierPips.push(mat);
    }

    // Pulsing guide chevrons pointing toward Wormhole and Shield Drop Targets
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
      this.scene.add(mesh);
      this.chevronMats.push(mat);
    }

    // Chasing shooter-lane runway LEDs (accelerate when plunger is charged!)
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
      this.scene.add(led);
      this.runwayLeds.push(mat);
    }

    // Warp Shield (ball-save) LED ring between flippers
    const shieldGeo = new THREE.TorusGeometry(0.32, 0.042, 10, 28);
    this.warpShieldMat = new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });
    const shieldRing = new THREE.Mesh(shieldGeo, this.warpShieldMat);
    shieldRing.rotation.x = Math.PI / 2;
    shieldRing.position.set(cx, 0.022, 7.15);
    this.scene.add(shieldRing);
  }

  private buildWalls(): void {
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
      this.scene.add(mesh);
    }
  }

  /** Metallic pinball posts with glowing collar caps at key rail corners & slingshot vertices. */
  private buildCornerPosts(): void {
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.56, 14);
    const capGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x7b879e,
      metalness: 0.85,
      roughness: 0.22,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.75,
      roughness: 0.2,
    });

    const postCoords: [number, number][] = [
      // Slingshot corners
      [-3.12, 2.95], [-2.02, 5.08], [-3.12, 4.65],
      [2.24, 2.95], [1.14, 5.08], [2.24, 4.65],
      // Inlane divider tops
      [-3.84, 2.85], [2.96, 2.85],
      // Right deflector apex
      [2.95, -0.35],
      // Rollover divider tips
      [-2.46, -5.15], [-1.12, -5.15], [0.24, -5.15], [1.58, -5.15],
    ];

    for (const [px, pz] of postCoords) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, 0.28, pz);
      this.scene.add(post);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(px, 0.58, pz);
      this.scene.add(cap);
    }
  }

  /** Decorative brushed-chrome overhead wireform rail arching above the upper playfield. */
  private buildOverheadWireform(): void {
    const pts = [
      new THREE.Vector3(-4.4, 1.05, -2.5),
      new THREE.Vector3(-3.8, 1.32, -5.4),
      new THREE.Vector3(-1.4, 1.42, -7.8),
      new THREE.Vector3(1.5, 1.38, -7.6),
      new THREE.Vector3(3.8, 1.15, -5.2),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.042, 8, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x8594b0,
      metalness: 0.9,
      roughness: 0.2,
    });
    this.scene.add(new THREE.Mesh(tubeGeo, tubeMat));

    // Second parallel wire rail slightly offset
    const pts2 = pts.map((p) => new THREE.Vector3(p.x, p.y - 0.14, p.z + 0.18));
    const curve2 = new THREE.CatmullRomCurve3(pts2);
    const tubeGeo2 = new THREE.TubeGeometry(curve2, 44, 0.032, 8, false);
    this.scene.add(new THREE.Mesh(tubeGeo2, tubeMat));
  }

  /** Hovering ringed planet + orbiting moon diorama off the upper-left corner of the cabinet. */
  private buildOrbitingPlanet(): { planetGroup: THREE.Group; moonPivot: THREE.Group } {
    const planetGroup = new THREE.Group();
    planetGroup.position.set(-6.1, 1.6, -5.4);

    const sphereGeo = new THREE.SphereGeometry(0.82, 24, 24);
    const sphereMat = new THREE.MeshStandardMaterial({
      color: 0x262044,
      emissive: 0x4c2b85,
      emissiveIntensity: 0.35,
      roughness: 0.5,
      metalness: 0.3,
    });
    planetGroup.add(new THREE.Mesh(sphereGeo, sphereMat));

    const ringGeo = new THREE.RingGeometry(1.1, 1.58, 40);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.28;
    planetGroup.add(ring);

    const moonPivot = new THREE.Group();
    const moonGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const moonMat = new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    });
    const moon = new THREE.Mesh(moonGeo, moonMat);
    moon.position.set(1.9, 0.25, 0);
    moonPivot.add(moon);
    planetGroup.add(moonPivot);

    this.scene.add(planetGroup);
    return { planetGroup, moonPivot };
  }

  /** Animated radar dish perched on the upper-right cabinet corner. */
  private buildRadarDish(): THREE.Group {
    const baseGroup = new THREE.Group();
    baseGroup.position.set(5.45, 0.9, -6.2);

    const mastGeo = new THREE.CylinderGeometry(0.08, 0.14, 0.8, 12);
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x3b4459,
      metalness: 0.8,
      roughness: 0.28,
    });
    const mast = new THREE.Mesh(mastGeo, metalMat);
    mast.position.y = 0.4;
    baseGroup.add(mast);

    const dishPivot = new THREE.Group();
    dishPivot.position.y = 0.85;

    const dishGeo = new THREE.SphereGeometry(0.55, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
    const dishMat = new THREE.MeshStandardMaterial({
      color: 0x293247,
      metalness: 0.75,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.rotation.x = Math.PI * 0.72;
    dishPivot.add(dish);

    const tipGeo = new THREE.SphereGeometry(0.08, 10, 10);
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xff5e7e,
      emissive: 0xff5e7e,
      emissiveIntensity: 1.2,
    });
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(0, 0.28, 0.25);
    dishPivot.add(tip);

    baseGroup.add(dishPivot);
    this.scene.add(baseGroup);
    return dishPivot;
  }

  /** Kinetic turbine fan spinning in the right upper alley. */
  private buildSpaceTurbine(): THREE.Mesh {
    const group = new THREE.Group();
    const bladeGeo = new THREE.BoxGeometry(0.85, 0.05, 0.12);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.55,
      metalness: 0.6,
      roughness: 0.25,
    });
    const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.12, 16);
    const hub = new THREE.Mesh(hubGeo, bladeMat);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(bladeGeo, bladeMat);
      b.rotation.y = (i * Math.PI) / 3;
      hub.add(b);
    }
    hub.position.set(2.85, 0.06, -3.55);
    group.add(hub);
    this.scene.add(group);
    return hub;
  }

  /** Glowing subterranean Hyperspace Tunnel with entry/exit portal arches. */
  private buildHyperspaceTunnel(): THREE.MeshStandardMaterial {
    const color = new THREE.Color(HYPERSPACE_TUNNEL.color);
    const archGeo = new THREE.TorusGeometry(0.42, 0.055, 12, 24, Math.PI);
    const archMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });

    const entryArch = new THREE.Mesh(archGeo, archMat);
    entryArch.position.set(HYPERSPACE_TUNNEL.entry.x, 0.04, HYPERSPACE_TUNNEL.entry.y);
    entryArch.rotation.y = 0.45;
    this.scene.add(entryArch);

    const exitArch = new THREE.Mesh(archGeo, archMat);
    exitArch.position.set(HYPERSPACE_TUNNEL.exit.x, 0.04, HYPERSPACE_TUNNEL.exit.y);
    exitArch.rotation.y = -0.55;
    this.scene.add(exitArch);

    // Dark recessed portal pads
    const padGeo = new THREE.CircleGeometry(0.36, 20);
    const padMat = new THREE.MeshBasicMaterial({ color: 0x030812 });
    for (const pt of [HYPERSPACE_TUNNEL.entry, HYPERSPACE_TUNNEL.exit]) {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(pt.x, 0.015, pt.y);
      this.scene.add(pad);
    }

    // Translucent glowing glass conduit curving underneath the smoked-glass playfield
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(HYPERSPACE_TUNNEL.entry.x, -0.34, HYPERSPACE_TUNNEL.entry.y),
      new THREE.Vector3(0.25, -0.52, -3.75),
      new THREE.Vector3(HYPERSPACE_TUNNEL.exit.x, -0.34, HYPERSPACE_TUNNEL.exit.y)
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.3, 14, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x1e607a,
      emissive: color,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.38,
      roughness: 0.2,
    });
    this.scene.add(new THREE.Mesh(tubeGeo, tubeMat));
    return tubeMat;
  }

  /** Glowing neon tunnel hoops arching over the upper shooter lane. */
  private buildShooterTunnelHoops(): void {
    const hoopGeo = new THREE.TorusGeometry(0.46, 0.04, 10, 22, Math.PI);
    const hoopMat = new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.65,
      roughness: 0.22,
    });
    for (const z of [-1.2, -2.3, -3.4]) {
      const hoop = new THREE.Mesh(hoopGeo, hoopMat);
      hoop.position.set(PLUNGER_CONFIG.laneCenterX, 0.32, z);
      this.scene.add(hoop);
    }
  }

  /** Faceted neon crystal clusters mounted on the cabinet ledges. */
  private buildSpaceCrystals(): void {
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
      this.scene.add(grp);
    }
  }

  /** Stylized standing 3D Alien mascot perched beside the left rail reacting to gameplay. */
  private buildStandingAlien(): {
    group: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    antennaMat: THREE.MeshStandardMaterial;
  } {
    const group = new THREE.Group();
    group.position.set(-5.15, 0.82, 0.45);
    group.rotation.y = Math.PI * 0.38;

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
    const antennaMat = new THREE.MeshStandardMaterial({
      color: 0x4bf1ac,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });

    // Little boots / legs
    const legGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.34, 10);
    const leftLeg = new THREE.Mesh(legGeo, suitMat);
    leftLeg.position.set(-0.14, 0.17, 0);
    const rightLeg = new THREE.Mesh(legGeo, suitMat);
    rightLeg.position.set(0.14, 0.17, 0);
    group.add(leftLeg, rightLeg);

    // Torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.28, 6, 12), suitMat);
    torso.position.y = 0.58;
    group.add(torso);

    // Waving arms
    const armGeo = new THREE.CapsuleGeometry(0.065, 0.32, 4, 8);
    armGeo.translate(0, 0.16, 0);
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(-0.27, 0.68, 0);
    leftArm.rotation.z = 0.55;
    const rightArm = new THREE.Mesh(armGeo, skinMat);
    rightArm.position.set(0.27, 0.68, 0);
    rightArm.rotation.z = -0.55;
    group.add(leftArm, rightArm);

    // Classic oversized alien head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), skinMat);
    head.scale.set(1.06, 0.92, 0.96);
    head.position.y = 1.15;
    group.add(head);

    // Big glossy oval alien eyes
    const eyeGeo = new THREE.SphereGeometry(0.12, 12, 12);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.scale.set(0.85, 1.3, 0.55);
    leftEye.position.set(-0.14, 1.17, 0.29);
    leftEye.rotation.z = 0.25;
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.scale.set(0.85, 1.3, 0.55);
    rightEye.position.set(0.14, 1.17, 0.29);
    rightEye.rotation.z = -0.25;
    group.add(leftEye, rightEye);

    // Bouncy glowing antennae
    const stalkGeo = new THREE.CylinderGeometry(0.02, 0.025, 0.34, 8);
    const tipGeo = new THREE.SphereGeometry(0.075, 10, 10);
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(stalkGeo, skinMat);
      stalk.position.set(side * 0.18, 1.56, 0);
      stalk.rotation.z = -side * 0.34;
      group.add(stalk);

      const tip = new THREE.Mesh(tipGeo, antennaMat);
      tip.position.set(side * 0.24, 1.72, 0);
      group.add(tip);
    }

    this.scene.add(group);
    return { group, leftArm, rightArm, antennaMat };
  }

  /** Hovering UFO patrolling the top arch with a pulsing translucent tractor beam. */
  private buildHoveringUfo(): { group: THREE.Group; beamMat: THREE.MeshBasicMaterial } {
    const group = new THREE.Group();
    group.position.set(0, 2.45, -7.85);

    const saucerMat = new THREE.MeshStandardMaterial({
      color: 0x5c6882,
      metalness: 0.85,
      roughness: 0.22,
    });
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.95, 0.22, 24), saucerMat);
    group.add(saucer);

    const domeMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.75,
      roughness: 0.15,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      domeMat
    );
    dome.position.y = 0.08;
    group.add(dome);

    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.04, 8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x4bf1ac,
        emissive: 0x4bf1ac,
        emissiveIntensity: 0.9,
      })
    );
    rimRing.rotation.x = Math.PI / 2;
    group.add(rimRing);

    const beamGeo = new THREE.ConeGeometry(1.15, 2.5, 20, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x4bf1ac,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -1.3;
    group.add(beam);

    this.scene.add(group);
    return { group, beamMat };
  }

  private buildBumpers(): void {
    for (const b of BUMPERS) {
      const group = new THREE.Group();
      group.position.set(b.x, 0, b.y);

      const color = new THREE.Color(b.color);
      // Lower metallic skirt
      const skirtGeo = new THREE.CylinderGeometry(b.radius * 0.96, b.radius * 1.04, 0.14, 28);
      const skirtMat = new THREE.MeshStandardMaterial({
        color: 0x262d3d,
        metalness: 0.8,
        roughness: 0.25,
      });
      const skirt = new THREE.Mesh(skirtGeo, skirtMat);
      skirt.position.y = 0.07;
      group.add(skirt);

      // Reactor body
      const baseGeo = new THREE.CylinderGeometry(b.radius * 0.88, b.radius * 0.94, 0.36, 28);
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x161a26,
        metalness: 0.72,
        roughness: 0.28,
      });
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.3;
      group.add(base);

      // Glowing outer halo ring (dimmed for crisp moody contrast)
      const ringGeo = new THREE.TorusGeometry(b.radius * 0.86, 0.07, 14, 36);
      const ringMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.78,
        roughness: 0.2,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.49;
      group.add(ring);

      // Inner reactor dome
      const coreGeo = new THREE.SphereGeometry(b.radius * 0.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const coreMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.55,
        roughness: 0.24,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.48;
      group.add(core);

      this.scene.add(group);
      this.bumperVisuals.push({ id: b.id, group, ringMat, coreMat, flash: 0 });
    }
  }

  private buildSlingshots(): void {
    for (const s of SLINGSHOTS) {
      const dx = s.b.x - s.a.x;
      const dy = s.b.y - s.a.y;
      const len = Math.hypot(dx, dy);
      const color = new THREE.Color(s.color);

      const stripGeo = new THREE.BoxGeometry(len, 0.42, 0.1);
      const stripMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.68,
        roughness: 0.25,
      });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set((s.a.x + s.b.x) / 2, 0.22, (s.a.y + s.b.y) / 2);
      strip.rotation.y = -Math.atan2(dy, dx);
      this.scene.add(strip);

      // Decorative dark metallic cap plate over the slingshot triangle
      const capShape = new THREE.Shape();
      capShape.moveTo(s.a.x, s.a.y);
      capShape.lineTo(s.b.x, s.b.y);
      capShape.lineTo(s.c.x, s.c.y);
      capShape.closePath();
      const capGeo = new THREE.ShapeGeometry(capShape);
      capGeo.rotateX(Math.PI / 2);
      const capMat = new THREE.MeshStandardMaterial({
        color: 0x1a2030,
        metalness: 0.7,
        roughness: 0.35,
        side: THREE.DoubleSide,
      });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.44;
      this.scene.add(cap);

      this.slingshotVisuals.push({ id: s.id, stripMat, flash: 0 });
    }
  }

  private buildDropTargets(): void {
    for (const t of DROP_TARGETS) {
      const dx = t.b.x - t.a.x;
      const dy = t.b.y - t.a.y;
      const len = Math.hypot(dx, dy);
      const color = new THREE.Color(t.color);

      const geo = new THREE.BoxGeometry(len, 0.44, 0.14);
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.78,
        roughness: 0.24,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((t.a.x + t.b.x) / 2, 0.22, (t.a.y + t.b.y) / 2);
      mesh.rotation.y = -Math.atan2(dy, dx);
      this.scene.add(mesh);

      this.targetVisuals.push({ id: t.id, mesh, mat });
    }
  }

  private buildRollovers(): void {
    for (const lane of ROLLOVERS) {
      const color = new THREE.Color(lane.color);
      const geo = new THREE.CylinderGeometry(lane.radius, lane.radius, 0.035, 24);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x181d29,
        emissive: color,
        emissiveIntensity: 0.15,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(lane.x, 0.018, lane.y);
      this.scene.add(mesh);
      this.rolloverVisuals.push({ id: lane.id, mat });
    }
  }

  private buildWormhole(): { outer: THREE.Mesh; inner: THREE.Mesh } {
    const color = new THREE.Color(WORMHOLE.color);
    const coreGeo = new THREE.CircleGeometry(WORMHOLE.captureRadius * 1.12, 32);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x020106 });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.rotation.x = -Math.PI / 2;
    core.position.set(WORMHOLE.x, 0.02, WORMHOLE.y);
    this.scene.add(core);

    const outerGeo = new THREE.TorusGeometry(WORMHOLE.captureRadius * 1.32, 0.05, 12, 36);
    const outerMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(WORMHOLE.x, 0.06, WORMHOLE.y);
    this.scene.add(outer);

    const innerGeo = new THREE.TorusGeometry(WORMHOLE.captureRadius * 0.82, 0.032, 10, 28);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(WORMHOLE.x, 0.09, WORMHOLE.y);
    this.scene.add(inner);

    return { outer, inner };
  }

  private buildFlippers(): void {
    const bodyMat = new THREE.MeshStandardMaterial({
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

      group.add(new THREE.Mesh(extrudeGeo, bodyMat));
      this.scene.add(group);
      this.flipperGroups.push(group);
    }
  }

  private buildPlunger(): { head: THREE.Mesh; spring: THREE.Mesh } {
    const headGeo = new THREE.BoxGeometry(0.66, 0.42, 0.22);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x3ec990,
      emissive: 0x4bf1ac,
      emissiveIntensity: 0.6,
      metalness: 0.4,
      roughness: 0.28,
    });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(PLUNGER_CONFIG.laneCenterX, 0.24, PLUNGER_CONFIG.restY + 0.12);
    this.scene.add(head);

    const springGeo = createHelixGeometry(6, 0.16, 1.0);
    const springMat = new THREE.MeshStandardMaterial({
      color: 0x7a869e,
      metalness: 0.85,
      roughness: 0.26,
    });
    const spring = new THREE.Mesh(springGeo, springMat);
    spring.position.set(PLUNGER_CONFIG.laneCenterX, 0.22, PLUNGER_CONFIG.restY + 0.65);
    this.scene.add(spring);

    return { head, spring };
  }

  private initShockwavePool(): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x4bf1ac,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({
        mesh,
        mat,
        active: false,
        age: 0,
        maxAge: 0.36,
        startScale: 0.4,
        endScale: 1.8,
      });
    }
  }

  private initSparkPool(): void {
    for (let i = 0; i < MAX_SPARKS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x4bf1ac,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.35,
        active: false,
      });
    }
  }

  private spawnSparks(x: number, y: number, colorHex: string, count = 8): void {
    if (this.reducedMotion) return;
    let spawned = 0;
    for (const sp of this.sparks) {
      if (sp.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.4 + Math.random() * 4.5;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.26 + Math.random() * 0.22;
      sp.vx = Math.cos(angle) * speed;
      sp.vy = 2.2 + Math.random() * 3.0;
      sp.vz = Math.sin(angle) * speed;
      sp.mat.color.set(colorHex);
      sp.mat.opacity = 0.9;
      sp.mesh.position.set(x, 0.35, y);
      sp.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    colorHex: string,
    startScale = 0.5,
    endScale = 1.9,
    duration = 0.34
  ): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.age = 0;
    slot.maxAge = duration;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.mat.color.set(colorHex);
    slot.mat.opacity = 0.72;
    slot.mesh.position.set(x, 0.08, y);
    slot.mesh.scale.set(startScale, startScale, 1);
    slot.mesh.visible = true;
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
        const b = this.bumperVisuals.find((item) => item.id === ev.id);
        if (b) b.flash = 1;
        this.triggerHitLight(ev.x, ev.y, ev.color, 3.0);
        this.spawnShockwave(ev.x, ev.y, ev.color, 0.55, 2.0, 0.34);
        this.spawnSparks(ev.x, ev.y, ev.color, 9);
        this.turbineSpin = Math.min(14, this.turbineSpin + 3.5);
        this.alienExcite = Math.min(1.4, this.alienExcite + 0.55);
        this.addCameraShake(0.11 * ev.intensity);
      } else if (ev.type === 'slingshotHit') {
        const s = this.slingshotVisuals.find((item) => item.id === ev.id);
        if (s) s.flash = 1;
        this.triggerHitLight(ev.x, ev.y, ev.color, 2.4);
        this.spawnShockwave(ev.x, ev.y, ev.color, 0.3, 1.35, 0.28);
        this.spawnSparks(ev.x, ev.y, ev.color, 6);
        this.alienExcite = Math.min(1.2, this.alienExcite + 0.35);
        this.addCameraShake(0.07);
      } else if (ev.type === 'targetHit') {
        this.triggerHitLight(ev.x, ev.y, ev.color, 2.8);
        this.spawnShockwave(ev.x, ev.y, ev.color, 0.35, 1.7, 0.34);
        this.spawnSparks(ev.x, ev.y, ev.color, ev.allDown ? 16 : 7);
        this.alienExcite = 1.4;
        this.addCameraShake(ev.allDown ? 0.2 : 0.06);
        if (ev.allDown) {
          this.cabinetPulse = 1.0;
          this.radarSpinBoost = 5.0;
          this.alienSpin = Math.PI * 4;
          this.ufoExcite = 1.5;
        }
      } else if (ev.type === 'rollover') {
        this.spawnShockwave(ev.x, ev.y, ev.color, 0.3, 1.15, 0.26);
        this.spawnSparks(ev.x, ev.y, ev.color, 5);
        this.ufoExcite = Math.min(1.2, this.ufoExcite + 0.6);
      } else if (ev.type === 'wormholeCapture') {
        this.wormholeFlash = 1.0;
        this.triggerHitLight(ev.x, ev.y, ev.color, 3.2);
        this.spawnShockwave(ev.x, ev.y, ev.color, 1.5, 0.25, 0.38);
      } else if (ev.type === 'wormholeEject') {
        this.wormholeFlash = 1.2;
        this.cabinetPulse = 0.8;
        this.radarSpinBoost = 6.0;
        this.alienExcite = 1.5;
        this.alienSpin = Math.PI * 2;
        this.ufoExcite = 1.2;
        this.triggerHitLight(ev.x, ev.y, '#38e8ff', 3.6);
        this.spawnShockwave(ev.x, ev.y, '#38e8ff', 0.4, 2.5, 0.42);
        this.spawnSparks(ev.x, ev.y, '#38e8ff', 14);
        this.addCameraShake(0.16);
      } else if (ev.type === 'tunnelEnter') {
        this.tunnelFlash = 1.2;
        this.triggerHitLight(ev.x, ev.y, ev.color, 3.2);
        this.spawnShockwave(ev.x, ev.y, ev.color, 1.2, 0.25, 0.32);
      } else if (ev.type === 'tunnelExit') {
        this.tunnelFlash = 1.4;
        this.cabinetPulse = 0.75;
        this.alienExcite = 1.5;
        this.alienSpin = Math.PI * 2;
        this.triggerHitLight(ev.x, ev.y, ev.color, 3.8);
        this.spawnShockwave(ev.x, ev.y, ev.color, 0.35, 2.3, 0.4);
        this.spawnSparks(ev.x, ev.y, ev.color, 14);
        this.addCameraShake(0.15);
      } else if (ev.type === 'nudge') {
        this.addCameraShake(0.18);
      }
    }
  }

  private triggerHitLight(x: number, y: number, colorHex: string, intensity: number): void {
    this.hitLight.position.set(x, 1.1, y);
    this.hitLight.color.set(colorHex);
    this.hitLightIntensity = Math.max(this.hitLightIntensity, intensity);
  }

  private addCameraShake(amount: number): void {
    if (this.reducedMotion) return;
    this.shakeStrength = Math.min(0.26, this.shakeStrength + amount);
  }

  syncAndRender(physics: PinballPhysics, dt: number): void {
    this.elapsed += dt;

    // Animate deep-space background & kinetic diorama decor
    if (!this.reducedMotion) {
      this.starField.rotation.y = Math.sin(this.elapsed * 0.04) * 0.08;
      this.starField.position.z = ((this.elapsed * 0.3) % 6) - 3;
      for (let i = 0; i < this.nebulaPlanes.length; i++) {
        this.nebulaPlanes[i].rotation.z = this.elapsed * (i % 2 === 0 ? 0.035 : -0.025);
      }
      for (const a of this.asteroids) {
        a.mesh.rotation.x += a.rotSpeed.x * dt;
        a.mesh.rotation.y += a.rotSpeed.y * dt;
        a.mesh.position.y = a.baseY + Math.sin(this.elapsed * 0.7 + a.phase) * 0.14;
      }
      this.planetGroup.rotation.y += dt * 0.22;
      this.moonPivot.rotation.y += dt * 0.95;

      this.radarSpinBoost = Math.max(0, this.radarSpinBoost - dt * 1.8);
      this.radarDish.rotation.y =
        Math.sin(this.elapsed * 0.9) * 0.85 + this.radarSpinBoost * this.elapsed * 0.15;

      this.turbineSpin = Math.max(1.2, this.turbineSpin - dt * 1.6);
      this.turbineMesh.rotation.y += dt * this.turbineSpin;

      // Standing 3D Alien mascot: idle bob, excited jumps/waves, 360 spin, TILT head shake
      this.alienExcite = Math.max(0, this.alienExcite - dt * 1.5);
      const jumpY =
        this.alienExcite > 0.05
          ? Math.abs(Math.sin(this.elapsed * 14)) * 0.42 * this.alienExcite
          : 0;
      const idleBob = Math.sin(this.elapsed * 2.6) * 0.05;
      this.alienGroup.position.y = 0.82 + idleBob + jumpY;

      if (this.alienSpin > 0.01) {
        const spinStep = Math.min(this.alienSpin, dt * 11);
        this.alienGroup.rotation.y += spinStep;
        this.alienSpin -= spinStep;
      } else {
        const targetRotY = this.alienTilted
          ? Math.PI * 0.38 + Math.sin(this.elapsed * 22) * 0.35
          : Math.PI * 0.38 + Math.sin(this.elapsed * 1.4) * 0.14;
        this.alienGroup.rotation.y +=
          (targetRotY - this.alienGroup.rotation.y) * Math.min(1, dt * 8);
      }

      const waveSpeed = 3.2 + this.alienExcite * 14;
      const waveAmp = 0.25 + this.alienExcite * 0.95;
      this.alienLeftArm.rotation.z = 0.55 + Math.sin(this.elapsed * waveSpeed) * waveAmp;
      this.alienRightArm.rotation.z = -0.55 - Math.sin(this.elapsed * waveSpeed + 0.8) * waveAmp;
      this.alienAntennaMat.color.setHex(this.alienTilted ? 0xff5e7e : 0x4bf1ac);
      this.alienAntennaMat.emissive.setHex(this.alienTilted ? 0xff5e7e : 0x4bf1ac);
      this.alienAntennaMat.emissiveIntensity = 0.7 + this.alienExcite * 1.3;

      // Hovering UFO patrol + tractor beam pulse
      this.ufoExcite = Math.max(0, this.ufoExcite - dt * 1.2);
      this.ufoGroup.position.x = Math.sin(this.elapsed * (0.55 + this.ufoExcite * 1.2)) * 3.1;
      this.ufoGroup.position.y = 2.45 + Math.sin(this.elapsed * 2.4) * 0.16;
      this.ufoGroup.rotation.y += dt * (1.4 + this.ufoExcite * 5);
      this.ufoGroup.rotation.z = Math.cos(this.elapsed * 0.55) * 0.14;
      this.ufoBeamMat.opacity =
        0.08 + this.ufoExcite * 0.22 + (0.5 + 0.5 * Math.sin(this.elapsed * 4)) * 0.04;

      // Hyperspace Tunnel conduit pulse
      if (this.tunnelFlash > 0) this.tunnelFlash = Math.max(0, this.tunnelFlash - dt * 2.2);
      this.tunnelTubeMat.emissiveIntensity = 0.45 + this.tunnelFlash * 1.5;
    }

    // Pulse playfield guide chevrons
    for (let i = 0; i < this.chevronMats.length; i++) {
      const wave = 0.2 + 0.32 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.5 - i * 0.9));
      this.chevronMats[i].opacity = wave;
    }

    // Chasing shooter-lane runway LEDs (accelerate when pulling plunger!)
    const chaseSpeed = 4.5 + physics.plungerCompression * 14;
    for (let i = 0; i < this.runwayLeds.length; i++) {
      const phase = ((this.elapsed * chaseSpeed - i * 0.55) % this.runwayLeds.length + this.runwayLeds.length) % this.runwayLeds.length;
      const lit = phase < 1.6 ? 1 - phase / 1.6 : 0;
      this.runwayLeds[i].emissiveIntensity = 0.1 + lit * (0.65 + physics.plungerCompression * 0.65);
    }

    // Backbox equalizer LEDs
    for (let i = 0; i < this.backboxLeds.length; i++) {
      const wave = 0.5 + 0.5 * Math.sin(this.elapsed * (2.6 + this.cabinetPulse * 8) - Math.abs(i - 4) * 0.75);
      this.backboxLeds[i].emissiveIntensity = 0.22 + wave * (0.55 + this.cabinetPulse * 0.9);
    }

    // Sync balls & smooth non-overlapping comet trails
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
      // Dip ball visibly into the subterranean glass conduit while inside the Hyperspace Tunnel
      const ballY = ball.tunnelTimer > 0 ? -0.34 : ball.radius;
      mesh.position.set(ball.x, ballY, ball.y);

      const speed = Math.hypot(ball.vx, ball.vy);

      let trail = this.ballTrails.get(ball.id);
      if (!trail) {
        const trailColor = idx === 0 ? 0x38e8ff : 0xff5e7e;
        trail = this.createBallTrail(trailColor);
        for (const p of trail.points) p.set(ball.x, ball.radius, ball.y);
        this.ballTrails.set(ball.id, trail);
      }

      for (let i = TRAIL_LENGTH - 1; i > 0; i--) {
        trail.points[i].copy(trail.points[i - 1]);
      }
      trail.points[0].set(ball.x, ballY, ball.y);

      // Start trail at index 1 so additive orbs never overlap the ball mesh itself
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

      if (leadBall && ball.y > leadBall.y) {
        leadBall = ball;
      }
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

    // Sync flippers
    for (let i = 0; i < physics.flippers.length; i++) {
      const f = physics.flippers[i];
      const group = this.flipperGroups[i];
      if (group) group.rotation.y = -f.angle;
    }

    // Sync helical plunger
    const plungerY =
      PLUNGER_CONFIG.restY +
      physics.plungerCompression * (PLUNGER_CONFIG.maxPullY - PLUNGER_CONFIG.restY);
    this.plungerHead.position.z = plungerY + 0.12;
    const springLen = Math.max(0.18, TABLE_BOUNDS.bottom - plungerY);
    this.plungerSpring.scale.set(1, 1, springLen);
    this.plungerSpring.position.z = plungerY + 0.12 + springLen / 2;

    // Sync bumpers recoil + dimmed moody glow
    for (const b of this.bumperVisuals) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 5.5);
      const scale = 1 + b.flash * 0.14;
      b.group.scale.set(scale, 1 + b.flash * 0.16, scale);
      b.ringMat.emissiveIntensity = 0.78 + b.flash * 1.45;
      b.coreMat.emissiveIntensity = 0.55 + b.flash * 1.2;
    }

    // Sync slingshots
    for (const s of this.slingshotVisuals) {
      if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 6.5);
      s.stripMat.emissiveIntensity = 0.68 + s.flash * 1.4;
    }

    // Sync drop targets
    for (let i = 0; i < physics.dropTargets.length; i++) {
      const state = physics.dropTargets[i];
      const vis = this.targetVisuals[i];
      if (!vis) continue;
      const targetY = state.down ? -0.15 : 0.22;
      vis.mesh.position.y += (targetY - vis.mesh.position.y) * Math.min(1, dt * 16);
      vis.mat.emissiveIntensity = state.down ? 0.06 : 0.78;
    }

    // Sync rollover LEDs
    for (let i = 0; i < physics.rollovers.length; i++) {
      const lane = physics.rollovers[i];
      const vis = this.rolloverVisuals[i];
      if (!vis) continue;
      vis.mat.emissiveIntensity = lane.lit ? 1.45 : 0.15;
    }

    // Counter-rotating Wormhole rings
    this.wormholeOuterRing.rotation.z += dt * (2.0 + this.wormholeFlash * 6);
    this.wormholeInnerRing.rotation.z -= dt * (3.2 + this.wormholeFlash * 8);
    if (this.wormholeFlash > 0) {
      this.wormholeFlash = Math.max(0, this.wormholeFlash - dt * 2.4);
      const s = 1 + this.wormholeFlash * 0.2;
      this.wormholeOuterRing.scale.set(s, s, 1);
    }

    // Warp Shield ball-save LED pulse
    if (this.warpShieldMat) {
      if (this.warpShieldTimer > 0) {
        const freq = this.warpShieldTimer < 2.5 ? 18 : 6;
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * freq);
        this.warpShieldMat.emissiveIntensity = 0.55 + pulse * 1.1;
      } else {
        this.warpShieldMat.emissiveIntensity = 0.06;
      }
    }

    // Cabinet rail pulse decay
    if (this.cabinetPulse > 0) {
      this.cabinetPulse = Math.max(0, this.cabinetPulse - dt * 2.2);
    }
    this.cabinetTrimMat.emissiveIntensity = 0.42 + this.cabinetPulse * 1.15;

    // Update shockwave rings
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.age += dt;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const scale = sw.startScale + (sw.endScale - sw.startScale) * ease;
      sw.mesh.scale.set(scale, scale, 1);
      sw.mat.opacity = (1 - t) * 0.65;
    }

    // Update 3D spark bursts
    for (const sp of this.sparks) {
      if (!sp.active) continue;
      sp.age += dt;
      const t = sp.age / sp.maxAge;
      if (t >= 1) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 12 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.05, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      sp.mat.opacity = (1 - t) * 0.9;
      const s = 1 - t * 0.6;
      sp.mesh.scale.set(s, s, s);
    }

    // Transient hit point light decay
    if (this.hitLightIntensity > 0) {
      this.hitLightIntensity = Math.max(0, this.hitLightIntensity - dt * 14);
      this.hitLight.intensity = this.hitLightIntensity;
    }

    // Keep drawing buffer and camera aspect locked 1:1 to live canvas CSS size (fixes fullscreen warp)
    const liveW = Math.round(this.renderer.domElement.clientWidth);
    const liveH = Math.round(this.renderer.domElement.clientHeight);
    if (liveW > 0 && liveH > 0 && (liveW !== this.lastWidth || liveH !== this.lastHeight)) {
      this.resize(liveW, liveH);
    }

    this.updateCamera(leadBall, dt);
    this.composer.render();
  }

  private updateCamera(leadBall: { x: number; y: number } | null, dt: number): void {
    const landscape = this.isLandscapeFullscreen();
    if (landscape) {
      // Rotate 90° so the long table fills widescreen desktop monitors edge-to-edge
      // (flippers on left, top arch + UFO on right, shooter lane along bottom)
      this.camera.up.set(-1, 0, 0);
      if (this.cameraMode === 'top') {
        this.cameraTargetPos.set(-0.2, 16.4, -0.2);
        this.cameraLookTarget.set(-0.2, 0, -0.2);
      } else if (this.cameraMode === 'follow' && leadBall) {
        const clampedX = Math.max(-1.4, Math.min(1.4, leadBall.x * 0.28));
        const clampedZ = Math.max(-3.2, Math.min(3.2, leadBall.y * 0.35));
        this.cameraTargetPos.set(clampedX + 0.3, 13.8, clampedZ * 0.55 + 3.2);
        this.cameraLookTarget.set(clampedX * 0.5 - 0.2, -0.25, clampedZ * 0.45 - 0.2);
      } else {
        this.cameraTargetPos.set(0.35, 15.8, 4.2);
        this.cameraLookTarget.set(-0.25, -0.3, -0.35);
      }
    } else {
      this.camera.up.set(0, 1, 0);
      if (this.cameraMode === 'top') {
        this.cameraTargetPos.set(0, 23.2, 0.55);
        this.cameraLookTarget.set(0, 0, 0.15);
      } else if (this.cameraMode === 'follow' && leadBall) {
        const clampedX = Math.max(-1.6, Math.min(1.6, leadBall.x * 0.35));
        const clampedZ = Math.max(-2.5, Math.min(4.0, leadBall.y * 0.38));
        this.cameraTargetPos.set(clampedX, 15.6, 10.6 + clampedZ * 0.65);
        this.cameraLookTarget.set(clampedX * 0.5, -0.3, clampedZ * 0.55 + 0.5);
      } else {
        this.cameraTargetPos.set(0, 18.4, 12.2);
        this.cameraLookTarget.set(0, -0.4, 0.7);
      }
    }

    const lerpRate = Math.min(1, dt * 6.5);
    this.camera.position.lerp(this.cameraTargetPos, lerpRate);

    let shakeX = 0;
    let shakeZ = 0;
    if (this.shakeStrength > 0.002) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeStrength;
      shakeZ = (Math.random() - 0.5) * 2 * this.shakeStrength;
      this.shakeStrength = Math.max(0, this.shakeStrength - dt * 1.6);
    }

    this.camera.lookAt(
      this.cameraLookTarget.x + shakeX,
      this.cameraLookTarget.y,
      this.cameraLookTarget.z + shakeZ
    );
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.lastWidth = w;
    this.lastHeight = h;

    const aspect = w / h;
    if (this.isFullscreen && aspect > 1.15) {
      // Landscape desktop fullscreen: scale FOV gently so the full 18-unit table fills the width
      this.camera.fov = aspect < 1.55 ? Math.min(54, 44 * (1.55 / aspect)) : 44;
    } else {
      // Portrait / mobile: widen FOV slightly on tall screens so left/right rails stay framed
      const baseFov = 42;
      this.camera.fov = aspect < 0.62 ? Math.min(58, baseFov * (0.62 / aspect)) : baseFov;
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  dispose(): void {
    for (const trail of this.ballTrails.values()) {
      this.disposeBallTrail(trail);
    }
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            const texMat = m as THREE.MeshStandardMaterial;
            texMat.map?.dispose();
            m.dispose();
            disposedMats.add(m);
          }
        }
      }
    });
    this.ballGeo.dispose();
    this.ballMat.dispose();
    this.trailGeo.dispose();
    this.shockwaveGeo.dispose();
    this.sparkGeo.dispose();
    this.playfieldTex.dispose();
    this.envTexture.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
