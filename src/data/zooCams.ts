export type ZooHabitat = 'savanna' | 'ocean' | 'birds' | 'forest' | 'sanctuary';

export interface ZooFeed {
  id: string;
  videoId?: string;
  title: string;
  channel: string;
  habitat: ZooHabitat;
  location: string;
  timezone: string;
  embedUrl: string;
  sourceUrl: string;
  thumbnailUrl?: string;
  watchingCount: number | null;
  source: 'youtube-live' | 'webcamtaxi' | 'fallback';
}

export interface ZooFeedsResponse {
  feeds: ZooFeed[];
  updatedAt: string;
  cached: boolean;
  meta?: {
    youtubeCount: number;
    webcamTaxiCount: number;
    verifiedBaselineCount?: number;
    sourcesChecked: number;
  };
}

export interface HabitatMeta {
  id: ZooHabitat | 'all';
  label: string;
  accent: string;
}

export const HABITAT_FILTERS: HabitatMeta[] = [
  { id: 'all', label: 'All Habitats', accent: '#4bf1ac' },
  { id: 'savanna', label: 'Savanna', accent: '#f3b760' },
  { id: 'ocean', label: 'Ocean', accent: '#56c2ff' },
  { id: 'birds', label: 'Birds', accent: '#b794f4' },
  { id: 'forest', label: 'Forest', accent: '#6ee7b7' },
  { id: 'sanctuary', label: 'Sanctuary', accent: '#f687b3' },
];

export const HABITAT_LABELS: Record<ZooHabitat, string> = {
  savanna: 'Savanna',
  ocean: 'Ocean',
  birds: 'Birds',
  forest: 'Forest',
  sanctuary: 'Sanctuary',
};

function makeLiveFeed(
  videoId: string,
  title: string,
  channel: string,
  habitat: ZooHabitat,
  location: string,
  timezone: string
): ZooFeed {
  return {
    id: `live-${videoId}`,
    videoId,
    title,
    channel,
    habitat,
    location,
    timezone,
    embedUrl: `https://www.youtube.com/embed/${videoId}`,
    sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    watchingCount: null,
    source: 'fallback',
  };
}

/**
 * Verified 24/7 live wildlife & aquarium streams across all five habitats.
 * Used immediately on first paint and as the resilient fallback whenever
 * `PUBLIC_ZOO_FEEDS_URL` is unset or temporarily unreachable.
 */
export const FALLBACK_ZOO_FEEDS: ZooFeed[] = [
  makeLiveFeed(
    'ydYDqZQpim8',
    'Namib Desert Waterhole',
    'NamibiaCam',
    'savanna',
    'Namib Desert, Namibia',
    'Africa/Windhoek'
  ),
  makeLiveFeed(
    'DHUnz4dyb54',
    'Tropical Coral Reef Exhibit',
    'Explore Live Nature',
    'ocean',
    'Palau Reef Exhibit, California',
    'America/Los_Angeles'
  ),
  makeLiveFeed(
    'B4-L2nfGcuE',
    'Big Bear Bald Eagle Nest',
    'FOBBV CAM',
    'birds',
    'Big Bear Valley, California',
    'America/Los_Angeles'
  ),
  makeLiveFeed(
    '5e4lsEe4Vew',
    'International Wolf Center',
    'Explore Live Nature',
    'forest',
    'Ely, Minnesota',
    'America/Chicago'
  ),
  makeLiveFeed(
    'XELu3xr35aY',
    'Alveus Wildlife Sanctuary',
    'Alveus Sanctuary',
    'sanctuary',
    'Austin, Texas',
    'America/Chicago'
  ),
  makeLiveFeed(
    'qpukdDslCjk',
    'Wildlife Watch 24/7 Africa Safari',
    'Africam',
    'savanna',
    'Southern & East Africa',
    'Africa/Johannesburg'
  ),
  makeLiveFeed(
    '_KXHUb0wFRE',
    'Sea Otter Habitat',
    'Vancouver Aquarium',
    'ocean',
    'Vancouver, Canada',
    'America/Vancouver'
  ),
  makeLiveFeed(
    'WtoxxHADnGk',
    'Panama Tropical Bird Feeder',
    'Cornell Lab Bird Cams',
    'birds',
    'El Valle de Antón, Panama',
    'America/Panama'
  ),
  makeLiveFeed(
    'AeMUdOPFcXI',
    'Okaukuejo Waterhole, Etosha',
    'NamibiaCam',
    'savanna',
    'Etosha National Park, Namibia',
    'Africa/Windhoek'
  ),
  makeLiveFeed(
    '3N-G4VkKN8A',
    'Magellanic Penguin Colony',
    'Explore Penguin Cams',
    'ocean',
    'Patagonia, Argentina',
    'America/Argentina/Buenos_Aires'
  ),
];
