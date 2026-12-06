export interface VideoItem {
  title: string;
  youtubeId: string;
}

export const YOUTUBE_CHANNEL_URL = ['https://www.youtube.com', '@visualizingvisuals'].join('/');

export const videos: VideoItem[] = [
  {
    title: 'Living the Dream',
    youtubeId: 'WTadH9ob0-0',
  },
];
