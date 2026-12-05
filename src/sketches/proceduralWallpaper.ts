import p5 from 'p5';
import { createPrng, type SeededRandom } from './prng';
import { CANVAS_SURFACE_HEX, formatTimestamp } from './utils';
import {
  buildWallpaperRecipe,
  describeRecipe,
  hexToRgba,
  type PatternStyle,
  type WallpaperRecipe,
} from './wallpaperRecipe';

export type AspectRatio = 'square' | '9:16' | '16:9';

const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  square: { width: 2880, height: 2880 },
  '9:16': { width: 2160, height: 3840 },
  '16:9': { width: 3840, height: 2160 },
};

const DEFAULT_MESSAGE = 'Seed-driven generative wallpaper.';

/** Marching Squares edge lookup (0=top, 1=right, 2=bottom, 3=left). */
const MARCHING_SEGMENTS: Record<number, [number, number][]> = {
  1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 5: [[3, 0], [2, 1]],
  6: [[0, 2]], 7: [[3, 0]], 8: [[3, 0]], 9: [[0, 2]], 10: [[3, 2], [0, 1]],
  11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]],
};

function drawAtmosphere(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, gradientAngle, atmosphere } = recipe;

  // Base angled linear gradient
  const halfDiag = Math.hypot(w, h) * 0.52;
  const dx = Math.cos(gradientAngle) * halfDiag;
  const dy = Math.sin(gradientAngle) * halfDiag;
  const grad = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (atmosphere === 'aura') {
    const count = rng.int(4, 6);
    for (let i = 0; i < count; i++) {
      const bx = rng.range(0.08, 0.92) * w;
      const by = rng.range(0.08, 0.92) * h;
      const r = rng.range(0.32, 0.72) * unit;
      const col = rng.pick(palette.colors);
      const a = palette.isLight ? rng.range(0.12, 0.22) : rng.range(0.16, 0.3);
      const rad = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      rad.addColorStop(0, hexToRgba(col, a));
      rad.addColorStop(0.55, hexToRgba(col, a * 0.35));
      rad.addColorStop(1, hexToRgba(col, 0));
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    }
  } else if (atmosphere === 'spotlight') {
    const sx = recipe.anchorX * w;
    const sy = recipe.anchorY * h;
    const r = Math.hypot(w, h) * rng.range(0.45, 0.7);
    const col = rng.chance(0.5) ? palette.accent : palette.colors[1];
    const a = palette.isLight ? 0.22 : 0.34;
    const spot = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    spot.addColorStop(0, hexToRgba(col, a));
    spot.addColorStop(0.45, hexToRgba(palette.colors[0], a * 0.4));
    spot.addColorStop(1, hexToRgba(col, 0));
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);
  } else if (atmosphere === 'ridges') {
    const layers = rng.int(5, 7);
    const stepX = Math.max(12, Math.floor(w / 180));
    for (let l = 0; l < layers; l++) {
      const t = l / Math.max(1, layers - 1);
      const baseY = h * (0.28 + t * 0.56);
      const amp = unit * (0.12 - t * 0.045);
      const freq = recipe.noiseScale * (0.45 + t * 0.35);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + stepX; x += stepX) {
        const n = p.noise((x / unit) * freq + l * 3.7, l * 1.9);
        ctx.lineTo(x, baseY + (n - 0.5) * 2 * amp);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(palette.colors[l % palette.colors.length], (palette.isLight ? 0.12 : 0.16) + t * 0.28);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(palette.accent, 0.2);
      ctx.lineWidth = Math.max(1.5, unit * 0.0012);
      ctx.stroke();
    }
  }
}

