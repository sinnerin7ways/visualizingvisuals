import p5 from 'p5';
import { formatTimestamp, type RgbTuple } from './utils';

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

    const getVal = (id: string, fallback: number): number => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      const parsed = parseInt(el?.value || '', 10);
      return Number.isNaN(parsed) ? fallback : parsed;
    };

    const updateParameters = (): void => {
      octaves = getVal('depthSlider', 4);
      persistence = getVal('persistSlider', 5) / 10;
      seaThreshold = getVal('seaLevelSlider', 5) / 10;
      featureSize = getVal('sizeSlider', 5);
      noiseInc = 0.005 / featureSize;
      p.redraw();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noLoop();

      const sliderIds = ['depthSlider', 'persistSlider', 'seaLevelSlider', 'sizeSlider'];
      sliderIds.forEach((id) => {
        document.getElementById(id)?.addEventListener('input', updateParameters);
      });

      document.getElementById('savePNG')?.addEventListener('click', () => {
        p.saveCanvas(`perlin-map${formatTimestamp()}`, 'png');
      });
      document.getElementById('paintFrame')?.addEventListener('click', () => {
        p.redraw();
      });

      updateParameters();
    };

    p.draw = () => {
      p.noiseSeed(Math.random() * 100000);
      p.noiseDetail(octaves, persistence);
      p.loadPixels();

      for (let y = 0; y < p.height; y++) {
        for (let x = 0; x < p.width; x++) {
          const n = p.noise(x * noiseInc, y * noiseInc);
          const col = n < seaThreshold ? SEA_COLOR : LAND_COLOR;
          const i = (x + y * p.width) * 4;

          p.pixels[i] = col[0];
          p.pixels[i + 1] = col[1];
          p.pixels[i + 2] = col[2];
          p.pixels[i + 3] = 255;

          const level = Math.floor(n / 0.1) * 0.1;
          if (Math.abs(n - level) < 0.005) {
            p.pixels[i] *= 0.95;
            p.pixels[i + 1] *= 0.95;
            p.pixels[i + 2] *= 0.95;
          }
        }
      }

      p.updatePixels();
    };
  }, container);
}
