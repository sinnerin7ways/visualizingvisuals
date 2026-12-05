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
const CENTER = CANVAS_SIZE / 2;
const BALL_R = 406;
const WINDOW_R = 202;
const TRI_R = 164;

const SHAKE_MS = 480;
const RISE_MS = 880;
const TOTAL_ANIM_MS = SHAKE_MS + RISE_MS;

type ProphecyTone = 'yes' | 'maybe' | 'no';

interface Prophecy {
  text: string;
  lines: readonly string[];
  tone: ProphecyTone;
}

interface LiquidBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

const PROPHECIES: readonly Prophecy[] = [
  { text: 'It is certain', lines: ['IT IS', 'CERTAIN'], tone: 'yes' },
  { text: 'It is decidedly so', lines: ['IT IS', 'DECIDEDLY', 'SO'], tone: 'yes' },
  { text: 'Without a doubt', lines: ['WITHOUT', 'A DOUBT'], tone: 'yes' },
  { text: 'Yes definitely', lines: ['YES', 'DEFINITELY'], tone: 'yes' },
  { text: 'You may rely on it', lines: ['YOU MAY', 'RELY ON IT'], tone: 'yes' },
  { text: 'As I see it, yes', lines: ['AS I SEE IT,', 'YES'], tone: 'yes' },
  { text: 'Most likely', lines: ['MOST', 'LIKELY'], tone: 'yes' },
  { text: 'Outlook good', lines: ['OUTLOOK', 'GOOD'], tone: 'yes' },
  { text: 'Yes', lines: ['YES'], tone: 'yes' },
  { text: 'Signs point to yes', lines: ['SIGNS', 'POINT TO', 'YES'], tone: 'yes' },
  { text: 'Reply hazy, try again', lines: ['REPLY HAZY,', 'TRY AGAIN'], tone: 'maybe' },
  { text: 'Ask again later', lines: ['ASK AGAIN', 'LATER'], tone: 'maybe' },
  { text: 'Better not tell you now', lines: ['BETTER NOT', 'TELL YOU', 'NOW'], tone: 'maybe' },
  { text: 'Cannot predict now', lines: ['CANNOT', 'PREDICT', 'NOW'], tone: 'maybe' },
  { text: 'Concentrate and ask again', lines: ['CONCENTRATE', 'AND ASK', 'AGAIN'], tone: 'maybe' },
  { text: "Don't count on it", lines: ["DON'T", 'COUNT ON', 'IT'], tone: 'no' },
  { text: 'My reply is no', lines: ['MY REPLY', 'IS NO'], tone: 'no' },
  { text: 'My sources say no', lines: ['MY SOURCES', 'SAY NO'], tone: 'no' },
  { text: 'Outlook not so good', lines: ['OUTLOOK', 'NOT SO', 'GOOD'], tone: 'no' },
  { text: 'Very doubtful', lines: ['VERY', 'DOUBTFUL'], tone: 'no' },
];

const INITIAL_PROPHECY: Prophecy = {
  text: 'Ask a question and shake.',
  lines: ['ASK &', 'SHAKE'],
  tone: 'maybe',
};

const TONE_ACCENTS: Record<ProphecyTone, { glow: string; edge: string; text: string }> = {
  yes: {
    glow: 'rgba(75, 241, 172, 0.28)',
    edge: 'rgba(130, 248, 206, 0.55)',
    text: '#eefdf7',
  },
  maybe: {
    glow: 'rgba(132, 162, 255, 0.28)',
    edge: 'rgba(168, 192, 255, 0.55)',
    text: '#eef3ff',
  },
  no: {
    glow: 'rgba(255, 112, 112, 0.24)',
    edge: 'rgba(255, 160, 160, 0.48)',
    text: '#fff0f0',
  },
};

