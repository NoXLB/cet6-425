import type { PhraseItem, VocabOverrides } from '../types';
import { normalizeForComparison } from './matching';

export const VOCAB_STORAGE_KEY = 'cet6_vocab_overrides_v1';

export function createEmptyVocabOverrides(): VocabOverrides {
  return { added: [], deletedIds: [] };
}

export function sanitizeVocabOverrides(raw: unknown): VocabOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyVocabOverrides();
  }
  const obj = raw as Record<string, unknown>;
  const added: PhraseItem[] = Array.isArray(obj.added)
    ? obj.added.filter(isValidPhraseItem)
    : [];
  const deletedIds: number[] = Array.isArray(obj.deletedIds)
    ? Array.from(
        new Set(
          obj.deletedIds.filter(
            (id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0,
          ),
        ),
      )
    : [];
  return { added, deletedIds };
}

export function loadVocabOverrides(): VocabOverrides {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyVocabOverrides();
  }
  try {
    const raw = window.localStorage.getItem(VOCAB_STORAGE_KEY);
    if (!raw) return createEmptyVocabOverrides();
    const parsed: unknown = JSON.parse(raw);
    return sanitizeVocabOverrides(parsed);
  } catch {
    return createEmptyVocabOverrides();
  }
}

export function saveVocabOverrides(overrides: VocabOverrides): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(VOCAB_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage errors silently
  }
}

function isValidPhraseItem(value: unknown): value is PhraseItem {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'number' &&
    Number.isInteger(v.id) &&
    v.id > 0 &&
    typeof v.zh === 'string' &&
    v.zh.trim().length > 0 &&
    typeof v.en === 'string' &&
    v.en.trim().length > 0 &&
    typeof v.category === 'string' &&
    v.category.trim().length > 0
  );
}

export function getActivePhrases(basePhrases: PhraseItem[], overrides: VocabOverrides): PhraseItem[] {
  const deletedSet = new Set(overrides.deletedIds);
  const activeBase = basePhrases.filter((p) => !deletedSet.has(p.id));
  const activeAdded = overrides.added.filter((p) => !deletedSet.has(p.id));
  return [...activeBase, ...activeAdded];
}

export function getNextPhraseId(basePhrases: PhraseItem[], overrides: VocabOverrides): number {
  let maxId = 0;
  for (const p of basePhrases) {
    if (p.id > maxId) maxId = p.id;
  }
  for (const p of overrides.added) {
    if (p.id > maxId) maxId = p.id;
  }
  for (const id of overrides.deletedIds) {
    if (id > maxId) maxId = id;
  }
  return maxId + 1;
}

export function makeDedupeKey(zh: string, en: string): string {
  return `${zh.trim().toLowerCase()}|||${normalizeForComparison(en)}`;
}

export interface AddPhrasesResult {
  nextOverrides: VocabOverrides;
  addedCount: number;
  skippedCount: number;
  addedItems: PhraseItem[];
}

export function addPhrasesToOverrides(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
  items: Array<{ zh: string; en: string; category?: string }>,
): AddPhrasesResult {
  const active = getActivePhrases(basePhrases, overrides);
  const existingKeys = new Set(active.map((p) => makeDedupeKey(p.zh, p.en)));

  let nextId = getNextPhraseId(basePhrases, overrides);
  const newItems: PhraseItem[] = [];
  let skippedCount = 0;

  for (const rawItem of items) {
    const zh = rawItem.zh.trim();
    const en = rawItem.en.trim();
    const category = rawItem.category?.trim() || '自定义词库';

    if (!zh || !en) {
      skippedCount++;
      continue;
    }

    const key = makeDedupeKey(zh, en);
    if (existingKeys.has(key)) {
      skippedCount++;
      continue;
    }

    existingKeys.add(key);
    newItems.push({ id: nextId++, zh, en, category });
  }

  return {
    nextOverrides: {
      added: [...overrides.added, ...newItems],
      deletedIds: overrides.deletedIds,
    },
    addedCount: newItems.length,
    skippedCount,
    addedItems: newItems,
  };
}

export function deletePhraseFromOverrides(overrides: VocabOverrides, id: number): VocabOverrides {
  const isCustom = overrides.added.some((p) => p.id === id);
  if (isCustom) {
    return {
      added: overrides.added.filter((p) => p.id !== id),
      deletedIds: overrides.deletedIds,
    };
  }
  if (overrides.deletedIds.includes(id)) {
    return overrides;
  }
  return {
    added: overrides.added,
    deletedIds: [...overrides.deletedIds, id],
  };
}

export interface ParsedPhraseInput {
  zh: string;
  en: string;
  category?: string;
}

/**
 * Parse imported phrases from either JSON array / `{ phrases: [...] }`
 * or line-based text (`中文 | 英文 | 分类`, tab-separated, or comma-separated).
 */
export function parseImportedPhrases(raw: string): ParsedPhraseInput[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed: unknown = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).phrases)
        ? ((parsed as Record<string, unknown>).phrases as unknown[])
        : null;

    if (!list) {
      throw new Error('JSON 格式需为词条数组或包含 phrases 数组');
    }

    const result: ParsedPhraseInput[] = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const zh = typeof obj.zh === 'string' ? obj.zh.trim() : '';
      const en = typeof obj.en === 'string' ? obj.en.trim() : '';
      const category = typeof obj.category === 'string' ? obj.category.trim() : undefined;
      if (zh && en) {
        result.push({ zh, en, category });
      }
    }
    return result;
  }

  const lines = trimmed.split(/\r?\n/);
  const result: ParsedPhraseInput[] = [];

  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#') || clean.startsWith('//')) continue;

    let parts: string[] = [];
    if (clean.includes('|')) {
      parts = clean.split('|');
    } else if (clean.includes('\t')) {
      parts = clean.split('\t');
    } else if (clean.includes(',')) {
      parts = clean.split(',');
    } else if (clean.includes('，')) {
      parts = clean.split('，');
    } else {
      continue;
    }

    const zh = (parts[0] ?? '').trim();
    const en = (parts[1] ?? '').trim();
    const category = (parts[2] ?? '').trim() || undefined;

    // Skip obvious CSV/table header rows
    if (
      (zh.toLowerCase() === 'zh' || zh === '中文') &&
      (en.toLowerCase() === 'en' || en === '英文')
    ) {
      continue;
    }

    if (zh && en) {
      result.push({ zh, en, category });
    }
  }

  return result;
}

export function exportPhrasesJson(phrases: PhraseItem[]): string {
  return JSON.stringify(phrases, null, 2) + '\n';
}
