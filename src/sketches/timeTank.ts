import {
  bindSaveCanvas,
  CANVAS_SURFACE_HEX,
  clamp,
  createAnimationLoop,
  createSketchCanvas,
  lerp,
  loadImages,
  prefersReducedMotion,
  type RgbTuple,
  type SketchHandle,
} from './utils';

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
  wobblePhase: number;
}

interface TimeSnapshot {
  hourVar: number;
  minuteVar: number;
  secondFloat: number;
  monthVar: number;
  dayVar: number;
  hourFloat: number;
}

interface DayLighting {
  hour: number;
  sky: RgbTuple;
  waterTop: RgbTuple;
  waterBottom: RgbTuple;
  rayColor: RgbTuple;
  rayAlpha: number;
  kelp: RgbTuple;
}

export interface TimeTankOptions {
  saveButtonId?: string;
  timeReadoutId?: string;
  dateReadoutId?: string;
  phaseReadoutId?: string;
  scrubSliderId?: string;
  scrubValueId?: string;
  liveButtonId?: string;
}

const CANVAS_SIZE = 128;
const WATER_TOP_Y = 14;
const BIG_BUBBLE_TOP_Y = 15;
const REG_BUBBLE_TOP_Y = 27;
const TWO_PI = Math.PI * 2;

const randRange = (min: number, max: number): number =>
  min + Math.random() * (max - min);

const LIGHTING_KEYFRAMES: readonly DayLighting[] = [
  {
    hour: 0,
    sky: [14, 19, 36],
    waterTop: [24, 38, 68],
    waterBottom: [12, 20, 40],
    rayColor: [180, 205, 255],
    rayAlpha: 0.08,
    kelp: [24, 62, 66],
  },
  {
    hour: 5.5,
    sky: [56, 48, 74],
    waterTop: [54, 72, 108],
    waterBottom: [24, 38, 66],
    rayColor: [255, 210, 170],
    rayAlpha: 0.12,
    kelp: [34, 82, 74],
  },
  {
    hour: 7.5,
    sky: [198, 134, 114],
    waterTop: [88, 134, 178],
    waterBottom: [42, 74, 118],
    rayColor: [255, 232, 192],
    rayAlpha: 0.18,
    kelp: [46, 108, 86],
  },
  {
    hour: 11.5,
    sky: [132, 184, 232],
    waterTop: [96, 152, 224],
    waterBottom: [44, 88, 156],
    rayColor: [255, 252, 230],
    rayAlpha: 0.22,
    kelp: [52, 126, 94],
  },
  {
    hour: 16.5,
    sky: [138, 176, 218],
    waterTop: [90, 140, 206],
    waterBottom: [42, 78, 138],
    rayColor: [255, 244, 214],
    rayAlpha: 0.19,
    kelp: [48, 118, 88],
  },
  {
    hour: 19,
    sky: [164, 88, 106],
    waterTop: [88, 84, 144],
    waterBottom: [36, 36, 76],
    rayColor: [255, 188, 162],
    rayAlpha: 0.14,
    kelp: [38, 84, 82],
  },
  {
    hour: 21.5,
    sky: [22, 28, 52],
    waterTop: [30, 44, 78],
    waterBottom: [15, 24, 46],
    rayColor: [180, 205, 255],
    rayAlpha: 0.09,
    kelp: [26, 66, 68],
  },
  {
    hour: 24,
    sky: [14, 19, 36],
    waterTop: [24, 38, 68],
    waterBottom: [12, 20, 40],
    rayColor: [180, 205, 255],
    rayAlpha: 0.08,
    kelp: [24, 62, 66],
  },
];

const KELP_STRANDS: readonly { x: number; height: number; phase: number }[] = [
  { x: 22, height: 28, phase: 0.2 },
  { x: 27, height: 22, phase: 1.4 },
  { x: 86, height: 26, phase: 2.5 },
  { x: 91, height: 20, phase: 3.7 },
];

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const mixRgb = (a: RgbTuple, b: RgbTuple, t: number): RgbTuple => [
  Math.round(lerp(a[0], b[0], t)),
  Math.round(lerp(a[1], b[1], t)),
  Math.round(lerp(a[2], b[2], t)),
];

