export interface ProjectLink {
  title: string;
  href: string;
  icon: string;
  alt: string;
}

export const homeLinks: ProjectLink[] = [
  {
    title: 'Code Visuals',
    href: '/visualizations/',
    icon: '/assets/page-icons/visualizations.png',
    alt: 'Code Visuals',
  },
  {
    title: 'Games',
    href: '/games/',
    icon: '/assets/page-icons/games-icon.svg',
    alt: 'Games',
  },
  {
    title: 'Videos',
    href: '/videos/',
    icon: '/assets/page-icons/videos-icon.png',
    alt: 'Videos',
  },
  {
    title: 'About & Contact',
    href: '/contact/',
    icon: '/assets/page-icons/contact-icon.png',
    alt: 'Contact',
  },
];

export const games: ProjectLink[] = [
  {
    title: 'Space Pinball',
    href: '/games/space-pinball/',
    icon: '/assets/canvas-icons/space-pinball-ico.svg',
    alt: 'Space Pinball',
  },
];

export const visualizations: ProjectLink[] = [
  {
    title: "Conway's Game of Life",
    href: '/visualizations/game-of-life/',
    icon: '/assets/canvas-icons/game-of-life-ico.png',
    alt: "Conway's Game of Life",
  },
  {
    title: 'Pi Visuals',
    href: '/visualizations/pi/',
    icon: '/assets/page-icons/pi-icon.png',
    alt: 'Pi Visuals',
  },
  {
    title: 'Procedural Wallpaper',
    href: '/visualizations/procedural-wallpaper/',
    icon: '/assets/canvas-icons/procedural-wallpaper-ico.png',
    alt: 'Procedural Wallpaper',
  },
  {
    title: 'Time Tank',
    href: '/visualizations/time-tank/',
    icon: '/assets/canvas-icons/time-tank-ico.png',
    alt: 'Time Tank',
  },
  {
    title: 'Perlin Map',
    href: '/visualizations/perlin-map/',
    icon: '/assets/canvas-icons/perlin-map_ico.png',
    alt: 'Perlin Map',
  },
  {
    title: 'Drop Sticks',
    href: '/visualizations/drop-sticks/',
    icon: '/assets/canvas-icons/drop-sticks_ico.png',
    alt: 'Drop Sticks',
  },
  {
    title: 'Mood Painting',
    href: '/visualizations/mood-painting/',
    icon: '/assets/canvas-icons/mood-painting_ico.png',
    alt: 'Mood Painting',
  },
  {
    title: 'Prophetic Pool Ball',
    href: '/visualizations/prophetic-pool-ball/',
    icon: '/assets/canvas-icons/pool-ball-ico.png',
    alt: 'Prophetic Pool Ball',
  },
  {
    title: 'Draw Powerball',
    href: '/visualizations/draw-powerball/',
    icon: '/assets/canvas-icons/powerball_ico.png',
    alt: 'Draw Powerball',
  },
  {
    title: 'Heads or Tails?',
    href: '/visualizations/heads-tails/',
    icon: '/assets/canvas-icons/coin.png',
    alt: 'Heads or Tails?',
  },
  {
    title: 'Bug Walk',
    href: '/visualizations/bug-walk/',
    icon: '/assets/canvas-icons/bug-walk-ico.png',
    alt: 'Bug Walk',
  },
];

export const piVisualizations: ProjectLink[] = [
  {
    title: 'Monte Carlo Darts',
    href: '/visualizations/pi/monte-carlo-darts/',
    icon: '/assets/canvas-icons/monte-carlo-darts-ico.png',
    alt: 'Monte Carlo Darts',
  },
  {
    title: "Buffon's Needle",
    href: '/visualizations/pi/buffons-needle/',
    icon: '/assets/canvas-icons/buffons-needle-ico.png',
    alt: "Buffon's Needle",
  },
];
