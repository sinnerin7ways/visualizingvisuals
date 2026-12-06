export type ClusterLevel = 0 | 1 | 2 | 3;
export type PuzzleSource = 'official' | 'local';
export type ClustersStatus = 'playing' | 'won' | 'lost';

export interface ClusterGroup {
  level: ClusterLevel;
  title: string;
  words: readonly string[];
}

export interface ClustersMeta {
  date: string;
  puzzleNumber: number;
  cards: string[];
  maxMistakes: number;
  source: PuzzleSource;
}

export interface ClustersGuessResult {
  date: string;
  matched: boolean;
  oneAway: boolean;
  solved: boolean;
  group?: ClusterGroup;
  /** Returned only when the puzzle ends (won or lost) for reveal & emoji share grid. */
  allGroups?: ClusterGroup[];
}

export interface ClustersProgress {
  date: string;
  puzzleNumber: number;
  source: PuzzleSource;
  remainingCards: string[];
  solvedGroups: ClusterGroup[];
  allGroups?: ClusterGroup[];
  /** Every submitted 4-word guess in chronological order (for duplicate checks & sharing). */
  guessHistory: string[][];
  mistakesLeft: number;
  status: ClustersStatus;
}

export interface ClustersStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  perfectGames: number;
  lastCompletedDate: string | null;
}

export interface ClustersSettings {
  muted: boolean;
}

export interface ClustersStore {
  version: 1;
  daily: ClustersProgress | null;
  stats: ClustersStats;
  settings: ClustersSettings;
}
