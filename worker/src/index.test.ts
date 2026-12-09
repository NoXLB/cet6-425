import { describe, expect, it } from 'vitest';
import { handleRequest, type KVNamespaceLike, type WorkerEnv } from './index';

function createMemoryEnv(): WorkerEnv {
  const store = new Map<string, string>();
  const kv: KVNamespaceLike = {
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(key, value) {
      store.set(key, value);
    },
  };
  return { SYNC_KV: kv };
}

describe('Cloudflare sync worker', () => {
  const validKey = '0123456789abcdef'.repeat(4);

  it('handles CORS preflight and health check', async () => {
    const env = createMemoryEnv();

    const preflight = await handleRequest(
      new Request(`https://worker.test/api/sync/${validKey}`, { method: 'OPTIONS' }),
      env,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const health = await handleRequest(new Request('https://worker.test/api/health'), env);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, service: 'cet6-sync-worker' });
  });

  it('rejects invalid sync keys and returns 404 when key does not exist', async () => {
    const env = createMemoryEnv();

    const bad = await handleRequest(new Request('https://worker.test/api/sync/not-a-sha256'), env);
    expect(bad.status).toBe(400);

    const missing = await handleRequest(new Request(`https://worker.test/api/sync/${validKey}`), env);
    expect(missing.status).toBe(404);
  });

  it('round-trips PUT and GET snapshot and validates payload constraints', async () => {
    const env = createMemoryEnv();
    const payload = {
      version: 2,
      updatedAt: 5000,
      progress: {
        1: { status: 'passed', attempts: 1, passCount: 1, failCount: 0, hintCount: 0 },
      },
      vocabOverrides: { added: [], deletedIds: [] },
    };

    const putRes = await handleRequest(
      new Request(`https://worker.test/api/sync/${validKey}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      env,
    );
    expect(putRes.status).toBe(200);
    expect(await putRes.json()).toEqual({ ok: true, updatedAt: 5000 });

    const getRes = await handleRequest(new Request(`https://worker.test/api/sync/${validKey}`), env);
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual(payload);

    const invalidPayload = await handleRequest(
      new Request(`https://worker.test/api/sync/${validKey}`, {
        method: 'PUT',
        body: JSON.stringify({ version: 1 }),
      }),
      env,
    );
    expect(invalidPayload.status).toBe(400);

    const oversized = await handleRequest(
      new Request(`https://worker.test/api/sync/${validKey}`, {
        method: 'PUT',
        body: 'x'.repeat(600 * 1024),
      }),
      env,
    );
    expect(oversized.status).toBe(413);
  });

  it('accepts snapshot with vocabOverrides.edited and rejects non-object edited', async () => {
    const env = createMemoryEnv();
    const withEdited = {
      version: 2,
      updatedAt: 6000,
      progress: {},
      vocabOverrides: {
        added: [],
        deletedIds: [],
        edited: {
          1: { zh: '改革开放', en: 'reform and opening up', category: '经济改革', updatedAt: 6000 },
        },
      },
    };

    const okRes = await handleRequest(
      new Request(`https://worker.test/api/sync/${validKey}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withEdited),
      }),
      env,
    );
    expect(okRes.status).toBe(200);

    const getRes = await handleRequest(new Request(`https://worker.test/api/sync/${validKey}`), env);
    expect(await getRes.json()).toEqual(withEdited);

    const badEdited = await handleRequest(
      new Request(`https://worker.test/api/sync/${validKey}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: 2,
          updatedAt: 6000,
          progress: {},
          vocabOverrides: { added: [], deletedIds: [], edited: [] },
        }),
      }),
      env,
    );
    expect(badEdited.status).toBe(400);
  });
});
