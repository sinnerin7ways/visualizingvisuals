import * as THREE from 'three';

export interface CameraRigOptions {
  baseFov?: number;
  /** Optional aspect threshold below which FOV widens smoothly to keep portrait views framed. */
  portraitAspectThreshold?: number;
  maxPortraitFov?: number;
  smoothRate?: number;
  maxShake?: number;
  shakeDecay?: number;
  reducedMotion?: boolean;
}

/**
 * Genre-agnostic 3D camera controller with smooth position/lookAt damping,
 * portrait-aware FOV scaling, and trauma-based camera shake.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly targetPos = new THREE.Vector3();
  readonly lookTarget = new THREE.Vector3();

  private baseFov: number;
  private portraitAspectThreshold: number;
  private maxPortraitFov: number;
  private smoothRate: number;
  private maxShake: number;
  private shakeDecay: number;
  private reducedMotion: boolean;
  private shakeStrength = 0;

  constructor(camera: THREE.PerspectiveCamera, options: CameraRigOptions = {}) {
    this.camera = camera;
    this.baseFov = options.baseFov ?? camera.fov;
    this.portraitAspectThreshold = options.portraitAspectThreshold ?? 0;
    this.maxPortraitFov = options.maxPortraitFov ?? 58;
    this.smoothRate = options.smoothRate ?? 6.5;
    this.maxShake = options.maxShake ?? 0.26;
    this.shakeDecay = options.shakeDecay ?? 1.6;
    this.reducedMotion = options.reducedMotion ?? false;
    this.targetPos.copy(camera.position);
  }

  /** Immediately snaps camera to a position and look target. */
  snapTo(pos: [number, number, number], lookAt: [number, number, number]): void {
    this.targetPos.set(...pos);
    this.lookTarget.set(...lookAt);
    this.camera.position.copy(this.targetPos);
    this.camera.lookAt(this.lookTarget);
  }

  /** Updates desired camera position and lookAt target (interpolated in update()). */
  setTarget(
    px: number,
    py: number,
    pz: number,
    lx: number,
    ly: number,
    lz: number
  ): void {
    this.targetPos.set(px, py, pz);
    this.lookTarget.set(lx, ly, lz);
  }

  addShake(amount: number): void {
    if (this.reducedMotion) return;
    this.shakeStrength = Math.min(this.maxShake, this.shakeStrength + amount);
  }

  applyResponsiveFov(aspect: number): void {
    if (this.portraitAspectThreshold > 0 && aspect < this.portraitAspectThreshold) {
      this.camera.fov = Math.min(
        this.maxPortraitFov,
        this.baseFov * (this.portraitAspectThreshold / aspect)
      );
    } else {
      this.camera.fov = this.baseFov;
    }
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    this.camera.up.set(0, 1, 0);
    const lerpRate = Math.min(1, dt * this.smoothRate);
    this.camera.position.lerp(this.targetPos, lerpRate);

    let shakeX = 0;
    let shakeZ = 0;
    if (this.shakeStrength > 0.002) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeStrength;
      shakeZ = (Math.random() - 0.5) * 2 * this.shakeStrength;
      this.shakeStrength = Math.max(0, this.shakeStrength - dt * this.shakeDecay);
    }

    this.camera.lookAt(
      this.lookTarget.x + shakeX,
      this.lookTarget.y,
      this.lookTarget.z + shakeZ
    );
  }
}
