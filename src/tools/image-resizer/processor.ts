import type { CropRect, LoadedImage, OutputFormat, ResizeOptions } from './types';

export const MAX_FILE_BYTES = 40 * 1024 * 1024; // 40 MB
export const MIN_DIMENSION = 1;
export const MAX_DIMENSION = 16384;

const FORMAT_MIME: Record<OutputFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const FORMAT_EXT: Record<OutputFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

export function clampDimension(value: number): number {
  if (!Number.isFinite(value)) return MIN_DIMENSION;
  return Math.max(MIN_DIMENSION, Math.min(MAX_DIMENSION, Math.round(value)));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function stripExtension(fileName: string): string {
  const cleaned = fileName.trim();
  const dot = cleaned.lastIndexOf('.');
  return dot > 0 ? cleaned.slice(0, dot) : cleaned || 'image';
}

export function buildOutputFilename(
  baseName: string,
  width: number,
  height: number,
  format: OutputFormat
): string {
  const safeBase = baseName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
  return `${safeBase}-${width}x${height}.${FORMAT_EXT[format]}`;
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name);
}

/**
 * Decodes a File into a CanvasImageSource, preferring createImageBitmap for
 * automatic EXIF orientation handling and falling back to HTMLImageElement (e.g. SVG).
 */
export async function loadImageFile(file: File): Promise<LoadedImage> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Unsupported file type. Please select an image (PNG, JPG, WebP, GIF, AVIF, SVG).');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Image exceeds the 40 MB limit.');
  }

  const previewUrl = URL.createObjectURL(file);
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

  if (!isSvg && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        file,
        baseName: stripExtension(file.name),
        originalBytes: file.size,
        naturalWidth: bitmap.width,
        naturalHeight: bitmap.height,
        source: bitmap,
        previewUrl,
        dispose: () => {
          bitmap.close();
          URL.revokeObjectURL(previewUrl);
        },
      };
    } catch {
      // Fall through to HTMLImageElement decoder
    }
  }

  return new Promise<LoadedImage>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;
      if (!nw || !nh) {
        URL.revokeObjectURL(previewUrl);
        reject(new Error('Could not read image dimensions.'));
        return;
      }
      resolve({
        file,
        baseName: stripExtension(file.name),
        originalBytes: file.size,
        naturalWidth: nw,
        naturalHeight: nh,
        source: img,
        previewUrl,
        dispose: () => URL.revokeObjectURL(previewUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      reject(new Error('Could not decode this image file.'));
    };
    img.src = previewUrl;
  });
}

function getSourceRegion(
  naturalWidth: number,
  naturalHeight: number,
  crop: CropRect | null
): { sx: number; sy: number; sw: number; sh: number } {
  if (!crop) {
    return { sx: 0, sy: 0, sw: naturalWidth, sh: naturalHeight };
  }
  const sx = Math.max(0, Math.min(naturalWidth - 1, Math.round(crop.x * naturalWidth)));
  const sy = Math.max(0, Math.min(naturalHeight - 1, Math.round(crop.y * naturalHeight)));
  const sw = Math.max(1, Math.min(naturalWidth - sx, Math.round(crop.w * naturalWidth)));
  const sh = Math.max(1, Math.min(naturalHeight - sy, Math.round(crop.h * naturalHeight)));
  return { sx, sy, sw, sh };
}

/**
 * Renders the cropped/resized image using progressive 2x step-down sampling
 * when shrinking by more than 2x so edges remain sharp and free of aliasing.
 */
export function renderResizedCanvas(
  loaded: LoadedImage,
  options: ResizeOptions
): HTMLCanvasElement {
  const targetW = clampDimension(options.width);
  const targetH = clampDimension(options.height);
  const { sx, sy, sw, sh } = getSourceRegion(
    loaded.naturalWidth,
    loaded.naturalHeight,
    options.crop
  );

  // Start with the cropped source region on a working canvas if progressive halving helps
  let currentSource: CanvasImageSource = loaded.source;
  let curX = sx;
  let curY = sy;
  let curW = sw;
  let curH = sh;

  while (curW * 0.5 > targetW && curH * 0.5 > targetH) {
    const nextW = Math.max(targetW, Math.round(curW * 0.5));
    const nextH = Math.max(targetH, Math.round(curH * 0.5));
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const sctx = stepCanvas.getContext('2d');
    if (!sctx) break;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(currentSource, curX, curY, curW, curH, 0, 0, nextW, nextH);

    currentSource = stepCanvas;
    curX = 0;
    curY = 0;
    curW = nextW;
    curH = nextH;
  }

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  if (options.format === 'jpeg') {
    // Flatten transparent pixels to white for JPEG output
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(currentSource, curX, curY, curW, curH, 0, 0, targetW, targetH);
  return out;
}

export async function encodeResizedBlob(
  loaded: LoadedImage,
  options: ResizeOptions
): Promise<Blob> {
  const canvas = renderResizedCanvas(loaded, options);
  const mime = FORMAT_MIME[options.format];
  const quality = options.format === 'png' ? undefined : Math.max(0.01, Math.min(1, options.quality));

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode image as ${options.format.toUpperCase()}.`));
      },
      mime,
      quality
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
