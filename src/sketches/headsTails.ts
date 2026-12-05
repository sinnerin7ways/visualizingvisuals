import {
  clamp01,
  createAnimationLoop,
  createSketchCanvas,
  drawStudioStage,
  easeOutCubic,
  loadImages,
  prefersReducedMotion,
  type SketchHandle,
} from './utils';

type CoinFace = 'heads' | 'tails';
type CoinOutcome = 'none' | CoinFace;

const CANVAS_SIZE = 768;
const COIN_RADIUS = 196;
const BASE_Y = CANVAS_SIZE * 0.52;
const FLIP_DURATION_MS = 860;

export function mountHeadsTails(containerId: string): SketchHandle | null {
  const stage = createSketchCanvas(containerId, CANVAS_SIZE, CANVAS_SIZE, {
    label: 'Heads or Tails coin — click to flip',
  });
  if (!stage) return null;

  const { canvas, ctx } = stage;
  canvas.style.cursor = 'pointer';
  const reducedMotion = prefersReducedMotion();

  let headImage: HTMLImageElement | null = null;
  let tailImage: HTMLImageElement | null = null;
  let noneImage: HTMLImageElement | null = null;

  let outcome: CoinOutcome = 'none';
  let startFace: CoinFace = 'heads';
  let targetFace: CoinFace = 'heads';
  let totalAngle = 0;
  let flipStartMs = 0;
  let flipping = false;
  let ready = false;

  let headsCount = 0;
  let tailsCount = 0;

  const flipBtn = document.getElementById('paintFrame') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('resetBtn') as HTMLButtonElement | null;
  const msgEl = document.getElementById('message');
  const headsCountEl = document.getElementById('headsCount');
  const tailsCountEl = document.getElementById('tailsCount');

  const syncStats = (): void => {
    if (headsCountEl) headsCountEl.textContent = headsCount.toLocaleString();
    if (tailsCountEl) tailsCountEl.textContent = tailsCount.toLocaleString();
  };

  const finishFlip = (): void => {
    flipping = false;
    outcome = targetFace;
    if (outcome === 'heads') headsCount++;
    else tailsCount++;
    syncStats();
    if (msgEl) msgEl.textContent = outcome === 'heads' ? 'Heads' : 'Tails';
  };

  const drawCoinFrame = (
    faceImg: HTMLImageElement | null,
    angle: number,
    lift: number,
    perspScale: number,
    landPulseT: number
  ): void => {
    if (!faceImg) return;

    const cx = CANVAS_SIZE / 2;
    const cy = BASE_Y - lift;
    const r = COIN_RADIUS * perspScale;

    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const absCos = Math.max(0.055, Math.abs(cosA));

    // Subtle warm landing pulse ring right after touch-down
    if (landPulseT > 0 && landPulseT < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, BASE_Y, COIN_RADIUS * (1 + landPulseT * 0.34), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(218, 178, 98, ${(1 - landPulseT) * 0.42})`;
      ctx.lineWidth = 4 * (1 - landPulseT) + 1;
      ctx.stroke();
      ctx.restore();
    }

    // Dynamic elliptical ground shadow beneath the coin
    ctx.save();
    const shadowScale = Math.max(0.52, 1 - lift / 360);
    const shadowAlpha = Math.max(0.18, 0.54 - lift / 340);
    const shadowY = BASE_Y + COIN_RADIUS * 0.88;
    ctx.translate(cx, shadowY);
    ctx.scale(shadowScale, shadowScale * 0.24);
    const shadowGrad = ctx.createRadialGradient(0, 0, COIN_RADIUS * 0.15, 0, 0, COIN_RADIUS * 1.15);
    shadowGrad.addColorStop(0, `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`);
    shadowGrad.addColorStop(0.65, `rgba(0, 0, 0, ${(shadowAlpha * 0.45).toFixed(3)})`);
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.arc(0, 0, COIN_RADIUS * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3D metallic bronze rim thickness visible as the coin tilts
    const edgeDepth = Math.abs(sinA) * 26 * perspScale;
    if (edgeDepth > 1) {
      const dir = sinA >= 0 ? 1 : -1;
      ctx.save();
      const edgeGrad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
      edgeGrad.addColorStop(0, '#5e4720');
      edgeGrad.addColorStop(0.35, '#c49d4e');
      edgeGrad.addColorStop(0.65, '#8f6f32');
      edgeGrad.addColorStop(1, '#4c3818');
      ctx.fillStyle = edgeGrad;

      // Draw layered edge slice connecting back rim to front face
      const steps = 6;
      for (let s = steps; s >= 1; s--) {
        const offsetY = (dir * edgeDepth * s) / steps;
        ctx.beginPath();
        ctx.ellipse(cx, cy + offsetY, r, r * absCos, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw the transparent coin artwork scaled vertically by |cos(angle)|
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, absCos);
    ctx.drawImage(faceImg, -r, -r, r * 2, r * 2);
    ctx.restore();

    // Sweeping metallic light sheen clipped to the coin face
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, absCos);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.99, 0, Math.PI * 2);
    ctx.clip();

    const sheenOffset = Math.sin(angle) * r * 1.3;
    const sheen = ctx.createLinearGradient(
      -r,
      -r + sheenOffset,
      r,
      r + sheenOffset
    );
    sheen.addColorStop(0, 'rgba(255, 245, 210, 0)');
    sheen.addColorStop(0.45, 'rgba(255, 245, 210, 0.24)');
    sheen.addColorStop(0.55, 'rgba(255, 245, 210, 0.24)');
    sheen.addColorStop(1, 'rgba(255, 245, 210, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    // Subtle rim highlight
    ctx.strokeStyle = 'rgba(255, 232, 175, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  const renderFrame = (): void => {
    drawStudioStage(ctx, CANVAS_SIZE, CANVAS_SIZE, 0.44);
    if (!ready) return;

    if (!flipping) {
      const img =
        outcome === 'heads'
          ? headImage
          : outcome === 'tails'
            ? tailImage
            : noneImage;
      drawCoinFrame(img, 0, 0, 1, 0);
      return;
    }

    const elapsed = performance.now() - flipStartMs;
    const t = clamp01(elapsed / FLIP_DURATION_MS);

    const airPhase = 0.84;
    let angle = totalAngle;
    let lift = 0;
    let persp = 1;
    let landPulseT = 0;

    if (t < airPhase) {
      const airT = t / airPhase;
      angle = easeOutCubic(airT) * totalAngle;
      const arc = Math.sin(airT * Math.PI);
      lift = arc * 140;
      persp = 1 + arc * 0.14;
    } else {
      const bounceT = (t - airPhase) / (1 - airPhase);
      lift = Math.sin(bounceT * Math.PI) * 14;
      landPulseT = bounceT;
    }

    const halfTurnIndex = Math.floor((angle + Math.PI / 2) / Math.PI);
    const activeFace: CoinFace =
      halfTurnIndex % 2 === 0
        ? startFace
        : startFace === 'heads'
          ? 'tails'
          : 'heads';
    const activeImg = activeFace === 'heads' ? headImage : tailImage;

    drawCoinFrame(activeImg, angle, lift, persp, landPulseT);

    if (t >= 1) {
      finishFlip();
      drawStudioStage(ctx, CANVAS_SIZE, CANVAS_SIZE, 0.44);
      drawCoinFrame(targetFace === 'heads' ? headImage : tailImage, 0, 0, 1, 0);
      loop.stop();
    }
  };

  const loop = createAnimationLoop(renderFrame);

  const triggerFlip = (): void => {
    if (!ready) return;

    startFace = outcome === 'tails' ? 'tails' : 'heads';
    targetFace = Math.random() < 0.5 ? 'heads' : 'tails';

    // Even half-turns land on startFace; odd half-turns land on the opposite face
    const halfTurns = targetFace === startFace ? 6 : 5;
    totalAngle = halfTurns * Math.PI;
    flipStartMs = performance.now();

    if (reducedMotion) {
      finishFlip();
      renderFrame();
      return;
    }

    flipping = true;
    if (msgEl) msgEl.textContent = 'Flipping...';
    loop.start();
  };

  const resetSession = (): void => {
    flipping = false;
    outcome = 'none';
    headsCount = 0;
    tailsCount = 0;
    syncStats();
    if (msgEl) msgEl.textContent = 'Tap the coin or click Flip.';
    loop.stop();
    renderFrame();
  };

  let destroyed = false;
  drawStudioStage(ctx, CANVAS_SIZE, CANVAS_SIZE, 0.44);

  void loadImages({
    heads: '/assets/heads-tails/heads.webp',
    tails: '/assets/heads-tails/tails.webp',
    none: '/assets/heads-tails/none.webp',
  }).then((imgs) => {
    if (destroyed) return;
    headImage = imgs.heads;
    tailImage = imgs.tails;
    noneImage = imgs.none;
    ready = true;
    flipBtn?.addEventListener('click', triggerFlip);
    resetBtn?.addEventListener('click', resetSession);
    canvas.addEventListener('click', triggerFlip);
    syncStats();
    renderFrame();
  });

  return {
    canvas,
    ctx,
    destroy() {
      destroyed = true;
      loop.stop();
    },
  };
}
