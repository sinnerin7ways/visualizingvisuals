import type { SeededRandom } from '../prng';
import { hexToRgba } from '../utils';
import type { WallpaperRecipe } from '../wallpaperRecipe';

export function drawMotif(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  if (recipe.motif === 'none') return;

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
        ctx.arc(
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          unit * rng.range(0.005, 0.011),
          0,
          Math.PI * 2
        );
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
