import p5 from 'p5';
import { formatTimestamp, hexToRgb, type RgbTuple } from './utils';

export function mountDropSticks(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let bgColor: RgbTuple = [30, 30, 30];
    let fgColor: RgbTuple = [240, 240, 255];
    let stickCount = 42;

    const redrawCanvas = (): void => {
      p.background(bgColor[0], bgColor[1], bgColor[2]);
      p.stroke(fgColor[0], fgColor[1], fgColor[2]);
      p.strokeWeight(5);

      const len = p.width * 0.7;
      const margin = len / 2;

      for (let i = 0; i < stickCount; i++) {
        const x = p.random(margin, p.width - margin);
        const y = p.random(margin, p.height - margin);
        const angle = p.random(p.TWO_PI);
        p.line(x, y, x + p.cos(angle) * len, y + p.sin(angle) * len);
      }
    };

    p.setup = () => {
      p.createCanvas(1024, 1024);
      p.pixelDensity(1);
      p.noLoop();
      redrawCanvas();

      const quantityInput = document.getElementById('quantity') as HTMLInputElement | null;
      const bgInput = document.getElementById('bgColor') as HTMLInputElement | null;
      const fgInput = document.getElementById('fgColor') as HTMLInputElement | null;
      const saveBtn = document.getElementById('savePNG') as HTMLButtonElement | null;

      const update = (): void => {
        stickCount = parseInt(quantityInput?.value || '0', 10) || 0;
        if (bgInput) bgColor = hexToRgb(bgInput.value);
        if (fgInput) fgColor = hexToRgb(fgInput.value);
        redrawCanvas();
      };

      quantityInput?.addEventListener('input', update);
      bgInput?.addEventListener('input', update);
      fgInput?.addEventListener('input', update);

      saveBtn?.addEventListener('click', () => {
        p.saveCanvas(`drop-sticks${formatTimestamp()}`, 'png');
      });
    };
  }, container);
}
