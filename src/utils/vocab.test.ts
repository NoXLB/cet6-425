import { describe, expect, it } from 'vitest';
import { PHRASES } from '../data/phrases';
import {
  addPhrasesToOverrides,
  createEmptyVocabOverrides,
  deletePhraseFromOverrides,
  editPhraseInOverrides,
  exportPhrasesJson,
  getActivePhrases,
  getEditedPhraseIds,
  hasActiveVocabChanges,
  parseImportedPhrases,
  revertPhraseEditInOverrides,
  sanitizeVocabOverrides,
} from './vocab';

describe('vocab overrides management', () => {
  it('adds custom phrases with sequential IDs > 300 and deduplicates', () => {
    const base = PHRASES.slice(0, 3);
    const initial = createEmptyVocabOverrides();

    const res = addPhrasesToOverrides(base, initial, [
      { zh: '新质生产力', en: 'new quality productive forces', category: '经济改革' },
      { zh: '改革开放', en: 'reform and opening-up' }, // duplicate of id 1
      { zh: '  ', en: 'empty' }, // invalid empty zh
    ]);

    expect(res.addedCount).toBe(1);
    expect(res.skippedCount).toBe(2);
    expect(res.addedItems[0]).toEqual({
      id: 4,
      zh: '新质生产力',
      en: 'new quality productive forces',
      category: '经济改革',
    });

    const active = getActivePhrases(base, res.nextOverrides);
    expect(active).toHaveLength(4);
    expect(active[3].id).toBe(4);
  });

  it('deletes built-in and custom phrases cleanly', () => {
    const base = PHRASES.slice(0, 3);
    let overrides = createEmptyVocabOverrides();
    overrides = addPhrasesToOverrides(base, overrides, [
      { zh: '碳中和', en: 'carbon neutrality' },
    ]).nextOverrides;

    // Delete built-in phrase #2
    overrides = deletePhraseFromOverrides(overrides, 2);
    expect(overrides.deletedIds).toEqual([2]);
    expect(getActivePhrases(base, overrides).map((p) => p.id)).toEqual([1, 3, 4]);

    // Delete custom phrase #4
    overrides = deletePhraseFromOverrides(overrides, 4);
    expect(overrides.added).toHaveLength(0);
    expect(getActivePhrases(base, overrides).map((p) => p.id)).toEqual([1, 3]);
  });

  it('edits built-in phrases in place preserving ID, exports updated text, and supports revert', () => {
    const base = PHRASES.slice(0, 3);
    let overrides = createEmptyVocabOverrides();

    const editRes = editPhraseInOverrides(
      base,
      overrides,
      2,
      { zh: '经济持续增长', en: 'sustained economic growth', category: '经济改革' },
      1000,
    );
    expect(editRes.ok).toBe(true);
    if (!editRes.ok) return;
    expect(editRes.changed).toBe(true);
    expect(editRes.englishChanged).toBe(true);
    overrides = editRes.nextOverrides;

    const active = getActivePhrases(base, overrides);
    expect(active.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(active[1]).toEqual({
      id: 2,
      zh: '经济持续增长',
      en: 'sustained economic growth',
      category: '经济改革',
    });
    expect(Array.from(getEditedPhraseIds(base, overrides))).toEqual([2]);
    expect(hasActiveVocabChanges(base, overrides)).toBe(true);

    const exported = JSON.parse(exportPhrasesJson(active)) as Array<{ id: number; en: string }>;
    expect(exported.find((p) => p.id === 2)?.en).toBe('sustained economic growth');

    overrides = revertPhraseEditInOverrides(base, overrides, 2, 2000);
    expect(overrides.edited?.[2]?.reverted).toBe(true);
    expect(overrides.edited?.[2]?.updatedAt).toBe(2000);
    expect(getActivePhrases(base, overrides)[1]).toEqual(base[1]);
    expect(getEditedPhraseIds(base, overrides).size).toBe(0);
    expect(hasActiveVocabChanges(base, overrides)).toBe(false);
  });

  it('edits custom phrases via edited overlay, rejects duplicates, and cleans up on delete', () => {
    const base = PHRASES.slice(0, 2);
    let overrides = addPhrasesToOverrides(base, createEmptyVocabOverrides(), [
      { zh: '碳中和', en: 'carbon neutrality', category: '生态环保' },
    ]).nextOverrides;

    // Duplicate against built-in #1 should fail
    const dupRes = editPhraseInOverrides(base, overrides, 3, {
      zh: '改革开放',
      en: 'reform and opening-up',
    });
    expect(dupRes).toEqual({ ok: false, error: '词表中已存在完全相同的中英文搭配' });

    // Valid edit keeps original item in added and overlays edited[3]
    const editRes = editPhraseInOverrides(
      base,
      overrides,
      3,
      { zh: '实现碳中和', en: 'achieve carbon neutrality', category: '生态环保' },
      5000,
    );
    expect(editRes.ok).toBe(true);
    if (!editRes.ok) return;
    overrides = editRes.nextOverrides;
    expect(overrides.added[0].en).toBe('carbon neutrality');
    expect(getActivePhrases(base, overrides).find((p) => p.id === 3)?.en).toBe(
      'achieve carbon neutrality',
    );
    expect(Array.from(getEditedPhraseIds(base, overrides))).toEqual([3]);

    // Deleting custom phrase removes its edited entry too
    overrides = deletePhraseFromOverrides(overrides, 3);
    expect(overrides.added).toHaveLength(0);
    expect(overrides.edited).toBeUndefined();
  });

  it('sanitizes edited entries and omits edited when empty', () => {
    expect(
      sanitizeVocabOverrides({
        added: [],
        deletedIds: [],
        edited: {
          0: { zh: 'bad', en: 'bad', category: 'c', updatedAt: 1 },
          2: { zh: '  ', en: 'ok', category: 'c', updatedAt: 1 },
          3: { zh: ' 中文 ', en: ' english ', category: ' 主题 ', updatedAt: 123, reverted: true },
        },
      }),
    ).toEqual({
      added: [],
      deletedIds: [],
      edited: {
        3: { zh: '中文', en: 'english', category: '主题', updatedAt: 123, reverted: true },
      },
    });

    expect(
      sanitizeVocabOverrides({
        added: [],
        deletedIds: [],
        edited: { bad: { zh: 'a', en: 'b', category: 'c', updatedAt: 1 } },
      }),
    ).toEqual({ added: [], deletedIds: [] });
  });
});

describe('parseImportedPhrases & exportPhrasesJson', () => {
  it('parses pipe, tab, and comma delimited text and skips headers', () => {
    const raw = [
      '# comment line',
      '中文 | 英文 | 主题',
      '碳中和 | carbon neutrality | 生态环保',
      '数字丝绸之路\tDigital Silk Road',
      '高质量发展, high-quality development, 经济改革',
    ].join('\n');

    expect(parseImportedPhrases(raw)).toEqual([
      { zh: '碳中和', en: 'carbon neutrality', category: '生态环保' },
      { zh: '数字丝绸之路', en: 'Digital Silk Road', category: undefined },
      { zh: '高质量发展', en: 'high-quality development', category: '经济改革' },
    ]);
  });

  it('parses JSON array and round-trips exportPhrasesJson', () => {
    const sample = PHRASES.slice(0, 2);
    const exported = exportPhrasesJson(sample);
    const parsed = parseImportedPhrases(exported);
    expect(parsed).toEqual([
      { zh: '改革开放', en: 'reform and opening-up', category: '经济改革' },
      { zh: '经济增长', en: 'economic growth', category: '经济改革' },
    ]);
  });
});
