import type { SeededRandom } from '../../prng';
import { hexToRgba } from '../../utils';
import type { WallpaperRecipe } from '../../wallpaperRecipe';
import { applyBloomPass, drawBaseBackdrop, type VectorField2D } from '../field';
import { hexToRgb, sampleRamp } from '../palettes';

/**
 * Mathematical: precision high-density generative mathematics.
 * 4 multi-plane subjects: Strange Attractor (260k+ log-density histogram),
 * Poincaré Hyperbolic Disk, Harmonograph Rose, and Julia Orbit Trap.
 */
export function renderMathematical(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  _field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { palette, density, subtype } = recipe;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;

  // Plane 1: Crisp editorial blueprint / darkroom backdrop
  drawBaseBackdrop(ctx, w, h, recipe);

  // Subtle architectural drafting grid & coordinate framing
  ctx.save();
  const gridCol = palette.isLight ? palette.ink : palette.highlight;
  ctx.strokeStyle = hexToRgba(gridCol, palette.isLight ? 0.055 : 0.045);
  ctx.lineWidth = Math.max(0.75, unit * 0.0008);
  const step = unit * 0.08;
  for (let x = cx % step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = cy % step; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  const ramp = palette.isLight
    ? [
        hexToRgb(palette.surface),
        hexToRgb(palette.tertiary),
        hexToRgb(palette.primary),
        hexToRgb(palette.secondary),
        hexToRgb(palette.ink),
      ]
    : [
        hexToRgb(palette.bgDeep),
        hexToRgb(palette.secondary),
        hexToRgb(palette.primary),
        hexToRgb(palette.accent),
        hexToRgb(palette.highlight),
      ];

  if (subtype === 0) {
    // --- Strange Attractor (Clifford / de Jong) with 280k+ Log-Density Mapping ---
    const is4K = Math.max(w, h) > 2000;
    const maxDim = is4K ? 1400 : 900;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const bw = Math.max(240, Math.round(w * scale));
    const bh = Math.max(240, Math.round(h * scale));
    const hist = new Float32Array(bw * bh);

    // Curated chaotic parameter basins that reliably produce intricate silk folds
    const presets: readonly [number, number, number, number][] = [
      [-1.7, 1.8, -0.9, -0.4],
      [-1.4, 1.6, 1.0, 0.7],
      [1.7, 1.7, 0.6, 1.2],
      [-1.8, -2.0, -0.5, -0.9],
      [1.5, -1.8, 1.6, 0.9],
      [-1.24, -1.25, -1.82, -1.91],
    ];
    const base = rng.pick(presets);
    let a = base[0] + rng.range(-0.12, 0.12);
    let b = base[1] + rng.range(-0.12, 0.12);
    let c = base[2] + rng.range(-0.12, 0.12);
    let d = base[3] + rng.range(-0.12, 0.12);
    const useDeJong = rng.chance(0.45);
    const rot = rng.range(0, Math.PI * 2);
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    // Warm-up + bounding box probe with automatic fallback if perturbed basin collapses
    let x = 0.1;
    let y = 0.1;
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    const stepAttractor = () => {
      if (useDeJong) {
        const nx = Math.sin(a * y) - Math.cos(b * x);
        const ny = Math.sin(c * x) - Math.cos(d * y);
        x = nx;
        y = ny;
      } else {
        const nx = Math.sin(a * y) + c * Math.cos(a * x);
        const ny = Math.sin(b * x) + d * Math.cos(b * y);
        x = nx;
        y = ny;
      }
    };

    const probeBounds = () => {
      x = 0.1;
      y = 0.1;
      minX = 1e9;
      maxX = -1e9;
      minY = 1e9;
      maxY = -1e9;
      for (let i = 0; i < 4000; i++) {
        stepAttractor();
        if (i > 200) {
          const rx = x * cosR - y * sinR;
          const ry = x * sinR + y * cosR;
          if (rx < minX) minX = rx;
          if (rx > maxX) maxX = rx;
          if (ry < minY) minY = ry;
          if (ry > maxY) maxY = ry;
        }
      }
    };

    probeBounds();
    if (maxX - minX < 0.4 || maxY - minY < 0.4) {
      [a, b, c, d] = base;
      probeBounds();
    }

    const spanX = Math.max(0.5, maxX - minX);
    const spanY = Math.max(0.5, maxY - minY);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const fitScale = (Math.min(bw, bh) * 0.78) / Math.max(spanX, spanY);
    const bcx = recipe.anchorX * bw;
    const bcy = recipe.anchorY * bh;

    const iterations = Math.round(280_000 * density);
    let maxCount = 1;
    for (let i = 0; i < iterations; i++) {
      stepAttractor();
      const rx = x * cosR - y * sinR;
      const ry = x * sinR + y * cosR;
      const px = Math.floor(bcx + (rx - midX) * fitScale);
      const py = Math.floor(bcy + (ry - midY) * fitScale);
      if (px >= 0 && px < bw && py >= 0 && py < bh) {
        const idx = py * bw + px;
        const v = hist[idx] + 1;
        hist[idx] = v;
        if (v > maxCount) maxCount = v;
      }
    }

    const buf = document.createElement('canvas');
    buf.width = bw;
    buf.height = bh;
    const bctx = buf.getContext('2d');
    if (bctx) {
      const img = bctx.createImageData(bw, bh);
      const data = img.data;
      const logMax = Math.log(1 + maxCount);

      for (let i = 0; i < hist.length; i++) {
        const count = hist[i];
        if (count <= 0) continue;
        const t = Math.pow(Math.log(1 + count) / logMax, 0.72);
        const col = sampleRamp(ramp, Math.min(1, t * 1.08));
        const p = i * 4;
        data[p] = col.r;
        data[p + 1] = col.g;
        data[p + 2] = col.b;
        data[p + 3] = Math.min(255, Math.round(Math.pow(t, 0.55) * 255));
      }
      bctx.putImageData(img, 0, 0);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(buf, 0, 0, w, h);
      ctx.restore();
    }

    // Precision crosshair & orbital ring annotations
    ctx.save();
    ctx.strokeStyle = hexToRgba(palette.highlight, palette.isLight ? 0.25 : 0.16);
    ctx.lineWidth = Math.max(1, unit * 0.0012);
    ctx.beginPath();
    ctx.arc(cx, cy, unit * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (subtype === 1) {
    // --- Poincaré Hyperbolic Disk: Orthogonal Geodesic Tessellation ---
    const R = unit * rng.range(0.36, 0.42);
    const pSym = rng.pick([5, 6, 7, 8] as const);
    const tiers = rng.int(4, 5);
    const baseRot = rng.range(0, Math.PI * 2);

    // Luminous disk interior fill
    const diskGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    diskGrad.addColorStop(0, hexToRgba(palette.accent, palette.isLight ? 0.18 : 0.26));
    diskGrad.addColorStop(0.55, hexToRgba(palette.primary, palette.isLight ? 0.12 : 0.18));
    diskGrad.addColorStop(1, hexToRgba(palette.bgDeep, 0.72));
    ctx.fillStyle = diskGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Clip to Poincaré unit disk
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // Helper: draw hyperbolic geodesic circle orthogonal to boundary disk (cx, cy, R)
    // For an orthogonal circle centered at distance D > R from origin, radius r = sqrt(D^2 - R^2)
    for (let tier = 0; tier < tiers; tier++) {
      const count = pSym * Math.pow(2, Math.min(tier, 3));
      const dFactor = 1.08 + Math.pow(tier / tiers, 1.35) * 1.45;
      const D = R * dFactor;
      const rOrtho = Math.sqrt(Math.max(1, D * D - R * R));
      const phase = baseRot + (tier % 2 === 0 ? 0 : Math.PI / count);

      for (let i = 0; i < count; i++) {
        const a = phase + (i / count) * Math.PI * 2;
        const ox = cx + Math.cos(a) * D;
        const oy = cy + Math.sin(a) * D;

        ctx.beginPath();
        ctx.arc(ox, oy, rOrtho, 0, Math.PI * 2);

        const col = tier % 2 === 0 ? palette.primary : palette.tertiary;
        if (i % 2 === 0) {
          ctx.fillStyle = hexToRgba(col, (palette.isLight ? 0.14 : 0.16) * (1 - tier * 0.14));
          ctx.fill();
        }
        ctx.strokeStyle = hexToRgba(
          tier === 0 ? palette.highlight : palette.accent,
          0.62 - tier * 0.1
        );
        ctx.lineWidth = Math.max(0.85, unit * (0.0022 - tier * 0.00032));
        ctx.stroke();
      }
    }

    // Hyperbolic diameters through the origin
    for (let i = 0; i < pSym; i++) {
      const a = baseRot + (i / pSym) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(a) * R, cy - Math.sin(a) * R);
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.strokeStyle = hexToRgba(palette.highlight, 0.28);
      ctx.lineWidth = Math.max(0.9, unit * 0.0012);
      ctx.stroke();
    }
    ctx.restore();

    // Ornate outer boundary ring & degree ticks
    ctx.save();
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.78);
    ctx.lineWidth = Math.max(1.8, unit * 0.0028);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba(palette.accent, 0.42);
    ctx.lineWidth = Math.max(1, unit * 0.0012);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.045, 0, Math.PI * 2);
    ctx.stroke();

    const ticks = 72;
    for (let t = 0; t < ticks; t++) {
      const a = (t / ticks) * Math.PI * 2;
      const major = t % 6 === 0;
      const r0 = R * 1.015;
      const r1 = R * (major ? 1.065 : 1.038);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.strokeStyle = hexToRgba(palette.highlight, major ? 0.55 : 0.24);
      ctx.lineWidth = Math.max(0.8, unit * (major ? 0.0015 : 0.0009));
      ctx.stroke();
    }
    ctx.restore();
  } else if (subtype === 2) {
    // --- Harmonograph Rose: Damped Multi-Pendulum Interference Ribbons ---
    const R = unit * rng.range(0.36, 0.42);
    const f1 = rng.pick([2, 3, 4, 5] as const) + rng.range(-0.018, 0.018);
    const f2 = rng.pick([3, 4, 5, 6] as const) + rng.range(-0.018, 0.018);
    const f3 = rng.pick([2, 3, 5] as const) + rng.range(-0.015, 0.015);
    const f4 = rng.pick([3, 4, 6] as const) + rng.range(-0.015, 0.015);
    const p1 = rng.range(0, Math.PI * 2);
    const p2 = rng.range(0, Math.PI * 2);
    const p3 = rng.range(0, Math.PI * 2);
    const p4 = rng.range(0, Math.PI * 2);
    const d1 = rng.range(0.0035, 0.0075);
    const d2 = rng.range(0.0035, 0.0075);

    // Faint golden-ratio construction circles behind the harmonograph
    ctx.save();
    for (let k = 1; k <= 4; k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * (k / 4), 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(palette.highlight, palette.isLight ? 0.14 : 0.09);
      ctx.lineWidth = Math.max(0.8, unit * 0.001);
      ctx.stroke();
    }
    ctx.restore();

    const totalSteps = Math.round(9500 * density);
    const dt = 0.014;
    const chunk = 180;

    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let start = 0; start < totalSteps; start += chunk) {
      const frac = start / totalSteps;
      const col = sampleRamp(ramp, 0.25 + frac * 0.72);
      ctx.beginPath();
      for (let i = start; i <= Math.min(totalSteps, start + chunk); i++) {
        const t = i * dt;
        const env1 = Math.exp(-d1 * t);
        const env2 = Math.exp(-d2 * t);
        const x =
          cx +
          R * 0.52 * (Math.sin(t * f1 + p1) * env1 + Math.sin(t * f2 + p2) * env2);
        const y =
          cy +
          R * 0.52 * (Math.sin(t * f3 + p3) * env1 + Math.sin(t * f4 + p4) * env2);
        if (i === start) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${Math.round(col.r)},${Math.round(col.g)},${Math.round(col.b)},${(0.32 + (1 - frac) * 0.35).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.85, unit * (0.0016 - frac * 0.0005));
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // --- Julia Orbit Trap: Filigree Fractal with Cross & Ring Traps ---
    const maxDim = Math.max(w, h) > 2000 ? 1200 : 760;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const bw = Math.max(240, Math.round(w * scale));
    const bh = Math.max(240, Math.round(h * scale));

    // Curated aesthetically rich Julia constants
    const julias: readonly [number, number][] = [
      [-0.7269, 0.1889],
      [-0.8, 0.156],
      [0.285, 0.01],
      [-0.4, 0.6],
      [-0.835, -0.2321],
      [-0.70176, -0.3842],
    ];
    const [jr, ji] = rng.pick(julias);
    const cRe = jr + rng.range(-0.018, 0.018);
    const cIm = ji + rng.range(-0.018, 0.018);
    const zoom = rng.range(1.35, 1.75);
    const rot = rng.range(0, Math.PI * 2);
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const maxIter = 76;

    const buf = document.createElement('canvas');
    buf.width = bw;
    buf.height = bh;
    const bctx = buf.getContext('2d');
    if (bctx) {
      const img = bctx.createImageData(bw, bh);
      const data = img.data;
      const minSide = Math.min(bw, bh);
      const bcx = recipe.anchorX * bw;
      const bcy = recipe.anchorY * bh;

      for (let py = 0; py < bh; py++) {
        for (let px = 0; px < bw; px++) {
          const nx = ((px - bcx) / (minSide * 0.5)) * zoom;
          const ny = ((py - bcy) / (minSide * 0.5)) * zoom;
          let zr = nx * cosR - ny * sinR;
          let zi = nx * sinR + ny * cosR;

          let minCross = 1e6;
          let minRing = 1e6;
          let iter = 0;

          while (iter < maxIter && zr * zr + zi * zi < 16) {
            const nr = zr * zr - zi * zi + cRe;
            zi = 2 * zr * zi + cIm;
            zr = nr;

            const dCross = Math.min(Math.abs(zr), Math.abs(zi));
            if (dCross < minCross) minCross = dCross;
            const dRing = Math.abs(Math.sqrt(zr * zr + zi * zi) - 0.85);
            if (dRing < minRing) minRing = dRing;
            iter++;
          }

          const trapVal = Math.min(minCross * 1.4, minRing * 1.8);
          const trapGlow = Math.exp(-trapVal * 3.8);
          const smoothIter =
            iter < maxIter
              ? (iter + 1 - Math.log2(Math.log2(Math.max(2, zr * zr + zi * zi)))) / maxIter
              : 0;

          const tone = Math.min(1, smoothIter * 0.65 + trapGlow * 0.72);
          const col = sampleRamp(ramp, tone);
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
  }

  applyBloomPass(ctx, w, h, palette.isLight, palette.isLight ? 0.14 : 0.3, 22);
}
