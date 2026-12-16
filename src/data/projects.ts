export interface ProjectLink {
  title: string;
  href: string;
  icon: string;
}

export interface SiteNode extends ProjectLink {
  id: string;
  kind: 'folder' | 'app';
  children?: SiteNode[];
}

export const siteTree: SiteNode[] = [
  {
    id: 'code-visuals',
    title: 'Code Visuals',
    href: '/visualizations/',
    icon: '/assets/icons/folders/code-visuals.svg',
    kind: 'folder',
    children: [
      {
        id: '4d-projection',
        title: '4D Projection',
        href: '/visualizations/4d-projection/',
        icon: '/assets/icons/apps/4d-projection.webp',
        kind: 'app',
      },
      {
        id: 'bug-walk',
        title: 'Bug Walk',
        href: '/visualizations/bug-walk/',
        icon: '/assets/icons/apps/bug-walk.webp',
        kind: 'app',
      },
      {
        id: 'game-of-life',
        title: "Conway's Game of Life",
        href: '/visualizations/game-of-life/',
        icon: '/assets/icons/apps/game-of-life.webp',
        kind: 'app',
      },
      {
        id: 'draw-powerball',
        title: 'Draw Powerball',
        href: '/visualizations/draw-powerball/',
        icon: '/assets/icons/apps/powerball.webp',
        kind: 'app',
      },
      {
        id: 'drop-sticks',
        title: 'Drop Sticks',
        href: '/visualizations/drop-sticks/',
        icon: '/assets/icons/apps/drop-sticks.webp',
        kind: 'app',
      },
      {
        id: 'heads-tails',
        title: 'Heads or Tails?',
        href: '/visualizations/heads-tails/',
        icon: '/assets/icons/apps/heads-tails.webp',
        kind: 'app',
      },
      {
        id: 'mood-painting',
        title: 'Mood Painting',
        href: '/visualizations/mood-painting/',
        icon: '/assets/icons/apps/mood-painting.webp',
        kind: 'app',
      },
      {
        id: 'perlin-map',
        title: 'Perlin Map',
        href: '/visualizations/perlin-map/',
        icon: '/assets/icons/apps/perlin-map.webp',
        kind: 'app',
      },
      {
        id: 'pi-visuals',
        title: 'Pi Visuals',
        href: '/visualizations/pi/',
        icon: '/assets/icons/folders/pi.svg',
        kind: 'folder',
        children: [
          {
            id: 'buffons-needle',
            title: "Buffon's Needle",
            href: '/visualizations/pi/buffons-needle/',
            icon: '/assets/icons/apps/buffons-needle.webp',
            kind: 'app',
          },
          {
            id: 'monte-carlo-darts',
            title: 'Monte Carlo Darts',
            href: '/visualizations/pi/monte-carlo-darts/',
            icon: '/assets/icons/apps/monte-carlo-darts.webp',
            kind: 'app',
          },
        ],
      },
      {
        id: 'procedural-wallpaper',
        title: 'Procedural Wallpaper',
        href: '/visualizations/procedural-wallpaper/',
        icon: '/assets/icons/apps/procedural-wallpaper.webp',
        kind: 'app',
      },
      {
        id: 'prophetic-pool-ball',
        title: 'Prophetic Pool Ball',
        href: '/visualizations/prophetic-pool-ball/',
        icon: '/assets/icons/apps/pool-ball.webp',
        kind: 'app',
      },
      {
        id: 'time-tank',
        title: 'Time Tank',
        href: '/visualizations/time-tank/',
        icon: '/assets/icons/apps/time-tank.webp',
        kind: 'app',
      },
    ],
  },
  {
    id: 'games',
    title: 'Games',
    href: '/games/',
    icon: '/assets/icons/folders/games.svg',
    kind: 'folder',
    children: [
      {
        id: 'daily-games',
        title: 'Daily Games',
        href: '/games/daily-games/',
        icon: '/assets/icons/folders/daily-games.svg',
        kind: 'folder',
        children: [
          {
            id: 'across',
            title: 'Across',
            href: '/games/daily-games/across/',
            icon: '/assets/icons/apps/across.svg',
            kind: 'app',
          },
          {
            id: 'clusters',
            title: 'Clusters',
            href: '/games/daily-games/clusters/',
            icon: '/assets/icons/apps/clusters.svg',
            kind: 'app',
          },
          {
            id: 'letters',
            title: 'Letters',
            href: '/games/daily-games/letters/',
            icon: '/assets/icons/apps/letters.svg',
            kind: 'app',
          },
        ],
      },
      {
        id: 'space-pinball',
        title: 'Space Pinball',
        href: '/games/space-pinball/',
        icon: '/assets/icons/apps/space-pinball.svg',
        kind: 'app',
      },
    ],
  },
  {
    id: 'tools',
    title: 'Tools',
    href: '/tools/',
    icon: '/assets/icons/folders/tools.svg',
    kind: 'folder',
    children: [
      {
        id: 'image-resizer',
        title: 'Image Resizer',
        href: '/tools/image-resizer/',
        icon: '/assets/icons/apps/image-resizer.svg',
        kind: 'app',
      },
      {
        id: 'x-gif-grabber',
        title: 'X GIF Grabber',
        href: '/tools/x-gif-grabber/',
        icon: '/assets/icons/apps/x-gif-grabber.svg',
        kind: 'app',
      },
    ],
  },
  {
    id: 'videos',
    title: 'Videos',
    href: '/videos/',
    icon: '/assets/icons/folders/videos.svg',
    kind: 'folder',
    children: [
      {
        id: 'youtube-videos',
        title: 'YouTube',
        href: '/videos/youtube/',
        icon: '/assets/icons/apps/youtube.svg',
        kind: 'app',
      },
      {
        id: 'zoo',
        title: 'Zoo',
        href: '/videos/zoo/',
        icon: '/assets/icons/apps/zoo.svg',
        kind: 'app',
      },
    ],
  },
  {
    id: 'contact',
    title: 'About & Contact',
    href: '/contact/',
    icon: '/assets/icons/folders/contact.svg',
    kind: 'app',
  },
];

function findNodeById(nodes: SiteNode[], id: string): SiteNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const match = findNodeById(node.children, id);
      if (match) return match;
    }
  }
  return undefined;
}

export function getFolderChildren(folderId: string): SiteNode[] {
  return findNodeById(siteTree, folderId)?.children ?? [];
}

export function getSortedFolderChildren(folderId: string): SiteNode[] {
  return [...getFolderChildren(folderId)].sort((a, b) =>
    a.title.localeCompare(b.title)
  );
}

// Derived flat exports for standalone folder hub pages (pre-sorted alphabetically)
export const homeLinks: SiteNode[] = siteTree;
export const visualizations: SiteNode[] = getSortedFolderChildren('code-visuals');
export const piVisualizations: SiteNode[] = getSortedFolderChildren('pi-visuals');
export const games: SiteNode[] = getSortedFolderChildren('games');
export const dailyGames: SiteNode[] = getSortedFolderChildren('daily-games');
export const tools: SiteNode[] = getSortedFolderChildren('tools');
export const videoPages: SiteNode[] = getSortedFolderChildren('videos');
