export type MediaKind = 'gif' | 'video';

export interface ExtractedGif {
  mp4Url: string;
  kind?: MediaKind;
  posterUrl?: string;
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface GifLookupResult {
  id: string;
  authorName?: string;
  authorHandle?: string;
  text?: string;
  gifs: ExtractedGif[];
}

export interface GifConvertSettings {
  fps: number;
  /** Maximum output width in pixels. `0` preserves original width (capped at 1080px). */
  maxWidth: number;
}

export interface ConvertedGif {
  blob: Blob;
  objectUrl: string;
  width: number;
  height: number;
  fps: number;
  frameCount: number;
  mp4Url: string;
}

export interface ConvertProgress {
  frame: number;
  totalFrames: number;
  percent: number;
}

export interface GifHistoryEntry {
  key: string;
  postId: string;
  postUrl: string;
  authorHandle?: string;
  width: number;
  height: number;
  fps?: number;
  sizeBytes: number;
  mp4Url: string;
  blob: Blob;
  createdAt: number;
}