export function mountPropheticPoolBall(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const reducedMotion = prefersReducedMotion();

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let currentProphecy: Prophecy = INITIAL_PROPHECY;
    let pendingProphecy: Prophecy = INITIAL_PROPHECY;
    let phase: 'idle' | 'shaking' | 'rising' = 'idle';
    let animStartMs = 0;
    let targetTilt = 0;

    const bubbles: LiquidBubble[] = Array.from({ length: 22 }, () => {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * (WINDOW_R - 14);
      return {
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -0.15 - Math.random() * 0.35,
        r: 2 + Math.random() * 4.5,
        alpha: 0.08 + Math.random() * 0.18,
      };
    });

    const shakeBtn = document.getElementById('shakeBall') as HTMLButtonElement | null;
    const messageEl = document.getElementById('message');

    const pickNextProphecy = (): Prophecy => {
      let next = PROPHECIES[Math.floor(Math.random() * PROPHECIES.length)];
      if (next.text === currentProphecy.text) {
        next = PROPHECIES[(PROPHECIES.indexOf(next) + 1) % PROPHECIES.length];
      }
      return next;
    };

    const stirBubbles = (): void => {
      for (const b of bubbles) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 2.5 + Math.random() * 5.5;
        b.vx = Math.cos(angle) * speed;
        b.vy = Math.sin(angle) * speed;
      }
    };

    const triggerShake = (): void => {
      pendingProphecy = pickNextProphecy();
      targetTilt = (Math.random() - 0.5) * 0.12;

      if (reducedMotion) {
        currentProphecy = pendingProphecy;
        phase = 'idle';
        if (messageEl) messageEl.textContent = currentProphecy.text;
        p.redraw();
        return;
      }

      animStartMs = performance.now();
      phase = 'shaking';
      stirBubbles();
      if (messageEl) messageEl.textContent = 'Consulting the depths...';
    };

    const updateBubbles = (): void => {
      for (const b of bubbles) {
        b.x += b.vx;
        b.y += b.vy;
        // Gently damp swirl velocity back to lazy upward drift
        b.vx *= 0.96;
        b.vy = b.vy * 0.96 - 0.012;
        if (b.vy < -0.55 && phase === 'idle') b.vy = -0.55;

        const dist = Math.hypot(b.x, b.y);
        if (dist > WINDOW_R - 8) {
          // Wrap gently back to the bottom half of the liquid chamber
          b.x = (Math.random() - 0.5) * (WINDOW_R * 1.4);
          b.y = WINDOW_R * 0.72 + Math.random() * 24;
          b.vx = (Math.random() - 0.5) * 0.2;
          b.vy = -0.2 - Math.random() * 0.3;
        }
      }
    };

    const drawStage = (): void => {
      if (!ctx) return;
      drawStudioStage(ctx, CANVAS_SIZE, CANVAS_SIZE, 0.42);
    };

    const drawTriangleDie = (
      prophecy: Prophecy,
      cx: number,
      cy: number,
      scale: number,
      alpha: number,
      rotation: number
    ): void => {
      if (!ctx || alpha <= 0.01) return;
      const accent = TONE_ACCENTS[prophecy.tone];

      ctx.save();
      ctx.translate(cx, cy + 16 * scale);
      ctx.rotate(rotation);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;

      // Soft submerged glow behind the die
      const dieGlow = ctx.createRadialGradient(0, 0, 10, 0, 0, TRI_R * 1.08);
      dieGlow.addColorStop(0, accent.glow);
      dieGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = dieGlow;
      ctx.beginPath();
      ctx.arc(0, 0, TRI_R * 1.08, 0, Math.PI * 2);
      ctx.fill();

      // Upward-pointing equilateral triangle with slightly softened corners
      const topY = -TRI_R;
      const botY = TRI_R * 0.5;
      const halfBase = TRI_R * 0.8660254;

      const traceTri = (inset: number): void => {
        if (!ctx) return;
        const s = (TRI_R - inset) / TRI_R;
        ctx.beginPath();
        ctx.moveTo(0, topY * s);
        ctx.lineTo(halfBase * s, botY * s);
        ctx.lineTo(-halfBase * s, botY * s);
        ctx.closePath();
      };

      // Beveled indigo die fill
      const triGrad = ctx.createLinearGradient(0, topY, 0, botY);
      triGrad.addColorStop(0, '#2a52d4');
      triGrad.addColorStop(0.55, '#19359e');
      triGrad.addColorStop(1, '#0f226b');

      traceTri(0);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#122570';
      ctx.stroke();
      ctx.fillStyle = triGrad;
      ctx.fill();

      // Crisp luminous inner bevel rim
      traceTri(8);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = accent.edge;
      ctx.stroke();

      // Cleanly centered multi-line uppercase typography in the wide lower half
      const lines = prophecy.lines;
      const fontSize = lines.length === 1 ? 34 : lines.length === 2 ? 25 : 21;
      const lineHeight = fontSize * 1.24;
      const blockCenterY = lines.length === 1 ? 16 : 20;
      const startY = blockCenterY - ((lines.length - 1) * lineHeight) / 2;

      ctx.fillStyle = accent.text;
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 4;

      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 0, startY + i * lineHeight);
      }

      ctx.restore();
    };

    const drawPoolBall = (now: number): void => {
      if (!ctx) return;

      let shakeX = 0;
      let shakeY = 0;
      let dieScale = 1;
      let dieAlpha = 1;
      let dieRot = targetTilt;
      let dieDriftX = 0;
      let dieDriftY = 0;

      if (phase !== 'idle') {
        const elapsed = now - animStartMs;
        if (elapsed < SHAKE_MS) {
          const st = elapsed / SHAKE_MS;
          const decay = 1 - st;
          shakeX = Math.sin(elapsed * 0.055) * 26 * decay;
          shakeY = Math.cos(elapsed * 0.072) * 16 * decay;
          dieAlpha = Math.max(0, 1 - st * 1.9);
          dieScale = 1 - st * 0.25;
          dieRot = targetTilt + st * 0.35;
        } else {
          if (phase === 'shaking') {
            phase = 'rising';
            currentProphecy = pendingProphecy;
          }
          const rt = clamp01((elapsed - SHAKE_MS) / RISE_MS);
          const eased = easeOutCubic(rt);
          dieScale = 0.62 + eased * 0.38;
          dieAlpha = clamp01((rt - 0.08) / 0.72);
          dieRot = targetTilt + (1 - eased) * -0.28;
          dieDriftY = (1 - eased) * 18;

          if (elapsed >= TOTAL_ANIM_MS) {
            phase = 'idle';
            if (messageEl) messageEl.textContent = currentProphecy.text;
          }
        }
      } else if (!reducedMotion) {
        // Gentle idle liquid float
        dieDriftX = Math.sin(now * 0.0012) * 4.5;
        dieDriftY = Math.cos(now * 0.0016) * 5.5;
        dieRot = targetTilt + Math.sin(now * 0.00095) * 0.045;
      }

      const bx = CENTER + shakeX;
      const by = CENTER + shakeY;

      // Ground cast shadow beneath the 8-ball
      ctx.save();
      ctx.translate(bx + 12, by + BALL_R * 0.92);
      ctx.scale(1, 0.24);
      const shadow = ctx.createRadialGradient(0, 0, BALL_R * 0.2, 0, 0, BALL_R * 1.05);
      shadow.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
      shadow.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
      shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.arc(0, 0, BALL_R * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Glossy 3D obsidian 8-ball body
      const sphere = ctx.createRadialGradient(
        bx - BALL_R * 0.34,
        by - BALL_R * 0.36,
        BALL_R * 0.06,
        bx,
        by,
        BALL_R * 1.06
      );
      sphere.addColorStop(0, '#363b4a');
      sphere.addColorStop(0.24, '#1b1e27');
      sphere.addColorStop(0.62, '#0c0d12');
      sphere.addColorStop(0.92, '#06070a');
      sphere.addColorStop(1, '#181c26');

      ctx.beginPath();
      ctx.arc(bx, by, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = sphere;
      ctx.fill();

      // Subtle curved specular reflection on the upper-left obsidian shell
      ctx.save();
      ctx.translate(bx - BALL_R * 0.42, by - BALL_R * 0.44);
      ctx.rotate(-0.72);
      ctx.scale(1, 0.48);
      const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, BALL_R * 0.34);
      spec.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
      spec.addColorStop(0.55, 'rgba(255, 255, 255, 0.06)');
      spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = spec;
      ctx.beginPath();
      ctx.arc(0, 0, BALL_R * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Recessed metallic bezel around the liquid window
      const bezel = ctx.createLinearGradient(
        bx - WINDOW_R,
        by - WINDOW_R,
        bx + WINDOW_R,
        by + WINDOW_R
      );
      bezel.addColorStop(0, '#07080c');
      bezel.addColorStop(0.5, '#252a38');
      bezel.addColorStop(1, '#3b4256');
      ctx.beginPath();
      ctx.arc(bx, by, WINDOW_R + 12, 0, Math.PI * 2);
      ctx.fillStyle = bezel;
      ctx.fill();

      // Clipped liquid aperture interior
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, WINDOW_R, 0, Math.PI * 2);
      ctx.clip();

      // Deep indigo abyssal fluid
      const fluid = ctx.createRadialGradient(bx, by, 20, bx, by, WINDOW_R);
      fluid.addColorStop(0, '#0d1942');
      fluid.addColorStop(0.68, '#060c24');
      fluid.addColorStop(1, '#02040e');
      ctx.fillStyle = fluid;
      ctx.fillRect(bx - WINDOW_R, by - WINDOW_R, WINDOW_R * 2, WINDOW_R * 2);

      // Submerged prophecy triangle die
      drawTriangleDie(
        currentProphecy,
        bx + dieDriftX,
        by + dieDriftY,
        dieScale,
        dieAlpha,
        dieRot
      );

      // Drifting fluid micro-bubbles
      for (const b of bubbles) {
        ctx.fillStyle = `rgba(190, 215, 255, ${b.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(bx + b.x, by + b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Inner dark vignette for recessed window depth
      const innerShadow = ctx.createRadialGradient(
        bx,
        by,
        WINDOW_R * 0.62,
        bx,
        by,
        WINDOW_R
      );
      innerShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
      innerShadow.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
      ctx.fillStyle = innerShadow;
      ctx.fillRect(bx - WINDOW_R, by - WINDOW_R, WINDOW_R * 2, WINDOW_R * 2);

      // Curved glass lens glare over the aperture
      ctx.save();
      ctx.translate(bx - WINDOW_R * 0.28, by - WINDOW_R * 0.34);
      ctx.rotate(-0.62);
      ctx.scale(1, 0.45);
      const lens = ctx.createRadialGradient(0, 0, 0, 0, 0, WINDOW_R * 0.52);
      lens.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      lens.addColorStop(0.6, 'rgba(255, 255, 255, 0.05)');
      lens.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = lens;
      ctx.beginPath();
      ctx.arc(0, 0, WINDOW_R * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      ctx = p.drawingContext as CanvasRenderingContext2D;
      ctx.canvas.style.cursor = 'pointer';
      labelCanvas(ctx, 'Prophetic Pool Ball — click to shake for an answer');

      if (reducedMotion) {
        p.noLoop();
      }

      shakeBtn?.addEventListener('click', triggerShake);
      ctx.canvas.addEventListener('click', triggerShake);
      bindSaveCanvas(p, 'savePNG', 'prophetic-pool-ball');

      if (reducedMotion) {
        p.redraw();
      }
    };

    p.draw = () => {
      if (!reducedMotion) {
        updateBubbles();
      }
      drawStage();
      drawPoolBall(performance.now());
    };
  }, container);
}
