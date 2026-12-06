export interface AcrossPuzzleDef {
  id: string;
  /** 5x5 solution rows using A-Z for letters and '#' for blocked squares. */
  grid: readonly string[];
  acrossClues: Record<string, string>;
  downClues: Record<string, string>;
}

/**
 * Single source of truth for 5x5 Across mini crossword puzzles,
 * shared between the Astro frontend and `workers/daily-games/`.
 */
export const ACROSS_PUZZLES: readonly AcrossPuzzleDef[] = [
  {
    id: 'mini-01',
    grid: ['CHARM', 'R#M#A', 'ORBIT', 'W#E#C', 'NORTH'],
    acrossClues: {
      CHARM: 'Trinket on a bracelet, or winning appeal',
      ORBIT: 'Curved path of a planet around a star',
      NORTH: 'Direction at the top of most maps',
    },
    downClues: {
      CROWN: 'Royal headpiece',
      AMBER: 'Fossilized golden tree resin',
      MATCH: 'Pair up, or a tool to light a candle',
    },
  },
  {
    id: 'mini-02',
    grid: ['HEART', 'EMBER', 'ABUSE', 'RESIN', 'TREND'],
    acrossClues: {
      HEART: 'Vital organ that beats in your chest',
      EMBER: 'Glowing coal left in a dying campfire',
      ABUSE: 'Mistreat or misuse',
      RESIN: 'Sticky sap that hardens in trees',
      TREND: 'Popular direction or viral craze',
    },
    downClues: {
      HEART: 'Suit symbol alongside spades and clubs',
      EMBER: 'Warm spark beneath campfire ash',
      ABUSE: 'Use improperly or harshly',
      RESIN: 'Natural polymer used in varnish',
      TREND: 'General shift in style or data',
    },
  },
  {
    id: 'mini-03',
    grid: ['GLADE', 'R#M#A', 'EMBER', 'E#E#T', 'NORTH'],
    acrossClues: {
      GLADE: 'Open grassy clearing in a forest',
      EMBER: 'Faintly glowing remnant of a fire',
      NORTH: 'Compass heading opposite south',
    },
    downClues: {
      GREEN: 'Color of emeralds and fresh leaves',
      AMBER: 'Warm honey-gold traffic light hue',
      EARTH: 'Third planet from the Sun',
    },
  },
  {
    id: 'mini-04',
    grid: ['GLEAM', 'L#M#A', 'ORBIT', 'B#E#C', 'EARTH'],
    acrossClues: {
      GLEAM: 'Brief flash of reflected light',
      ORBIT: 'Loop taken by a satellite',
      EARTH: 'Our home planet',
    },
    downClues: {
      GLOBE: 'Spherical desk map of the world',
      EMBER: 'Glowing bit of wood in a hearth',
      MATCH: 'Tennis contest or wooden igniter',
    },
  },
  {
    id: 'mini-05',
    grid: ['CROWN', 'H#R#O', 'AMBER', 'R#I#T', 'MATCH'],
    acrossClues: {
      CROWN: 'Jeweled symbol of a monarch',
      AMBER: 'Translucent golden gem',
      MATCH: 'Equal counterpart',
    },
    downClues: {
      CHARM: 'Delightful quality or lucky keepsake',
      ORBIT: 'Gravitational track around a body',
      NORTH: 'Where a magnetic compass needle points',
    },
  },
  {
    id: 'mini-06',
    grid: ['GRACE', 'R#M#A', 'EMBER', 'E#E#T', 'NORTH'],
    acrossClues: {
      GRACE: 'Effortless elegance in movement',
      EMBER: 'Smoldering piece of charcoal',
      NORTH: 'Arctic direction',
    },
    downClues: {
      GREEN: 'Traffic signal meaning go',
      AMBER: 'Yellow-orange autumn tone',
      EARTH: 'Soil, or the blue marble in space',
    },
  },
  {
    id: 'mini-07',
    grid: ['GROVE', 'L#R#A', 'EMBER', 'A#I#T', 'MATCH'],
    acrossClues: {
      GROVE: 'Small cluster of fruit trees',
      EMBER: 'Glowing coal in a fireplace',
      MATCH: 'Go well together',
    },
    downClues: {
      GLEAM: 'Soft shine on polished metal',
      ORBIT: 'Path traced by the Moon',
      EARTH: 'Planet with seven continents',
    },
  },
];
