import type { PhraseEditOverride, PhraseItem, VocabOverrides } from '../types';
import { normalizeForComparison } from './matching';

export const VOCAB_STORAGE_KEY = 'cet6_vocab_overrides_v1';

export function createEmptyVocabOverrides(): VocabOverrides {
  return { added: [], deletedIds: [] };
}

function isValidPhraseEditOverride(value: unknown): value is PhraseEditOverride {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.zh === 'string' &&
    v.zh.trim().length > 0 &&
    typeof v.en === 'string' &&
    v.en.trim().length > 0 &&
    typeof v.category === 'string' &&
    v.category.trim().length > 0 &&
    typeof v.updatedAt === 'number' &&
    Number.isFinite(v.updatedAt) &&
    v.updatedAt >= 0 &&
    (v.reverted === undefined || typeof v.reverted === 'boolean')
  );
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

  let edited: Record<number, PhraseEditOverride> | undefined;
  if (obj.edited && typeof obj.edited === 'object' && !Array.isArray(obj.edited)) {
    const parsedEdited: Record<number, PhraseEditOverride> = {};
    for (const [rawKey, rawVal] of Object.entries(obj.edited as Record<string, unknown>)) {
      const id = Number(rawKey);
      if (!Number.isInteger(id) || id <= 0) continue;
      if (!isValidPhraseEditOverride(rawVal)) continue;
      const entry: PhraseEditOverride = {
        zh: rawVal.zh.trim(),
        en: rawVal.en.trim(),
        category: rawVal.category.trim(),
        updatedAt: rawVal.updatedAt,
      };
      if (rawVal.reverted === true) {
        entry.reverted = true;
      }
      parsedEdited[id] = entry;
    }
    if (Object.keys(parsedEdited).length > 0) {
      edited = parsedEdited;
    }
  }

  return edited ? { added, deletedIds, edited } : { added, deletedIds };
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

function applyPhraseEdit(phrase: PhraseItem, overrides: VocabOverrides): PhraseItem {
  const edit = overrides.edited?.[phrase.id];
  if (!edit || edit.reverted) {
    return phrase;
  }
  return {
    ...phrase,
    zh: edit.zh,
    en: edit.en,
    category: edit.category,
  };
}

export function getActivePhrases(basePhrases: PhraseItem[], overrides: VocabOverrides): PhraseItem[] {
  const deletedSet = new Set(overrides.deletedIds);
  const activeBase = basePhrases
    .filter((p) => !deletedSet.has(p.id))
    .map((p) => applyPhraseEdit(p, overrides));
  const activeAdded = overrides.added
    .filter((p) => !deletedSet.has(p.id))
    .map((p) => applyPhraseEdit(p, overrides));
  return [...activeBase, ...activeAdded];
}

export function getOriginalPhraseMap(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
): Map<number, PhraseItem> {
  const map = new Map<number, PhraseItem>();
  for (const p of basePhrases) {
    map.set(p.id, p);
  }
  for (const p of overrides.added) {
    map.set(p.id, p);
  }
  return map;
}

export function isPhraseActivelyEdited(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
  id: number,
): boolean {
  const edit = overrides.edited?.[id];
  if (!edit || edit.reverted) return false;
  const original = getOriginalPhraseMap(basePhrases, overrides).get(id);
  if (!original) return false;
  return (
    edit.zh !== original.zh ||
    edit.en !== original.en ||
    edit.category !== original.category
  );
}

export function getEditedPhraseIds(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
): Set<number> {
  const result = new Set<number>();
  if (!overrides.edited) return result;
  const originalMap = getOriginalPhraseMap(basePhrases, overrides);
  for (const [rawId, edit] of Object.entries(overrides.edited)) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0 || edit.reverted) continue;
    const original = originalMap.get(id);
    if (!original) continue;
    if (
      edit.zh !== original.zh ||
      edit.en !== original.en ||
      edit.category !== original.category
    ) {
      result.add(id);
    }
  }
  return result;
}

export function hasActiveVocabChanges(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
): boolean {
  return (
    overrides.added.length > 0 ||
    overrides.deletedIds.length > 0 ||
    getEditedPhraseIds(basePhrases, overrides).size > 0
  );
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

  const nextOverrides: VocabOverrides = {
    added: [...overrides.added, ...newItems],
    deletedIds: overrides.deletedIds,
  };
  if (overrides.edited && Object.keys(overrides.edited).length > 0) {
    nextOverrides.edited = overrides.edited;
  }

  return {
    nextOverrides,
    addedCount: newItems.length,
    skippedCount,
    addedItems: newItems,
  };
}

