import type { SeededRandom } from '../prng';
import { hexToRgba } from '../utils';
import type { PatternStyle, WallpaperRecipe } from '../wallpaperRecipe';
import type { NoiseSampler } from './atmosphere';

/** Marching Squares edge lookup (0=top, 1=right, 2=bottom, 3=left). */
const MARCHING_SEGMENTS: Record<number, [number, number][]> = {
  1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 5: [[3, 0], [2, 1]],
  6: [[0, 2]], 7: [[3, 0]], 8: [[3, 0]], 9: [[0, 2]], 10: [[3, 2], [0, 1]],
  11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]],
};

function drawFlowField(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
      const a = noise(x * fieldScale, y * fieldScale) * angleRange;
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
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
      field[r * stride + c] = noise(((c * cellW) / unit) * freq + ox, ny);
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
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
      const n = noise(c * 0.24, r * 0.24);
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
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
      const y =
        cy +
        Math.sin(u * Math.PI * 2 * freq + phase) * amp * 0.45 +
        (noise(u * noiseScale, i * 0.35) - 0.5) * 2 * amp;
      const lt = thick * (0.55 + noise(u * noiseScale * 1.4, i * 0.7 + 20) * 0.9);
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
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
      const wobble = (noise(t * noiseScale * 1.4, i * 0.4) - 0.5) * 0.55;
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
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const unit = Math.min(w, h);
  const { palette, density, noiseScale } = recipe;
  const cols = Math.max(8, Math.round(11 * density));
  const rows = Math.max(6, Math.round(cols * (h / w)));
  const cellW = w / cols;
  const cellH = h / rows;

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
    const n = noise((mx / unit) * noiseScale, (my / unit) * noiseScale);
    const col =
      n > 0.72
        ? palette.accent
        : palette.colors[Math.floor(n * palette.colors.length) % palette.colors.length];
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
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
      const n = noise((x / unit) * noiseScale * 0.7, i * 1.3);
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

export const PATTERN_RENDERERS: Record<
  PatternStyle,
  (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    noise: NoiseSampler,
    recipe: WallpaperRecipe,
    rng: SeededRandom
  ) => void
> = {
  'flow-field': drawFlowField,
  'topo-contours': drawTopoContours,
  'geometric-grid': drawGeometricGrid,
  'wave-ribbons': drawWaveRibbons,
  'spiral-vortex': drawSpiralVortex,
  crystalline: drawCrystalline,
  'horizon-strata': drawHorizonStrata,
};