function sampleLighting(hourFloat: number): DayLighting {
  const h = ((hourFloat % 24) + 24) % 24;
  for (let i = 0; i < LIGHTING_KEYFRAMES.length - 1; i++) {
    const a = LIGHTING_KEYFRAMES[i];
    const b = LIGHTING_KEYFRAMES[i + 1];
    if (h >= a.hour && h <= b.hour) {
      const t = (h - a.hour) / Math.max(0.001, b.hour - a.hour);
      return {
        hour: h,
        sky: mixRgb(a.sky, b.sky, t),
        waterTop: mixRgb(a.waterTop, b.waterTop, t),
        waterBottom: mixRgb(a.waterBottom, b.waterBottom, t),
        rayColor: mixRgb(a.rayColor, b.rayColor, t),
        rayAlpha: lerp(a.rayAlpha, b.rayAlpha, t),
        kelp: mixRgb(a.kelp, b.kelp, t),
      };
    }
  }
  return LIGHTING_KEYFRAMES[0];
}

function getPhaseLabel(hourFloat: number): string {
  if (hourFloat >= 5.5 && hourFloat < 8.5) return 'Dawn';
  if (hourFloat >= 8.5 && hourFloat < 17.5) return 'Day';
  if (hourFloat >= 17.5 && hourFloat < 20.5) return 'Dusk';
  return 'Night';
}

