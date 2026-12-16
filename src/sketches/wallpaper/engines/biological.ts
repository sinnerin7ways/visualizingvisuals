import type { SeededRandom } from '../../prng';
import { hexToRgba } from '../../utils';
import type { WallpaperRecipe } from '../../wallpaperRecipe';
import {
  applyBloomPass,
  drawBaseBackdrop,
  drawMicroSpeckles,
  type VectorField2D,
} from '../field';

/**
 * Biological: living microscopic, botanical, and deep-sea organisms.
 * 4 multi-plane subjects: Bioluminescent Jellyfish, Radiolarian Silica Skeleton,
 * Mycelial Coral Colony, and Cellular Mitosis.
 */
export function renderBiological(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { palette, density, subtype } = recipe;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;

  // Plane 1: Deep abyssal / biological medium backdrop
  drawBaseBackdrop(ctx, w, h, recipe);

  // Subtle ambient subsurface caustic glow
  ctx.save();
  ctx.globalCompositeOperation = palette.isLight ? 'multiply' : 'screen';
  for (let i = 0; i < 4; i++) {
    const gx = (i === 0 ? recipe.anchorX : rng.range(0.1, 0.9)) * w;
    const gy = (i === 0 ? recipe.anchorY : rng.range(0.15, 0.85)) * h;
    const gr = unit * rng.range(0.32, 0.65);
    const col = i === 0 ? palette.accent : i % 2 === 0 ? palette.primary : palette.secondary;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, hexToRgba(col, palette.isLight ? 0.14 : 0.22));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // Plane 2: Floating microscopic spores & depth bokeh
  drawMicroSpeckles(
    ctx,
    w,
    h,
    palette.isLight ? palette.ink : palette.highlight,
    Math.round(180 * density),
    palette.isLight ? 0.16 : 0.34,
    rng
  );

  // Plane 3: Intricate Biological Hero Subject
  if (subtype === 0) {
    // --- Bioluminescent Siphonophore / Jellyfish ---
    const bellR = unit * rng.range(0.18, 0.25);
    const bellY = cy - bellR * 0.35;
    const tilt = rng.range(-0.22, 0.22);

    ctx.save();
    ctx.translate(cx, bellY);
    ctx.rotate(tilt);

    // 1. Trailing curl-drifting luminous tentacles (back layer first)
    const tendrilCount = rng.int(22, 34);
    for (let i = 0; i < tendrilCount; i++) {
      const frac = i / (tendrilCount - 1) - 0.5;
      let tx = frac * bellR * 1.65;
      let ty = bellR * 0.18 + Math.abs(frac) * bellR * 0.22;
      const segs = rng.int(38, 68);
      const step = unit * 0.011;
      const isOralArm = Math.abs(frac) < 0.22;
      const col = isOralArm ? palette.accent : i % 2 === 0 ? palette.primary : palette.tertiary;

      ctx.beginPath();
      ctx.moveTo(tx, ty);
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const sway =
          (field.fbm(tx / unit * 2.2 + i * 0.4, ty / unit * 2.2, 3, 0.5) - 0.5) *
          unit *
          0.035 *
          (0.35 + t);
        tx += sway + Math.sin(t * 7 + i) * unit * 0.004;
        ty += step * (0.85 + 0.3 * Math.cos(i + t * 4));
        ctx.lineTo(tx, ty);
      }
      ctx.strokeStyle = hexToRgba(col, isOralArm ? 0.55 : rng.range(0.18, 0.42));
      ctx.lineWidth = unit * (isOralArm ? rng.range(0.0032, 0.0068) : rng.range(0.001, 0.0024));
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 2. Translucent ribbed dome bell
    const domePath = () => {
      ctx.beginPath();
      ctx.moveTo(-bellR, bellR * 0.24);
      ctx.bezierCurveTo(-bellR * 1.08, -bellR * 0.92, bellR * 1.08, -bellR * 0.92, bellR, bellR * 0.24);
      // Frilled bell margin
      const frills = 12;
      for (let f = frills; f >= 0; f--) {
        const u = f / frills;
        const fx = -bellR + u * bellR * 2;
        const fy = bellR * 0.24 + Math.sin(u * Math.PI * frills) * bellR * 0.07;
        ctx.lineTo(fx, fy);
      }
      ctx.closePath();
    };

    const bellGrad = ctx.createRadialGradient(0, -bellR * 0.25, bellR * 0.08, 0, 0, bellR * 1.15);
    bellGrad.addColorStop(0, hexToRgba(palette.highlight, 0.58));
    bellGrad.addColorStop(0.45, hexToRgba(palette.accent, 0.36));
    bellGrad.addColorStop(0.85, hexToRgba(palette.primary, 0.28));
    bellGrad.addColorStop(1, hexToRgba(palette.secondary, 0.14));

    domePath();
    ctx.fillStyle = bellGrad;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.65);
    ctx.lineWidth = Math.max(1.4, unit * 0.0018);
    ctx.stroke();

    // 3. Internal radial ribs & glowing gonads/organelles
    const ribs = 9;
    for (let r = 1; r < ribs; r++) {
      const f = (r / ribs - 0.5) * 1.85;
      ctx.beginPath();
      ctx.moveTo(0, -bellR * 0.72);
      ctx.quadraticCurveTo(f * bellR * 0.9, -bellR * 0.2, f * bellR * 0.95, bellR * 0.24);
      ctx.strokeStyle = hexToRgba(palette.highlight, 0.26);
      ctx.lineWidth = Math.max(1, unit * 0.0011);
      ctx.stroke();
    }

    for (let o = 0; o < 4; o++) {
      const ang = (o / 4) * Math.PI * 2 + 0.4;
      const ox = Math.cos(ang) * bellR * 0.22;
      const oy = -bellR * 0.18 + Math.sin(ang) * bellR * 0.12;
      const og = ctx.createRadialGradient(ox, oy, 0, ox, oy, bellR * 0.25);
      og.addColorStop(0, hexToRgba(palette.highlight, 0.85));
      og.addColorStop(0.45, hexToRgba(palette.accent, 0.42));
      og.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(ox, oy, bellR * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (subtype === 1) {
    // --- Ernst Haeckel Radiolarian Silica Skeleton ---
    const maxR = unit * rng.range(0.28, 0.36);
    const symmetry = rng.pick([6, 8, 10, 12] as const);
    const rings = rng.int(4, 6);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng.range(0, Math.PI));

    // Radiating needle spines
    for (let i = 0; i < symmetry * 2; i++) {
      const a = (i / (symmetry * 2)) * Math.PI * 2;
      const isMajor = i % 2 === 0;
      const spineLen = maxR * (isMajor ? 1.38 : 1.06);
      const sg = ctx.createLinearGradient(0, 0, Math.cos(a) * spineLen, Math.sin(a) * spineLen);
      sg.addColorStop(0, hexToRgba(palette.highlight, 0.65));
      sg.addColorStop(0.65, hexToRgba(palette.accent, 0.45));
      sg.addColorStop(1, hexToRgba(palette.primary, 0));
      ctx.strokeStyle = sg;
      ctx.lineWidth = unit * (isMajor ? 0.003 : 0.0014);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * maxR * 0.14, Math.sin(a) * maxR * 0.14);
      ctx.lineTo(Math.cos(a) * spineLen, Math.sin(a) * spineLen);
      ctx.stroke();
    }

    // Concentric perforated silica chambers
    for (let rIdx = rings; rIdx >= 1; rIdx--) {
      const t = rIdx / rings;
      const r = maxR * t;
      const count = symmetry * (rIdx > 2 ? 2 : 1);

      // Translucent scalloped membrane
      ctx.beginPath();
      for (let s = 0; s <= 120; s++) {
        const a = (s / 120) * Math.PI * 2;
        const lobe = 1 + Math.sin(a * symmetry) * 0.06 * t;
        const px = Math.cos(a) * r * lobe;
        const py = Math.sin(a) * r * lobe;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = hexToRgba(
        rIdx % 2 === 0 ? palette.primary : palette.tertiary,
        palette.isLight ? 0.16 : 0.22
      );
      ctx.fill();
      ctx.strokeStyle = hexToRgba(palette.highlight, 0.48 - t * 0.15);
      ctx.lineWidth = Math.max(1.2, unit * 0.0018);
      ctx.stroke();

      // Silica pores around each chamber ring
      const poreR = (r * Math.PI * 0.6) / count;
      for (let p = 0; p < count; p++) {
        const a = ((p + (rIdx % 2) * 0.5) / count) * Math.PI * 2;
        const px = Math.cos(a) * r * 0.82;
        const py = Math.sin(a) * r * 0.82;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2, poreR * 0.42), 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(palette.bgDeep, 0.65);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(palette.accent, 0.62);
        ctx.lineWidth = Math.max(1, unit * 0.0012);
        ctx.stroke();
      }
    }

    // Glowing nucleus core
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, maxR * 0.26);
    core.addColorStop(0, palette.highlight);
    core.addColorStop(0.5, hexToRgba(palette.accent, 0.72));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, maxR * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (subtype === 2) {
    // --- Mycelial & Coral Branching Colony ---
    const roots = rng.int(3, 5);
    interface Branch {
      x: number;
      y: number;
      angle: number;
      width: number;
      life: number;
      depth: number;
      col: string;
    }

    const queue: Branch[] = [];
    for (let i = 0; i < roots; i++) {
      const baseA = (i / roots) * Math.PI * 2 + rng.range(-0.3, 0.3);
      queue.push({
        x: cx + Math.cos(baseA) * unit * 0.02,
        y: cy + Math.sin(baseA) * unit * 0.02,
        angle: baseA,
        width: unit * rng.range(0.014, 0.02),
        life: rng.int(42, 62),
        depth: 0,
        col: i === 0 ? palette.accent : i % 2 === 0 ? palette.primary : palette.tertiary,
      });
    }

    ctx.save();
    ctx.lineCap = 'round';
    let head = 0;
    while (head < queue.length && head < 1800) {
      const b = queue[head++];
      let { x, y, angle, width } = b;
      const step = unit * 0.0095;

      for (let s = 0; s < b.life; s++) {
        const n = field.fbm((x / unit) * 2.8, (y / unit) * 2.8, 3, 0.5) - 0.5;
        angle += n * 0.52;
        const nx = x + Math.cos(angle) * step;
        const ny = y + Math.sin(angle) * step;
        width *= 0.968;

        ctx.strokeStyle = hexToRgba(b.col, Math.max(0.18, 0.78 - b.depth * 0.14));
        ctx.lineWidth = Math.max(0.8, width);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        x = nx;
        y = ny;

        if (b.depth < 4 && s > 6 && rng.chance(0.095) && queue.length < 320) {
          const split = rng.pick([-1, 1]) * rng.range(0.32, 0.72);
          queue.push({
            x,
            y,
            angle: angle + split,
            width: width * 0.78,
            life: Math.max(12, Math.round((b.life - s) * 0.82)),
            depth: b.depth + 1,
            col: rng.chance(0.25) ? palette.accent : b.col,
          });
        }
      }

      // Luminous spore / coral polyp tip at terminal ends
      if (b.depth >= 2) {
        const tipR = Math.max(2, width * 2.1);
        ctx.fillStyle = hexToRgba(palette.highlight, 0.78);
        ctx.beginPath();
        ctx.arc(x, y, tipR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else {
    // --- Cellular Mitosis & Organelle Cluster ---
    const cellCount = Math.round(rng.range(18, 28) * density);
    interface Cell {
      x: number;
      y: number;
      r: number;
      col: string;
    }
    const cells: Cell[] = [];
    for (let i = 0; i < cellCount; i++) {
      const isHero = i < 3;
      const spread = isHero ? unit * 0.18 : unit * 0.44;
      const a = rng.range(0, Math.PI * 2);
      const dist = Math.sqrt(rng.next()) * spread;
      cells.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        r: unit * (isHero ? rng.range(0.11, 0.17) : rng.range(0.035, 0.095)),
        col: i % 4 === 0 ? palette.accent : i % 2 === 0 ? palette.primary : palette.tertiary,
      });
    }

    // Draw organic wobbled membranes + double wall + glowing nuclei
    for (const c of cells) {
      const pts: [number, number][] = [];
      const segs = 48;
      const phase = rng.range(0, 20);
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const wob = 1 + (field.fbm(Math.cos(a) * 1.4 + phase, Math.sin(a) * 1.4 + phase, 3, 0.5) - 0.5) * 0.34;
        pts.push([c.x + Math.cos(a) * c.r * wob, c.y + Math.sin(a) * c.r * wob]);
      }

      ctx.beginPath();
      pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();

      const cg = ctx.createRadialGradient(
        c.x - c.r * 0.25,
        c.y - c.r * 0.25,
        c.r * 0.05,
        c.x,
        c.y,
        c.r * 1.2
      );
      cg.addColorStop(0, hexToRgba(palette.highlight, 0.34));
      cg.addColorStop(0.55, hexToRgba(c.col, 0.32));
      cg.addColorStop(1, hexToRgba(palette.bgDeep, 0.58));
      ctx.fillStyle = cg;
      ctx.fill();

      ctx.strokeStyle = hexToRgba(palette.highlight, 0.48);
      ctx.lineWidth = Math.max(1.2, unit * 0.0018);
      ctx.stroke();

      // Inner nucleus
      const nx = c.x + rng.range(-0.18, 0.18) * c.r;
      const ny = c.y + rng.range(-0.18, 0.18) * c.r;
      const nr = c.r * rng.range(0.22, 0.34);
      const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      ng.addColorStop(0, hexToRgba(palette.highlight, 0.9));
      ng.addColorStop(0.55, hexToRgba(c.col, 0.72));
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(nx, ny, nr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  applyBloomPass(ctx, w, h, palette.isLight, palette.isLight ? 0.14 : 0.34, 24);
}
