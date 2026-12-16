import type { SeededRandom } from '../../prng';
import { hexToRgba } from '../../utils';
import type { WallpaperRecipe } from '../../wallpaperRecipe';
import { applyBloomPass, drawMicroSpeckles, type VectorField2D } from '../field';
import { mixHex } from '../palettes';

/**
 * Nonliminal: grounded, sunlit, monumental surreal architecture.
 * Unlike empty uncanny liminal spaces, these feel warm, inhabited by light,
 * water, and living botany.
 * 4 multi-plane subjects: Sunlit Courtyard, Escher Stairways,
 * Botanical Conservatory, and Oculus Atrium.
 */
export function renderArchitectural(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { palette, subtype } = recipe;
  const unit = Math.min(w, h);
  const cx = recipe.anchorX * w;
  const cy = recipe.anchorY * h;

  // Derived warm/cool architectural stone tones that work for both dark & light palettes
  const stoneLit = palette.isLight
    ? mixHex(palette.surface, palette.highlight, 0.55)
    : mixHex(palette.surface, palette.tertiary, 0.48);
  const stoneMid = palette.isLight
    ? mixHex(palette.bgMid, palette.tertiary, 0.25)
    : mixHex(palette.bgMid, palette.surface, 0.65);
  const stoneShadow = palette.isLight
    ? mixHex(palette.secondary, palette.bgDeep, 0.45)
    : mixHex(palette.bgDeep, '#000000', 0.35);

  // Plane 1: Luminous sky / vaulted backdrop
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (palette.isLight) {
    sky.addColorStop(0, mixHex(palette.primary, palette.highlight, 0.55));
    sky.addColorStop(0.55, palette.bgMid);
    sky.addColorStop(1, palette.bgDeep);
  } else {
    sky.addColorStop(0, palette.bgDeep);
    sky.addColorStop(0.45, mixHex(palette.bgMid, palette.secondary, 0.45));
    sky.addColorStop(0.8, mixHex(palette.primary, palette.surface, 0.5));
    sky.addColorStop(1, palette.bgDeep);
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  if (subtype === 0) {
    // --- Sunlit Courtyard: Receding Colonnade Arches & Reflecting Pool ---
    const horizonY = h * rng.range(0.56, 0.64);
    const vanishX = cx;
    const sunDir = rng.pick([-1, 1]);

    // Warm sun disc in the distant sky
    const sunX = vanishX + sunDir * unit * rng.range(0.14, 0.24);
    const sunY = horizonY - unit * rng.range(0.24, 0.34);
    const sunHalo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, unit * 0.42);
    sunHalo.addColorStop(0, hexToRgba(palette.highlight, 0.85));
    sunHalo.addColorStop(0.28, hexToRgba(palette.accent, 0.42));
    sunHalo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunHalo;
    ctx.fillRect(0, 0, w, horizonY + unit * 0.1);

    // Stone courtyard floor plane
    const floorGrad = ctx.createLinearGradient(0, horizonY, 0, h);
    floorGrad.addColorStop(0, stoneMid);
    floorGrad.addColorStop(0.45, stoneLit);
    floorGrad.addColorStop(1, stoneShadow);
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // Perspective stone paving grid
    ctx.save();
    ctx.strokeStyle = hexToRgba(stoneShadow, palette.isLight ? 0.22 : 0.32);
    ctx.lineWidth = Math.max(1, unit * 0.0012);
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vanishX, horizonY);
      ctx.lineTo(vanishX + i * w * 0.24, h);
      ctx.stroke();
    }
    for (let r = 1; r <= 10; r++) {
      const t = Math.pow(r / 10, 1.85);
      const y = horizonY + t * (h - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    // Central reflecting pool tapering toward horizon
    const poolTopW = unit * 0.12;
    const poolBotW = unit * 0.44;
    const poolStartY = horizonY + (h - horizonY) * 0.14;
    const poolEndY = h * 0.96;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(vanishX - poolTopW * 0.5, poolStartY);
    ctx.lineTo(vanishX + poolTopW * 0.5, poolStartY);
    ctx.lineTo(vanishX + poolBotW * 0.5, poolEndY);
    ctx.lineTo(vanishX - poolBotW * 0.5, poolEndY);
    ctx.closePath();

    const poolGrad = ctx.createLinearGradient(0, poolStartY, 0, poolEndY);
    poolGrad.addColorStop(0, mixHex(palette.accent, palette.primary, 0.45));
    poolGrad.addColorStop(0.55, mixHex(palette.primary, palette.secondary, 0.5));
    poolGrad.addColorStop(1, palette.bgDeep);
    ctx.fillStyle = poolGrad;
    ctx.fill();

    // Water shimmer ripples
    ctx.clip();
    for (let i = 0; i < 36; i++) {
      const ry = rng.range(poolStartY, poolEndY);
      const frac = (ry - poolStartY) / (poolEndY - poolStartY);
      const rw = (poolTopW + (poolBotW - poolTopW) * frac) * rng.range(0.18, 0.58);
      const rx = vanishX + rng.range(-0.28, 0.28) * rw;
      ctx.fillStyle = hexToRgba(palette.highlight, rng.range(0.12, 0.34));
      ctx.fillRect(rx - rw * 0.5, ry, rw, Math.max(1, unit * 0.0018));
    }
    ctx.restore();

    // Pool stone coping border
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.5);
    ctx.lineWidth = Math.max(1.6, unit * 0.0024);
    ctx.beginPath();
    ctx.moveTo(vanishX - poolTopW * 0.5, poolStartY);
    ctx.lineTo(vanishX + poolTopW * 0.5, poolStartY);
    ctx.lineTo(vanishX + poolBotW * 0.5, poolEndY);
    ctx.lineTo(vanishX - poolBotW * 0.5, poolEndY);
    ctx.closePath();
    ctx.stroke();

    // Nested monumental archways (back to front)
    const archCount = rng.int(5, 7);
    for (let a = 0; a < archCount; a++) {
      const depth = a / (archCount - 1); // 0 = far, 1 = foreground
      const scale = 0.22 + Math.pow(depth, 1.55) * 0.96;
      const archW = unit * 0.88 * scale;
      const archH = unit * 0.72 * scale;
      const baseY = horizonY + Math.pow(depth, 1.55) * (h - horizonY) * 0.85;
      const wallThick = archW * 0.16;
      const innerHalf = archW * 0.5 - wallThick;
      const archTopY = baseY - archH;
      const springY = archTopY + innerHalf;

      // Cast diagonal sunlight shadow onto floor from each arch
      ctx.save();
      ctx.fillStyle = hexToRgba(stoneShadow, 0.14 + depth * 0.12);
      ctx.beginPath();
      ctx.moveTo(vanishX - archW * 0.5, baseY);
      ctx.lineTo(vanishX - innerHalf, baseY);
      ctx.lineTo(vanishX - innerHalf - sunDir * unit * 0.28 * scale, baseY + unit * 0.12 * scale);
      ctx.lineTo(vanishX - archW * 0.5 - sunDir * unit * 0.28 * scale, baseY + unit * 0.12 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Arch wall silhouette with carved semicircular cutout (evenodd)
      const wallCol = mixHex(
        stoneMid,
        depth > 0.7 ? stoneShadow : stoneLit,
        depth * 0.55
      );
      const wallGrad = ctx.createLinearGradient(
        vanishX - archW * 0.5,
        archTopY,
        vanishX + archW * 0.5,
        baseY
      );
      wallGrad.addColorStop(0, sunDir < 0 ? stoneLit : wallCol);
      wallGrad.addColorStop(0.5, wallCol);
      wallGrad.addColorStop(1, sunDir > 0 ? stoneLit : stoneShadow);

      ctx.save();
      ctx.beginPath();
      // Outer façade rectangle with crisp cornice cap
      const wallLeft = vanishX - archW * 0.62;
      const wallTop = archTopY - unit * 0.14 * scale;
      const wallW = archW * 1.24;
      const wallH = baseY - wallTop;
      ctx.rect(wallLeft, wallTop, wallW, wallH);
      // Inner arch void
      ctx.moveTo(vanishX - innerHalf, baseY);
      ctx.lineTo(vanishX - innerHalf, springY);
      ctx.arc(vanishX, springY, innerHalf, Math.PI, 0, false);
      ctx.lineTo(vanishX + innerHalf, baseY);
      ctx.closePath();

      ctx.fillStyle = wallGrad;
      ctx.fill('evenodd');

      // Top stone cornice molding so freestanding colonnade portals look finished on 16:9
      const corniceH = Math.max(2, unit * 0.018 * scale);
      ctx.fillStyle = mixHex(stoneLit, palette.highlight, 0.25);
      ctx.fillRect(wallLeft - corniceH * 0.5, wallTop - corniceH * 0.5, wallW + corniceH, corniceH);

      // Lit soffit / inner arch reveal rim
      ctx.beginPath();
      ctx.arc(vanishX, springY, innerHalf, Math.PI, 0, false);
      ctx.strokeStyle = hexToRgba(palette.highlight, 0.25 + (1 - depth) * 0.35);
      ctx.lineWidth = Math.max(1.2, unit * 0.0025 * scale);
      ctx.stroke();
      ctx.restore();
    }

    // Floating sunlit architectural sculpture / brass sphere in the distant focal arch
    const orbR = unit * 0.042;
    const orbY = horizonY - orbR * 2.2;
    const orbGrad = ctx.createRadialGradient(
      vanishX + sunDir * orbR * 0.35,
      orbY - orbR * 0.35,
      orbR * 0.1,
      vanishX,
      orbY,
      orbR
    );
    orbGrad.addColorStop(0, palette.highlight);
    orbGrad.addColorStop(0.55, palette.accent);
    orbGrad.addColorStop(1, palette.secondary);
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(vanishX, orbY, orbR, 0, Math.PI * 2);
    ctx.fill();
  } else if (subtype === 1) {
    // --- Escher Stairways: Monumental Sunlit Isometric Architecture ---
    const tile = unit * rng.range(0.055, 0.072);
    const cos30 = 0.8660254;
    const sin30 = 0.5;
    const iso = (gx: number, gy: number, gz: number): [number, number] => [
      cx + (gx - gy) * tile * cos30,
      cy + (gx + gy) * tile * sin30 - gz * tile * 0.92,
    ];

    const drawBox = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      accentTop = false
    ) => {
      const p000 = iso(x, y, z);
      const p100 = iso(x + sx, y, z);
      const p010 = iso(x, y + sy, z);
      const p110 = iso(x + sx, y + sy, z);
      const p001 = iso(x, y, z + sz);
      const p101 = iso(x + sx, y, z + sz);
      const p011 = iso(x, y + sy, z + sz);
      const p111 = iso(x + sx, y + sy, z + sz);

      // Left face (mid tone)
      ctx.beginPath();
      ctx.moveTo(p010[0], p010[1]);
      ctx.lineTo(p110[0], p110[1]);
      ctx.lineTo(p111[0], p111[1]);
      ctx.lineTo(p011[0], p011[1]);
      ctx.closePath();
      ctx.fillStyle = stoneMid;
      ctx.fill();

      // Right face (shadowed)
      ctx.beginPath();
      ctx.moveTo(p100[0], p100[1]);
      ctx.lineTo(p110[0], p110[1]);
      ctx.lineTo(p111[0], p111[1]);
      ctx.lineTo(p101[0], p101[1]);
      ctx.closePath();
      ctx.fillStyle = stoneShadow;
      ctx.fill();

      // Top face (sunlit)
      ctx.beginPath();
      ctx.moveTo(p001[0], p001[1]);
      ctx.lineTo(p101[0], p101[1]);
      ctx.lineTo(p111[0], p111[1]);
      ctx.lineTo(p011[0], p011[1]);
      ctx.closePath();
      ctx.fillStyle = accentTop ? mixHex(stoneLit, palette.accent, 0.35) : stoneLit;
      ctx.fill();

      // Crisp architectural edge highlights
      ctx.strokeStyle = hexToRgba(palette.highlight, palette.isLight ? 0.45 : 0.22);
      ctx.lineWidth = Math.max(0.8, unit * 0.001);
      ctx.stroke();
    };

    const drawStairFlight = (
      x: number,
      y: number,
      z: number,
      steps: number,
      dir: 'x' | 'y',
      width: number
    ) => {
      const stepRun = 0.42;
      const stepRise = 0.34;
      for (let s = 0; s < steps; s++) {
        if (dir === 'x') {
          drawBox(x + s * stepRun, y, z + s * stepRise, stepRun, width, stepRise + 0.22);
        } else {
          drawBox(x, y + s * stepRun, z + s * stepRise, width, stepRun, stepRise + 0.22);
        }
      }
    };

    // Painter's-algorithm sorted architectural monoliths, landings, & flights
    const blocks: Array<{
      depth: number;
      draw: () => void;
    }> = [];

    // Tall background towers & colonnade piers
    for (let i = 0; i < 16; i++) {
      const gx = rng.int(-7, 6);
      const gy = rng.int(-7, 6);
      const gz = rng.range(-5, -1.5);
      const sx = rng.pick([1.2, 1.8, 2.5]);
      const sy = rng.pick([1.2, 1.8, 2.5]);
      const sz = rng.range(3.5, 8.5);
      blocks.push({
        depth: gx + gy + gz * 0.25,
        draw: () => drawBox(gx, gy, gz, sx, sy, sz, rng.chance(0.25)),
      });
    }

    // Intersecting monumental stair flights & terraces
    const flights = [
      { x: -5.5, y: -2.2, z: -2.8, steps: 9, dir: 'x' as const, w: 1.5 },
      { x: -1.8, y: -5.2, z: -1.2, steps: 9, dir: 'y' as const, w: 1.5 },
      { x: -1.2, y: 0.4, z: 0.8, steps: 8, dir: 'x' as const, w: 1.4 },
      { x: 1.8, y: -3.2, z: 1.6, steps: 8, dir: 'y' as const, w: 1.4 },
      { x: -4.2, y: 2.2, z: -3.4, steps: 9, dir: 'x' as const, w: 1.6 },
    ];

    for (const f of flights) {
      blocks.push({
        depth: f.x + f.y + 1.5,
        draw: () => {
          drawBox(f.x - 0.8, f.y - 0.1, f.z - 0.6, 1.2, f.w + 0.2, 0.8, true);
          drawStairFlight(f.x, f.y, f.z, f.steps, f.dir, f.w);
        },
      });
    }

    // Hero central sunlit plaza & glowing archway beacon
    blocks.push({
      depth: 0.5,
      draw: () => {
        drawBox(-1.4, -1.4, -0.5, 2.8, 2.8, 1.2, true);
        const [bx, by] = iso(0, 0, 2.1);
        const r = tile * 0.65;
        const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, r * 0.1, bx, by, r);
        g.addColorStop(0, palette.highlight);
        g.addColorStop(0.5, palette.accent);
        g.addColorStop(1, palette.primary);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      },
    });

    blocks.sort((a, b) => a.depth - b.depth);
    for (const b of blocks) b.draw();
  } else if (subtype === 2) {
    // --- Botanical Conservatory: Iron-and-Glass Dome with Thriving Foliage ---
    const domeR = unit * rng.range(0.44, 0.54);
    const domeCenterY = h * 0.56;

    // Warm sun streaming through upper glass roof
    const sunX = cx + rng.range(-0.18, 0.18) * unit;
    const sunY = domeCenterY - domeR * 0.55;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, domeR * 1.15);
    sunGlow.addColorStop(0, hexToRgba(palette.highlight, 0.78));
    sunGlow.addColorStop(0.35, hexToRgba(palette.accent, 0.32));
    sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, h);

    // Volumetric sunbeams filtering diagonally through glass panes
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'soft-light' : 'screen';
    for (let i = 0; i < 6; i++) {
      const bx = sunX + (i - 2.5) * unit * 0.11;
      const bw = unit * rng.range(0.04, 0.09);
      const beam = ctx.createLinearGradient(bx, 0, bx + unit * 0.24, h);
      beam.addColorStop(0, hexToRgba(palette.highlight, 0.2));
      beam.addColorStop(0.65, hexToRgba(palette.accent, 0.08));
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(bx - bw * 0.5, 0);
      ctx.lineTo(bx + bw * 0.5, 0);
      ctx.lineTo(bx + unit * 0.34 + bw, h);
      ctx.lineTo(bx + unit * 0.34 - bw, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Victorian wrought-iron glass dome ribs & horizontal transoms
    const ironCol = palette.isLight ? palette.secondary : mixHex(palette.bgDeep, palette.surface, 0.55);
    ctx.save();
    ctx.strokeStyle = hexToRgba(ironCol, 0.85);
    ctx.lineWidth = Math.max(2, unit * 0.0045);

    // Outer grand arch
    ctx.beginPath();
    ctx.arc(cx, domeCenterY, domeR, Math.PI, 0);
    ctx.lineTo(cx + domeR, h);
    ctx.moveTo(cx - domeR, domeCenterY);
    ctx.lineTo(cx - domeR, h);
    ctx.stroke();

    // Meridian iron ribs (elliptical perspective arcs)
    const ribCount = 7;
    for (let r = 1; r < ribCount; r++) {
      const f = (r / ribCount - 0.5) * 2; // -1 to 1
      ctx.beginPath();
      ctx.ellipse(cx, domeCenterY, Math.abs(f) * domeR, domeR, 0, Math.PI, 0);
      ctx.lineWidth = Math.max(1.2, unit * 0.0026);
      ctx.stroke();
    }

    // Horizontal arched purlins
    for (let ring = 1; ring <= 5; ring++) {
      const ry = domeCenterY - (ring / 5.5) * domeR;
      const halfSpan = Math.sqrt(Math.max(0, domeR * domeR - (domeCenterY - ry) * (domeCenterY - ry)));
      ctx.beginPath();
      ctx.moveTo(cx - halfSpan, ry);
      ctx.quadraticCurveTo(cx, ry - unit * 0.025, cx + halfSpan, ry);
      ctx.lineWidth = Math.max(1, unit * 0.002);
      ctx.stroke();
    }

    // Specular glass highlight lines along ironwork
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.32);
    ctx.lineWidth = Math.max(0.8, unit * 0.0011);
    ctx.beginPath();
    ctx.arc(cx, domeCenterY, domeR * 0.992, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();

    // Suspended warm glass pendant lantern at dome apex
    const lanternY = domeCenterY - domeR * 0.32;
    ctx.strokeStyle = hexToRgba(ironCol, 0.85);
    ctx.lineWidth = Math.max(1.2, unit * 0.0018);
    ctx.beginPath();
    ctx.moveTo(cx, domeCenterY - domeR);
    ctx.lineTo(cx, lanternY);
    ctx.stroke();

    const lg = ctx.createRadialGradient(cx, lanternY, 0, cx, lanternY, unit * 0.055);
    lg.addColorStop(0, palette.highlight);
    lg.addColorStop(0.35, hexToRgba(palette.accent, 0.72));
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(cx, lanternY, unit * 0.055, 0, Math.PI * 2);
    ctx.fill();

    // Layered botanical palm fronds & fern silhouettes rising from bottom & sides
    const drawFrond = (
      ox: number,
      oy: number,
      len: number,
      baseAngle: number,
      curve: number,
      col: string,
      alpha: number
    ) => {
      const steps = 22;
      let px = ox;
      let py = oy;
      const stemPts: [number, number][] = [[px, py]];
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const a = baseAngle + curve * t * t;
        px += Math.cos(a) * (len / steps);
        py += Math.sin(a) * (len / steps);
        stemPts.push([px, py]);
      }

      ctx.save();
      ctx.strokeStyle = hexToRgba(col, alpha);
      ctx.fillStyle = hexToRgba(col, alpha * 0.92);
      ctx.lineWidth = Math.max(1.4, unit * 0.0022);
      ctx.beginPath();
      stemPts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      for (let s = 3; s < steps; s++) {
        const t = s / steps;
        const [x0, y0] = stemPts[s];
        const [x1, y1] = stemPts[s + 1];
        const tang = Math.atan2(y1 - y0, x1 - x0);
        const leafLen = len * 0.24 * Math.sin(t * Math.PI);
        const leafW = leafLen * 0.22;

        for (const side of [-1, 1]) {
          const la = tang + side * (1.08 - t * 0.35);
          const lx = x0 + Math.cos(la) * leafLen;
          const ly = y0 + Math.sin(la) * leafLen;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(
            (x0 + lx) * 0.5 + Math.cos(la + side * 0.6) * leafW,
            (y0 + ly) * 0.5 + Math.sin(la + side * 0.6) * leafW,
            lx,
            ly
          );
          ctx.quadraticCurveTo(
            (x0 + lx) * 0.5 - Math.cos(la + side * 0.6) * leafW * 0.5,
            (y0 + ly) * 0.5 - Math.sin(la + side * 0.6) * leafW * 0.5,
            x0,
            y0
          );
          ctx.fill();
        }
      }
      ctx.restore();
    };

    const frondCount = rng.int(12, 16);
    for (let i = 0; i < frondCount; i++) {
      const leftSide = i % 2 === 0;
      const depth = i / frondCount;
      const ox = leftSide ? rng.range(-0.08, 0.32) * w : rng.range(0.68, 1.08) * w;
      const oy = h + unit * 0.04;
      const baseAngle = leftSide ? rng.range(-1.35, -0.78) : rng.range(-2.36, -1.78);
      const curve = (leftSide ? 1 : -1) * rng.range(0.35, 0.85);
      const len = unit * rng.range(0.32, 0.62);
      const col =
        depth < 0.45
          ? mixHex(palette.primary, palette.tertiary, 0.4)
          : depth < 0.8
            ? palette.secondary
            : stoneShadow;
      drawFrond(ox, oy, len, baseAngle, curve, col, 0.55 + depth * 0.4);
    }
  } else {
    // --- Oculus Atrium: Pantheon Coffered Dome & Volumetric Light Shaft ---
    const maxR = Math.hypot(w, h) * 0.66;
    const oculusR = unit * rng.range(0.11, 0.16);
    const rings = rng.int(6, 8);
    const spokes = rng.pick([16, 20, 24] as const);

    // Recessed coffered rings from outside in
    for (let r = rings; r >= 1; r--) {
      const tOuter = r / rings;
      const tInner = (r - 1) / rings;
      const rOuter = oculusR + Math.pow(tOuter, 1.45) * (maxR - oculusR);
      const rInner = oculusR + Math.pow(tInner, 1.45) * (maxR - oculusR);
      const ringTone = mixHex(stoneLit, stoneShadow, tOuter * 0.82);

      // Ring annulus base
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
      ctx.fillStyle = ringTone;
      ctx.fill('evenodd');

      // Individual sunken coffers around the ring
      for (let s = 0; s < spokes; s++) {
        const a0 = (s / spokes) * Math.PI * 2 + 0.02;
        const a1 = ((s + 1) / spokes) * Math.PI * 2 - 0.02;
        const pad = (rOuter - rInner) * 0.14;
        const cIn = rInner + pad;
        const cOut = rOuter - pad;

        // Outer stepped recess
        ctx.beginPath();
        ctx.arc(cx, cy, cOut, a0, a1);
        ctx.arc(cx, cy, cIn, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = mixHex(ringTone, stoneShadow, 0.42);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(palette.highlight, 0.14 * (1 - tOuter * 0.6));
        ctx.lineWidth = Math.max(0.8, unit * 0.0012);
        ctx.stroke();

        // Inner deeper coffer bevel
        const pad2 = (cOut - cIn) * 0.22;
        if (cOut - pad2 > cIn + pad2) {
          ctx.beginPath();
          ctx.arc(cx, cy, cOut - pad2, a0 + 0.015, a1 - 0.015);
          ctx.arc(cx, cy, cIn + pad2, a1 - 0.015, a0 + 0.015, true);
          ctx.closePath();
          ctx.fillStyle = mixHex(ringTone, stoneShadow, 0.68);
          ctx.fill();
        }
      }
    }

    // Luminous sky visible through the circular oculus
    const skyDisc = ctx.createRadialGradient(
      cx - oculusR * 0.2,
      cy - oculusR * 0.2,
      0,
      cx,
      cy,
      oculusR * 1.1
    );
    skyDisc.addColorStop(0, palette.highlight);
    skyDisc.addColorStop(0.55, palette.accent);
    skyDisc.addColorStop(1, palette.primary);
    ctx.fillStyle = skyDisc;
    ctx.beginPath();
    ctx.arc(cx, cy, oculusR, 0, Math.PI * 2);
    ctx.fill();

    // Ornate bronze/stone oculus compression ring
    ctx.strokeStyle = hexToRgba(palette.highlight, 0.72);
    ctx.lineWidth = Math.max(2.5, unit * 0.005);
    ctx.beginPath();
    ctx.arc(cx, cy, oculusR, 0, Math.PI * 2);
    ctx.stroke();

    // Dramatic diagonal volumetric sunbeam cutting out of the oculus
    const beamAngle = rng.range(0.55, 1.15) * rng.pick([-1, 1]) + Math.PI * 0.5;
    const bx = Math.cos(beamAngle) * maxR * 1.2;
    const by = Math.sin(beamAngle) * maxR * 1.2;
    const perpX = -Math.sin(beamAngle);
    const perpY = Math.cos(beamAngle);

    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'soft-light' : 'screen';
    const shaft = ctx.createLinearGradient(cx, cy, cx + bx, cy + by);
    shaft.addColorStop(0, hexToRgba(palette.highlight, 0.44));
    shaft.addColorStop(0.45, hexToRgba(palette.accent, 0.18));
    shaft.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(cx + perpX * oculusR * 0.92, cy + perpY * oculusR * 0.92);
    ctx.lineTo(cx - perpX * oculusR * 0.92, cy - perpY * oculusR * 0.92);
    ctx.lineTo(cx + bx - perpX * oculusR * 2.4, cy + by - perpY * oculusR * 2.4);
    ctx.lineTo(cx + bx + perpX * oculusR * 2.4, cy + by + perpY * oculusR * 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Plane 4: Suspended sunlit dust motes + warm optical bloom
  const dustNoise = field.noise(cx * 0.002, cy * 0.002);
  drawMicroSpeckles(
    ctx,
    w,
    h,
    palette.highlight,
    Math.round(90 + dustNoise * 70),
    palette.isLight ? 0.25 : 0.34,
    rng
  );
  applyBloomPass(ctx, w, h, palette.isLight, palette.isLight ? 0.16 : 0.28, 22);
}
