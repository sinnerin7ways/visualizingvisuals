import p5 from 'p5';
import { CANVAS_SURFACE_RGB, type RgbTuple } from './utils';

const CANVAS_SIZE = 1024;
const BALL_DIAMETER = Math.floor(CANVAS_SIZE * 0.1953125);
const FONT_SIZE = Math.floor(CANVAS_SIZE * 0.08545);
const BG_COLOR: RgbTuple = CANVAS_SURFACE_RGB;
const STROKE_COLOR: RgbTuple = [0, 0, 0];
const WHITE_FILL: RgbTuple = [255, 251, 237];
const RED_FILL: RgbTuple = [255, 70, 33];

const BALL_POSITIONS: [number, number][] = [
  [CANVAS_SIZE / 3, CANVAS_SIZE / 4],
  [(CANVAS_SIZE / 3) * 2, CANVAS_SIZE / 4],
  [CANVAS_SIZE / 3, (CANVAS_SIZE / 4) * 2],
  [(CANVAS_SIZE / 3) * 2, (CANVAS_SIZE / 4) * 2],
  [CANVAS_SIZE / 3, (CANVAS_SIZE / 4) * 3],
  [(CANVAS_SIZE / 3) * 2, (CANVAS_SIZE / 4) * 3],
];

export function mountDrawPowerball(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let whiteBalls: number[] = [];
    let powerBall = 0;

    const shuffleFisherYates = (arr: number[]): void => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = p.floor(p.random(i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
    };

    const selectNumbers = (): void => {
      const allWhite = Array.from({ length: 69 }, (_, i) => i + 1);
      shuffleFisherYates(allWhite);
      whiteBalls = allWhite.slice(0, 5).sort((a, b) => a - b);
      powerBall = p.floor(p.random(1, 27));
    };

    const drawBalls = (): void => {
      for (let i = 0; i < 5; i++) {
        p.fill(WHITE_FILL[0], WHITE_FILL[1], WHITE_FILL[2]);
        p.strokeWeight(10);
        p.circle(BALL_POSITIONS[i][0], BALL_POSITIONS[i][1], BALL_DIAMETER);

        p.fill(STROKE_COLOR[0], STROKE_COLOR[1], STROKE_COLOR[2]);
        p.strokeWeight(6);
        p.text(String(whiteBalls[i]), BALL_POSITIONS[i][0], BALL_POSITIONS[i][1]);
      }

      p.fill(RED_FILL[0], RED_FILL[1], RED_FILL[2]);
      p.strokeWeight(12);
      p.circle(BALL_POSITIONS[5][0], BALL_POSITIONS[5][1], BALL_DIAMETER);

      p.fill(STROKE_COLOR[0], STROKE_COLOR[1], STROKE_COLOR[2]);
      p.strokeWeight(6);
      p.text(String(powerBall), BALL_POSITIONS[5][0], BALL_POSITIONS[5][1]);
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.noLoop();
      p.stroke(STROKE_COLOR[0], STROKE_COLOR[1], STROKE_COLOR[2]);
      p.textSize(FONT_SIZE);
      p.textAlign(p.CENTER, p.CENTER);

      document.getElementById('paintFrame')?.addEventListener('click', () => {
        p.redraw();
      });

      p.redraw();
    };

    p.draw = () => {
      p.background(BG_COLOR[0], BG_COLOR[1], BG_COLOR[2]);
      selectNumbers();
      drawBalls();
    };
  }, container);
}
