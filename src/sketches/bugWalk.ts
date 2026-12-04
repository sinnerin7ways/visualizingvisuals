import p5 from 'p5';
import { formatTimestamp, type RgbTuple } from './utils';

const CANVAS_SIZE = 512;
const PATH_WIDTH = 3;
const TURN_CHANCE = 0.05;
const BG_COLOR: RgbTuple = [25, 25, 25];

export function mountBugWalk(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    class Bug {
      x = CANVAS_SIZE / 2;
      y = CANVAS_SIZE / 2;
      prevX = CANVAS_SIZE / 2;
      prevY = CANVAS_SIZE / 2;
      dir = 0;
      hue = 0;

      constructor() {
        this.reset();
      }

      reset(): void {
        this.x = CANVAS_SIZE / 2;
        this.y = CANVAS_SIZE / 2;
        this.prevX = this.x;
        this.prevY = this.y;
        this.dir = p.floor(p.random(4));
        this.hue = p.random(360);
      }

      update(): void {
        this.prevX = this.x;
        this.prevY = this.y;

        if (p.random() < TURN_CHANCE) {
          this.dir = (this.dir + (p.random() < 0.5 ? 1 : 3) + 4) % 4;
        }

        let nextX = this.x;
        let nextY = this.y;
        if (this.dir === 0) nextY--;
        else if (this.dir === 1) nextX++;
        else if (this.dir === 2) nextY++;
        else if (this.dir === 3) nextX--;

        if (nextX < 0 || nextX >= CANVAS_SIZE) {
          this.dir = this.dir === 1 ? 3 : 1;
        }
        if (nextY < 0 || nextY >= CANVAS_SIZE) {
          this.dir = this.dir === 0 ? 2 : 0;
        }

        if (this.dir === 0) this.y--;
        else if (this.dir === 1) this.x++;
        else if (this.dir === 2) this.y++;
        else if (this.dir === 3) this.x--;
      }

      show(): void {
        p.colorMode(p.HSB, 360, 100, 100);
        p.stroke(this.hue, 85, 100, 1.0);
        p.strokeWeight(PATH_WIDTH);
        p.strokeCap(p.ROUND);
        p.strokeJoin(p.ROUND);
        p.line(this.prevX, this.prevY, this.x, this.y);
      }
    }

    let bugs: Bug[] = [];
    let running = false;
    let totalSteps = 0;
    let maxSteps = 200;

    const quantitySlider = document.getElementById('quantitySlider') as HTMLInputElement | null;
    const distanceSlider = document.getElementById('distanceSlider') as HTMLInputElement | null;
    const quantityValue = document.getElementById('quantityValue');
    const distanceValue = document.getElementById('distanceValue');
    const actionBtn = document.getElementById('actionButt') as HTMLButtonElement | null;
    const saveBtn = document.getElementById('savePNG') as HTMLButtonElement | null;

    const syncLabels = (): void => {
      if (quantityValue && quantitySlider) {
        quantityValue.textContent = quantitySlider.value;
      }
      if (distanceValue && distanceSlider) {
        distanceValue.textContent = String(parseInt(distanceSlider.value, 10) * 100);
      }
    };

    const resetSimulation = (): void => {
      bugs = [];
      p.background(BG_COLOR[0], BG_COLOR[1], BG_COLOR[2]);
      totalSteps = 0;

      const qty = parseInt(quantitySlider?.value || '1', 10);
      const dist = parseInt(distanceSlider?.value || '1', 10);
      maxSteps = dist * 100;

      for (let i = 0; i < qty; i++) {
        bugs.push(new Bug());
      }
      running = true;
      p.loop();
    };

    const updateParameters = (): void => {
      syncLabels();
      if (!running) resetSimulation();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noSmooth();
      p.colorMode(p.HSB, 360, 100, 100);
      p.background(BG_COLOR[0], BG_COLOR[1], BG_COLOR[2]);
      syncLabels();
      resetSimulation();
      p.noLoop();

      quantitySlider?.addEventListener('input', updateParameters);
      distanceSlider?.addEventListener('input', updateParameters);

      actionBtn?.addEventListener('click', () => {
        resetSimulation();
        actionBtn.textContent = 'Reset';
      });

      saveBtn?.addEventListener('click', () => {
        p.saveCanvas(`bug-walk${formatTimestamp()}`, 'png');
      });
    };

    p.draw = () => {
      for (const bug of bugs) {
        bug.update();
        bug.show();
      }
      totalSteps++;
      if (totalSteps >= maxSteps) {
        p.noLoop();
        running = false;
      }
    };
  }, container);
}
