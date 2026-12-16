export interface ExtractedGif {
  mp4Url: string;
  posterUrl?: string;
  width?: number;
  height?: number;
}

export interface GifLookupResult {
  id: string;
  authorName?: string;
  authorHandle?: string;
  text?: string;
  gifs: ExtractedGif[];
}

export interface ConvertedGif {
  blob: Blob;
  objectUrl: string;
  width: number;
  height: number;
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
  sizeBytes: number;
  mp4Url: string;
  blob: Blob;
  createdAt: number;
}