function drawFlowField(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, noiseScale, density } = recipe;
  const count = Math.round(520 * density);
  const steps = rng.int(34, 56);
  const stepLen = unit * rng.range(0.008, 0.014);
  const angleRange = Math.PI * rng.range(2.2, 4.4);
  const fieldScale = (noiseScale * 0.55) / unit;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < count; i++) {
    let x = rng.range(-0.08, 1.08) * w;
    let y = rng.range(-0.08, 1.08) * h;
    const col = rng.chance(0.16) ? palette.accent : rng.pick(palette.colors);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < steps; s++) {
      const a = p.noise(x * fieldScale, y * fieldScale) * angleRange;
      x += Math.cos(a) * stepLen;
      y += Math.sin(a) * stepLen;
      ctx.lineTo(x, y);
      if (x < -w * 0.15 || x > w * 1.15 || y < -h * 0.15 || y > h * 1.15) break;
    }
    ctx.strokeStyle = hexToRgba(col, rng.range(0.16, 0.4));
    ctx.lineWidth = unit * rng.range(0.0012, 0.0044);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTopoContours(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, noiseScale, density } = recipe;
  const cols = 96;
  const rows = Math.max(54, Math.round(cols * (h / w)));
  const cellW = w / cols;
  const cellH = h / rows;
  const stride = cols + 1;
  const field = new Float32Array(stride * (rows + 1));
  const freq = noiseScale * 0.85;
  const ox = rng.range(0, 50);
  const oy = rng.range(0, 50);

  for (let r = 0; r <= rows; r++) {
    const ny = ((r * cellH) / unit) * freq + oy;
    for (let c = 0; c <= cols; c++) {
      field[r * stride + c] = p.noise(((c * cellW) / unit) * freq + ox, ny);
    }
  }

  const levels = Math.round(12 * density);
  const interp = (a: number, b: number, lvl: number): number =>
    Math.abs(b - a) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, (lvl - a) / (b - a)));

  ctx.save();
  ctx.lineCap = 'round';
  for (let li = 0; li < levels; li++) {
    const lvl = 0.2 + (li / Math.max(1, levels - 1)) * 0.62;
    const isIdx = li % 3 === 0;
    const col = isIdx ? palette.accent : palette.colors[li % palette.colors.length];
    ctx.beginPath();

    for (let r = 0; r < rows; r++) {
      const y0 = r * cellH;
      const y1 = y0 + cellH;
      const r0 = r * stride;
      const r1 = r0 + stride;
      for (let c = 0; c < cols; c++) {
        const tl = field[r0 + c];
        const tr = field[r0 + c + 1];
        const br = field[r1 + c + 1];
        const bl = field[r1 + c];
        const state = (tl >= lvl ? 8 : 0) | (tr >= lvl ? 4 : 0) | (br >= lvl ? 2 : 0) | (bl >= lvl ? 1 : 0);
        const segs = MARCHING_SEGMENTS[state];
        if (!segs) continue;

        const x0 = c * cellW;
        const x1 = x0 + cellW;
        const pt = (e: number): [number, number] =>
          e === 0 ? [x0 + interp(tl, tr, lvl) * cellW, y0] :
          e === 1 ? [x1, y0 + interp(tr, br, lvl) * cellH] :
          e === 2 ? [x0 + interp(bl, br, lvl) * cellW, y1] :
                    [x0, y0 + interp(tl, bl, lvl) * cellH];

        for (const [e1, e2] of segs) {
          const [px1, py1] = pt(e1);
          const [px2, py2] = pt(e2);
          ctx.moveTo(px1, py1);
          ctx.lineTo(px2, py2);
        }
      }
    }

    ctx.strokeStyle = hexToRgba(col, isIdx ? 0.7 : 0.36);
    ctx.lineWidth = unit * (isIdx ? 0.0024 : 0.0012);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGeometricGrid(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, density } = recipe;
  const cell = unit / Math.max(7, Math.round(10 * density));
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const sx = (w - cols * cell) / 2;
  const sy = (h - rows * cell) / 2;
  const gap = cell * 0.08;

  ctx.save();
  ctx.lineCap = 'round';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const n = p.noise(c * 0.24, r * 0.24);
      if (n < 0.26) continue;

      const x = sx + c * cell + gap;
      const y = sy + r * cell + gap;
      const s = cell - gap * 2;
      const col = n > 0.72 ? palette.accent : palette.colors[(c + r) % palette.colors.length];
      ctx.fillStyle = hexToRgba(col, 0.18 + n * 0.34);
      ctx.strokeStyle = hexToRgba(col, 0.52);
      ctx.lineWidth = Math.max(2, unit * 0.0016);

      const roll = rng.int(0, 3);
      if (roll === 0) {
        const corner = rng.int(0, 3);
        const cx = corner === 1 || corner === 2 ? x + s : x;
        const cy = corner === 2 || corner === 3 ? y + s : y;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, s, corner * (Math.PI / 2), (corner + 1) * (Math.PI / 2));
        ctx.closePath();
        ctx.fill();
      } else if (roll === 1) {
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2, s * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2, s * 0.22, 0, Math.PI * 2);
        ctx.stroke();
      } else if (roll === 2) {
        const flip = rng.chance(0.5);
        ctx.beginPath();
        ctx.moveTo(flip ? x : x + s, y);
        ctx.lineTo(x + s, flip ? y : y + s);
        ctx.lineTo(x, y + s);
        ctx.closePath();
        ctx.fill();
      } else {
        const horiz = rng.chance(0.5);
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const off = (k + 0.5) * (s / 4);
          if (horiz) {
            ctx.moveTo(x, y + off);
            ctx.lineTo(x + s, y + off);
          } else {
            ctx.moveTo(x + off, y);
            ctx.lineTo(x + off, y + s);
          }
        }
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawWaveRibbons(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, noiseScale, density } = recipe;
  const count = Math.round(18 * density);
  const stepX = Math.max(14, Math.floor(w / 160));
  const freq = rng.range(1.2, 3.2);

  ctx.save();
  for (let i = 0; i < count; i++) {
    const cy = h * (0.08 + (i / Math.max(1, count - 1)) * 0.84);
    const amp = unit * rng.range(0.05, 0.14);
    const thick = unit * rng.range(0.018, 0.055);
    const phase = rng.range(0, Math.PI * 2);
    const col = i % 5 === 0 ? palette.accent : palette.colors[i % palette.colors.length];
    const alpha = rng.range(0.12, 0.27);
    const top: [number, number][] = [];
    const bot: [number, number][] = [];

    for (let x = -stepX; x <= w + stepX; x += stepX) {
      const u = x / w;
      const y = cy + Math.sin(u * Math.PI * 2 * freq + phase) * amp * 0.45 + (p.noise(u * noiseScale, i * 0.35) - 0.5) * 2 * amp;
      const lt = thick * (0.55 + p.noise(u * noiseScale * 1.4, i * 0.7 + 20) * 0.9);
      top.push([x, y - lt / 2]);
      bot.push([x, y + lt / 2]);
    }

    ctx.beginPath();
    top.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    for (let j = bot.length - 1; j >= 0; j--) ctx.lineTo(bot[j][0], bot[j][1]);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(col, alpha);
    ctx.fill();

    ctx.beginPath();
    top.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.strokeStyle = hexToRgba(col, Math.min(0.8, alpha * 2.2));
    ctx.lineWidth = Math.max(1.5, unit * 0.0012);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpiralVortex(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;
  const maxR = Math.hypot(w, h) * 0.78;
  const { palette, density, noiseScale } = recipe;
  const arms = Math.round(14 * density);
  const twist = rng.range(1.6, 3.8) * (rng.chance(0.5) ? 1 : -1);

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < arms; i++) {
    const baseAngle = (i / arms) * Math.PI * 2;
    const col = i % 4 === 0 ? palette.accent : palette.colors[i % palette.colors.length];
    ctx.beginPath();
    for (let s = 0; s <= 90; s++) {
      const t = s / 90;
      const r = t * maxR;
      const wobble = (p.noise(t * noiseScale * 1.4, i * 0.4) - 0.5) * 0.55;
      const a = baseAngle + t * twist + wobble;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = hexToRgba(col, rng.range(0.24, 0.56));
    ctx.lineWidth = unit * rng.range(0.0015, 0.0042);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCrystalline(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, density, noiseScale } = recipe;
  const cols = Math.max(8, Math.round(11 * density));
  const rows = Math.max(6, Math.round(cols * (h / w)));
  const cellW = w / cols;
  const cellH = h / rows;

  // Jittered mesh vertices
  const pts: [number, number][][] = [];
  for (let r = 0; r <= rows; r++) {
    const row: [number, number][] = [];
    for (let c = 0; c <= cols; c++) {
      const jx = c === 0 || c === cols ? 0 : rng.range(-0.38, 0.38) * cellW;
      const jy = r === 0 || r === rows ? 0 : rng.range(-0.38, 0.38) * cellH;
      row.push([c * cellW + jx, r * cellH + jy]);
    }
    pts.push(row);
  }

  ctx.save();
  ctx.lineJoin = 'round';
  const drawTri = (a: [number, number], b: [number, number], c: [number, number]): void => {
    const mx = (a[0] + b[0] + c[0]) / 3;
    const my = (a[1] + b[1] + c[1]) / 3;
    const n = p.noise((mx / unit) * noiseScale, (my / unit) * noiseScale);
    const col = n > 0.72 ? palette.accent : palette.colors[Math.floor(n * palette.colors.length) % palette.colors.length];
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(col, 0.1 + n * 0.28);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(palette.ink, palette.isLight ? 0.14 : 0.16);
    ctx.lineWidth = Math.max(1, unit * 0.0009);
    ctx.stroke();
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tl = pts[r][c];
      const tr = pts[r][c + 1];
      const br = pts[r + 1][c + 1];
      const bl = pts[r + 1][c];
      if (rng.chance(0.5)) {
        drawTri(tl, tr, br);
        drawTri(tl, br, bl);
      } else {
        drawTri(tl, tr, bl);
        drawTri(tr, br, bl);
      }
    }
  }
  ctx.restore();
}

function drawHorizonStrata(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const { palette, density, noiseScale } = recipe;
  const bands = Math.max(6, Math.round(9 * density));
  const stepX = Math.max(16, Math.floor(w / 140));

  ctx.save();
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const y0 = h * t0;
    const y1 = h * t1;
    const col = i === Math.floor(bands * 0.55) ? palette.accent : palette.colors[i % palette.colors.length];
    const alpha = rng.range(0.18, 0.42);
    const waveAmp = unit * rng.range(0.012, 0.038);

    ctx.beginPath();
    ctx.moveTo(0, y1 + waveAmp * 2);
    for (let x = 0; x <= w + stepX; x += stepX) {
      const n = p.noise((x / unit) * noiseScale * 0.7, i * 1.3);
      ctx.lineTo(x, y0 + (n - 0.5) * 2 * waveAmp);
    }
    ctx.lineTo(w, y1 + waveAmp * 2);
    ctx.closePath();

    const bandGrad = ctx.createLinearGradient(0, y0, 0, y1 + waveAmp * 2);
    bandGrad.addColorStop(0, hexToRgba(col, alpha));
    bandGrad.addColorStop(1, hexToRgba(col, alpha * 0.25));
    ctx.fillStyle = bandGrad;
    ctx.fill();
  }
  ctx.restore();
}

