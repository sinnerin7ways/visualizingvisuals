import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import type { ConvertedGif, ConvertProgress } from './types';

const DEFAULT_MAX_WIDTH = 400;
const DEFAULT_FPS = 15;
const MAX_DURATION_SEC = 15;

export interface ConvertOptions {
  maxWidth?: number;
  fps?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ConvertProgress) => void;
}

function waitForEvent(
  target: HTMLVideoElement,
  eventName: string,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Conversion cancelled', 'AbortError'));
      return;
    }

    const cleanup = () => {
      target.removeEventListener(eventName, onSuccess);
      target.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    const onSuccess = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error('Could not decode the GIF video in this browser.'));
    };

    const onAbort = () => {
      cleanup();
      reject(new DOMException('Conversion cancelled', 'AbortError'));
    };

    target.addEventListener(eventName, onSuccess, { once: true });
    target.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function seekVideo(
  video: HTMLVideoElement,
  timeSec: number,
  signal?: AbortSignal
): Promise<void> {
  const clamped = Math.max(0, Math.min(timeSec, Math.max(0, video.duration - 0.01)));
  if (Math.abs(video.currentTime - clamped) < 0.001 && video.readyState >= 2) {
    return;
  }
  const seekPromise = waitForEvent(video, 'seeked', signal);
  video.currentTime = clamped;
  await seekPromise;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/**
 * Decodes an X silent looping MP4 Blob in an offscreen `<video>` and encodes
 * a real looping `image/gif` Blob in-browser using `gifenc`.
 */
export async function convertMp4BlobToGif(
  mp4Blob: Blob,
  mp4Url: string,
  options: ConvertOptions = {}
): Promise<ConvertedGif> {
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const fps = options.fps ?? DEFAULT_FPS;
  const { signal, onProgress } = options;

  const videoUrl = URL.createObjectURL(mp4Blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  try {
    const metadataPromise = waitForEvent(video, 'loadeddata', signal);
    video.load();
    await metadataPromise;

    const srcWidth = video.videoWidth || 320;
    const srcHeight = video.videoHeight || 240;
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(video.duration, MAX_DURATION_SEC)
        : 2;

    const scale = Math.min(1, maxWidth / srcWidth);
    const width = Math.max(2, Math.round(srcWidth * scale));
    const height = Math.max(2, Math.round(srcHeight * scale));

    const totalFrames = Math.max(2, Math.round(duration * fps));
    const frameDelayMs = Math.round(1000 / fps);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    const gif = GIFEncoder();

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException('Conversion cancelled', 'AbortError');
      }

      const timestamp = (i / totalFrames) * duration;
      await seekVideo(video, timestamp, signal);

      ctx.drawImage(video, 0, 0, width, height);
      const { data } = ctx.getImageData(0, 0, width, height);
      const palette = quantize(data, 256, { format: 'rgb565' });
      const index = applyPalette(data, palette, 'rgb565');

      gif.writeFrame(index, width, height, {
        palette,
        delay: frameDelayMs,
        repeat: 0,
      });

      const frame = i + 1;
      onProgress?.({
        frame,
        totalFrames,
        percent: Math.round((frame / totalFrames) * 100),
      });

      if (i % 3 === 2) {
        await yieldToMainThread();
      }
    }

    gif.finish();
    const blob = new Blob([gif.bytes()], { type: 'image/gif' });
    const objectUrl = URL.createObjectURL(blob);

    return {
      blob,
      objectUrl,
      width,
      height,
      frameCount: totalFrames,
      mp4Url,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(videoUrl);
  }
}
