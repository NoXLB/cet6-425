import type { OutcomeType, PhraseItem, ProgressMap, VocabOverrides, WordProgress, WordStatus } from '../types';
import { sanitizeVocabOverrides } from './vocab';

export const STORAGE_KEY = 'cet6_300_progress_v1';

const VALID_STATUSES = new Set<WordStatus>(['unseen', 'passed', 'failed']);

export function createEmptyProgress(): WordProgress {
  return {
    status: 'unseen',
    attempts: 0,
    passCount: 0,
    failCount: 0,
    hintCount: 0,
  };
}

export function getWordProgress(map: ProgressMap, id: number): WordProgress {
  return map[id] ?? createEmptyProgress();
}

export function loadProgress(): ProgressMap {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return parseBackupJson(raw);
  } catch {
    return {};
  }
}

export function saveProgress(map: ProgressMap): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota or storage restriction errors silently
  }
}

/**
 * Record a practice attempt for a phrase:
 * - 'pass': spelled correctly WITHOUT hint -> status becomes 'passed'
 * - 'pass_with_hint': strict mode -> status becomes 'failed' so user practices again without hint
 * - 'fail': spelled wrong -> status becomes 'failed'
 * - 'skip': user clicked "不会 / 跳过" -> status becomes 'failed'
 */
export function recordOutcome(
  map: ProgressMap,
  id: number,
  outcome: OutcomeType,
  usedHint = false,
  now = Date.now(),
): ProgressMap {
  const prev = getWordProgress(map, id);
  const next: WordProgress = {
    ...prev,
    attempts: prev.attempts + 1,
    lastPracticedAt: now,
  };

  if (outcome === 'pass') {
    next.status = 'passed';
    next.passCount += 1;
  } else if (outcome === 'pass_with_hint') {
    next.status = 'failed';
    next.failCount += 1;
    next.hintCount += 1;
  } else {
    next.status = 'failed';
    next.failCount += 1;
    if (usedHint) {
      next.hintCount += 1;
    }
  }

  return {
    ...map,
    [id]: next,
  };
}

export function setWordStatus(
  map: ProgressMap,
  id: number,
  status: WordStatus,
  now = Date.now(),
): ProgressMap {
  if (status === 'unseen' && !map[id]) {
    return map;
  }
  const prev = getWordProgress(map, id);
  return {
    ...map,
    [id]: {
      ...prev,
      status,
      lastPracticedAt: now,
    },
  };
}

export interface ProgressStats {
  total: number;
  unseen: number;
  passed: number;
  failed: number;
  masteredPercent: number;
}

export function getStats(phrases: PhraseItem[], map: ProgressMap): ProgressStats {
  let unseen = 0;
  let passed = 0;
  let failed = 0;

  for (const phrase of phrases) {
    const status = getWordProgress(map, phrase.id).status;
    if (status === 'passed') passed++;
    else if (status === 'failed') failed++;
    else unseen++;
  }

  const total = phrases.length;
  const masteredPercent = total === 0 ? 0 : Math.round((passed / total) * 100);

  return { total, unseen, passed, failed, masteredPercent };
}

interface BackupPayload {
  version: 1;
  exportedAt: string;
  progress: ProgressMap;
}

interface FullBackupPayload {
  version: 2;
  updatedAt: number;
  exportedAt: string;
  progress: ProgressMap;
  vocabOverrides: VocabOverrides;
}

export function exportBackupJson(map: ProgressMap): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    progress: map,
  };
  return JSON.stringify(payload, null, 2);
}

export function exportFullBackupJson(
  progress: ProgressMap,
  vocabOverrides: VocabOverrides,
  updatedAt = Date.now(),
): string {
  const payload: FullBackupPayload = {
    version: 2,
    updatedAt,
    exportedAt: new Date(updatedAt).toISOString(),
    progress,
    vocabOverrides,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseFullBackupJson(raw: string): {
  progress: ProgressMap;
  vocabOverrides?: VocabOverrides;
  updatedAt?: number;
} {
  const progress = parseBackupJson(raw);
  const parsedObj = JSON.parse(raw) as Record<string, unknown>;

  let vocabOverrides: VocabOverrides | undefined;
  if (
    'vocabOverrides' in parsedObj &&
    parsedObj.vocabOverrides &&
    typeof parsedObj.vocabOverrides === 'object' &&
    !Array.isArray(parsedObj.vocabOverrides)
  ) {
    vocabOverrides = sanitizeVocabOverrides(parsedObj.vocabOverrides);
  }

  const updatedAt =
    typeof parsedObj.updatedAt === 'number' && Number.isFinite(parsedObj.updatedAt) && parsedObj.updatedAt >= 0
      ? parsedObj.updatedAt
      : undefined;

  return { progress, vocabOverrides, updatedAt };
}

function isValidWordProgress(value: unknown): value is WordProgress {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (!VALID_STATUSES.has(v.status as WordStatus)) return false;
  if (typeof v.attempts !== 'number' || v.attempts < 0) return false;
  if (typeof v.passCount !== 'number' || v.passCount < 0) return false;
  if (typeof v.failCount !== 'number' || v.failCount < 0) return false;
  if (typeof v.hintCount !== 'number' || v.hintCount < 0) return false;
  if (v.lastPracticedAt !== undefined && typeof v.lastPracticedAt !== 'number') return false;
  return true;
}

/**
 * Parse either a wrapped BackupPayload ({ version: 1, progress: ... })
 * or a raw ProgressMap object stored in localStorage.
 */
export function parseBackupJson(raw: string): ProgressMap {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('无效的备份文件格式');
  }

  const obj = parsed as Record<string, unknown>;
  const source =
    'progress' in obj && obj.progress && typeof obj.progress === 'object' && !Array.isArray(obj.progress)
      ? (obj.progress as Record<string, unknown>)
      : obj;

  const result: ProgressMap = {};
  for (const [key, val] of Object.entries(source)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1) continue;
    if (isValidWordProgress(val)) {
      result[id] = val;
    }
  }

  return result;
}