function formatClock(hour: number, minute: number, second: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${h12}:${pad(minute)}:${pad(second)} ${suffix}`;
}

export function mountTimeTank(
  containerId: string,
  options: TimeTankOptions = {}
): SketchHandle | null {
  const stage = createSketchCanvas(containerId, CANVAS_SIZE, CANVAS_SIZE, {
    label: 'Time Tank pixel-art aquarium clock — click for bubbles',
    pixelated: true,
  });
  if (!stage) return null;

  const { canvas, ctx } = stage;
  canvas.style.cursor = 'pointer';
  const reducedMotion = prefersReducedMotion();

  let sprites: {
    glass: HTMLImageElement;
    sand: HTMLImageElement;
    bigFish: HTMLImageElement;
    shrimp: HTMLImageElement;
    bigRock: HTMLImageElement;
    tinyBubble: HTMLImageElement;
    regBubble: HTMLImageElement;
    bigBubble: HTMLImageElement;
    statue: HTMLImageElement;
  } | null = null;

  let tinyBubbles: TinyBubble[] = [];
  let bigBubbles: FloatingBubble[] = [];
  let regBubbles: FloatingBubble[] = [];
  let lastMonth = -1;
  let lastDay = -1;
  let lastDisplayedSec = -1;
  let destroyed = false;

  // Optional time-scrubbing state for the dedicated Time Tank page
  let scrubMinutes: number | null = null;

  const timeReadoutEl = options.timeReadoutId
    ? document.getElementById(options.timeReadoutId)
    : null;
  const dateReadoutEl = options.dateReadoutId
    ? document.getElementById(options.dateReadoutId)
    : null;
  const phaseReadoutEl = options.phaseReadoutId
    ? document.getElementById(options.phaseReadoutId)
    : null;
  const scrubSlider = options.scrubSliderId
    ? (document.getElementById(options.scrubSliderId) as HTMLInputElement | null)
    : null;
  const scrubValueEl = options.scrubValueId
    ? document.getElementById(options.scrubValueId)
    : null;
  const liveBtn = options.liveButtonId
    ? (document.getElementById(options.liveButtonId) as HTMLButtonElement | null)
    : null;

  const createFloatingBubbles = (
    count: number,
    spriteWidth: number,
    minSpeed: number,
    maxSpeed: number
  ): FloatingBubble[] =>
    Array.from({ length: count }, () => ({
      x: randRange(4, CANVAS_SIZE - spriteWidth - 4),
      y: CANVAS_SIZE + randRange(16, 96),
      vx: 0,
      vy: 0,
      speed: randRange(minSpeed, maxSpeed),
      wobblePhase: Math.random() * TWO_PI,
    }));

  const applyRepulsion = (
    b: FloatingBubble,
    neighbors: FloatingBubble[],
    radius: number,
    minDist: number
  ): void => {
    for (let i = 0; i < neighbors.length; i++) {
      const o = neighbors[i];
      if (o === b) continue;
      const d = Math.hypot(
        b.x + radius - (o.x + radius),
        b.y + radius - (o.y + radius)
      );
      if (d < minDist && d > 0.1) {
        const force = (minDist - d) * 0.05;
        b.vx += ((b.x - o.x) / d) * force;
        b.vy += ((b.y - o.y) / d) * force;
      }
    }
  };

  const updateBubbles = (
    bubbles: FloatingBubble[],
    size: number,
    topY: number,
    others: FloatingBubble[],
    frameCount: number
  ): void => {
    const radius = size / 2;
    const minDist = size + 2;

    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      if (b.y <= topY) {
        b.y = topY;
        b.vy = 0;
        // Gentle horizontal separation even while settled at the waterline
        applyRepulsion(b, bubbles, radius, minDist);
        b.x += b.vx * 0.4;
        b.vx *= 0.85;
        b.x = clamp(b.x, 3, CANVAS_SIZE - size - 3);
        continue;
      }

      b.vy -= b.speed * 0.02;
      b.y += b.vy;
      b.x += b.vx + Math.sin(b.wobblePhase + frameCount * 0.05) * 0.08;

      applyRepulsion(b, bubbles, radius, minDist);
      applyRepulsion(b, others, radius, minDist);

      b.vx *= 0.92;
      b.vy = Math.max(b.vy, -b.speed * 1.2);
      b.x = clamp(b.x, 3, CANVAS_SIZE - size - 3);
    }
  };

  const drawWaterAtmosphere = (light: DayLighting, frameCount: number): void => {
    // Sky strip above waterline
    ctx.fillStyle = `rgb(${light.sky[0]}, ${light.sky[1]}, ${light.sky[2]})`;
    ctx.fillRect(0, 0, CANVAS_SIZE, WATER_TOP_Y);

    // Pixel-banded vertical water gradient (2px bands for crisp pixel-art aesthetic)
    const waterHeight = CANVAS_SIZE - WATER_TOP_Y;
    for (let y = WATER_TOP_Y; y < CANVAS_SIZE; y += 2) {
      const t = (y - WATER_TOP_Y) / waterHeight;
      const c = mixRgb(light.waterTop, light.waterBottom, t);
      ctx.fillStyle = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
      ctx.fillRect(0, y, CANVAS_SIZE, 2);
    }

    // Subtle drifting diagonal pixel sunbeams / moonlight shafts
    const drift = Math.sin(frameCount * 0.012) * 8;
    ctx.fillStyle = `rgba(${light.rayColor[0]}, ${light.rayColor[1]}, ${light.rayColor[2]}, ${light.rayAlpha.toFixed(3)})`;
    for (let r = 0; r < 3; r++) {
      const startX = 16 + r * 38 + drift * (r % 2 === 0 ? 1 : -0.7);
      const rayW = r === 1 ? 14 : 10;
      for (let step = 0; step < 34; step++) {
        const py = WATER_TOP_Y + step * 2;
        const px = Math.round(startX + step * 0.55);
        ctx.fillRect(px, py, rayW, 2);
      }
    }

    // Animated pixel water-surface wave crest
    ctx.fillStyle = `rgba(${light.rayColor[0]}, ${light.rayColor[1]}, ${light.rayColor[2]}, ${(light.rayAlpha + 0.16).toFixed(3)})`;
    for (let x = 0; x < CANVAS_SIZE; x += 2) {
      const waveY = WATER_TOP_Y + Math.round(Math.sin(x * 0.14 + frameCount * 0.06));
      ctx.fillRect(x, waveY, 2, 1);
    }

    // Subtle swaying pixel kelp anchored in the background
    ctx.fillStyle = `rgb(${light.kelp[0]}, ${light.kelp[1]}, ${light.kelp[2]})`;
    for (const strand of KELP_STRANDS) {
      const baseY = CANVAS_SIZE - 14;
      for (let h = 0; h < strand.height; h += 2) {
        const sway = Math.round(
          Math.sin(strand.phase + frameCount * 0.04 + h * 0.16) * (h / strand.height) * 2.2
        );
        ctx.fillRect(strand.x + sway, baseY - h, 2, 2);
      }
    }
  };

  const drawGlassTicks = (): void => {
    // Subtle 1px etched glass markers at 0 / 3 / 6 / 9 / 12 hours
    ctx.fillStyle = 'rgba(242, 243, 245, 0.22)';
    const trackStart = 16;
    const trackSpan = CANVAS_SIZE - 32;
    for (let i = 0; i <= 4; i++) {
      const tx = Math.round(trackStart + (trackSpan * i) / 4);
      ctx.fillRect(tx, WATER_TOP_Y + 2, 1, i % 2 === 0 ? 3 : 2);
    }
  };

  const drawSpriteFlipped = (
    img: HTMLImageElement,
    x: number,
    y: number,
    flipX: boolean
  ): void => {
    if (!flipX) {
      ctx.drawImage(img, x, y);
      return;
    }
    ctx.save();
    ctx.translate(x + img.width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  };

  const drawTime = (t: TimeSnapshot, light: DayLighting, frameCount: number): void => {
    if (!sprites) return;
    drawWaterAtmosphere(light, frameCount);

    ctx.drawImage(sprites.sand, 0, 0);
    ctx.drawImage(
      sprites.statue,
      CANVAS_SIZE - sprites.statue.width,
      CANVAS_SIZE - sprites.statue.height - 8
    );

    // Big Fish: 12-hour progress with AM (lower, right) vs PM (upper, left) + gentle bob
    const isPM = t.hourVar >= 12;
    const baseY = isPM ? 36 : 64;
    const bobY = Math.round(Math.sin(frameCount * 0.05) * 1.5);
    const y = baseY + bobY;
    const prog = (t.hourFloat % 12) / 12;
    const dirRight = !isPM;
    const x = Math.round((dirRight ? prog : 1 - prog) * (CANVAS_SIZE - 32));
    drawSpriteFlipped(sprites.bigFish, x, y, dirRight);

    // Shrimp: smooth sub-second patrol along the sand floor
    const shrimpProg = t.secondFloat / 60;
    const shrimpDirRight = t.minuteVar % 2 === 0;
    const shrimpX = Math.round(
      (shrimpDirRight ? shrimpProg : 1 - shrimpProg) * (CANVAS_SIZE - 32)
    );
    const shrimpY = CANVAS_SIZE - 29;
    drawSpriteFlipped(sprites.shrimp, shrimpX, shrimpY, !shrimpDirRight);

    for (let i = 0; i < tinyBubbles.length; i++) {
      const b = tinyBubbles[i];
      if (b.y > WATER_TOP_Y) {
        ctx.drawImage(sprites.tinyBubble, Math.round(b.x), Math.round(b.y));
      }
    }

    updateBubbles(bigBubbles, 12, BIG_BUBBLE_TOP_Y, regBubbles, frameCount);
    updateBubbles(regBubbles, 8, REG_BUBBLE_TOP_Y, bigBubbles, frameCount);

    for (let i = 0; i < bigBubbles.length; i++) {
      ctx.drawImage(sprites.bigBubble, Math.round(bigBubbles[i].x), Math.round(bigBubbles[i].y));
    }
    for (let i = 0; i < regBubbles.length; i++) {
      ctx.drawImage(sprites.regBubble, Math.round(regBubbles[i].x), Math.round(regBubbles[i].y));
    }

    ctx.drawImage(sprites.bigRock, 0, CANVAS_SIZE - 42);
    ctx.drawImage(sprites.glass, 0, 0);
    drawGlassTicks();
  };

  const getSnapshot = (): TimeSnapshot => {
    const now = new Date();
    const secondFloat = now.getSeconds() + now.getMilliseconds() / 1000;
    const monthVar = now.getMonth() + 1;
    const dayVar = now.getDate();

    let hourVar = now.getHours();
    let minuteVar = now.getMinutes();

    if (scrubMinutes !== null) {
      hourVar = Math.floor(scrubMinutes / 60) % 24;
      minuteVar = scrubMinutes % 60;
    }

    const hourFloat = hourVar + minuteVar / 60 + secondFloat / 3600;
    return { hourVar, minuteVar, secondFloat, monthVar, dayVar, hourFloat };
  };

  const syncReadouts = (t: TimeSnapshot): void => {
    const secInt = Math.floor(t.secondFloat);
    if (secInt === lastDisplayedSec && scrubMinutes === null) return;
    lastDisplayedSec = secInt;

    if (timeReadoutEl) {
      timeReadoutEl.textContent = formatClock(t.hourVar, t.minuteVar, secInt);
    }
    if (dateReadoutEl) {
      dateReadoutEl.textContent = `${MONTHS_SHORT[t.monthVar - 1]} ${t.dayVar}`;
    }
    if (phaseReadoutEl) {
      phaseReadoutEl.textContent = getPhaseLabel(t.hourFloat);
    }
    const formattedMinute = formatClock(t.hourVar, t.minuteVar, secInt).replace(/:\d{2} /, ' ');
    if (scrubSlider && scrubMinutes === null) {
      scrubSlider.value = String(t.hourVar * 60 + t.minuteVar);
    }
    if (scrubValueEl) {
      scrubValueEl.textContent = scrubMinutes === null ? 'Live' : formattedMinute;
    }
    scrubSlider?.setAttribute(
      'aria-valuetext',
      scrubMinutes === null ? `Live (${formattedMinute})` : formattedMinute
    );
    liveBtn?.setAttribute('aria-pressed', String(scrubMinutes === null));
  };

  const loop = createAnimationLoop(
    (frameCount) => {
      if (!sprites) {
        ctx.fillStyle = CANVAS_SURFACE_HEX;
        ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        return;
      }

      const timeObj = getSnapshot();
      const lighting = sampleLighting(timeObj.hourFloat);
      syncReadouts(timeObj);

      if (frameCount % 12 === 0 && tinyBubbles.length < 48) {
        tinyBubbles.push({
          x: randRange(6, 28),
          y: CANVAS_SIZE - 20,
          phase: Math.random() * TWO_PI,
        });
      }

      // Update and compact active bubbles in-place to avoid per-frame array allocations
      let writeIdx = 0;
      for (let i = 0; i < tinyBubbles.length; i++) {
        const b = tinyBubbles[i];
        b.y -= 0.3 + Math.random() * 0.18;
        b.x += Math.sin(b.phase + frameCount / 20) * 0.25;
        if (b.y > WATER_TOP_Y) {
          tinyBubbles[writeIdx++] = b;
        }
      }
      tinyBubbles.length = writeIdx;

      if (timeObj.monthVar !== lastMonth) {
        bigBubbles = createFloatingBubbles(timeObj.monthVar, sprites.bigBubble.width, 0.15, 0.28);
        lastMonth = timeObj.monthVar;
      }

      if (timeObj.dayVar !== lastDay) {
        regBubbles = createFloatingBubbles(timeObj.dayVar, sprites.regBubble.width, 0.35, 0.55);
        lastDay = timeObj.dayVar;
      }

      drawTime(timeObj, lighting, frameCount);
    },
    { fps: reducedMotion ? 2 : 60 }
  );

  ctx.fillStyle = CANVAS_SURFACE_HEX;
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  void loadImages({
    glass: '/assets/time-tank/glass.png',
    sand: '/assets/time-tank/sandy-bottom.png',
    bigFish: '/assets/time-tank/big-fish.png',
    shrimp: '/assets/time-tank/shrimp.png',
    bigRock: '/assets/time-tank/big-rock.png',
    tinyBubble: '/assets/time-tank/tiny-bubble.png',
    regBubble: '/assets/time-tank/reg-bubble.png',
    bigBubble: '/assets/time-tank/big-bubble.png',
    statue: '/assets/time-tank/statue.png',
  }).then((loaded) => {
    if (destroyed) return;
    sprites = loaded;

    // Tap anywhere in the tank to release a small burst of rising bubbles (capped at 96)
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * CANVAS_SIZE;
      const py = Math.max(
        WATER_TOP_Y + 6,
        ((e.clientY - rect.top) / rect.height) * CANVAS_SIZE
      );
      for (let i = 0; i < 5 && tinyBubbles.length < 96; i++) {
        tinyBubbles.push({
          x: clamp(px + randRange(-6, 6), 4, CANVAS_SIZE - 6),
          y: clamp(py + randRange(-4, 4), WATER_TOP_Y + 4, CANVAS_SIZE - 10),
          phase: Math.random() * TWO_PI,
        });
      }
    });

    if (scrubSlider) {
      scrubSlider.addEventListener('input', () => {
        scrubMinutes = parseInt(scrubSlider.value, 10) || 0;
        lastDisplayedSec = -1;
      });
    }

    if (liveBtn) {
      liveBtn.addEventListener('click', () => {
        scrubMinutes = null;
        lastDisplayedSec = -1;
      });
    }

    if (options.saveButtonId) {
      bindSaveCanvas(canvas, options.saveButtonId, 'time-tank');
    }

    let isVisible = true;
    let isAppOpen = false;
    const syncLoopState = () => {
      if (destroyed) return;
      if (isVisible && !isAppOpen) {
        loop.start();
      } else {
        loop.stop();
      }
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            isVisible = entries.some((entry) => entry.isIntersecting);
            syncLoopState();
          })
        : null;
    observer?.observe(canvas);

    const onAppState = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      isAppOpen = Boolean(detail?.open);
      syncLoopState();
    };
    window.addEventListener('vv:app-state', onAppState);

    cleanupObservers = () => {
      observer?.disconnect();
      window.removeEventListener('vv:app-state', onAppState);
    };

    syncLoopState();
  });

  let cleanupObservers: (() => void) | null = null;

  return {
    canvas,
    ctx,
    destroy() {
      destroyed = true;
      cleanupObservers?.();
      loop.stop();
    },
  };
}
