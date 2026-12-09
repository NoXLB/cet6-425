export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface WorkerEnv {
  SYNC_KV: KVNamespaceLike;
  ALLOWED_ORIGIN?: string;
}

const SYNC_KEY_PATTERN = /^[a-f0-9]{64}$/;
const MAX_PAYLOAD_BYTES = 512 * 1024;

function buildCorsHeaders(env: WorkerEnv): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  env: WorkerEnv,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(env),
      ...extraHeaders,
    },
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidSnapshotV2(value: unknown): value is {
  version: 2;
  updatedAt: number;
  progress: Record<string, unknown>;
  vocabOverrides: { added: unknown[]; deletedIds: unknown[]; edited?: Record<string, unknown> };
} {
  if (!isPlainObject(value)) return false;
  if (value.version !== 2) return false;
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt) || value.updatedAt < 0) {
    return false;
  }
  if (!isPlainObject(value.progress)) return false;
  if (!isPlainObject(value.vocabOverrides)) return false;
  if (!Array.isArray(value.vocabOverrides.added)) return false;
  if (!Array.isArray(value.vocabOverrides.deletedIds)) return false;
  if (value.vocabOverrides.edited !== undefined && !isPlainObject(value.vocabOverrides.edited)) {
    return false;
  }
  return true;
}

export async function handleRequest(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(env),
    });
  }

  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/api/health' && request.method === 'GET') {
    return jsonResponse({ ok: true, service: 'cet6-sync-worker' }, 200, env);
  }

  const syncMatch = pathname.match(/^\/api\/sync\/([^/]+)$/);
  if (!syncMatch) {
    return jsonResponse({ error: 'not_found' }, 404, env);
  }

  const syncKey = syncMatch[1];
  if (!SYNC_KEY_PATTERN.test(syncKey)) {
    return jsonResponse({ error: 'invalid_sync_key' }, 400, env);
  }

  const kvKey = `snapshot:${syncKey}`;

  if (request.method === 'GET') {
    const raw = await env.SYNC_KV.get(kvKey);
    if (raw === null) {
      return jsonResponse({ error: 'not_found' }, 404, env);
    }
    return new Response(raw, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...buildCorsHeaders(env),
      },
    });
  }

  if (request.method === 'PUT') {
    const rawBody = await request.text();
    const byteLength = new TextEncoder().encode(rawBody).byteLength;
    if (byteLength > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ error: 'payload_too_large' }, 413, env);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: 'invalid_payload' }, 400, env);
    }

    if (!isValidSnapshotV2(parsed)) {
      return jsonResponse({ error: 'invalid_payload' }, 400, env);
    }

    await env.SYNC_KV.put(kvKey, JSON.stringify(parsed));
    return jsonResponse({ ok: true, updatedAt: parsed.updatedAt }, 200, env);
  }

  return jsonResponse({ error: 'method_not_allowed' }, 405, env);
}

export default {
  fetch: handleRequest,
};
