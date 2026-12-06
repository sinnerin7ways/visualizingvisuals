import { createPrng, hashStringToUint32 } from '../../sketches/prng';
import { getClustersPuzzleNumber, MAX_MISTAKES, normalizeWord } from './engine';
import type { ClusterGroup, ClustersGuessResult, ClustersMeta } from './types';

export interface ClustersPuzzleDef {
  id: string;
  groups: readonly [ClusterGroup, ClusterGroup, ClusterGroup, ClusterGroup];
}

/**
 * Curated local fallback puzzles used ONLY when the live official NYT Connections
 * worker is unconfigured or unreachable. Every puzzle has 16 unique cards.
 */
export const FALLBACK_CLUSTERS_PUZZLES: readonly ClustersPuzzleDef[] = [
  {
    id: 'local-01',
    groups: [
      { level: 0, title: 'SHADES OF GREEN', words: ['EMERALD', 'JADE', 'OLIVE', 'SAGE'] },
      { level: 1, title: 'THINGS THAT ORBIT', words: ['COMET', 'MOON', 'PLANET', 'SATELLITE'] },
      { level: 2, title: 'COMPUTER GRAPHICS TERMS', words: ['PIXEL', 'SHADER', 'VECTOR', 'VOXEL'] },
      { level: 3, title: '___ LIGHT', words: ['FLASH', 'HIGH', 'LIME', 'SPOT'] },
    ],
  },
  {
    id: 'local-02',
    groups: [
      { level: 0, title: 'COFFEE DRINKS', words: ['ESPRESSO', 'LATTE', 'MOCHA', 'CORTADO'] },
      { level: 1, title: 'CHESS PIECES', words: ['BISHOP', 'KNIGHT', 'PAWN', 'ROOK'] },
      { level: 2, title: 'SYNTHESIZER WAVEFORMS', words: ['SAWTOOTH', 'SINE', 'SQUARE', 'TRIANGLE'] },
      { level: 3, title: 'WORDS BEFORE "BOARD"', words: ['CHALK', 'KEY', 'SKATE', 'SPRING'] },
    ],
  },
  {
    id: 'local-03',
    groups: [
      { level: 0, title: 'CITRUS FRUITS', words: ['LEMON', 'LIME', 'POMELO', 'YUZU'] },
      { level: 1, title: 'PRECIOUS GEMS', words: ['AMBER', 'OPAL', 'RUBY', 'TOPAZ'] },
      { level: 2, title: 'PARTS OF A BOOK', words: ['CHAPTER', 'INDEX', 'MARGIN', 'SPINE'] },
      { level: 3, title: '___ FALL', words: ['FREE', 'NIGHT', 'RAIN', 'WATER'] },
    ],
  },
  {
    id: 'local-04',
    groups: [
      { level: 0, title: 'WEATHER PHENOMENA', words: ['BREEZE', 'DRIZZLE', 'FROST', 'HAIL'] },
      { level: 1, title: 'STRING INSTRUMENTS', words: ['BANJO', 'CELLO', 'HARP', 'VIOLA'] },
      { level: 2, title: 'WEB LAYOUT UNITS', words: ['GRID', 'FLEX', 'BLOCK', 'STACK'] },
      { level: 3, title: 'STARTS WITH A PLANET', words: ['EARTHY', 'MARSH', 'MERCURIAL', 'VENUSIAN'] },
    ],
  },
  {
    id: 'local-05',
    groups: [
      { level: 0, title: 'CAMPING GEAR', words: ['COMPASS', 'LANTERN', 'TENT', 'THERMOS'] },
      { level: 1, title: 'TYPES OF PASTA', words: ['ORZO', 'PENNE', 'RIGATONI', 'ZITI'] },
      { level: 2, title: 'BOARD GAME ACTIONS', words: ['DRAW', 'PASS', 'ROLL', 'TRADE'] },
      { level: 3, title: '___ STONE', words: ['COBBLER', 'KEY', 'MILE', 'TOUCH'] },
    ],
  },
  {
    id: 'local-06',
    groups: [
      { level: 0, title: 'OCEAN CREATURES', words: ['CORAL', 'MANTA', 'OTTER', 'URCHIN'] },
      { level: 1, title: 'CLASSIC ARCADE GAMES', words: ['CENTIPEDE', 'GALAGA', 'PAC-MAN', 'TETRIS'] },
      { level: 2, title: 'PHOTOGRAPHY CONTROLS', words: ['APERTURE', 'EXPOSURE', 'FOCUS', 'SHUTTER'] },
      { level: 3, title: 'PALINDROMES', words: ['CIVIC', 'KAYAK', 'LEVEL', 'RADAR'] },
    ],
  },
  {
    id: 'local-07',
    groups: [
      { level: 0, title: 'SPICES & HERBS', words: ['BASIL', 'CUMIN', 'SAFFRON', 'THYME'] },
      { level: 1, title: 'GEOMETRIC SOLIDS', words: ['CONE', 'CUBE', 'PRISM', 'TORUS'] },
      { level: 2, title: 'MUSIC TEMPO MARKINGS', words: ['ADAGIO', 'ALLEGRO', 'LARGO', 'PRESTO'] },
      { level: 3, title: '___ TRACK', words: ['BACK', 'FAST', 'SOUND', 'SIDE'] },
    ],
  },
];

export function selectLocalClustersPuzzle(dateStr: string): ClustersPuzzleDef {
  const prng = createPrng(hashStringToUint32(`vv-clusters:${dateStr}`));
  return prng.pick(FALLBACK_CLUSTERS_PUZZLES);
}

export function buildLocalClustersMeta(dateStr: string): ClustersMeta {
  const puzzle = selectLocalClustersPuzzle(dateStr);
  const prng = createPrng(hashStringToUint32(`vv-clusters-shuffle:${dateStr}`));
  const cards = puzzle.groups.flatMap((g) => [...g.words]);

  // Deterministic Fisher-Yates shuffle so initial layout is consistent per day
  for (let i = cards.length - 1; i > 0; i--) {
    const j = prng.int(0, i);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }

  return {
    date: dateStr,
    puzzleNumber: getClustersPuzzleNumber(dateStr),
    cards,
    maxMistakes: MAX_MISTAKES,
    source: 'local',
  };
}

export function evaluateLocalClustersGuess(
  dateStr: string,
  words: readonly string[],
  mistakesUsed: number,
  solvedCount: number
): ClustersGuessResult {
  const puzzle = selectLocalClustersPuzzle(dateStr);
  const submitted = new Set(words.map(normalizeWord));

  let matchedGroup: ClusterGroup | undefined;
  let maxOverlap = 0;

  for (const group of puzzle.groups) {
    let overlap = 0;
    for (const w of group.words) {
      if (submitted.has(normalizeWord(w))) overlap++;
    }
    if (overlap === 4) {
      matchedGroup = group;
      break;
    }
    if (overlap > maxOverlap) maxOverlap = overlap;
  }

  if (matchedGroup) {
    const solved = solvedCount + 1 >= 4;
    return {
      date: dateStr,
      matched: true,
      oneAway: false,
      solved,
      group: matchedGroup,
      ...(solved ? { allGroups: [...puzzle.groups] } : {}),
    };
  }

  const lost = mistakesUsed + 1 >= MAX_MISTAKES;
  return {
    date: dateStr,
    matched: false,
    oneAway: maxOverlap === 3,
    solved: false,
    ...(lost ? { allGroups: [...puzzle.groups] } : {}),
  };
}
