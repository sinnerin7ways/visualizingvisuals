import p5 from 'p5';
import { bindSaveCanvas, getInputInt, type RgbTuple } from './utils';

type MoodShape = 'circle' | 'square' | 'triangle';
type Palette = [RgbTuple, RgbTuple, RgbTuple];

const CANVAS_SIZE = 2048;

const TERRIBLE_COLORS: Palette = [
  [39, 37, 27],
  [27, 39, 39],
  [39, 27, 39],
];
const BAD_COLORS: Palette = [
  [52, 28, 15],
  [15, 51, 29],
  [29, 14, 52],
];
const NEUTRAL_COLORS: Palette = [
  [125, 48, 90],
  [110, 86, 70],
  [96, 124, 50],
];
const GOOD_COLORS: Palette = [
  [242, 167, 75],
  [75, 241, 172],
  [172, 73, 243],
];
const AMAZING_COLORS: Palette = [
  [235, 224, 193],
  [194, 235, 224],
  [224, 193, 235],
];

const TIRED_SHAPE_SIZE = 64;
const NEUTRAL_SHAPE_SIZE = 256;
const ENERGETIC_SHAPE_SIZE = 512;

const ZEN_SHAPE_COUNT = 1;
const CALM_SHAPE_COUNT = 5;
const NEUTRAL_SHAPE_COUNT = 7;
const CRAZY_SHAPE_COUNT = 10;
const INSANE_SHAPE_COUNT = 15;

const SLIDER_MAPPINGS: readonly [string, string][] = [
  ['goodbadSlider', 'goodbadValue'],
  ['happysadSlider', 'happysadValue'],
  ['energySlider', 'energyValue'],
  ['calmSlider', 'calmValue'],
  ['anxietySlider', 'anxietyValue'],
];

export function mountMoodPainting(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let bgColor: RgbTuple = NEUTRAL_COLORS[0];
    let strokeColor: RgbTuple = NEUTRAL_COLORS[1];
    let fillColor: RgbTuple = NEUTRAL_COLORS[2];
    let chosenShape: MoodShape = 'square';
    let chosenShapeSize = 128;
    let sadGray = false;
    let shapeCount = 5;

    const syncLabels = (): void => {
      for (const [sliderId, valueId] of SLIDER_MAPPINGS) {
        const el = document.getElementById(valueId);
        if (el) el.textContent = String(getInputInt(sliderId, 0));
      }
    };

    const updateParameters = (): void => {
      syncLabels();
      const goodbadVal = getInputInt('goodbadSlider', 0);
      const happysadVal = getInputInt('happysadSlider', 0);
      const energyVal = getInputInt('energySlider', 0);
      const calmVal = getInputInt('calmSlider', 0);
      const anxietyVal = getInputInt('anxietySlider', 0);

      if (goodbadVal === -5) {
        [bgColor, strokeColor, fillColor] = TERRIBLE_COLORS;
      } else if (goodbadVal >= -4 && goodbadVal <= -2) {
        [bgColor, strokeColor, fillColor] = BAD_COLORS;
      } else if (goodbadVal >= -1 && goodbadVal <= 1) {
        [bgColor, strokeColor, fillColor] = NEUTRAL_COLORS;
      } else if (goodbadVal >= 2 && goodbadVal <= 4) {
        [bgColor, strokeColor, fillColor] = GOOD_COLORS;
      } else if (goodbadVal === 5) {
        [bgColor, strokeColor, fillColor] = AMAZING_COLORS;
      }

      sadGray = happysadVal < 0;

      if (energyVal <= -3) {
        chosenShapeSize = TIRED_SHAPE_SIZE;
      } else if (energyVal <= 2) {
        chosenShapeSize = NEUTRAL_SHAPE_SIZE;
      } else {
        chosenShapeSize = ENERGETIC_SHAPE_SIZE;
      }

      if (calmVal <= -5) {
        shapeCount = INSANE_SHAPE_COUNT;
      } else if (calmVal <= -2) {
        shapeCount = CRAZY_SHAPE_COUNT;
      } else if (calmVal <= 3) {
        shapeCount = NEUTRAL_SHAPE_COUNT;
      } else {
        shapeCount = calmVal === 5 ? ZEN_SHAPE_COUNT : CALM_SHAPE_COUNT;
      }

      if (anxietyVal <= -4) {
        chosenShape = 'circle';
      } else if (anxietyVal <= 3) {
        chosenShape = 'square';
      } else {
        chosenShape = 'triangle';
      }

      p.redraw();
    };

    const drawShapes = (num: number, size: number, shapeType: MoodShape): void => {
      for (let i = 0; i < num; i++) {
        const x = p.random(p.width);
        const y = p.random(p.height);
        const rotation = p.random(p.TWO_PI);

        p.push();
        p.translate(x, y);
        p.rotate(rotation);
        p.stroke(strokeColor[0], strokeColor[1], strokeColor[2]);
        p.strokeWeight(p.random(4, 20));
        p.fill(fillColor[0], fillColor[1], fillColor[2]);

        if (shapeType === 'circle') {
          p.circle(0, 0, size * p.random(0.7, 1.4));
        } else if (shapeType === 'square') {
          p.rectMode(p.CENTER);
          p.square(0, 0, size * p.random(0.8, 1.3));
        } else if (shapeType === 'triangle') {
          const half = size / 2;
          p.triangle(0, -half, -half, half, half, half);
        }
        p.pop();
      }
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noLoop();

      for (const [sliderId] of SLIDER_MAPPINGS) {
        document.getElementById(sliderId)?.addEventListener('input', updateParameters);
      }

      bindSaveCanvas(p, 'savePNG', 'mood-painting');
      document.getElementById('paintFrame')?.addEventListener('click', () => {
        p.redraw();
      });

      syncLabels();
      p.redraw();
    };

    p.draw = () => {
      p.background(bgColor[0], bgColor[1], bgColor[2]);
      drawShapes(shapeCount, chosenShapeSize, chosenShape);
      if (sadGray) {
        p.filter(p.GRAY);
      }
    };
  }, container);
}
