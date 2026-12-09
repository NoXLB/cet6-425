import { describe, expect, it } from 'vitest';
import { PHRASES } from '../data/phrases';
import type { ProgressMap } from '../types';
import {
  exportBackupJson,
  exportFullBackupJson,
  getStats,
  parseBackupJson,
  parseFullBackupJson,
  recordOutcome,
  setWordStatus,
} from './storage';

describe('recordOutcome strict hint & skip rules', () => {
  it('marks pass without hint as passed', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 1, 'pass', false, 1000);
    expect(map[1]).toEqual({
      status: 'passed',
      attempts: 1,
      passCount: 1,
      failCount: 0,
      hintCount: 0,
      lastPracticedAt: 1000,
    });
  });

  it('marks pass_with_hint as failed (strict mode)', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 2, 'pass_with_hint', true, 2000);
    expect(map[2]).toEqual({
      status: 'failed',
      attempts: 1,
      passCount: 0,
      failCount: 1,
      hintCount: 1,
      lastPracticedAt: 2000,
    });

    // Subsequent independent pass upgrades status to passed
    map = recordOutcome(map, 2, 'pass', false, 3000);
    expect(map[2].status).toBe('passed');
    expect(map[2].attempts).toBe(2);
    expect(map[2].passCount).toBe(1);
    expect(map[2].failCount).toBe(1);
  });

  it('marks skip as failed', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 10, 'skip', false, 4000);
    expect(map[10].status).toBe('failed');
    expect(map[10].failCount).toBe(1);
  });
});

describe('getStats & setWordStatus', () => {
  it('computes accurate unseen/passed/failed counts', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 1, 'pass');
    map = recordOutcome(map, 2, 'skip');
    map = setWordStatus(map, 3, 'passed');

    const stats = getStats(PHRASES, map);
    expect(stats.total).toBe(300);
    expect(stats.passed).toBe(2);
    expect(stats.failed).toBe(1);
    expect(stats.unseen).toBe(297);
  });
});

describe('backup export & import', () => {
  it('round-trips valid backup JSON and rejects invalid JSON', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 5, 'pass', false, 5000);
    map = recordOutcome(map, 6, 'fail', true, 6000);
    map = recordOutcome(map, 305, 'pass', false, 7000);

    const json = exportBackupJson(map);
    const restored = parseBackupJson(json);
    expect(restored).toEqual(map);

    expect(() => parseBackupJson('not json')).toThrow();
    expect(() => parseBackupJson('[1, 2, 3]')).toThrow();
  });

  it('sets lastPracticedAt when calling setWordStatus', () => {
    let map: ProgressMap = {};
    map = setWordStatus(map, 4, 'passed', 987654);
    expect(map[4].status).toBe('passed');
    expect(map[4].lastPracticedAt).toBe(987654);
  });

  it('round-trips v2 full backup including vocabOverrides and preserves undefined on v1 backup', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 1, 'pass', false, 1111);
    const vocab = {
      added: [{ id: 301, zh: '新词', en: 'new phrase', category: '自定义' }],
      deletedIds: [2, 5],
    };

    const v2Json = exportFullBackupJson(map, vocab, 2222);
    const restoredV2 = parseFullBackupJson(v2Json);
    expect(restoredV2.progress).toEqual(map);
    expect(restoredV2.vocabOverrides).toEqual(vocab);
    expect(restoredV2.updatedAt).toBe(2222);

    const v1Json = exportBackupJson(map);
    const restoredV1 = parseFullBackupJson(v1Json);
    expect(restoredV1.progress).toEqual(map);
    expect(restoredV1.vocabOverrides).toBeUndefined();
  });

  it('round-trips v2 full backup including vocabOverrides.edited and reverted tombstones', () => {
    let map: ProgressMap = {};
    map = recordOutcome(map, 2, 'pass', false, 3333);
    const vocab = {
      added: [{ id: 301, zh: '新词', en: 'new phrase', category: '自定义' }],
      deletedIds: [],
      edited: {
        2: { zh: '经济稳健增长', en: 'steady economic growth', category: '经济改革', updatedAt: 4000 },
        3: { zh: '社会主义市场经济', en: 'socialist market economy', category: '经济改革', updatedAt: 4500, reverted: true },
      },
    };

    const v2Json = exportFullBackupJson(map, vocab, 5000);
    const restored = parseFullBackupJson(v2Json);
    expect(restored.progress).toEqual(map);
    expect(restored.vocabOverrides).toEqual(vocab);
    expect(restored.updatedAt).toBe(5000);
  });
});
