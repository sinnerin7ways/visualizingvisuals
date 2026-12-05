export type TileState = 'correct' | 'present' | 'absent';
export type GameStatus = 'playing' | 'won' | 'lost';
export type PuzzleSource = 'official' | 'local';

export interface EvaluatedRow {
  guess: string;
  states: TileState[];
}

export interface DailyMeta {
  date: string;
  puzzleNumber: number;
  wordLength: number;
  maxGuesses: number;
  source: PuzzleSource;
}

export interface GuessResult {
  date: string;
  puzzleNumber: number;
  guess: string;
  states: TileState[];
  won: boolean;
  solution?: string;
}

export interface DailyProgress {
  date: string;
  puzzleNumber: number;
  source: PuzzleSource;
  rows: EvaluatedRow[];
  status: GameStatus;
  solution?: string;
  hardMode: boolean;
}

export interface LettersStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  lastCompletedDate: string | null;
  guessDistribution: [number, number, number, number, number, number];
}

export interface LettersSettings {
  hardMode: boolean;
  highContrast: boolean;
  muted: boolean;
}

export interface LettersStore {
  version: 1;
  daily: DailyProgress | null;
  stats: LettersStats;
  settings: LettersSettings;
}
