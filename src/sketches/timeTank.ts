import p5 from 'p5';
import { formatTimestamp, type RgbTuple } from './utils';

interface TinyBubble {
  x: number;
  y: number;
  phase: number;
}

interface FloatingBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
}

interface TimeSnapshot {
  hourVar: number;
  minuteVar: number;
  secondVar: number;
  monthVar: number;
  dayVar: number;
}

export interface TimeTankOptions {
  saveButtonId?: string;
}

const CANVAS_SIZE = 128;
const BG_COLOR: RgbTuple = [96, 136, 220];
const TOP_Y = 14;

export function mountTimeTank(
  containerId: string,
  options: TimeTankOptions = {}
): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  return new p5((p: p5) => {
    let glassImg: p5.Image;
    let sandImg: p5.Image;
    let bigFishImg: p5.Image;
    let shrimpImg: p5.Image;
    let bigRockImg: p5.Image;
    let tinyBubbleImg: p5.Image;
    let regBubbleImg: p5.Image;
    let bigBubbleImg: p5.Image;
    let statueImg: p5.Image;

    let ready = false;
    let tinyBubbles: TinyBubble[] = [];
    let bigBubbles: FloatingBubble[] = [];
    let regBubbles: FloatingBubble[] = [];
    let lastMonth = -1;
    let lastDay = -1;

    const distance = (x1: number, y1: number, x2: number, y2: number): number =>
      Math.hypot(x1 - x2, y1 - y2);

    const resetBigBubbles = (monthCount: number): void => {
      bigBubbles = Array.from({ length: monthCount }, () => ({
        x: p.random(0, CANVAS_SIZE - bigBubbleImg.width),
        y: CANVAS_SIZE + p.random(20, 100),
        vx: 0,
        vy: 0,
        speed: p.random(0.15, 0.28),
      }));
    };

    const resetRegBubbles = (dayCount: number): void => {
      regBubbles = Array.from({ length: dayCount }, () => ({
        x: p.random(0, CANVAS_SIZE - regBubbleImg.width),
        y: CANVAS_SIZE + p.random(20, 100),
        vx: 0,
        vy: 0,
        speed: p.random(0.35, 0.55),
      }));
    };

    const updateBubbles = (
      bubbles: FloatingBubble[],
      size: number,
      others: FloatingBubble[] = []
    ): void => {
      const radius = size / 2;
      const minDist = size + 2;

      bubbles.forEach((b) => {
        if (b.y <= TOP_Y) {
          b.y = TOP_Y;
          b.vy = 0;
          return;
        }

        b.vy -= b.speed * 0.02;
        b.y += b.vy;
        b.x += b.vx;

        [...bubbles, ...others].forEach((o) => {
          if (o === b) return;
          const d = distance(b.x + radius, b.y + radius, o.x + radius, o.y + radius);
          if (d < minDist && d > 0.1) {
            const force = (minDist - d) * 0.05;
            const dx = (b.x - o.x) / d;
            const dy = (b.y - o.y) / d;
            b.vx += dx * force;
            b.vy += dy * force;
          }
        });

        b.vx *= 0.92;
        b.vy = Math.max(b.vy, -b.speed * 1.2);
        b.x = p.constrain(b.x, 0, CANVAS_SIZE - size);
      });
    };

    const drawTime = (t: TimeSnapshot): void => {
      p.image(sandImg, 0, 0);
      p.image(statueImg, CANVAS_SIZE - statueImg.width, CANVAS_SIZE - statueImg.height - 8);

      const h = t.hourVar;
      const isPM = h >= 12;
      const y = isPM ? 32 : 64;
      const prog = (h % 12) / 12 + t.minuteVar / (12 * 60);
      const dirRight = !isPM;
      const x = (dirRight ? prog : 1 - prog) * (CANVAS_SIZE - 32);

      p.push();
      if (dirRight) {
        p.translate(x + 32, y);
        p.scale(-1, 1);
        p.image(bigFishImg, 0, 0);
      } else {
        p.image(bigFishImg, x, y);
      }
      p.pop();

      const totalSec = t.minuteVar * 60 + t.secondVar;
      const shrimpProg = (totalSec % 60) / 60;
      const dir = Math.floor(totalSec / 60) % 2;
      const shrimpDirRight = dir === 0;
      const shrimpX = (shrimpDirRight ? shrimpProg : 1 - shrimpProg) * (CANVAS_SIZE - 32);
      const shrimpY = CANVAS_SIZE - 29;

      p.push();
      if (!shrimpDirRight) {
        p.translate(shrimpX + 32, shrimpY);
        p.scale(-1, 1);
        p.image(shrimpImg, 0, 0);
      } else {
        p.image(shrimpImg, shrimpX, shrimpY);
      }
      p.pop();

      tinyBubbles.forEach((b) => {
        if (b.y > 0) p.image(tinyBubbleImg, b.x, b.y);
      });

      updateBubbles(bigBubbles, 12, regBubbles);
      updateBubbles(regBubbles, 8, bigBubbles);

      bigBubbles.forEach((b) => p.image(bigBubbleImg, b.x, b.y));
      regBubbles.forEach((b) => p.image(regBubbleImg, b.x, b.y));

      p.image(bigRockImg, 0, CANVAS_SIZE - 42);
      p.image(glassImg, 0, 0);
    };

    p.setup = async () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.noSmooth();
      p.pixelDensity(1);

      [
        glassImg,
        sandImg,
        bigFishImg,
        shrimpImg,
        bigRockImg,
        tinyBubbleImg,
        regBubbleImg,
        bigBubbleImg,
        statueImg,
      ] = await Promise.all([
        p.loadImage('/assets/time-tank/glass.png'),
        p.loadImage('/assets/time-tank/sandy-bottom.png'),
        p.loadImage('/assets/time-tank/big-fish.png'),
        p.loadImage('/assets/time-tank/shrimp.png'),
        p.loadImage('/assets/time-tank/big-rock.png'),
        p.loadImage('/assets/time-tank/tiny-bubble.png'),
        p.loadImage('/assets/time-tank/reg-bubble.png'),
        p.loadImage('/assets/time-tank/big-bubble.png'),
        p.loadImage('/assets/time-tank/statue.png'),
      ]);

      ready = true;

      if (options.saveButtonId) {
        document.getElementById(options.saveButtonId)?.addEventListener('click', () => {
          p.saveCanvas(`time-tank${formatTimestamp()}`, 'png');
        });
      }
    };

    p.draw = () => {
      p.background(BG_COLOR[0], BG_COLOR[1], BG_COLOR[2]);
      if (!ready) return;

      const timeObj: TimeSnapshot = {
        hourVar: p.hour(),
        minuteVar: p.minute(),
        secondVar: p.second(),
        monthVar: p.month(),
        dayVar: p.day(),
      };

      if (p.frameCount % 10 === 0) {
        tinyBubbles.push({
          x: p.random(4, 28),
          y: CANVAS_SIZE - 20,
          phase: p.random(p.TWO_PI),
        });
      }

      tinyBubbles.forEach((b) => {
        b.y -= 0.3 + p.random(0.2);
        b.x += p.sin(b.phase + p.frameCount / 20) * 0.3;
      });

      tinyBubbles = tinyBubbles.filter((b) => b.y > 0);

      if (timeObj.monthVar !== lastMonth) {
        resetBigBubbles(timeObj.monthVar);
        lastMonth = timeObj.monthVar;
      }

      if (timeObj.dayVar !== lastDay) {
        resetRegBubbles(timeObj.dayVar);
        lastDay = timeObj.dayVar;
      }

      drawTime(timeObj);
    };
  }, container);
}