const PATTERN_RENDERERS: Record<
  PatternStyle,
  (p: p5, ctx: CanvasRenderingContext2D, recipe: WallpaperRecipe, rng: SeededRandom) => void
> = {
  'flow-field': drawFlowField,
  'topo-contours': drawTopoContours,
  'geometric-grid': drawGeometricGrid,
  'wave-ribbons': drawWaveRibbons,
  'spiral-vortex': drawSpiralVortex,
  crystalline: drawCrystalline,
  'horizon-strata': drawHorizonStrata,
};

function drawMotif(
  p: p5,
  ctx: CanvasRenderingContext2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  if (recipe.motif === 'none') return;

  const { width: w, height: h } = p;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;
  const { palette } = recipe;

  ctx.save();
  if (recipe.motif === 'celestial') {
    const r = unit * rng.range(0.11, 0.2);
    const glow = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 2.4);
    glow.addColorStop(0, hexToRgba(palette.accent, palette.isLight ? 0.25 : 0.36));
    glow.addColorStop(1, hexToRgba(palette.accent, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2);
    ctx.fill();

    const disc = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    disc.addColorStop(0, palette.accent);
    disc.addColorStop(1, palette.colors[0]);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    if (rng.chance(0.5)) {
      ctx.fillStyle = hexToRgba(palette.bgStart, 0.9);
      ctx.beginPath();
      ctx.arc(cx + r * 0.34, cy - r * 0.14, r * 0.88, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.translate(cx, cy);
      ctx.rotate(rng.range(-0.5, 0.5));
      ctx.strokeStyle = hexToRgba(palette.ink, 0.55);
      ctx.lineWidth = Math.max(2, unit * 0.002);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.65, r * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (recipe.motif === 'orbits') {
    const rings = rng.int(4, 7);
    const maxR = unit * rng.range(0.32, 0.46);
    for (let i = 1; i <= rings; i++) {
      const r = (i / rings) * maxR;
      const start = rng.range(0, Math.PI * 2);
      const span = rng.chance(0.45) ? Math.PI * 2 : rng.range(Math.PI * 0.65, Math.PI * 1.65);
      ctx.strokeStyle = hexToRgba(i === rings ? palette.accent : palette.ink, 0.38);
      ctx.lineWidth = Math.max(1.5, unit * (i === rings ? 0.0022 : 0.0013));
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, start + span);
      ctx.stroke();

      if (rng.chance(0.75)) {
        const a = start + rng.range(0, span);
        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, unit * rng.range(0.005, 0.011), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (recipe.motif === 'constellation') {
    const count = rng.int(26, 40);
    const maxDist = unit * 0.24;
    const nodes = Array.from({ length: count }, () => ({
      x: rng.range(0.08, 0.92) * w,
      y: rng.range(0.08, 0.92) * h,
      r: unit * rng.range(0.003, 0.0075),
    }));

    ctx.lineWidth = Math.max(1.2, unit * 0.001);
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        if (d < maxDist) {
          ctx.strokeStyle = hexToRgba(palette.ink, (1 - d / maxDist) * 0.42);
          ctx.beginPath();
          ctx.moveTo(nodes[i].x, nodes[i].y);
          ctx.lineTo(nodes[j].x, nodes[j].y);
          ctx.stroke();
        }
      }
    }
    for (const n of nodes) {
      ctx.fillStyle = rng.chance(0.3) ? palette.accent : palette.ink;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (recipe.motif === 'prism') {
    const shards = rng.int(3, 5);
    const baseR = unit * rng.range(0.14, 0.24);
    for (let i = 0; i < shards; i++) {
      const ox = cx + rng.range(-0.1, 0.1) * unit;
      const oy = cy + rng.range(-0.1, 0.1) * unit;
      const rx = baseR * rng.range(0.55, 1.15);
      const ry = baseR * rng.range(0.75, 1.35);
      const rot = rng.range(-0.4, 0.4);
      const col = i === 0 ? palette.accent : palette.colors[i % palette.colors.length];

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.lineTo(rx, 0);
      ctx.lineTo(0, ry);
      ctx.lineTo(-rx, 0);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(col, 0.22);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(palette.ink, 0.52);
      ctx.lineWidth = Math.max(1.8, unit * 0.0018);
      ctx.stroke();
      ctx.restore();
    }
  } else if (recipe.motif === 'portal') {
    const archW = unit * rng.range(0.28, 0.38);
    const archH = unit * rng.range(0.42, 0.56);
    const layers = rng.int(3, 5);
    for (let i = 0; i < layers; i++) {
      const scale = 1 - i * 0.15;
      const rw = (archW * scale) / 2;
      const rh = (archH * scale) / 2;
      ctx.beginPath();
      ctx.arc(cx, cy - rh + rw, rw, Math.PI, 0);
      ctx.lineTo(cx + rw, cy + rh);
      ctx.lineTo(cx - rw, cy + rh);
      ctx.closePath();
      if (i === layers - 1) {
        ctx.fillStyle = hexToRgba(palette.accent, 0.22);
        ctx.fill();
      }
      ctx.strokeStyle = hexToRgba(i === 0 ? palette.accent : palette.ink, 0.52 - i * 0.06);
      ctx.lineWidth = Math.max(1.8, unit * 0.002);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function mountProceduralWallpaper(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  // Reusable 256x256 offscreen grain tile (avoids reallocating canvas per redraw)
  const grainTile = document.createElement('canvas');
  grainTile.width = 256;
  grainTile.height = 256;
  const grainCtx = grainTile.getContext('2d');
  const grainImgData = grainCtx?.createImageData(256, 256) ?? null;

  const drawFinish = (
    p: p5,
    ctx: CanvasRenderingContext2D,
    recipe: WallpaperRecipe,
    rng: SeededRandom
  ): void => {
    const { width: w, height: h } = p;
    const maxR = Math.hypot(w, h) * 0.55;
    const vig = ctx.createRadialGradient(w / 2, h / 2, maxR * 0.35, w / 2, h / 2, maxR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${recipe.vignetteStrength.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    if (grainCtx && grainImgData) {
      const data = grainImgData.data;
      const alpha = recipe.grainAlpha;
      for (let i = 0; i < data.length; i += 4) {
        const v = rng.int(0, 255);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = alpha;
      }
      grainCtx.putImageData(grainImgData, 0, 0);
      const pat = ctx.createPattern(grainTile, 'repeat');
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, h);
      }
    }
  };

  return new p5((p: p5) => {
    let currentAspect: AspectRatio = 'square';
    let currentSeed = '';
    let inputTimer: number | null = null;

    const aspectRadios = document.querySelectorAll<HTMLInputElement>('input[name="aspectRatio"]');
    const seedInput = document.getElementById('seedInput') as HTMLInputElement | null;
    const randomizeBtn = document.getElementById('randomizeBtn') as HTMLButtonElement | null;
    const saveBtn = document.getElementById('savePNG') as HTMLButtonElement | null;
    const messageEl = document.getElementById('message');

    const syncUrlSeed = (seed: string): void => {
      const url = new URL(window.location.href);
      if (seed) url.searchParams.set('seed', seed);
      else url.searchParams.delete('seed');
      window.history.replaceState({}, '', url.toString());
    };

    const getSelectedAspect = (): AspectRatio => {
      const val = document.querySelector<HTMLInputElement>('input[name="aspectRatio"]:checked')?.value;
      return val === '9:16' || val === '16:9' ? val : 'square';
    };

    const applyAspect = (aspect: AspectRatio): void => {
      currentAspect = aspect;
      container.dataset.aspect = aspect;
      const { width, height } = ASPECT_DIMENSIONS[aspect];
      p.resizeCanvas(width, height);
      p.redraw();
    };

    const randomize = (): void => {
      if (inputTimer !== null) {
        window.clearTimeout(inputTimer);
        inputTimer = null;
      }
      currentSeed = Math.random().toString(36).slice(2, 10);
      if (seedInput) seedInput.value = currentSeed;
      syncUrlSeed(currentSeed);
      p.redraw();
    };

    p.setup = () => {
      const urlSeed = new URLSearchParams(window.location.search).get('seed')?.trim() ?? '';
      currentAspect = getSelectedAspect();
      currentSeed = urlSeed || (seedInput?.value.trim() ?? '');
      if (urlSeed && seedInput) seedInput.value = urlSeed;
      container.dataset.aspect = currentAspect;

      const { width, height } = ASPECT_DIMENSIONS[currentAspect];
      p.createCanvas(width, height);
      p.pixelDensity(1);
      p.noLoop();

      aspectRadios.forEach((radio) =>
        radio.addEventListener('change', () => {
          if (radio.checked) applyAspect(getSelectedAspect());
        })
      );

      seedInput?.addEventListener('input', () => {
        if (inputTimer !== null) window.clearTimeout(inputTimer);
        inputTimer = window.setTimeout(() => {
          currentSeed = seedInput.value.trim();
          syncUrlSeed(currentSeed);
          p.redraw();
        }, 180);
      });

      seedInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (inputTimer !== null) {
            window.clearTimeout(inputTimer);
            inputTimer = null;
          }
          currentSeed = seedInput.value.trim();
          syncUrlSeed(currentSeed);
          p.redraw();
        }
      });

      randomizeBtn?.addEventListener('click', randomize);

      saveBtn?.addEventListener('click', () => {
        const safeSeed = currentSeed
          ? currentSeed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
          : 'blank';
        p.saveCanvas(
          `procedural-wallpaper_${safeSeed}_${currentAspect.replace(':', 'x')}_${formatTimestamp()}`,
          'png'
        );
      });

      p.redraw();
    };

    p.draw = () => {
      if (!currentSeed) {
        p.background(CANVAS_SURFACE_HEX);
        if (messageEl) messageEl.textContent = DEFAULT_MESSAGE;
        p.push();
        p.fill('#cfd3dc');
        p.noStroke();
        p.textAlign(p.CENTER, p.CENTER);
        const unit = Math.min(p.width, p.height);
        p.textSize(unit * 0.036);
        p.text('Type a seed or click Randomize', p.width / 2, p.height / 2 - unit * 0.025);
        p.fill('rgba(207, 211, 220, 0.68)');
        p.textSize(unit * 0.026);
        p.text(`${p.width} × ${p.height} (${currentAspect})`, p.width / 2, p.height / 2 + unit * 0.025);
        p.pop();
        return;
      }

      const recipe = buildWallpaperRecipe(currentSeed);
      if (messageEl) messageEl.textContent = describeRecipe(recipe);

      p.noiseSeed(recipe.seedInt);
      p.noiseDetail(recipe.noiseOctaves, recipe.noiseFalloff);

      const ctx = p.drawingContext as CanvasRenderingContext2D;
      drawAtmosphere(p, ctx, recipe, createPrng(recipe.seedInt ^ 0x13579bdf));
      PATTERN_RENDERERS[recipe.pattern](p, ctx, recipe, createPrng(recipe.seedInt ^ 0x2468ace0));
      drawMotif(p, ctx, recipe, createPrng(recipe.seedInt ^ 0x55aa55aa));
      drawFinish(p, ctx, recipe, createPrng(recipe.seedInt ^ 0x9e3779b9));
    };
  }, container);
}
