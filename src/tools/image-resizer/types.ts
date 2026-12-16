export type OutputFormat = 'png' | 'jpeg' | 'webp';

/** Normalized crop rectangle in [0, 1] image space. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LoadedImage {
  file: File;
  baseName: string;
  originalBytes: number;
  naturalWidth: number;
  naturalHeight: number;
  source: CanvasImageSource;
  previewUrl: string;
  dispose: () => void;
}

export interface ResizeOptions {
  width: number;
  height: number;
  format: OutputFormat;
  /** 0.01 to 1.0 (applies to jpeg and webp) */
  quality: number;
  /** Normalized crop rect; when null, the full image is used. */
  crop: CropRect | null;
}
