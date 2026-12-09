import { describe, expect, it } from 'vitest';
import { PHRASES } from '../data/phrases';
import type { SyncSnapshotV2 } from '../types';
import { areSnapshotsContentEqual, mergeSnapshots } from './syncMerge';

const BASE = PHRASES.slice(0, 5);

describe('mergeSnapshots', () => {
  it('merges disjoint progress between PC and phone without losing either side', () => {
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {
        1: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0, lastPracticedAt: 1500 },
      },
      vocabOverrides: { added: [], deletedIds: [] },
    };
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 3000,
      progress: {
        2: { status: 'failed', attempts: 2, passCount: 0, failCount: 2, hintCount: 1, lastPracticedAt: 2500 },
      },
      vocabOverrides: { added: [], deletedIds: [] },
    };

    const merged = mergeSnapshots(BASE, local, remote, 5000);
    expect(merged.progress[1]?.status).toBe('passed');
    expect(merged.progress[2]?.status).toBe('failed');
    expect(Object.keys(merged.progress)).toHaveLength(2);
  });

  it('prefers newer lastPracticedAt for conflicting phrase status and avoids double-counting', () => {
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {
        1: { status: 'failed', attempts: 2, passCount: 1, failCount: 1, hintCount: 0, lastPracticedAt: 1000 },
      },
      vocabOverrides: { added: [], deletedIds: [] },
    };
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 3000,
      progress: {
        1: { status: 'passed', attempts: 3, passCount: 2, failCount: 1, hintCount: 1, lastPracticedAt: 3000 },
      },
      vocabOverrides: { added: [], deletedIds: [] },
    };

    const merged = mergeSnapshots(BASE, local, remote, 4000);
    expect(merged.progress[1]).toEqual({
      status: 'passed',
      attempts: 3,
      passCount: 2,
      failCount: 1,
      hintCount: 1,
      lastPracticedAt: 3000,
    });
  });

  it('remaps colliding offline custom phrase IDs cleanly and preserves progress for both', () => {
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 1000,
      progress: {
        301: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0, lastPracticedAt: 1000 },
      },
      vocabOverrides: {
        added: [{ id: 301, zh: '碳中和', en: 'carbon neutrality', category: '生态环保' }],
        deletedIds: [],
      },
    };
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {
        301: { status: 'failed', attempts: 1, passCount: 0, failCount: 1, hintCount: 0, lastPracticedAt: 2000 },
      },
      vocabOverrides: {
        added: [{ id: 301, zh: '人工智能', en: 'artificial intelligence', category: '科技创新' }],
        deletedIds: [],
      },
    };

    const merged = mergeSnapshots(BASE, local, remote, 3000);
    expect(merged.vocabOverrides.added).toHaveLength(2);
    const carbon = merged.vocabOverrides.added.find((p) => p.en === 'carbon neutrality');
    const ai = merged.vocabOverrides.added.find((p) => p.en === 'artificial intelligence');
    expect(carbon).toBeDefined();
    expect(ai).toBeDefined();
    expect(carbon!.id).not.toBe(ai!.id);
    expect(merged.progress[carbon!.id]?.status).toBe('passed');
    expect(merged.progress[ai!.id]?.status).toBe('failed');
  });

  it('deduplicates identical custom phrases added offline on both devices and merges their progress', () => {
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 1000,
      progress: {
        301: { status: 'failed', attempts: 1, passCount: 0, failCount: 1, hintCount: 0, lastPracticedAt: 1000 },
      },
      vocabOverrides: {
        added: [{ id: 301, zh: '新质生产力', en: 'New quality productive forces', category: '经济' }],
        deletedIds: [],
      },
    };
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {
        305: { status: 'passed', attempts: 2, passCount: 1, failCount: 1, hintCount: 0, lastPracticedAt: 2000 },
      },
      vocabOverrides: {
        added: [{ id: 305, zh: '新质生产力', en: 'new quality productive forces', category: '经济' }],
        deletedIds: [3],
      },
    };

    const merged = mergeSnapshots(BASE, local, remote, 3000);
    expect(merged.vocabOverrides.added).toHaveLength(1);
    expect(merged.vocabOverrides.added[0].id).toBe(301);
    expect(merged.vocabOverrides.deletedIds).toEqual([3]);
    expect(merged.progress[301]?.status).toBe('passed');
    expect(merged.progress[305]).toBeUndefined();
  });

  it('detects content equality ignoring updatedAt', () => {
    const a: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 100,
      progress: {
        1: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0, lastPracticedAt: 50 },
      },
      vocabOverrides: { added: [], deletedIds: [2, 4] },
    };
    const b: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 9999,
      progress: {
        1: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0, lastPracticedAt: 50 },
      },
      vocabOverrides: { added: [], deletedIds: [4, 2] },
    };

    expect(areSnapshotsContentEqual(a, b)).toBe(true);
  });

  it('merges edited built-in phrase on one device with practice progress on another device', () => {
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {
        2: { status: 'failed', attempts: 1, passCount: 0, failCount: 1, hintCount: 0, lastPracticedAt: 1500 },
      },
      vocabOverrides: {
        added: [],
        deletedIds: [],
        edited: {
          2: { zh: '经济稳步增长', en: 'steady economic growth', category: '经济改革', updatedAt: 2000 },
        },
      },
    };
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 3000,
      progress: {
        2: { status: 'passed', attempts: 2, passCount: 1, failCount: 1, hintCount: 0, lastPracticedAt: 3000 },
      },
      vocabOverrides: { added: [], deletedIds: [] },
    };

    const merged = mergeSnapshots(BASE, local, remote, 4000);
    expect(merged.vocabOverrides.edited?.[2]).toEqual({
      zh: '经济稳步增长',
      en: 'steady economic growth',
      category: '经济改革',
      updatedAt: 2000,
    });
    expect(merged.progress[2]).toEqual({
      status: 'passed',
      attempts: 2,
      passCount: 1,
      failCount: 1,
      hintCount: 0,
      lastPracticedAt: 3000,
    });
  });

  it('picks newer edited phrase and honors newer reverted tombstone across devices', () => {
    const olderEdit: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {},
      vocabOverrides: {
        added: [],
        deletedIds: [],
        edited: {
          1: { zh: '改革开放A', en: 'reform and opening up', category: '经济改革', updatedAt: 1000 },
          2: { zh: '经济增长A', en: 'economic expansion', category: '经济改革', updatedAt: 1500 },
        },
      },
    };
    const newerEditAndRevert: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 3000,
      progress: {},
      vocabOverrides: {
        added: [],
        deletedIds: [],
        edited: {
          1: { zh: '改革开放B', en: 'China reform and opening-up', category: '经济改革', updatedAt: 2500 },
          2: { zh: '经济增长', en: 'economic growth', category: '经济改革', updatedAt: 3000, reverted: true },
        },
      },
    };

    const merged = mergeSnapshots(BASE, olderEdit, newerEditAndRevert, 4000);
    expect(merged.vocabOverrides.edited?.[1]?.en).toBe('China reform and opening-up');
    expect(merged.vocabOverrides.edited?.[2]?.reverted).toBe(true);
  });

  it('keeps pre-existing custom phrase unified when edited on one device and practiced on another', () => {
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 1500,
      progress: {
        301: { status: 'passed', attempts: 2, passCount: 1, failCount: 1, hintCount: 0, lastPracticedAt: 1500 },
      },
      vocabOverrides: {
        added: [{ id: 301, zh: '碳中和', en: 'carbon neutrality', category: '生态环保' }],
        deletedIds: [],
      },
    };
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2500,
      progress: {
        301: { status: 'failed', attempts: 1, passCount: 0, failCount: 1, hintCount: 0, lastPracticedAt: 1000 },
      },
      vocabOverrides: {
        added: [{ id: 301, zh: '碳中和', en: 'carbon neutrality', category: '生态环保' }],
        deletedIds: [],
        edited: {
          301: { zh: '实现碳中和', en: 'achieve carbon neutrality', category: '生态环保', updatedAt: 2500 },
        },
      },
    };

    const merged = mergeSnapshots(BASE, local, remote, 3000);
    expect(merged.vocabOverrides.added).toHaveLength(1);
    expect(merged.vocabOverrides.edited?.[301]?.en).toBe('achieve carbon neutrality');
    expect(merged.progress[301]?.status).toBe('passed');
    expect(merged.progress[301]?.attempts).toBe(2);
  });

  it('remaps colliding offline custom IDs and duplicate custom phrases along with their edits', () => {
    const remote: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 1000,
      progress: {
        301: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0, lastPracticedAt: 1000 },
      },
      vocabOverrides: {
        added: [{ id: 301, zh: '碳中和', en: 'carbon neutrality', category: '生态环保' }],
        deletedIds: [],
        edited: {
          301: { zh: '达到碳中和', en: 'reach carbon neutrality', category: '生态环保', updatedAt: 1200 },
        },
      },
    };
    const local: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 2000,
      progress: {
        301: { status: 'failed', attempts: 1, passCount: 0, failCount: 1, hintCount: 0, lastPracticedAt: 2000 },
        305: { status: 'passed', attempts: 2, passCount: 1, failCount: 1, hintCount: 0, lastPracticedAt: 2100 },
      },
      vocabOverrides: {
        added: [
          { id: 301, zh: '人工智能', en: 'artificial intelligence', category: '科技创新' },
          { id: 305, zh: '碳中和', en: 'Carbon Neutrality', category: '生态环保' },
        ],
        deletedIds: [],
        edited: {
          301: { zh: '通用人工智能', en: 'general artificial intelligence', category: '科技创新', updatedAt: 2000 },
          305: { zh: '实现碳中和', en: 'achieve carbon neutrality', category: '生态环保', updatedAt: 2200 },
        },
      },
    };

    const merged = mergeSnapshots(BASE, local, remote, 3000);
    expect(merged.vocabOverrides.added).toHaveLength(2);
    const carbon = merged.vocabOverrides.added.find((p) => p.zh === '碳中和');
    const ai = merged.vocabOverrides.added.find((p) => p.zh === '人工智能');
    expect(carbon).toBeDefined();
    expect(ai).toBeDefined();
    expect(merged.vocabOverrides.edited?.[carbon!.id]?.en).toBe('achieve carbon neutrality');
    expect(merged.vocabOverrides.edited?.[ai!.id]?.en).toBe('general artificial intelligence');
    expect(merged.progress[carbon!.id]?.status).toBe('passed');
    expect(merged.progress[ai!.id]?.status).toBe('failed');
  });

  it('detects edited differences in areSnapshotsContentEqual', () => {
    const a: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 100,
      progress: {},
      vocabOverrides: {
        added: [],
        deletedIds: [],
        edited: {
          1: { zh: '改革开放', en: 'reform and opening up', category: '经济改革', updatedAt: 50 },
        },
      },
    };
    const b: SyncSnapshotV2 = {
      version: 2,
      updatedAt: 200,
      progress: {},
      vocabOverrides: { added: [], deletedIds: [] },
    };
    expect(areSnapshotsContentEqual(a, b)).toBe(false);
    expect(
      areSnapshotsContentEqual(a, {
        ...a,
        updatedAt: 999,
      }),
    ).toBe(true);
  });
});
