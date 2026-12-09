export type WordStatus = 'unseen' | 'passed' | 'failed';

export interface PhraseItem {
  id: number;
  zh: string;
  en: string;
  category: string;
}

export interface WordProgress {
  status: WordStatus;
  attempts: number;
  passCount: number;
  failCount: number;
  hintCount: number;
  lastPracticedAt?: number;
}

export type ProgressMap = Record<number, WordProgress>;

export type PracticeScope = 'unseen' | 'failed' | 'unseen_and_failed' | 'passed' | 'all';

export type OrderMode = 'sequential' | 'random';

export type AccentMode = 'en-US' | 'en-GB';

export type OutcomeType = 'pass' | 'pass_with_hint' | 'fail' | 'skip';

export interface WordDiffToken {
  text: string;
  type: 'match' | 'wrong' | 'missing' | 'extra';
}

export interface WordComparisonResult {
  userTokens: Array<{ text: string; status: 'correct' | 'wrong' | 'extra' }>;
  expectedTokens: Array<{ text: string; status: 'correct' | 'wrong' | 'missing' }>;
  correctCount: number;
  wrongCount: number;
  missingCount: number;
  extraCount: number;
}

export interface PhraseEditOverride {
  zh: string;
  en: string;
  category: string;
  updatedAt: number;
  reverted?: boolean;
}

export interface VocabOverrides {
  added: PhraseItem[];
  deletedIds: number[];
  edited?: Record<number, PhraseEditOverride>;
}

export interface SyncSnapshotV2 {
  version: 2;
  updatedAt: number;
  progress: ProgressMap;
  vocabOverrides: VocabOverrides;
}

export interface SyncConfig {
  accountId: string;
  passphrase: string;
  endpoint: string;
}

export type SyncStatus = 'local' | 'idle' | 'syncing' | 'synced' | 'error';
