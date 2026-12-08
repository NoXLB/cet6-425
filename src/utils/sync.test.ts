import { describe, expect, it } from 'vitest';
import type { SyncConfig, SyncSnapshotV2 } from '../types';
import {
  CloudflareWorkerSyncAdapter,
  deriveSyncKey,
  encodeBindHash,
  parseBindHash,
  sha256FallbackHex,
  sha256Hex,
} from './sync';

describe('sync identity & key derivation', () => {
  it('produces identical deterministic 64-char hex key via subtle crypto and JS fallback', async () => {
    const key1 = await deriveSyncKey(' XLB ', 'my-secret-pass');
    const key2 = await deriveSyncKey('xlb', 'my-secret-pass');
    expect(key1).toMatch(/^[a-f0-9]{64}$/);
    expect(key1).toBe(key2);

    const subtleHash = await sha256Hex('cet6-sync-v1:xlb:my-secret-pass');
    const fallbackHash = sha256FallbackHex('cet6-sync-v1:xlb:my-secret-pass');
    expect(subtleHash).toBe(fallbackHash);
  });

  it('rejects too-short accountId or passphrase', async () => {
    await expect(deriveSyncKey('a', '1234')).rejects.toThrow();
    await expect(deriveSyncKey('xlb', '123')).rejects.toThrow();
  });
});

describe('bind hash encoding & parsing', () => {
  it('round-trips UTF-8 accountId, passphrase, and endpoint', () => {
    const config: SyncConfig = {
      accountId: '小王学习号',
      passphrase: 'cet6-ab23-cd45-ef67',
      endpoint: 'https://cet6-sync.example.workers.dev/',
    };

    const hash = encodeBindHash(config);
    expect(hash.startsWith('#bind=')).toBe(true);

    const parsed = parseBindHash(hash);
    expect(parsed).toEqual({
      accountId: '小王学习号',
      passphrase: 'cet6-ab23-cd45-ef67',
      endpoint: 'https://cet6-sync.example.workers.dev',
    });
  });

  it('returns null for malformed or missing bind hash', () => {
    expect(parseBindHash('')).toBeNull();
    expect(parseBindHash('#other=123')).toBeNull();
    expect(parseBindHash('#bind=!!!invalid!!!')).toBeNull();
  });
});

describe('CloudflareWorkerSyncAdapter', () => {
  const syncKey = 'a'.repeat(64);
  const sampleSnapshot: SyncSnapshotV2 = {
    version: 2,
    updatedAt: 123456,
    progress: {
      1: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0, lastPracticedAt: 123000 },
    },
    vocabOverrides: { added: [], deletedIds: [3] },
  };

  it('returns null on 404 and parses snapshot on 200', async () => {
    const notFoundAdapter = new CloudflareWorkerSyncAdapter('https://sync.example.com/', async () => {
      return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
    });
    expect(await notFoundAdapter.pull(syncKey)).toBeNull();

    const okAdapter = new CloudflareWorkerSyncAdapter('https://sync.example.com', async () => {
      return new Response(JSON.stringify(sampleSnapshot), { status: 200 });
    });
    expect(await okAdapter.pull(syncKey)).toEqual(sampleSnapshot);

    const errAdapter = new CloudflareWorkerSyncAdapter('https://sync.example.com', async () => {
      return new Response('server error', { status: 500 });
    });
    await expect(errAdapter.pull(syncKey)).rejects.toThrow('HTTP 500');
  });

  it('pushes snapshot via PUT and checks health', async () => {
    let capturedMethod = '';
    let capturedUrl = '';
    let capturedBody = '';

    const adapter = new CloudflareWorkerSyncAdapter('https://sync.example.com/', async (input, init) => {
      capturedUrl = String(input);
      capturedMethod = init?.method ?? 'GET';
      capturedBody = String(init?.body ?? '');
      if (capturedUrl.endsWith('/api/health')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, updatedAt: 123456 }), { status: 200 });
    });

    expect(await adapter.checkHealth()).toBe(true);
    const pushRes = await adapter.push(syncKey, sampleSnapshot);
    expect(pushRes.updatedAt).toBe(123456);
    expect(capturedMethod).toBe('PUT');
    expect(capturedUrl).toBe(`https://sync.example.com/api/sync/${syncKey}`);
    expect(JSON.parse(capturedBody)).toEqual(sampleSnapshot);
  });

  it('invokes fetch with globalThis binding to avoid browser Illegal invocation error', async () => {
    const strictFetch = function (this: unknown, input: RequestInfo | URL): Promise<Response> {
      if (this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      const url = String(input);
      if (url.endsWith('/api/health')) {
        return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      }
      if (url.includes('/api/sync/')) {
        return Promise.resolve(new Response(JSON.stringify(sampleSnapshot), { status: 200 }));
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    } as typeof fetch;

    const adapter = new CloudflareWorkerSyncAdapter('https://sync.example.com', strictFetch);
    expect(await adapter.checkHealth()).toBe(true);
    expect(await adapter.pull(syncKey)).toEqual(sampleSnapshot);
    expect(await adapter.push(syncKey, sampleSnapshot)).toEqual({
      updatedAt: sampleSnapshot.updatedAt,
    });
  });
});