export type EditPhraseResult =
  | {
      ok: true;
      nextOverrides: VocabOverrides;
      changed: boolean;
      englishChanged: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export function editPhraseInOverrides(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
  id: number,
  patch: { zh: string; en: string; category?: string },
  now = Date.now(),
): EditPhraseResult {
  const original = getOriginalPhraseMap(basePhrases, overrides).get(id);
  const active = getActivePhrases(basePhrases, overrides);
  const current = active.find((p) => p.id === id);
  if (!original || !current) {
    return { ok: false, error: '未找到该词条' };
  }

  const zh = patch.zh.trim();
  const en = patch.en.trim();
  const category = patch.category?.trim() || current.category;
  if (!zh || !en) {
    return { ok: false, error: '中文和英文搭配不能为空' };
  }

  const nextKey = makeDedupeKey(zh, en);
  const duplicate = active.some((p) => p.id !== id && makeDedupeKey(p.zh, p.en) === nextKey);
  if (duplicate) {
    return { ok: false, error: '词表中已存在完全相同的中英文搭配' };
  }

  const changed = zh !== current.zh || en !== current.en || category !== current.category;
  const englishChanged = normalizeForComparison(en) !== normalizeForComparison(current.en);
  const matchesOriginal =
    zh === original.zh && en === original.en && category === original.category;

  const existingEdit = overrides.edited?.[id];
  let nextEdited = overrides.edited ? { ...overrides.edited } : undefined;

  if (matchesOriginal) {
    if (existingEdit && !existingEdit.reverted) {
      nextEdited = nextEdited ?? {};
      nextEdited[id] = {
        zh: original.zh,
        en: original.en,
        category: original.category,
        updatedAt: now,
        reverted: true,
      };
    } else {
      return {
        ok: true,
        nextOverrides: overrides,
        changed: false,
        englishChanged: false,
      };
    }
  } else {
    nextEdited = nextEdited ?? {};
    nextEdited[id] = {
      zh,
      en,
      category,
      updatedAt: now,
    };
  }

  const nextOverrides: VocabOverrides = {
    added: overrides.added,
    deletedIds: overrides.deletedIds,
  };
  if (nextEdited && Object.keys(nextEdited).length > 0) {
    nextOverrides.edited = nextEdited;
  }

  return {
    ok: true,
    nextOverrides,
    changed,
    englishChanged,
  };
}

export function revertPhraseEditInOverrides(
  basePhrases: PhraseItem[],
  overrides: VocabOverrides,
  id: number,
  now = Date.now(),
): VocabOverrides {
  const original = getOriginalPhraseMap(basePhrases, overrides).get(id);
  const existingEdit = overrides.edited?.[id];
  if (!original || !existingEdit || existingEdit.reverted) {
    return overrides;
  }

  const nextEdited: Record<number, PhraseEditOverride> = {
    ...overrides.edited,
    [id]: {
      zh: original.zh,
      en: original.en,
      category: original.category,
      updatedAt: now,
      reverted: true,
    },
  };

  return {
    added: overrides.added,
    deletedIds: overrides.deletedIds,
    edited: nextEdited,
  };
}

export function deletePhraseFromOverrides(overrides: VocabOverrides, id: number): VocabOverrides {
  const isCustom = overrides.added.some((p) => p.id === id);
  if (isCustom) {
    let nextEdited: Record<number, PhraseEditOverride> | undefined;
    if (overrides.edited && id in overrides.edited) {
      const copy = { ...overrides.edited };
      delete copy[id];
      if (Object.keys(copy).length > 0) {
        nextEdited = copy;
      }
    } else if (overrides.edited && Object.keys(overrides.edited).length > 0) {
      nextEdited = overrides.edited;
    }

    const next: VocabOverrides = {
      added: overrides.added.filter((p) => p.id !== id),
      deletedIds: overrides.deletedIds,
    };
    if (nextEdited) {
      next.edited = nextEdited;
    }
    return next;
  }
  if (overrides.deletedIds.includes(id)) {
    return overrides;
  }
  const next: VocabOverrides = {
    added: overrides.added,
    deletedIds: [...overrides.deletedIds, id],
  };
  if (overrides.edited && Object.keys(overrides.edited).length > 0) {
    next.edited = overrides.edited;
  }
  return next;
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
