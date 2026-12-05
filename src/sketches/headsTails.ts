import p5 from 'p5';
import { CANVAS_SURFACE_HEX } from './utils';

type CoinOutcome = 'none' | 'heads' | 'tails';

const CANVAS_SIZE = 512;

export function mountHeadsTails(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let outcome: CoinOutcome = 'none';
    let headImage: p5.Image | null = null;
    let tailImage: p5.Image | null = null;
    let noneImage: p5.Image | null = null;

    const btn = document.getElementById('paintFrame') as HTMLButtonElement | null;
    const msg = document.getElementById('message');

    const drawCoin = (): void => {
      if (outcome === 'heads' && headImage) {
        p.image(headImage, 0, 0);
        if (msg) msg.textContent = 'Heads';
      } else if (outcome === 'tails' && tailImage) {
        p.image(tailImage, 0, 0);
        if (msg) msg.textContent = 'Tails';
      } else if (outcome === 'none' && noneImage) {
        p.image(noneImage, 0, 0);
        if (msg) msg.textContent = 'Outcome';
      }
    };

    const toggleFlip = (): void => {
      if (outcome === 'none') {
        const num = p.random(1, 100);
        outcome = num > 50 ? 'tails' : 'heads';
        if (btn) btn.textContent = 'Reset';
      } else {
        outcome = 'none';
        if (btn) btn.textContent = 'Flip';
      }
      p.redraw();
    };

    p.setup = async () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.noLoop();

      [headImage, tailImage, noneImage] = await Promise.all([
        p.loadImage('/assets/heads-tails/heads.png'),
        p.loadImage('/assets/heads-tails/tails.png'),
        p.loadImage('/assets/heads-tails/none.png'),
      ]);

      btn?.addEventListener('click', toggleFlip);
      p.redraw();
    };

    p.draw = () => {
      p.background(CANVAS_SURFACE_HEX);
      drawCoin();
    };
  }, container);
}
