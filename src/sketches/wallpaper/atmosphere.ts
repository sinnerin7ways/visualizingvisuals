import type { SeededRandom } from '../prng';
import { hexToRgba } from '../utils';
import type { WallpaperRecipe } from '../wallpaperRecipe';

export type NoiseSampler = (x: number, y?: number) => number;

export function drawAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  noise: NoiseSampler,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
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
        const n = noise((x / unit) * freq + l * 3.7, l * 1.9);
        ctx.lineTo(x, baseY + (n - 0.5) * 2 * amp);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(
        palette.colors[l % palette.colors.length],
        (palette.isLight ? 0.12 : 0.16) + t * 0.28
      );
      ctx.fill();
      ctx.strokeStyle = hexToRgba(palette.accent, 0.2);
      ctx.lineWidth = Math.max(1.5, unit * 0.0012);
      ctx.stroke();
    }
  }
}
