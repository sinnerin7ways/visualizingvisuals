import p5 from 'p5';
import { CANVAS_SURFACE_HEX } from './utils';

const CANVAS_SIZE = 1024;

const MAGIC_8_BALL_RESPONSES: readonly string[] = [
  'It is certain',
  'Reply hazy, try again',
  'Don’t count on it',
  'It is decidedly so',
  'Ask again later',
  'My reply is no',
  'Without a doubt',
  'Better not tell you now',
  'My sources say no',
  'Yes definitely',
  'Cannot predict now',
  'Outlook not so good',
  'You may rely on it',
  'Concentrate and ask again',
  'Very doubtful',
  'As I see it, yes',
  'Most likely',
  'Outlook good',
  'Yes',
  'Signs point to yes',
];

export function mountPropheticPoolBall(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let poolBallBackground: p5.Image | null = null;
    let outcome = 'Shake';

    const btn = document.getElementById('shakeBall') as HTMLButtonElement | null;

    const drawOutcome = (): void => {
      p.push();
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(42);
      p.fill(255);
      p.noStroke();
      p.text(outcome, p.width / 2, p.height / 2);
      p.pop();
    };

    const shakeBall = (): void => {
      if (outcome === 'Shake') {
        const index = p.floor(p.random(MAGIC_8_BALL_RESPONSES.length));
        outcome = MAGIC_8_BALL_RESPONSES[index];
        if (btn) btn.textContent = 'Reset';
      } else {
        outcome = 'Shake';
        if (btn) btn.textContent = 'Shake';
      }
      p.redraw();
    };

    p.setup = async () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.noLoop();
      poolBallBackground = await p.loadImage('/assets/prophetic-pool-ball/pool-ball.png');

      btn?.addEventListener('click', shakeBall);
      p.redraw();
    };

    p.draw = () => {
      if (poolBallBackground) {
        p.image(poolBallBackground, 0, 0, p.width, p.height);
      } else {
        p.background(CANVAS_SURFACE_HEX);
      }
      drawOutcome();
    };
  }, container);
}
