import p5 from 'p5';
import { drawLineBackdrop, drawStyledLinePath } from './lineStyle';
import {
  bindSaveCanvas,
  CANVAS_SURFACE_HEX,
  getInputInt,
  hexToRgba,
  hsbToHex,
  labelCanvas,
} from './utils';

const CANVAS_SIZE = 1024;
const STEP_PX = 4;
const MARGIN = 24;
const TURN_CHANCE = 0.055;

export function mountBugWalk(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    class Bug {
      x = CANVAS_SIZE / 2;
      y = CANVAS_SIZE / 2;
      dir = 0;
      colorHex: string;
      points: [number, number][] = [];

      constructor(hue: number) {
        this.colorHex = hsbToHex(hue, 84, 98);
        this.dir = Math.floor(Math.random() * 4);
        this.points = [[this.x, this.y], [this.x, this.y]];
      }

      step(): void {
        let turned = false;
        if (Math.random() < TURN_CHANCE) {
          this.dir = (this.dir + (Math.random() < 0.5 ? 1 : 3)) % 4;
          turned = true;
        }

        let nextX = this.x;
        let nextY = this.y;
        if (this.dir === 0) nextY -= STEP_PX;
        else if (this.dir === 1) nextX += STEP_PX;
        else if (this.dir === 2) nextY += STEP_PX;
        else nextX -= STEP_PX;

        if (nextX < MARGIN || nextX > CANVAS_SIZE - MARGIN) {
          this.dir = this.dir === 1 ? 3 : 1;
          turned = true;
        }
        if (nextY < MARGIN || nextY > CANVAS_SIZE - MARGIN) {
          this.dir = this.dir === 0 ? 2 : 0;
          turned = true;
        }

        if (this.dir === 0) this.y -= STEP_PX;
        else if (this.dir === 1) this.x += STEP_PX;
        else if (this.dir === 2) this.y += STEP_PX;
        else this.x -= STEP_PX;

        // Only push a new vertex on turns; otherwise extend the active segment
        if (turned) {
          this.points.push([this.x, this.y]);
        } else {
          const tip = this.points[this.points.length - 1];
          tip[0] = this.x;
          tip[1] = this.y;
        }
      }
    }

    let ctx: CanvasRenderingContext2D | null = null;
    let bugs: Bug[] = [];
    let running = false;
    let totalSteps = 0;
    let maxSteps = 200;
    let pathWidth = 6;

    const quantitySlider = document.getElementById('quantitySlider') as HTMLInputElement | null;
    const distanceSlider = document.getElementById('distanceSlider') as HTMLInputElement | null;
    const widthSlider = document.getElementById('widthSlider') as HTMLInputElement | null;
    const quantityValue = document.getElementById('quantityValue');
    const distanceValue = document.getElementById('distanceValue');
    const widthValue = document.getElementById('widthValue');
    const actionBtn = document.getElementById('actionButt') as HTMLButtonElement | null;

    const syncLabels = (): void => {
      const qty = getInputInt('quantitySlider', 2);
      const dist = getInputInt('distanceSlider', 2) * 100;
      pathWidth = Math.max(3, Math.min(12, getInputInt('widthSlider', 6)));

      if (quantityValue) quantityValue.textContent = String(qty);
      if (distanceValue) distanceValue.textContent = String(dist);
      if (widthValue) widthValue.textContent = `${pathWidth}px`;
      distanceSlider?.setAttribute('aria-valuetext', `${dist} steps`);
      widthSlider?.setAttribute('aria-valuetext', `${pathWidth} pixels`);
    };

    const renderScene = (showHeads: boolean): void => {
      if (!ctx) return;
      drawLineBackdrop(ctx, CANVAS_SIZE, CANVAS_SIZE, CANVAS_SURFACE_HEX);

      for (const bug of bugs) {
        drawStyledLinePath(
          ctx,
          (c) => {
            const pts = bug.points;
            c.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) {
              c.lineTo(pts[i][0], pts[i][1]);
            }
          },
          bug.colorHex,
          pathWidth,
          {
            glowAlpha: 0.24,
            highlightAlpha: 0.36,
          }
        );

        if (showHeads) {
          const headR = pathWidth * 1.1;
          const glow = ctx.createRadialGradient(bug.x, bug.y, 0, bug.x, bug.y, headR * 2.4);
          glow.addColorStop(0, hexToRgba(bug.colorHex, 0.7));
          glow.addColorStop(1, hexToRgba(bug.colorHex, 0));
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(bug.x, bug.y, headR * 2.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(bug.x, bug.y, Math.max(2.5, pathWidth * 0.55), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const startWalk = (): void => {
      const qty = Math.max(1, Math.min(6, getInputInt('quantitySlider', 2)));
      const dist = Math.max(1, Math.min(6, getInputInt('distanceSlider', 2)));
      maxSteps = dist * 100;
      totalSteps = 0;

      // Space bug hues evenly around the color wheel for harmonious multi-bug runs
      const baseHue = Math.random() * 360;
      const hueStep = 360 / qty;
      bugs = Array.from({ length: qty }, (_, i) => new Bug((baseHue + i * hueStep) % 360));

      running = true;
      if (actionBtn) actionBtn.textContent = 'Reset';
      p.loop();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      ctx = p.drawingContext as CanvasRenderingContext2D;
      labelCanvas(ctx, 'Bug Walk generative path canvas');

      syncLabels();
      startWalk();

      const handleResetParam = (): void => {
        syncLabels();
        startWalk();
      };

      quantitySlider?.addEventListener('input', handleResetParam);
      distanceSlider?.addEventListener('input', handleResetParam);
      widthSlider?.addEventListener('input', () => {
        syncLabels();
        if (!running) renderScene(false);
      });

      actionBtn?.addEventListener('click', startWalk);
      bindSaveCanvas(p, 'savePNG', 'bug-walk');
    };

    p.draw = () => {
      if (!running) return;

      // Advance 2 steps per frame for crisp, brisk motion
      for (let s = 0; s < 2 && totalSteps < maxSteps; s++) {
        for (const bug of bugs) bug.step();
        totalSteps++;
      }

      const finished = totalSteps >= maxSteps;
      renderScene(!finished);

      if (finished) {
        running = false;
        p.noLoop();
      }
    };
  }, container);
}
