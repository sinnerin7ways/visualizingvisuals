import p5 from 'p5';
import {
  bindSaveCanvas,
  clamp01,
  drawStudioStage,
  easeOutCubic,
  labelCanvas,
  prefersReducedMotion,
} from './utils';

const CANVAS_SIZE = 1024;
const BALL_RADIUS = 104;
const FONT_SIZE = 74;

const BALL_POSITIONS: readonly [number, number][] = [
  [CANVAS_SIZE * 0.32, CANVAS_SIZE * 0.24],
  [CANVAS_SIZE * 0.68, CANVAS_SIZE * 0.24],
  [CANVAS_SIZE * 0.32, CANVAS_SIZE * 0.50],
  [CANVAS_SIZE * 0.68, CANVAS_SIZE * 0.50],
  [CANVAS_SIZE * 0.32, CANVAS_SIZE * 0.76],
  [CANVAS_SIZE * 0.68, CANVAS_SIZE * 0.76],
];

interface BallState {
  value: number;
  isPowerball: boolean;
  x: number;
  y: number;
  tilt: number;
  delayMs: number;
}

/** Smooth overshoot ease-out for a tactile lottery-ball pop-in. */
function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function mountDrawPowerball(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const reducedMotion = prefersReducedMotion();

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let balls: BallState[] = [];
    let drawStartMs = 0;
    let animating = false;
    let messageUpdated = false;

    const messageEl = document.getElementById('message');

    const shuffleFisherYates = (arr: number[]): void => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
    };

    const startNewDraw = (): void => {
      const pool = Array.from({ length: 69 }, (_, i) => i + 1);
      shuffleFisherYates(pool);
      const whites = pool.slice(0, 5).sort((a, b) => a - b);
      const powerball = Math.floor(Math.random() * 26) + 1;

      balls = [
        ...whites.map((value, i) => ({
          value,
          isPowerball: false,
          x: BALL_POSITIONS[i][0],
          y: BALL_POSITIONS[i][1],
          tilt: (Math.random() - 0.5) * 0.22,
          delayMs: i * 110,
        })),
        {
          value: powerball,
          isPowerball: true,
          x: BALL_POSITIONS[5][0],
          y: BALL_POSITIONS[5][1],
          tilt: (Math.random() - 0.5) * 0.18,
          delayMs: 5 * 110 + 130, // Slight dramatic pause before the red Powerball
        },
      ];

      drawStartMs = performance.now();
      messageUpdated = false;

      if (reducedMotion) {
        animating = false;
        syncMessage();
        p.redraw();
      } else {
        if (messageEl) messageEl.textContent = 'Drawing numbers...';
        animating = true;
        p.loop();
      }
    };

    const syncMessage = (): void => {
      if (!messageEl || balls.length < 6) return;
      const whites = balls
        .slice(0, 5)
        .map((b) => String(b.value).padStart(2, '0'))
        .join(' · ');
      const pb = String(balls[5].value).padStart(2, '0');
      messageEl.textContent = `${whites}  +  PB ${pb}`;
      messageUpdated = true;
    };

    const drawStage = (): void => {
      if (!ctx) return;
      drawStudioStage(ctx, CANVAS_SIZE, CANVAS_SIZE, 0.42);

      // Subtle recessed tray sockets
      for (let i = 0; i < BALL_POSITIONS.length; i++) {
        const [sx, sy] = BALL_POSITIONS[i];
        const isPb = i === 5;

        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, BALL_RADIUS + 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = isPb
          ? 'rgba(232, 51, 36, 0.28)'
          : 'rgba(207, 211, 220, 0.08)';
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawBall = (ball: BallState, elapsedMs: number): void => {
      if (!ctx) return;
      const animDuration = 420;
      const rawT = reducedMotion
        ? 1
        : clamp01((elapsedMs - ball.delayMs) / animDuration);
      if (rawT <= 0) return;

      const scale = reducedMotion ? 1 : easeOutBack(rawT);
      const lift = reducedMotion ? 0 : (1 - easeOutCubic(rawT)) * 28;
      const rot = ball.tilt + (reducedMotion ? 0 : (1 - easeOutCubic(rawT)) * -0.45);
      const r = BALL_RADIUS * scale;

      ctx.save();

      // Expanding crimson pulse ring on Powerball landing
      if (ball.isPowerball && !reducedMotion && rawT > 0.15 && rawT < 1) {
        const ringT = (rawT - 0.15) / 0.85;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_RADIUS * (1 + ringT * 0.42), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 86, 62, ${(1 - ringT) * 0.45})`;
        ctx.lineWidth = 4 * (1 - ringT) + 1;
        ctx.stroke();
      }

      // Subtle ambient crimson glow behind the Powerball
      if (ball.isPowerball) {
        const glow = ctx.createRadialGradient(
          ball.x,
          ball.y,
          r * 0.4,
          ball.x,
          ball.y,
          r * 1.65
        );
        glow.addColorStop(0, `rgba(232, 51, 36, ${0.26 * rawT})`);
        glow.addColorStop(1, 'rgba(232, 51, 36, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, r * 1.65, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft cast shadow on stage
      ctx.save();
      ctx.translate(ball.x + 8 + lift * 0.35, ball.y + 16 + lift * 0.5);
      ctx.scale(1, 0.88);
      const shadowGrad = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.12);
      shadowGrad.addColorStop(0, `rgba(0, 0, 0, ${0.58 * rawT})`);
      shadowGrad.addColorStop(0.7, `rgba(0, 0, 0, ${0.25 * rawT})`);
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Move to ball center (with subtle vertical drop-in lift)
      ctx.translate(ball.x, ball.y - lift);

      // 3D sphere shading
      const sphere = ctx.createRadialGradient(
        -r * 0.32,
        -r * 0.36,
        r * 0.08,
        0,
        0,
        r * 1.05
      );
      if (ball.isPowerball) {
        sphere.addColorStop(0, '#ff8672');
        sphere.addColorStop(0.35, '#ef3c2d');
        sphere.addColorStop(0.78, '#b81a14');
        sphere.addColorStop(1, '#6e0d0b');
      } else {
        sphere.addColorStop(0, '#ffffff');
        sphere.addColorStop(0.45, '#f4f1e8');
        sphere.addColorStop(0.82, '#cfc9bc');
        sphere.addColorStop(1, '#9c9689');
      }

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = sphere;
      ctx.fill();

      // Subtle rim definition
      ctx.lineWidth = 2;
      ctx.strokeStyle = ball.isPowerball
        ? 'rgba(255, 200, 190, 0.22)'
        : 'rgba(255, 255, 255, 0.35)';
      ctx.stroke();

      // Rotated medallion + bold numeral (classic tumbling lottery-ball feel)
      ctx.save();
      ctx.rotate(rot);

      const medR = r * 0.56;
      ctx.beginPath();
      ctx.arc(0, 0, medR, 0, Math.PI * 2);
      ctx.fillStyle = ball.isPowerball
        ? 'rgba(255, 255, 255, 0.94)'
        : 'rgba(255, 255, 255, 0.55)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ball.isPowerball
        ? 'rgba(138, 18, 16, 0.25)'
        : 'rgba(18, 19, 23, 0.14)';
      ctx.stroke();

      ctx.fillStyle = ball.isPowerball ? '#b81a14' : '#14161c';
      ctx.font = `800 ${Math.round(FONT_SIZE * scale)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ball.value), 0, 3 * scale);
      ctx.restore();

      // Glossy top-left specular highlight
      ctx.save();
      ctx.translate(-r * 0.32, -r * 0.36);
      ctx.rotate(-0.65);
      const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.38);
      spec.addColorStop(0, 'rgba(255, 255, 255, 0.58)');
      spec.addColorStop(0.6, 'rgba(255, 255, 255, 0.14)');
      spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = spec;
      ctx.scale(1, 0.62);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noLoop();
      ctx = p.drawingContext as CanvasRenderingContext2D;
      labelCanvas(ctx, 'Powerball lottery drawing tray — click to draw numbers');

      document.getElementById('paintFrame')?.addEventListener('click', startNewDraw);
      ctx.canvas.addEventListener('click', startNewDraw);
      ctx.canvas.style.cursor = 'pointer';
      bindSaveCanvas(p, 'savePNG', 'draw-powerball');

      startNewDraw();
    };

    p.draw = () => {
      const elapsedMs = performance.now() - drawStartMs;
      drawStage();

      for (const ball of balls) {
        drawBall(ball, elapsedMs);
      }

      const totalDuration = 5 * 110 + 130 + 460;
      if (animating && elapsedMs >= totalDuration) {
        animating = false;
        if (!messageUpdated) syncMessage();
        p.noLoop();
      }
    };
  }, container);
}
