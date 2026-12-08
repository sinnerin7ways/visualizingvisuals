export type Direction = 'across' | 'down';
export type PuzzleSource = 'official' | 'local';
export type AcrossStatus = 'playing' | 'solved';

export interface AcrossPuzzleDef {
  id: string;
  /** 5x5 solution rows using A-Z for letters and '#' for blocked squares. */
  grid: readonly string[];
  acrossClues: Record<string, string>;
  downClues: Record<string, string>;
}

export interface ClueEntry {
  number: number;
  direction: Direction;
  clue: string;
  row: number;
  col: number;
  length: number;
}

export interface AcrossPuzzleMeta {
  date: string;
  puzzleNumber: number;
  size: number;
  /** Row strings where '#' is a blocked square and '.' is a playable cell. */
  mask: string[];
  clues: {
    across: ClueEntry[];
    down: ClueEntry[];
  };
  source: PuzzleSource;
}

export interface AcrossCheckResult {
  date: string;
  solved: boolean;
  wrongIndices: number[];
  verifiedIndices: number[];
}

export interface AcrossRevealResult {
  date: string;
  revealed: Record<number, string>;
}

export interface AcrossProgress {
  date: string;
  puzzleNumber: number;
  source: PuzzleSource;
  cells: string[];
  wrongIndices: number[];
  verifiedIndices: number[];
  revealedIndices: number[];
  elapsedSeconds: number;
  assisted: boolean;
  status: AcrossStatus;
}

export interface AcrossStats {
  solved: number;
  currentStreak: number;
  maxStreak: number;
  bestSeconds: number | null;
  totalSeconds: number;
  lastSolvedDate: string | null;
}

export interface AcrossSettings {
  muted: boolean;
}

export interface AcrossStore {
  version: 1;
  daily: AcrossProgress | null;
  stats: AcrossStats;
  settings: AcrossSettings;
}
