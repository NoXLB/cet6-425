import { describe, expect, it } from 'vitest';
import { PHRASES } from '../data/phrases';
import {
  addPhrasesToOverrides,
  createEmptyVocabOverrides,
  deletePhraseFromOverrides,
  exportPhrasesJson,
  getActivePhrases,
  parseImportedPhrases,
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
