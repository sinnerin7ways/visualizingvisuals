import p5 from 'p5';
import { createPrng, type SeededRandom } from './prng';
import {
  bindSaveCanvas,
  clamp,
  createGrainTile,
  hexToRgba,
  hsbToHex,
  labelCanvas,
  lerp,
} from './utils';

const CANVAS_SIZE = 2048;

interface MoodState {
  tone: number;    // 0 (Heavy)   -> 1 (Radiant)
  warmth: number;  // 0 (Cool)    -> 1 (Warm)
  energy: number;  // 0 (Still)   -> 1 (Electric)
  clarity: number; // 0 (Clouded) -> 1 (Lucid)
  tension: number; // 0 (Serene)  -> 1 (Restless)
}

interface MoodPalette {
  bgStart: string;
  bgEnd: string;
  primary: string;
  secondary: string;
  accent: string;
  ink: string;
  isLight: boolean;
}

const AXES: readonly {
  id: string;
  valueId: string;
  key: keyof MoodState;
  words: readonly [string, string, string, string, string];
}[] = [
  { id: 'toneSlider', valueId: 'toneValue', key: 'tone', words: ['Heavy', 'Somber', 'Balanced', 'Luminous', 'Radiant'] },
  { id: 'warmthSlider', valueId: 'warmthValue', key: 'warmth', words: ['Glacial', 'Cool', 'Temperate', 'Warm', 'Ember'] },
  { id: 'energySlider', valueId: 'energyValue', key: 'energy', words: ['Still', 'Gentle', 'Steady', 'Kinetic', 'Electric'] },
  { id: 'claritySlider', valueId: 'clarityValue', key: 'clarity', words: ['Veiled', 'Clouded', 'Soft', 'Clear', 'Lucid'] },
  { id: 'tensionSlider', valueId: 'tensionValue', key: 'tension', words: ['Serene', 'Calm', 'Poised', 'Edgy', 'Restless'] },
];

function wordFor(value: number, words: readonly [string, string, string, string, string]): string {
  const idx = clamp(Math.floor(value * words.length), 0, words.length - 1);
  return words[idx];
}

function buildMoodPalette(m: MoodState): MoodPalette {
  // Smoothly sweep base hue from cool cerulean/indigo (225°) toward warm terracotta/amber (28°)
  // via violet/magenta when heavy or teal/gold when radiant
  const coolHue = lerp(236, 198, m.tone);
  const warmHue = lerp(12, 42, m.tone);
  // Blend across shortest/aesthetic arc depending on warmth
  const baseHue = m.warmth < 0.5
    ? lerp(coolHue, lerp(285, 345, m.tone), m.warmth * 2)
    : lerp(lerp(285, 345, m.tone), warmHue + 360, (m.warmth - 0.5) * 2) % 360;

  const isLight = m.tone > 0.68;
  const bgBright = lerp(7, 94, Math.pow(m.tone, 1.15));
  const bgSat = isLight
    ? lerp(10, 22, m.warmth)
    : lerp(26, 48, 0.35 + m.energy * 0.45);

  const chroma = lerp(24, 86, clamp(0.2 + m.energy * 0.45 + m.clarity * 0.2 + m.tone * 0.15, 0, 1));
  const fgBright = isLight
    ? lerp(34, 68, m.energy)
    : lerp(42, 92, clamp(0.25 + m.tone * 0.55 + m.energy * 0.2, 0, 1));

  // Harmony spread widens with tension (analogous when serene -> split-complementary when restless)
  const spread = lerp(24, 152, m.tension);
  const secondaryHue = (baseHue + spread) % 360;
  const accentHue = (baseHue - spread * 0.65 + 360) % 360;

  return {
    bgStart: hsbToHex(baseHue, bgSat, bgBright),
    bgEnd: hsbToHex((baseHue + lerp(18, 52, m.tension)) % 360, bgSat * 0.9, clamp(bgBright + (isLight ? -7 : 10), 4, 96)),
    primary: hsbToHex(baseHue, chroma, fgBright),
    secondary: hsbToHex(secondaryHue, chroma * 0.92, clamp(fgBright + (isLight ? -6 : 6), 20, 96)),
    accent: hsbToHex(accentHue, clamp(chroma + 14, 30, 98), clamp(fgBright + (isLight ? -10 : 12), 25, 98)),
    ink: isLight ? hsbToHex(baseHue, 24, 15) : hsbToHex(baseHue, 14, 94),
    isLight,
  };
}

