import type { SeededRandom } from '../../prng';
import { hexToRgba } from '../../utils';
import type { WallpaperRecipe } from '../../wallpaperRecipe';
import { applyBloomPass, drawBaseBackdrop, type VectorField2D } from '../field';
import { hexToRgb, sampleRamp } from '../palettes';

/**
 * Trippy: psychedelic optical illusions, liquid-light distortion, and kinetic depth.
 * 4 multi-plane subjects: Kaleidoscopic Mandala, Liquid-Oil Melt,
 * Moiré Wormhole, and Chromatic Echoes.
 */
export function renderTrippy(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { palette, density, warpStrength, subtype } = recipe;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;

  drawBaseBackdrop(ctx, w, h, recipe);

  const ramp = [
    hexToRgb(palette.bgDeep),
    hexToRgb(palette.secondary),
    hexToRgb(palette.primary),
    hexToRgb(palette.tertiary),
    hexToRgb(palette.accent),
    hexToRgb(palette.highlight),
  ];

  if (subtype === 0) {
    // --- Kaleidoscopic Mandala: Dihedral Symmetry with Stained-Glass Eyes ---
    const folds = rng.pick([10, 12, 14, 16] as const);
    const maxR = Math.hypot(w, h) * 0.62;
    const baseRot = rng.range(0, Math.PI * 2);
    const sliceAngle = (Math.PI * 2) / folds;

    // Pre-generate organic control curves for one mirrored kaleidoscope wedge
    const petalLayers = rng.int(6, 9);
    const layerSpecs = Array.from({ length: petalLayers }, (_, idx) => {
      const t = (idx + 1) / petalLayers;
      return {
        rStart: maxR * (0.06 + t * 0.68),
        rEnd: maxR * (0.18 + t * 0.88),
        ctrlA: sliceAngle * rng.range(0.25, 0.85),
        ctrlB: sliceAngle * rng.range(0.1, 0.65),
        col: [palette.primary, palette.accent, palette.tertiary, palette.secondary][idx % 4],
        alpha: 0.42 + (1 - t) * 0.34,
        hasEye: idx % 2 === 1,
      };
    });

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(baseRot);

    for (let f = 0; f < folds; f++) {
      for (const mirror of [1, -1]) {
        ctx.save();
        ctx.rotate(f * sliceAngle);
        ctx.scale(1, mirror);

        for (const spec of layerSpecs) {
          const p0x = spec.rStart;
          const p0y = 0;
          const c1x = spec.rStart + (spec.rEnd - spec.rStart) * 0.42;
          const c1y = Math.sin(spec.ctrlA) * spec.rEnd * 0.55;
          const c2x = spec.rStart + (spec.rEnd - spec.rStart) * 0.78;
          const c2y = Math.sin(spec.ctrlB) * spec.rEnd * 0.36;
          const p1x = spec.rEnd;
          const p1y = 0;

          ctx.beginPath();
          ctx.moveTo(p0x, p0y);
          ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p1x, p1y);
          ctx.lineTo(p0x, p0y);
          ctx.closePath();

          const grad = ctx.createLinearGradient(p0x, 0, p1x, c1y);
          grad.addColorStop(0, hexToRgba(spec.col, spec.alpha));
          grad.addColorStop(0.7, hexToRgba(palette.accent, spec.alpha * 0.65));
          grad.addColorStop(1, hexToRgba(palette.bgDeep, 0.25));
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.strokeStyle = hexToRgba(palette.highlight, 0.42);
          ctx.lineWidth = Math.max(0.9, unit * 0.0014);
          ctx.stroke();

          // Psychedelic eye / jewel bead nested inside alternating petals
          if (spec.hasEye) {
            const ex = (spec.rStart + spec.rEnd) * 0.52;
            const ey = c1y * 0.36;
            const er = Math.max(3, (spec.rEnd - spec.rStart) * 0.14);
            ctx.beginPath();
            ctx.ellipse(ex, ey, er * 1.4, er * 0.75, 0.22, 0, Math.PI * 2);
            ctx.fillStyle = hexToRgba(palette.highlight, 0.72);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(ex, ey, er * 0.45, 0, Math.PI * 2);
            ctx.fillStyle = palette.bgDeep;
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // Radiant hypnotic core vortex
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, unit * 0.14);
    core.addColorStop(0, palette.highlight);
    core.addColorStop(0.4, hexToRgba(palette.accent, 0.85));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, unit * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (subtype === 1) {
    // --- Liquid-Oil Melt: 60s/70s Overhead Liquid Light Show Projection ---
    const maxDim = Math.max(w, h) > 2000 ? 1024 : 680;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const bw = Math.max(220, Math.round(w * scale));
    const bh = Math.max(220, Math.round(h * scale));

    const freq = rng.range(1.8, 2.9);
    const bandFreq = rng.range(5.5, 9.5);
    const phase = rng.range(0, 12);

    const buf = document.createElement('canvas');
    buf.width = bw;
    buf.height = bh;
    const bctx = buf.getContext('2d');
    if (bctx) {
      const img = bctx.createImageData(bw, bh);
      const data = img.data;
      const minSide = Math.min(bw, bh);

      for (let py = 0; py < bh; py++) {
        for (let px = 0; px < bw; px++) {
          const nx = (px / minSide) * freq;
          const ny = (py / minSide) * freq;
          const w1 = field.warpedFbm(nx + phase, ny + phase * 0.7, warpStrength * 1.35, 3);
          const w2 = field.warpedFbm(nx * 1.4 - phase, ny * 1.4 + w1 * 2.2, warpStrength, 2);

          // Psychedelic sine-folded oil slick contours
          const wave = 0.5 + 0.5 * Math.sin((w1 * 1.3 + w2 * 0.9) * Math.PI * bandFreq);
          const ridge = Math.pow(wave, 0.75);
          const sheen = Math.pow(Math.max(0, 1 - Math.abs(wave - 0.5) * 6.5), 2);

          const col = sampleRamp(ramp, Math.min(1, ridge * 0.88 + sheen * 0.35));
          const idx = (py * bw + px) * 4;
          data[idx] = col.r;
          data[idx + 1] = col.g;
          data[idx + 2] = col.b;
          data[idx + 3] = 255;
        }
      }
      bctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(buf, 0, 0, w, h);
      ctx.restore();
    }

    // Floating glossy oil globules with specular lens highlights
    const globCount = Math.round(rng.range(6, 11) * density);
    for (let i = 0; i < globCount; i++) {
      const gx = rng.range(0.12, 0.88) * w;
      const gy = rng.range(0.12, 0.88) * h;
      const gr = unit * rng.range(0.04, 0.14);
      const gPhase = rng.range(0, 20);

      ctx.save();
      ctx.beginPath();
      const segs = 44;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const wob = 1 + (field.fbm(Math.cos(a) * 1.2 + gPhase, Math.sin(a) * 1.2 + gPhase, 2, 0.5) - 0.5) * 0.42;
        const px = gx + Math.cos(a) * gr * wob;
        const py = gy + Math.sin(a) * gr * wob;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const og = ctx.createRadialGradient(
        gx - gr * 0.28,
        gy - gr * 0.28,
        gr * 0.05,
        gx,
        gy,
        gr * 1.25
      );
      og.addColorStop(0, hexToRgba(palette.highlight, 0.62));
      og.addColorStop(0.45, hexToRgba(i % 2 === 0 ? palette.accent : palette.primary, 0.42));
      og.addColorStop(1, hexToRgba(palette.bgDeep, 0.65));
      ctx.fillStyle = og;
      ctx.fill();
      ctx.strokeStyle = hexToRgba(palette.highlight, 0.55);
      ctx.lineWidth = Math.max(1.2, unit * 0.002);
      ctx.stroke();
      ctx.restore();
    }
  } else if (subtype === 2) {
    // --- Moiré Wormhole: Twisting Op-Art Vortex & Interference Grids ---
    const maxR = Math.hypot(w, h) * 0.72;
    const rings = rng.int(26, 36);
    const sectors = rng.pick([16, 20, 24, 28] as const);
    const twist = rng.range(2.2, 4.4) * rng.pick([-1, 1]);
    const driftX = rng.range(-0.08, 0.08) * unit;
    const driftY = rng.range(-0.08, 0.08) * unit;

    // 1. Twisting checkered op-art tunnel rings (outside in for clean perspective depth)
    for (let r = rings; r >= 1; r--) {
      const tOut = r / rings;
      const tIn = (r - 1) / rings;
      const radOut = Math.pow(tOut, 1.85) * maxR;
      const radIn = Math.pow(tIn, 1.85) * maxR;
      const ox = cx + driftX * (1 - tOut);
      const oy = cy + driftY * (1 - tOut);
      const rot = tOut * twist;

      for (let s = 0; s < sectors; s++) {
        const a0 = rot + (s / sectors) * Math.PI * 2;
        const a1 = rot + ((s + 1) / sectors) * Math.PI * 2;
        const isEven = (r + s) % 2 === 0;

        ctx.beginPath();
        ctx.arc(ox, oy, radOut, a0, a1);
        ctx.arc(ox, oy, radIn, a1, a0, true);
        ctx.closePath();

        const col = isEven
          ? sampleRamp(ramp, 0.2 + tOut * 0.75)
          : hexToRgb(palette.bgDeep);
        ctx.fillStyle = `rgba(${Math.round(col.r)},${Math.round(col.g)},${Math.round(col.b)},${(0.35 + tOut * 0.62).toFixed(3)})`;
        ctx.fill();
      }
    }

    // 2. Dual offset radial Moiré interference wireframes
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
    const moireOffsets: [number, number, string][] = [
      [-unit * 0.028, -unit * 0.018, palette.accent],
      [unit * 0.028, unit * 0.018, palette.primary],
    ];
    for (const [mx, my, col] of moireOffsets) {
      ctx.strokeStyle = hexToRgba(col, 0.34);
      ctx.lineWidth = Math.max(0.85, unit * 0.0012);
      for (let k = 1; k <= 24; k++) {
        const rr = (k / 24) * maxR * 0.92;
        ctx.beginPath();
        ctx.arc(cx + mx, cy + my, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Glowing vortex singularity center
    const core = ctx.createRadialGradient(cx + driftX, cy + driftY, 0, cx + driftX, cy + driftY, unit * 0.16);
    core.addColorStop(0, palette.highlight);
    core.addColorStop(0.35, hexToRgba(palette.accent, 0.78));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx + driftX, cy + driftY, unit * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // --- Chromatic Echoes: Analog Video-Feedback & Prism Trail Ribbons ---
    const echoes = Math.round(rng.range(20, 28) * density);
    const lobes = rng.pick([3, 4, 5, 6] as const);
    const maxR = unit * rng.range(0.42, 0.52);
    const twistStep = rng.range(0.055, 0.12) * rng.pick([-1, 1]);
    const driftAngle = rng.range(0, Math.PI * 2);
    const driftMag = unit * rng.range(0.004, 0.011);
    const phaseBase = rng.range(0, 12);

    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';

    for (let e = echoes; e >= 1; e--) {
      const t = e / echoes; // 1 = outer, 0 = inner
      const r = maxR * Math.pow(t, 0.85);
      const ex = cx + Math.cos(driftAngle + t * 2.2) * driftMag * e;
      const ey = cy + Math.sin(driftAngle + t * 2.2) * driftMag * e;
      const rot = e * twistStep;

      // Chromatic RGB/palette split: draw 3 slightly offset prism channels per echo
      const channels: [number, number, string][] = [
        [-unit * 0.006 * t, -unit * 0.004 * t, palette.primary],
        [0, 0, palette.accent],
        [unit * 0.006 * t, unit * 0.004 * t, palette.tertiary],
      ];

      for (const [ox, oy, col] of channels) {
        ctx.beginPath();
        const segs = 120;
        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          const harmonic =
            1 +
            0.22 * Math.sin(a * lobes + rot) +
            0.1 * Math.cos(a * (lobes * 2 - 1) - rot * 1.4) +
            (field.fbm(Math.cos(a) * 1.2 + phaseBase, Math.sin(a) * 1.2 + t * 2, 2, 0.5) - 0.5) * 0.24;
          const px = ex + ox + Math.cos(a) * r * harmonic;
          const py = ey + oy + Math.sin(a) * r * harmonic;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();

        ctx.strokeStyle = hexToRgba(col, 0.22 + (1 - t) * 0.42);
        ctx.lineWidth = Math.max(1, unit * (0.0014 + (1 - t) * 0.0022));
        ctx.stroke();

        if (ox === 0 && e % 4 === 0) {
          ctx.fillStyle = hexToRgba(col, 0.045);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  applyBloomPass(ctx, w, h, palette.isLight, palette.isLight ? 0.14 : 0.34, 24);
}
