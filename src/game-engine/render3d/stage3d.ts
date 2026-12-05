import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export interface BloomOptions {
  strength?: number;
  radius?: number;
  threshold?: number;
  /** Runs the bloom pass at half resolution on narrow/mobile viewports for 60fps. */
  halfResOnMobile?: boolean;
}

export interface Stage3DOptions {
  clearColor?: number;
  fogDensity?: number;
  exposure?: number;
  fov?: number;
  near?: number;
  far?: number;
  maxDpr?: number;
  /** Generate a soft studio PMREM environment map for metallic reflections. */
  proceduralEnvMap?: boolean;
  /** Opt-in post-processing bloom pass. Omit for zero post-processing overhead. */
  bloom?: BloomOptions | false;
}

function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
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
  const mats: THREE.MeshBasicMaterial[] = [];
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({ color: p.color });
    mats.push(mat);
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.set(...p.pos);
    mesh.scale.set(...p.scale);
    envScene.add(mesh);
  }

  const renderTarget = pmrem.fromScene(envScene, 0.14);
  boxGeo.dispose();
  for (const m of mats) m.dispose();
  pmrem.dispose();
  return renderTarget.texture;
}

/**
 * Reusable Three.js WebGL stage with ACES tone mapping, optional procedural studio
 * reflections, opt-in Bloom composer, capped mobile DPR, and clean GPU disposal.
 */
export class Stage3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly reducedMotion: boolean;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envTexture: THREE.Texture | null = null;
  private halfResBloomOnMobile = true;
  private maxDpr: number;
  private lastWidth = 0;
  private lastHeight = 0;
  private projVec = new THREE.Vector3();

  constructor(container: HTMLElement, options: Stage3DOptions = {}) {
    const {
      clearColor = 0x06070b,
      fogDensity = 0,
      exposure = 0.9,
      fov = 45,
      near = 0.1,
      far = 140,
      maxDpr = 1.75,
      proceduralEnvMap = false,
      bloom = false,
    } = options;

    this.maxDpr = maxDpr;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.renderer.setClearColor(clearColor, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = exposure;

    container.replaceChildren(this.renderer.domElement);

    this.scene = new THREE.Scene();
    if (fogDensity > 0) {
      this.scene.fog = new THREE.FogExp2(clearColor, fogDensity);
    }

    if (proceduralEnvMap) {
      this.envTexture = createStudioEnvMap(this.renderer);
      this.scene.environment = this.envTexture;
    }

    const initW = container.clientWidth || 480;
    const initH = container.clientHeight || 480;
    this.camera = new THREE.PerspectiveCamera(fov, initW / Math.max(1, initH), near, far);

    if (bloom) {
      this.halfResBloomOnMobile = bloom.halfResOnMobile ?? true;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(initW, initH),
        bloom.strength ?? 0.3,
        bloom.radius ?? 0.32,
        bloom.threshold ?? 0.86
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.resize(initW, initH);
  }

  get width(): number {
    return this.lastWidth;
  }

  get height(): number {
    return this.lastHeight;
  }

  /** Projects a 3D world point into 2D pixel coordinates inside the canvas. */
  projectToScreen(x: number, y: number, z: number): { px: number; py: number } {
    this.projVec.set(x, y, z);
    this.projVec.project(this.camera);
    const w = this.renderer.domElement.clientWidth || 1;
    const h = this.renderer.domElement.clientHeight || 1;
    return {
      px: (this.projVec.x * 0.5 + 0.5) * w,
      py: (-this.projVec.y * 0.5 + 0.5) * h,
    };
  }

  /** Ensures drawing buffer stays 1:1 with live CSS layout size. */
  syncSizeIfNeeded(onResized?: (w: number, h: number) => void): void {
    const liveW = Math.round(this.renderer.domElement.clientWidth);
    const liveH = Math.round(this.renderer.domElement.clientHeight);
    if (liveW > 0 && liveH > 0 && (liveW !== this.lastWidth || liveH !== this.lastHeight)) {
      this.resize(liveW, liveH);
      onResized?.(liveW, liveH);
    }
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.lastWidth = w;
    this.lastHeight = h;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    if (this.composer && this.bloomPass) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      const bloomScale = this.halfResBloomOnMobile && Math.min(w, h) < 640 ? 0.5 : 1;
      this.bloomPass.setSize(Math.round(w * bloomScale), Math.round(h * bloomScale));
    }
  }

  render(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    this.scene.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Points ||
        obj instanceof THREE.InstancedMesh
      ) {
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

    this.envTexture?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
