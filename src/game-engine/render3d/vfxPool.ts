import * as THREE from 'three';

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

export interface VfxPoolOptions {
  maxShockwaves?: number;
  maxSparks?: number;
  sparkRadius?: number;
  reducedMotion?: boolean;
  hitLightDistance?: number;
}

/**
 * Object-pooled 3D visual effects manager: expanding shockwave rings,
 * gravity-affected spark bursts, and a transient impact point light.
 */
export class VfxPool {
  private shockwaves: Shockwave[] = [];
  private sparks: Spark[] = [];
  private shockwaveGeo: THREE.RingGeometry;
  private sparkGeo: THREE.SphereGeometry;
  private hitLight: THREE.PointLight;
  private hitLightIntensity = 0;
  private reducedMotion: boolean;

  constructor(scene: THREE.Scene, options: VfxPoolOptions = {}) {
    const {
      maxShockwaves = 14,
      maxSparks = 48,
      sparkRadius = 0.055,
      reducedMotion = false,
      hitLightDistance = 7.5,
    } = options;

    this.reducedMotion = reducedMotion;

    this.hitLight = new THREE.PointLight(0x4bf1ac, 0, hitLightDistance, 2.0);
    this.hitLight.position.set(0, 1.1, 0);
    scene.add(this.hitLight);

    this.shockwaveGeo = new THREE.RingGeometry(0.84, 1.0, 36);
    for (let i = 0; i < maxShockwaves; i++) {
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
      scene.add(mesh);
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

    this.sparkGeo = new THREE.SphereGeometry(sparkRadius, 6, 6);
    for (let i = 0; i < maxSparks; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x4bf1ac,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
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

  triggerFlash(x: number, y: number, z: number, colorHex: string, intensity: number): void {
    this.hitLight.position.set(x, y, z);
    this.hitLight.color.set(colorHex);
    this.hitLightIntensity = Math.max(this.hitLightIntensity, intensity);
  }

  spawnShockwave(
    x: number,
    y: number,
    z: number,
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
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(startScale, startScale, 1);
    slot.mesh.visible = true;
  }

  spawnSparks(x: number, y: number, z: number, colorHex: string, count = 8): void {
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
      sp.mesh.position.set(x, y, z);
      sp.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  update(dt: number): void {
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

    if (this.hitLightIntensity > 0) {
      this.hitLightIntensity = Math.max(0, this.hitLightIntensity - dt * 14);
      this.hitLight.intensity = this.hitLightIntensity;
    }
  }

  dispose(): void {
    this.shockwaveGeo.dispose();
    this.sparkGeo.dispose();
  }
}
