import p5 from 'p5';
import { bindSaveCanvas, debounce, getInputInt, type RgbTuple } from './utils';

const CANVAS_SIZE = 2048;
const LAND_COLOR: RgbTuple = [68, 135, 28];
const SEA_COLOR: RgbTuple = [29, 60, 134];

export function mountPerlinMap(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let octaves = 4;
    let persistence = 0.5;
    let seaThreshold = 0.5;
    let featureSize = 5;
    let noiseInc = 0.005 / featureSize;

    const depthValue = document.getElementById('depthValue');
    const persistValue = document.getElementById('persistValue');
    const seaLevelValue = document.getElementById('seaLevelValue');
    const sizeValue = document.getElementById('sizeValue');

    const syncParameters = (): void => {
      octaves = getInputInt('depthSlider', 4);
      persistence = getInputInt('persistSlider', 5) / 10;
      seaThreshold = getInputInt('seaLevelSlider', 5) / 10;
      featureSize = getInputInt('sizeSlider', 5);
      noiseInc = 0.005 / featureSize;

      if (depthValue) depthValue.textContent = String(octaves);
      if (persistValue) persistValue.textContent = persistence.toFixed(1);
      if (seaLevelValue) seaLevelValue.textContent = seaThreshold.toFixed(1);
      if (sizeValue) sizeValue.textContent = String(featureSize);
    };

    const scheduleRedraw = debounce(() => {
      p.redraw();
    }, 150);

    const handleInput = (): void => {
      syncParameters();
      scheduleRedraw();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noLoop();

      const sliderIds = ['depthSlider', 'persistSlider', 'seaLevelSlider', 'sizeSlider'];
      sliderIds.forEach((id) => {
        document.getElementById(id)?.addEventListener('input', handleInput);
      });

      bindSaveCanvas(p, 'savePNG', 'perlin-map');
      document.getElementById('paintFrame')?.addEventListener('click', () => {
        p.redraw();
      });

      syncParameters();
      p.redraw();
    };

    p.draw = () => {
      p.noiseSeed(Math.random() * 100000);
      p.noiseDetail(octaves, persistence);
      p.loadPixels();

      const pixels = p.pixels;
      const w = p.width;
      const h = p.height;

      for (let y = 0; y < h; y++) {
        const yOff = y * noiseInc;
        const rowOffset = y * w;
        for (let x = 0; x < w; x++) {
          const n = p.noise(x * noiseInc, yOff);
          const col = n < seaThreshold ? SEA_COLOR : LAND_COLOR;
          const level = Math.floor(n * 10) * 0.1;
          const shade = Math.abs(n - level) < 0.005 ? 0.95 : 1;
          const i = (x + rowOffset) * 4;

          pixels[i] = col[0] * shade;
          pixels[i + 1] = col[1] * shade;
          pixels[i + 2] = col[2] * shade;
          pixels[i + 3] = 255;
        }
      }

      p.updatePixels();
    };
  }, container);
}
