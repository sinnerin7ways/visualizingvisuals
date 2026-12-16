import type { SeededRandom } from '../../prng';
import { hexToRgba } from '../../utils';
import type { WallpaperRecipe } from '../../wallpaperRecipe';
import {
  applyBloomPass,
  drawBaseBackdrop,
  drawMicroSpeckles,
  type VectorField2D,
} from '../field';
import { hexToRgb, sampleRamp } from '../palettes';

/**
 * Cosmic: relativistic astrophysics & deep-space wonders.
 * 4 multi-plane subjects: Relativistic Black Hole, Nebula Dust Pillars,
 * Ringed Exoplanet & Moons, and Logarithmic Spiral Galaxy.
 */
export function renderCosmic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { palette, density, subtype, lightAngle } = recipe;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;

  // Plane 1: Deep space void + faint cosmic dust nebula
  drawBaseBackdrop(ctx, w, h, recipe);

  ctx.save();
  ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
  for (let i = 0; i < 4; i++) {
    const nx = rng.range(0.1, 0.9) * w;
    const ny = rng.range(0.1, 0.9) * h;
    const nr = unit * rng.range(0.35, 0.75);
    const col = i === 0 ? palette.primary : i % 2 === 0 ? palette.secondary : palette.tertiary;
    const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
    ng.addColorStop(0, hexToRgba(col, palette.isLight ? 0.12 : 0.18));
    ng.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ng;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // Plane 2: Multi-magnitude starfield + diffraction-spike hero stars
  drawMicroSpeckles(
    ctx,
    w,
    h,
    palette.isLight ? palette.ink : palette.highlight,
    Math.round(320 * density),
    palette.isLight ? 0.2 : 0.65,
    rng
  );
  const heroStars = rng.int(5, 11);
  ctx.save();
  ctx.strokeStyle = hexToRgba(palette.highlight, palette.isLight ? 0.35 : 0.72);
  ctx.lineWidth = Math.max(1, unit * 0.0009);
  for (let i = 0; i < heroStars; i++) {
    const sx = rng.range(0.06, 0.94) * w;
    const sy = rng.range(0.06, 0.94) * h;
    const sr = unit * rng.range(0.008, 0.018);
    ctx.beginPath();
    ctx.moveTo(sx - sr, sy);
    ctx.lineTo(sx + sr, sy);
    ctx.moveTo(sx, sy - sr);
    ctx.lineTo(sx, sy + sr);
    ctx.stroke();
    ctx.fillStyle = palette.highlight;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.2, unit * 0.0018), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Plane 3: Cosmic Hero Subject
  if (subtype === 0) {
    // --- Relativistic Black Hole (Gargantua-style Gravitational Lensing) ---
    const r = unit * rng.range(0.14, 0.19);
    const tilt = rng.range(-0.32, 0.32);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);

    // Outer relativistic gravitational bloom
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
    const halo = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 3.4);
    halo.addColorStop(0, hexToRgba(palette.highlight, 0.72));
    halo.addColorStop(0.24, hexToRgba(palette.accent, 0.52));
    halo.addColorStop(0.55, hexToRgba(palette.primary, 0.24));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r * 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Lensed upper & lower Einstein light arches (bent back of accretion disk)
    const archCount = 16;
    for (let i = 0; i < archCount; i++) {
      const t = i / (archCount - 1);
      const ar = r * (1.06 + t * 0.78);
      const col = t < 0.3 ? palette.highlight : t < 0.7 ? palette.accent : palette.primary;
      ctx.strokeStyle = hexToRgba(col, (1 - t) * 0.44);
      ctx.lineWidth = unit * (0.003 + (1 - t) * 0.006);
      // Upper lensed arch
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.04, ar, ar * 0.88, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      // Lower fainter lensed arch
      ctx.beginPath();
      ctx.ellipse(0, r * 0.04, ar * 0.94, ar * 0.76, 0, 0, Math.PI);
      ctx.stroke();
    }

    // Back half of equatorial accretion disk
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      const rx = r * (1.28 + t * 2.15);
      const ry = rx * 0.22;
      const col = t < 0.25 ? palette.highlight : t < 0.65 ? palette.accent : palette.primary;
      ctx.strokeStyle = hexToRgba(col, (1 - t * 0.75) * 0.42);
      ctx.lineWidth = unit * rng.range(0.0025, 0.0075);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Pitch-black Event Horizon + razor-thin photon ring
    ctx.fillStyle = '#030305';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.95);
    ctx.lineWidth = Math.max(1.6, unit * 0.0024);
    ctx.stroke();

    // Front half of Doppler-brightened accretion disk crossing in front of event horizon
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
    for (let i = 0; i < 34; i++) {
      const t = i / 33;
      const rx = r * (1.12 + t * 2.35);
      const ry = rx * 0.22;
      const col = t < 0.28 ? palette.highlight : t < 0.68 ? palette.accent : palette.primary;
      ctx.strokeStyle = hexToRgba(col, (1 - t * 0.72) * 0.52);
      ctx.lineWidth = unit * rng.range(0.003, 0.0085);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  } else if (subtype === 1) {
    // --- Pillars of Creation Volumetric Nebula ---
    const shortSide = unit >= 1800 ? 600 : 380;
    const scale = shortSide / unit;
    const bw = Math.max(140, Math.round(w * scale));
    const bh = Math.max(140, Math.round(h * scale));

    const buf = document.createElement('canvas');
    buf.width = bw;
    buf.height = bh;
    const bctx = buf.getContext('2d');
    if (bctx) {
      const img = bctx.createImageData(bw, bh);
      const data = img.data;
      const stops = [
        hexToRgb(palette.bgDeep),
        hexToRgb(palette.secondary),
        hexToRgb(palette.primary),
        hexToRgb(palette.tertiary),
        hexToRgb(palette.accent),
      ];
      const hiRgb = hexToRgb(palette.highlight);
      const ox = rng.range(0, 40);
      const oy = rng.range(0, 40);
      const freq = recipe.noiseScale * 1.1;

      for (let y = 0; y < bh; y++) {
        const fy = y / bh;
        const ny = (y / shortSide) * freq + oy;
        const rowOff = y * bw * 4;
        for (let x = 0; x < bw; x++) {
          const fx = x / bw;
          const nx = (x / shortSide) * freq + ox;
          // 3 rising pillar columns sculpted with domain-warped dust
          const p1 = Math.exp(-Math.pow((fx - 0.3) * 5.2, 2)) * Math.max(0, (fy - 0.18) * 1.4);
          const p2 = Math.exp(-Math.pow((fx - 0.54) * 4.5, 2)) * Math.max(0, (fy - 0.28) * 1.5);
          const p3 = Math.exp(-Math.pow((fx - 0.76) * 5.8, 2)) * Math.max(0, (fy - 0.42) * 1.6);
          const pillarMask = Math.min(1, p1 + p2 + p3);

          const gas = field.warpedFbm(nx, ny, 1.35, 5);
          const densityVal = Math.max(0, Math.min(1, gas * 0.72 + pillarMask * 0.65 - 0.26));
          // Ionized glowing rim along the boundary of dense dust pillars
          const rim = Math.exp(-Math.pow((densityVal - 0.48) * 9, 2));

          const base = sampleRamp(stops, densityVal);
          const r = base.r + rim * hiRgb.r * 0.72;
          const g = base.g + rim * hiRgb.g * 0.72;
          const b = base.b + rim * hiRgb.b * 0.72;

          const idx = rowOff + x * 4;
          data[idx] = Math.max(0, Math.min(255, r));
          data[idx + 1] = Math.max(0, Math.min(255, g));
          data[idx + 2] = Math.max(0, Math.min(255, b));
          data[idx + 3] = Math.round(Math.min(1, densityVal * 1.55 + rim * 0.6) * 255);
        }
      }
      bctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(buf, 0, 0, w, h);
      ctx.restore();
    }
  } else if (subtype === 2) {
    // --- Ringed Exoplanet & Lit Moons ---
    const r = unit * rng.range(0.22, 0.29);
    const ringTilt = rng.range(-0.42, 0.42);
    const lx = Math.cos(lightAngle);
    const ly = Math.sin(lightAngle);

    ctx.save();
    ctx.translate(cx, cy);

    // Back half of planetary ring system
    ctx.save();
    ctx.rotate(ringTilt);
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      if (t > 0.46 && t < 0.54) continue; // Cassini division gap
      const rx = r * (1.35 + t * 0.95);
      const ry = rx * 0.28;
      const col = i % 3 === 0 ? palette.accent : i % 2 === 0 ? palette.tertiary : palette.highlight;
      ctx.strokeStyle = hexToRgba(col, 0.22 + (1 - Math.abs(t - 0.4)) * 0.32);
      ctx.lineWidth = unit * rng.range(0.002, 0.006);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Planet sphere with atmospheric banding & terminator shadow
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    const baseSphere = ctx.createRadialGradient(lx * r * 0.55, ly * r * 0.55, r * 0.05, 0, 0, r * 1.35);
    baseSphere.addColorStop(0, palette.highlight);
    baseSphere.addColorStop(0.28, palette.accent);
    baseSphere.addColorStop(0.62, palette.primary);
    baseSphere.addColorStop(0.88, palette.bgMid);
    baseSphere.addColorStop(1, palette.bgDeep);
    ctx.fillStyle = baseSphere;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    // Swirling atmospheric cloud bands
    ctx.rotate(ringTilt);
    for (let b = -10; b <= 10; b++) {
      const by = (b / 10) * r;
      ctx.beginPath();
      for (let x = -r * 1.2; x <= r * 1.2; x += r * 0.08) {
        const dy = (field.fbm(x / r * 2.2, b * 0.45 + 3.1, 3, 0.5) - 0.5) * r * 0.18;
        if (x === -r * 1.2) ctx.moveTo(x, by + dy);
        else ctx.lineTo(x, by + dy);
      }
      ctx.strokeStyle = hexToRgba(b % 2 === 0 ? palette.highlight : palette.secondary, 0.22);
      ctx.lineWidth = r * rng.range(0.04, 0.11);
      ctx.stroke();
    }

    // Night-side terminator shadow
    ctx.rotate(-ringTilt);
    const shadow = ctx.createRadialGradient(-lx * r * 0.72, -ly * r * 0.72, r * 0.15, -lx * r * 0.35, -ly * r * 0.35, r * 1.3);
    shadow.addColorStop(0, hexToRgba(palette.bgDeep, 0.94));
    shadow.addColorStop(0.55, hexToRgba(palette.bgDeep, 0.55));
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();

    // Lit atmospheric Rayleigh limb glow
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.72);
    ctx.lineWidth = Math.max(2, unit * 0.003);
    ctx.beginPath();
    ctx.arc(0, 0, r, lightAngle - 1.3, lightAngle + 1.3);
    ctx.stroke();

    // Front half of planetary ring system
    ctx.save();
    ctx.rotate(ringTilt);
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      if (t > 0.46 && t < 0.54) continue;
      const rx = r * (1.35 + t * 0.95);
      const ry = rx * 0.28;
      const col = i % 3 === 0 ? palette.accent : i % 2 === 0 ? palette.tertiary : palette.highlight;
      ctx.strokeStyle = hexToRgba(col, 0.28 + (1 - Math.abs(t - 0.4)) * 0.38);
      ctx.lineWidth = unit * rng.range(0.002, 0.006);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();

    // Tiny companion crescent moon
    const mx = r * rng.pick([-1.45, 1.45]);
    const my = -r * rng.range(0.65, 1.15);
    const mr = r * 0.12;
    ctx.fillStyle = palette.bgDeep;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.highlight;
    ctx.lineWidth = Math.max(1.5, unit * 0.002);
    ctx.beginPath();
    ctx.arc(mx, my, mr, lightAngle - 1.1, lightAngle + 1.1);
    ctx.stroke();
    ctx.restore();
  } else {
    // --- Logarithmic Spiral Galaxy ---
    const maxR = unit * 0.48;
    const arms = rng.pick([2, 3, 4] as const);
    const twist = rng.range(3.2, 5.2);
    const tilt = rng.range(-0.65, 0.65);
    const squash = rng.range(0.45, 0.72);
    const starCount = Math.round(5200 * density);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);

    // Galactic core glow
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, maxR * 0.58);
    core.addColorStop(0, palette.highlight);
    core.addColorStop(0.24, hexToRgba(palette.accent, 0.78));
    core.addColorStop(0.58, hexToRgba(palette.primary, 0.34));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.scale(1, squash);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, maxR * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Thousands of spiral-arm stars & nebula knots
    for (let i = 0; i < starCount; i++) {
      const arm = i % arms;
      const t = Math.pow(rng.next(), 0.72);
      const r = t * maxR;
      const spread = (rng.next() + rng.next() - 1) * (0.28 + t * 0.62);
      const a = (arm / arms) * Math.PI * 2 + t * twist + spread;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * squash;

      const isKnot = rng.chance(0.06);
      const col =
        t < 0.22
          ? palette.highlight
          : isKnot
            ? palette.accent
            : rng.chance(0.55)
              ? palette.tertiary
              : palette.primary;
      const sr = unit * (isKnot ? rng.range(0.0025, 0.0065) : rng.range(0.0006, 0.002));
      ctx.fillStyle = hexToRgba(col, (1 - t * 0.62) * (isKnot ? 0.55 : 0.75));
      ctx.beginPath();
      ctx.arc(px, py, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  applyBloomPass(ctx, w, h, palette.isLight, palette.isLight ? 0.14 : 0.36, 26);
}
