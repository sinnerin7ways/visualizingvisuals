import type { ClusterGroup, ClusterLevel, ClustersProgress } from './types';

export const MAX_MISTAKES = 4;
export const GROUP_SIZE = 4;

const LEVEL_EMOJI: Record<ClusterLevel, string> = {
  0: '🟩',
  1: '🟨',
  2: '🟦',
  3: '🟪',
};

export function getClustersPuzzleNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const currentUtc = Date.UTC(y, (m || 1) - 1, d || 1);
  const launchUtc = Date.UTC(2023, 5, 12); // Official Connections epoch (2023-06-12)
  return Math.max(1, Math.floor((currentUtc - launchUtc) / 86_400_000) + 1);
}

export function normalizeWord(word: string): string {
  return word.trim().toUpperCase();
}

export function normalizeGuessKey(words: readonly string[]): string {
  return [...words].map(normalizeWord).sort().join('|');
}

export function shuffleCards(cards: readonly string[]): string[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildWordLevelMap(groups: readonly ClusterGroup[]): Map<string, ClusterLevel> {
  const map = new Map<string, ClusterLevel>();
  for (const g of groups) {
    for (const w of g.words) {
      map.set(normalizeWord(w), g.level);
    }
  }
  return map;
}

export function buildShareText(progress: ClustersProgress): string {
  const groups = progress.allGroups ?? progress.solvedGroups;
  const levelMap = buildWordLevelMap(groups);
  const header = `Clusters #${progress.puzzleNumber}`;

  const rows = progress.guessHistory
    .map((guess) =>
      guess
        .map((word) => {
          const lvl = levelMap.get(normalizeWord(word));
          return lvl !== undefined ? LEVEL_EMOJI[lvl] : '⬛';
        })
        .join('')
    )
    .join('\n');

  return `${header}\n\n${rows}`;
}
