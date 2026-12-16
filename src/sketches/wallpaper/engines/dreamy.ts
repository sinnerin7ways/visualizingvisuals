import type { SeededRandom } from '../../prng';
import { hexToRgba } from '../../utils';
import type { WallpaperRecipe } from '../../wallpaperRecipe';
import {
  applyBloomPass,
  drawMicroSpeckles,
  type VectorField2D,
} from '../field';

/**
 * Dreamy: ethereal twilight skies, painterly cumulus clouds, mirror lakes,
 * drifting lanterns, volumetric sunbeams, and surreal floating dream windows.
 */
export function renderDreamy(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
): void {
  const { palette, density, subtype } = recipe;
  const unit = Math.min(w, h);
  const horizonY = h * (recipe.aspect === '9:16' ? rng.range(0.68, 0.76) : rng.range(0.64, 0.74));

  // Plane 1: Painterly multi-stop twilight sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, palette.bgDeep);
  sky.addColorStop(0.38, palette.bgMid);
  sky.addColorStop(0.66, palette.primary);
  sky.addColorStop(0.84, palette.accent);
  sky.addColorStop(1, palette.bgDeep);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft celestial glow behind clouds
  const sunX = recipe.anchorX * w;
  const sunY = Math.min(horizonY - unit * 0.14, h * rng.range(0.32, 0.52));
  ctx.save();
  ctx.globalCompositeOperation = palette.isLight ? 'soft-light' : 'screen';
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, unit * 0.72);
  sunHalo.addColorStop(0, hexToRgba(palette.highlight, 0.72));
  sunHalo.addColorStop(0.32, hexToRgba(palette.accent, 0.42));
  sunHalo.addColorStop(0.7, hexToRgba(palette.tertiary, 0.16));
  sunHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunHalo;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Helper to paint soft backlit cumulus clouds
  const drawCloudBank = (
    targetCtx: CanvasRenderingContext2D,
    baseY: number,
    puffCount: number,
    scaleMul: number,
    colBody: string,
    colRim: string
  ): void => {
    for (let i = 0; i < puffCount; i++) {
      const px = rng.range(-0.08, 1.08) * w;
      const py = baseY + (field.noise(px / unit * 2.1, baseY / unit) - 0.5) * unit * 0.16;
      const pr = unit * rng.range(0.08, 0.19) * scaleMul;
      const cg = targetCtx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
      cg.addColorStop(0, hexToRgba(colRim, 0.62));
      cg.addColorStop(0.45, hexToRgba(colBody, 0.54));
      cg.addColorStop(1, hexToRgba(colBody, 0));
      targetCtx.fillStyle = cg;
      targetCtx.beginPath();
      targetCtx.arc(px, py, pr, 0, Math.PI * 2);
      targetCtx.fill();
    }
  };

  if (subtype === 0) {
    // --- Cloud Archipelago & Crescent Moon ---
    drawMicroSpeckles(ctx, w, horizonY, palette.highlight, Math.round(140 * density), 0.42, rng);

    // Glowing crescent moon rendered cleanly via offscreen cutout (no flat sky sticker)
    const moonR = unit * rng.range(0.08, 0.12);
    const moonPad = Math.ceil(moonR * 2.4);
    const moonBuf = document.createElement('canvas');
    moonBuf.width = moonPad;
    moonBuf.height = moonPad;
    const mctx = moonBuf.getContext('2d');
    if (mctx) {
      const mcx = moonPad * 0.5;
      const mcy = moonPad * 0.5;
      mctx.fillStyle = palette.highlight;
      mctx.beginPath();
      mctx.arc(mcx, mcy, moonR, 0, Math.PI * 2);
      mctx.fill();
      mctx.globalCompositeOperation = 'destination-out';
      mctx.beginPath();
      mctx.arc(mcx + moonR * 0.42, mcy - moonR * 0.16, moonR * 0.92, 0, Math.PI * 2);
      mctx.fill();
      ctx.drawImage(moonBuf, sunX - mcx, sunY - mcy);
    }

    // 4 layered painterly cloud banks rising from the lower sky
    drawCloudBank(ctx, h * 0.52, 26, 1.15, palette.secondary, palette.accent);
    drawCloudBank(ctx, h * 0.66, 32, 1.25, palette.primary, palette.highlight);
    drawCloudBank(ctx, h * 0.8, 34, 1.35, palette.bgMid, palette.tertiary);
    drawCloudBank(ctx, h * 0.94, 30, 1.45, palette.bgDeep, palette.primary);

    // Drifting star-motes / dream pollen
    drawMicroSpeckles(ctx, w, h, palette.highlight, Math.round(110 * density), 0.55, rng);
  } else if (subtype === 1) {
    // --- Mirror Lake & Drifting Sky Lanterns ---
    const scene = document.createElement('canvas');
    scene.width = w;
    scene.height = h;
    const sctx = scene.getContext('2d');
    if (!sctx) return;

    sctx.drawImage(ctx.canvas, 0, 0);
    drawMicroSpeckles(sctx, w, horizonY, palette.highlight, Math.round(130 * density), 0.4, rng);
    drawCloudBank(sctx, horizonY * 0.72, 22, 0.95, palette.secondary, palette.accent);

    // Layered misty mountain silhouettes above the mirror lake
    for (let m = 0; m < 3; m++) {
      const t = m / 2;
      const ridgeY = horizonY - unit * (0.14 - t * 0.05);
      sctx.beginPath();
      sctx.moveTo(0, horizonY);
      for (let x = 0; x <= w; x += Math.max(10, Math.floor(w / 120))) {
        const n = field.fbm((x / unit) * (1.8 + m * 0.7) + m * 5, m * 2.3, 4, 0.52);
        sctx.lineTo(x, ridgeY - n * unit * (0.18 - t * 0.04));
      }
      sctx.lineTo(w, horizonY);
      sctx.closePath();
      sctx.fillStyle = hexToRgba(m === 2 ? palette.bgDeep : palette.bgMid, 0.52 + t * 0.38);
      sctx.fill();
    }

    // Floating warm glowing sky lanterns drifting upward
    const lanternCount = Math.round(rng.range(16, 28) * density);
    for (let i = 0; i < lanternCount; i++) {
      const lx = rng.range(0.08, 0.92) * w;
      const ly = rng.range(0.16, 0.92) * horizonY;
      const lr = unit * rng.range(0.006, 0.018);

      const lg = sctx.createRadialGradient(lx, ly, 0, lx, ly, lr * 5.2);
      lg.addColorStop(0, hexToRgba(palette.highlight, 0.92));
      lg.addColorStop(0.28, hexToRgba(palette.accent, 0.52));
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = lg;
      sctx.beginPath();
      sctx.arc(lx, ly, lr * 5.2, 0, Math.PI * 2);
      sctx.fill();

      sctx.fillStyle = palette.highlight;
      sctx.beginPath();
      sctx.roundRect(lx - lr * 0.65, ly - lr * 0.9, lr * 1.3, lr * 1.8, lr * 0.45);
      sctx.fill();
    }

    ctx.drawImage(scene, 0, 0);

    // Glassy rippled lake reflection below horizonY
    const waterH = h - horizonY;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, w, waterH);
    ctx.clip();
    const stripH = Math.max(2, Math.round(unit * 0.003));
    const maxRipple = unit * 0.018;
    ctx.globalAlpha = 0.82;
    for (let y = 0; y < waterH; y += stripH) {
      const t = y / waterH;
      const rawSrcY = horizonY - t * Math.min(horizonY, waterH * 1.25) - stripH;
      const srcY = Math.min(h - stripH, Math.max(0, rawSrcY));
      const ripple = Math.sin(t * 42 + field.noise(t * 6, 2.1) * 5) * unit * (0.002 + t * 0.015);
      // Slight horizontal overdraw prevents edge gaps when strips shift
      ctx.drawImage(
        scene,
        0,
        srcY,
        w,
        Math.max(1, stripH),
        ripple - maxRipple,
        horizonY + y,
        w + maxRipple * 2,
        stripH + 0.6
      );
    }
    ctx.globalAlpha = 1;
    const tint = ctx.createLinearGradient(0, horizonY, 0, h);
    tint.addColorStop(0, hexToRgba(palette.bgDeep, 0.14));
    tint.addColorStop(1, hexToRgba(palette.bgDeep, 0.72));
    ctx.fillStyle = tint;
    ctx.fillRect(0, horizonY, w, waterH);
    ctx.restore();
  } else if (subtype === 2) {
    // --- Twilight Sunbeam Clearing ---
    drawCloudBank(ctx, h * 0.34, 24, 1.1, palette.secondary, palette.highlight);

    // Diagonal volumetric god-rays pouring through mist
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'soft-light' : 'screen';
    const rays = rng.int(7, 12);
    const rayAngle = rng.range(0.22, 0.52) * rng.pick([-1, 1]);
    for (let i = 0; i < rays; i++) {
      const rx = rng.range(0.05, 0.95) * w;
      const rw = unit * rng.range(0.04, 0.13);
      ctx.save();
      ctx.translate(rx, -unit * 0.1);
      ctx.rotate(rayAngle);
      const rg = ctx.createLinearGradient(0, 0, 0, h * 1.3);
      rg.addColorStop(0, hexToRgba(palette.highlight, rng.range(0.18, 0.36)));
      rg.addColorStop(0.55, hexToRgba(palette.accent, rng.range(0.08, 0.18)));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(-rw / 2, 0, rw, h * 1.3);
      ctx.restore();
    }
    ctx.restore();

    // Soft rolling dream hills & backlit fog valleys
    for (let l = 0; l < 5; l++) {
      const t = l / 4;
      const baseY = h * (0.52 + t * 0.38);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += Math.max(10, Math.floor(w / 120))) {
        const n = field.fbm((x / unit) * (1.4 + l * 0.45) + l * 4, l * 1.7, 4, 0.5);
        ctx.lineTo(x, baseY + (n - 0.5) * unit * 0.22);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const hg = ctx.createLinearGradient(0, baseY - unit * 0.15, 0, h);
      hg.addColorStop(0, hexToRgba(l === 4 ? palette.bgDeep : palette.bgMid, 0.35 + t * 0.58));
      hg.addColorStop(1, palette.bgDeep);
      ctx.fillStyle = hg;
      ctx.fill();
    }

    drawMicroSpeckles(ctx, w, h, palette.highlight, Math.round(140 * density), 0.48, rng);
  } else {
    // --- Floating Dream Window in Clouds ---
    drawMicroSpeckles(ctx, w, h * 0.7, palette.highlight, Math.round(140 * density), 0.38, rng);
    drawCloudBank(ctx, h * 0.46, 24, 1.05, palette.secondary, palette.tertiary);

    const doorW = unit * rng.range(0.22, 0.29);
    const doorH = doorW * 1.62;
    const dx = sunX - doorW / 2;
    const dy = recipe.anchorY * h - doorH * 0.48;

    // Radiant cascade of light spilling forward from the floating window
    ctx.save();
    ctx.globalCompositeOperation = palette.isLight ? 'soft-light' : 'screen';
    const spill = ctx.createLinearGradient(sunX, dy, sunX, h);
    spill.addColorStop(0, hexToRgba(palette.highlight, 0.72));
    spill.addColorStop(0.45, hexToRgba(palette.accent, 0.32));
    spill.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spill;
    ctx.beginPath();
    ctx.moveTo(dx, dy + doorH);
    ctx.lineTo(dx + doorW, dy + doorH);
    ctx.lineTo(dx + doorW * 2.2, h);
    ctx.lineTo(dx - doorW * 1.2, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Glowing arched window portal
    ctx.save();
    ctx.beginPath();
    ctx.arc(sunX, dy + doorW / 2, doorW / 2, Math.PI, 0);
    ctx.lineTo(dx + doorW, dy + doorH);
    ctx.lineTo(dx, dy + doorH);
    ctx.closePath();

    const portalFill = ctx.createLinearGradient(sunX, dy, sunX, dy + doorH);
    portalFill.addColorStop(0, palette.highlight);
    portalFill.addColorStop(0.5, palette.accent);
    portalFill.addColorStop(1, palette.primary);
    ctx.fillStyle = portalFill;
    ctx.fill();

    ctx.strokeStyle = hexToRgba(palette.highlight, 0.9);
    ctx.lineWidth = Math.max(2, unit * 0.004);
    ctx.stroke();

    // Window muntin crossbars
    ctx.strokeStyle = hexToRgba(palette.bgMid, 0.42);
    ctx.lineWidth = Math.max(1.4, unit * 0.0022);
    ctx.beginPath();
    ctx.moveTo(sunX, dy);
    ctx.lineTo(sunX, dy + doorH);
    ctx.moveTo(dx, dy + doorW * 0.55);
    ctx.lineTo(dx + doorW, dy + doorW * 0.55);
    ctx.moveTo(dx, dy + doorH * 0.72);
    ctx.lineTo(dx + doorW, dy + doorH * 0.72);
    ctx.stroke();
    ctx.restore();

    // Soft foreground clouds cradling the base of the floating window
    drawCloudBank(ctx, dy + doorH + unit * 0.03, 28, 1.2, palette.primary, palette.highlight);
    drawCloudBank(ctx, h * 0.9, 26, 1.3, palette.bgDeep, palette.secondary);
    drawMicroSpeckles(ctx, w, h, palette.highlight, Math.round(90 * density), 0.5, rng);
  }

  applyBloomPass(ctx, w, h, palette.isLight, palette.isLight ? 0.16 : 0.32, 26);
}
