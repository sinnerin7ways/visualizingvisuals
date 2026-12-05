import { hexToRgba } from './utils';

/** Draws a subtle studio backdrop with a soft radial spotlight and edge vignette. */
export function drawLineBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bgHex: string
): void {
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.hypot(width, height) * 0.56;

  // Soft center lift
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.75);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle edge vignette
  const vig = ctx.createRadialGradient(cx, cy, maxR * 0.38, cx, cy, maxR);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

export interface StyledLineOptions {
  shadowAlpha?: number;
  glowAlpha?: number;
  highlightAlpha?: number;
  alpha?: number;
}

/**
 * Shared 4-pass tactile line renderer (shadow -> ambient halo -> rounded core -> inner sheen).
 * Used by both Drop Sticks and Bug Walk for a cohesive studio line language.
 */
export function drawStyledLinePath(
  ctx: CanvasRenderingContext2D,
  tracePath: (c: CanvasRenderingContext2D) => void,
  colorHex: string,
  width: number,
  options: StyledLineOptions = {}
): void {
  const {
    shadowAlpha = 0.42,
    glowAlpha = 0.2,
    highlightAlpha = 0.34,
    alpha = 1,
  } = options;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Soft cast shadow for physical depth stacking
  const shadowOffset = Math.max(2, width * 0.42);
  ctx.save();
  ctx.translate(shadowOffset, shadowOffset * 1.3);
  ctx.beginPath();
  tracePath(ctx);
  ctx.strokeStyle = `rgba(0, 0, 0, ${(shadowAlpha * alpha).toFixed(3)})`;
  ctx.lineWidth = width * 1.16;
  ctx.stroke();
  ctx.restore();

  // 2. Soft ambient halo
  if (glowAlpha > 0) {
    ctx.beginPath();
    tracePath(ctx);
    ctx.strokeStyle = hexToRgba(colorHex, glowAlpha * alpha);
    ctx.lineWidth = width * 2.05;
    ctx.stroke();
  }

  // 3. Core rounded stroke
  ctx.beginPath();
  tracePath(ctx);
  ctx.strokeStyle = hexToRgba(colorHex, alpha);
  ctx.lineWidth = width;
  ctx.stroke();

  // 4. Crisp inner specular highlight
  if (highlightAlpha > 0 && width >= 3) {
    ctx.beginPath();
    tracePath(ctx);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(highlightAlpha * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, width * 0.27);
    ctx.stroke();
  }

  ctx.restore();
}