function drawGround(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: MoodPalette,
  m: MoodState,
  rng: SeededRandom
): void {
  const angle = lerp(Math.PI * 0.5, rng.range(0, Math.PI * 2), 0.25 + m.energy * 0.75);
  const halfDiag = Math.hypot(w, h) * 0.52;
  const dx = Math.cos(angle) * halfDiag;
  const dy = Math.sin(angle) * halfDiag;

  const grad = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
  grad.addColorStop(0, pal.bgStart);
  grad.addColorStop(1, pal.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawBlooms(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: MoodPalette,
  m: MoodState,
  rng: SeededRandom
): void {
  const unit = Math.min(w, h);
  const mistFactor = 1 - m.clarity;
  const count = Math.round(lerp(3, 8, mistFactor * 0.7 + m.energy * 0.3));
  const colors = [pal.primary, pal.secondary, pal.accent];

  for (let i = 0; i < count; i++) {
    const bx = rng.range(0.12, 0.88) * w;
    const by = rng.range(0.12, 0.88) * h;
    const radius = unit * rng.range(0.24, 0.56) * lerp(0.75, 1.25, mistFactor);
    const col = colors[i % colors.length];
    const alpha = lerp(0.1, 0.34, mistFactor) * (pal.isLight ? 0.85 : 1);

    const rad = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
    rad.addColorStop(0, hexToRgba(col, alpha));
    rad.addColorStop(0.55, hexToRgba(col, alpha * 0.35));
    rad.addColorStop(1, hexToRgba(col, 0));
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawBrushwork(
  p: p5,
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: MoodPalette,
  m: MoodState,
  rng: SeededRandom
): void {
  const unit = Math.min(w, h);
  const strokeCount = Math.round(lerp(5, 24, m.energy));
  const colors = [pal.primary, pal.secondary, pal.accent];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < strokeCount; i++) {
    const col = i % 4 === 0 ? pal.accent : colors[i % colors.length];
    const startX = rng.range(0.05, 0.95) * w;
    const startY = rng.range(0.08, 0.92) * h;
    const baseAngle = lerp(0, rng.range(-Math.PI, Math.PI), 0.25 + m.tension * 0.75);
    const segments = Math.round(lerp(18, 42, m.energy));
    const stepLen = unit * lerp(0.012, 0.026, m.energy);
    const noiseFreq = lerp(0.4, 2.8, m.tension);
    const jitter = lerp(0.15, 1.8, m.tension);

    let x = startX;
    let y = startY;
    ctx.beginPath();
    ctx.moveTo(x, y);

    for (let s = 1; s <= segments; s++) {
      const n = p.noise(i * 1.7 + s * 0.08 * noiseFreq, m.tension * 3.1 + 10);
      const turn = (n - 0.5) * Math.PI * jitter;
      const a = baseAngle + turn;
      x += Math.cos(a) * stepLen;
      y += Math.sin(a) * stepLen;
      ctx.lineTo(x, y);
    }

    const alpha = lerp(0.14, 0.44, 0.35 + m.clarity * 0.65);
    ctx.strokeStyle = hexToRgba(col, alpha);
    ctx.lineWidth = unit * lerp(0.004, 0.022, (1 - m.clarity) * 0.55 + m.energy * 0.45);
    ctx.stroke();
  }

  ctx.restore();
}

function drawForms(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: MoodPalette,
  m: MoodState,
  rng: SeededRandom
): void {
  const unit = Math.min(w, h);
  const count = Math.round(lerp(3, 14, m.energy * 0.55 + m.tension * 0.45));
  const colors = [pal.primary, pal.secondary, pal.accent];

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (let i = 0; i < count; i++) {
    // Calm moods cluster harmoniously near center/rule-of-thirds; restless scatters wider
    const spread = lerp(0.24, 0.44, m.tension);
    const cx = w * (0.5 + rng.range(-spread, spread));
    const cy = h * (0.5 + rng.range(-spread, spread));
    const radius = unit * lerp(0.06, 0.19, 0.35 + m.energy * 0.65) * rng.range(0.65, 1.3);
    const rot = rng.range(0, Math.PI * 2);
    const col = i === 0 ? pal.accent : colors[i % colors.length];

    const fillAlpha = lerp(0.12, 0.42, 0.25 + m.clarity * 0.75);
    const strokeAlpha = lerp(0.15, 0.78, m.clarity);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    ctx.beginPath();
    if (m.tension < 0.34) {
      // Serene: soft circles and subtle concentric arcs
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
    } else if (m.tension < 0.68) {
      // Poised: rounded geometric plates & arches
      const rw = radius * rng.range(1.1, 1.8);
      const rh = radius * rng.range(0.7, 1.35);
      const corner = Math.min(rw, rh) * lerp(0.45, 0.12, m.tension);
      ctx.roundRect(-rw / 2, -rh / 2, rw, rh, corner);
    } else {
      // Restless: angular shards & triangles
      const sides = rng.chance(0.65) ? 3 : 4;
      for (let v = 0; v < sides; v++) {
        const a = (v / sides) * Math.PI * 2 + rng.range(-0.22, 0.22);
        const r = radius * rng.range(0.75, 1.35);
        const vx = Math.cos(a) * r;
        const vy = Math.sin(a) * r;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
    }

    ctx.fillStyle = hexToRgba(col, fillAlpha);
    ctx.fill();

    ctx.strokeStyle = hexToRgba(i % 2 === 0 ? pal.ink : col, strokeAlpha);
    ctx.lineWidth = Math.max(2, unit * lerp(0.0018, 0.0045, m.clarity));
    ctx.stroke();

    // Fine inner echo ring when lucid
    if (m.clarity > 0.55 && i < 4) {
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.42, 0, Math.PI * (1.2 + m.clarity * 0.8));
      ctx.strokeStyle = hexToRgba(pal.ink, (m.clarity - 0.45) * 0.55);
      ctx.lineWidth = Math.max(1.5, unit * 0.0014);
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.restore();
}

export function mountMoodPainting(containerId: string): p5 | null {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const { drawGrain } = createGrainTile(256);

  const drawCanvasFinish = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    pal: MoodPalette,
    m: MoodState,
    rng: SeededRandom
  ): void => {
    const maxR = Math.hypot(w, h) * 0.56;
    const vigAlpha = pal.isLight ? lerp(0.14, 0.06, m.clarity) : lerp(0.42, 0.18, m.tone);
    const vig = ctx.createRadialGradient(w / 2, h / 2, maxR * 0.32, w / 2, h / 2, maxR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${vigAlpha.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    drawGrain(ctx, w, h, Math.round(lerp(18, 9, m.clarity)), rng);
  };

  return new p5((p: p5) => {
    let ctx: CanvasRenderingContext2D | null = null;
    let compositionSeed = (Math.random() * 0xffffffff) >>> 0;
    const mood: MoodState = {
      tone: 0.5,
      warmth: 0.5,
      energy: 0.5,
      clarity: 0.5,
      tension: 0.35,
    };

    const messageEl = document.getElementById('message');
    const axisControls = AXES.map((axis) => ({
      axis,
      input: document.getElementById(axis.id) as HTMLInputElement | null,
      valueEl: document.getElementById(axis.valueId),
    }));

    const syncFromControls = (): void => {
      for (const { axis, input, valueEl } of axisControls) {
        const parsed = parseInt(input?.value ?? '', 10);
        const raw = clamp(Number.isNaN(parsed) ? 50 : parsed, 0, 100);
        const norm = raw / 100;
        mood[axis.key] = norm;
        const word = wordFor(norm, axis.words);
        if (valueEl) valueEl.textContent = word;
        input?.setAttribute('aria-valuetext', `${word} (${raw}%)`);
      }

      if (messageEl) {
        const toneWord = wordFor(mood.tone, AXES[0].words);
        const warmthWord = wordFor(mood.warmth, AXES[1].words);
        const tensionWord = wordFor(mood.tension, AXES[4].words);
        messageEl.textContent = `${toneWord} · ${warmthWord} · ${tensionWord}`;
      }
    };

    const randomizeMood = (): void => {
      compositionSeed = (Math.random() * 0xffffffff) >>> 0;
      for (const { input } of axisControls) {
        if (input) input.value = String(Math.floor(Math.random() * 101));
      }
      syncFromControls();
      p.redraw();
    };

    p.setup = () => {
      p.createCanvas(CANVAS_SIZE, CANVAS_SIZE);
      p.pixelDensity(1);
      p.noLoop();
      ctx = p.drawingContext as CanvasRenderingContext2D;
      labelCanvas(ctx, 'Mood Painting generative artwork');

      for (const { input } of axisControls) {
        input?.addEventListener('input', () => {
          syncFromControls();
          p.redraw();
        });
      }

      document.getElementById('paintFrame')?.addEventListener('click', () => {
        compositionSeed = (Math.random() * 0xffffffff) >>> 0;
        p.redraw();
      });

      document.getElementById('randomMood')?.addEventListener('click', randomizeMood);
      bindSaveCanvas(p, 'savePNG', 'mood-painting');

      syncFromControls();
      p.redraw();
    };

    p.draw = () => {
      if (!ctx) return;

      const pal = buildMoodPalette(mood);
      p.noiseSeed(compositionSeed);
      p.noiseDetail(3, 0.5);

      drawGround(ctx, p.width, p.height, pal, mood, createPrng(compositionSeed ^ 0x11111111));
      drawBlooms(ctx, p.width, p.height, pal, mood, createPrng(compositionSeed ^ 0x22222222));
      drawBrushwork(p, ctx, p.width, p.height, pal, mood, createPrng(compositionSeed ^ 0x33333333));
      drawForms(ctx, p.width, p.height, pal, mood, createPrng(compositionSeed ^ 0x44444444));
      drawCanvasFinish(ctx, p.width, p.height, pal, mood, createPrng(compositionSeed ^ 0x55555555));
    };
  }, container);
}
