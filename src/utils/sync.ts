import type { SyncConfig, SyncSnapshotV2 } from '../types';
import { parseFullBackupJson } from './storage';
import { createEmptyVocabOverrides } from './vocab';

export const SYNC_CONFIG_STORAGE_KEY = 'cet6_sync_config_v1';
export const SYNC_META_STORAGE_KEY = 'cet6_sync_meta_v1';
export const DEFAULT_SYNC_ENDPOINT = normalizeEndpoint(
  (import.meta.env.VITE_SYNC_ENDPOINT as string | undefined) ?? '',
);

export function normalizeEndpoint(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256FallbackHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h)
    .map((val) => val.toString(16).padStart(8, '0'))
    .join('');
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    try {
      const data = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback for restricted contexts (e.g. non-HTTPS LAN)
    }
  }
  return sha256FallbackHex(input);
}

export async function deriveSyncKey(accountId: string, passphrase: string): Promise<string> {
  const cleanAccount = accountId.trim().toLowerCase();
  const cleanPass = passphrase.trim();
  if (cleanAccount.length < 2) {
    throw new Error('同步标识至少需要 2 个字符');
  }
  if (cleanPass.length < 4) {
    throw new Error('同步口令至少需要 4 个字符');
  }
  return sha256Hex(`cet6-sync-v1:${cleanAccount}:${cleanPass}`);
}

const PASSPHRASE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function generateSyncPassphrase(): string {
  const groups = [0, 1, 2].map(() => {
    const chars: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      let randIdx = Math.floor(Math.random() * PASSPHRASE_ALPHABET.length);
      if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
        const buf = new Uint32Array(1);
        globalThis.crypto.getRandomValues(buf);
        randIdx = buf[0] % PASSPHRASE_ALPHABET.length;
      }
      chars.push(PASSPHRASE_ALPHABET[randIdx]);
    }
    return chars.join('');
  });
  return `cet6-${groups.join('-')}`;
}

export function loadSyncConfig(): SyncConfig | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SYNC_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    if (
      typeof parsed.accountId === 'string' &&
      parsed.accountId.trim().length >= 2 &&
      typeof parsed.passphrase === 'string' &&
      parsed.passphrase.trim().length >= 4 &&
      typeof parsed.endpoint === 'string' &&
      normalizeEndpoint(parsed.endpoint).length > 0
    ) {
      return {
        accountId: parsed.accountId.trim(),
        passphrase: parsed.passphrase.trim(),
        endpoint: normalizeEndpoint(parsed.endpoint),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSyncConfig(config: SyncConfig | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!config) {
      window.localStorage.removeItem(SYNC_CONFIG_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      SYNC_CONFIG_STORAGE_KEY,
      JSON.stringify({
        accountId: config.accountId.trim(),
        passphrase: config.passphrase.trim(),
        endpoint: normalizeEndpoint(config.endpoint),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface SyncMeta {
  lastSyncedAt: number | null;
}

export function loadLastSyncedAt(): number | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    return typeof parsed.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt)
      ? parsed.lastSyncedAt
      : null;
  } catch {
    return null;
  }
}

export function saveLastSyncedAt(ts: number | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (ts === null) {
      window.localStorage.removeItem(SYNC_META_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify({ lastSyncedAt: ts }));
  } catch {
    // Ignore storage errors
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBindHash(config: SyncConfig): string {
  const payload = JSON.stringify({
    a: config.accountId.trim(),
    p: config.passphrase.trim(),
    e: normalizeEndpoint(config.endpoint),
  });
  const encoded = bytesToBase64Url(new TextEncoder().encode(payload));
  return `#bind=${encoded}`;
}

export function parseBindHash(hash: string): SyncConfig | null {
  if (!hash) return null;
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleanHash.startsWith('bind=')) return null;
  const token = cleanHash.slice(5).trim();
  if (!token) return null;

  try {
    const json = new TextDecoder().decode(base64UrlToBytes(token));
    const parsed = JSON.parse(json) as { a?: unknown; p?: unknown; e?: unknown };
    if (
      typeof parsed.a === 'string' &&
      parsed.a.trim().length >= 2 &&
      typeof parsed.p === 'string' &&
      parsed.p.trim().length >= 4 &&
      typeof parsed.e === 'string' &&
      normalizeEndpoint(parsed.e).length > 0
    ) {
      return {
        accountId: parsed.a.trim(),
        passphrase: parsed.p.trim(),
        endpoint: normalizeEndpoint(parsed.e),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildBindUrl(config: SyncConfig, baseHref?: string): string {
  const rawBase =
    baseHref ?? (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}${window.location.search}` : '');
  const cleanBase = rawBase.split('#')[0];
  return `${cleanBase}${encodeBindHash(config)}`;
}

export interface SyncAdapter {
  pull(syncKey: string): Promise<SyncSnapshotV2 | null>;
  push(syncKey: string, snapshot: SyncSnapshotV2): Promise<{ updatedAt: number }>;
  checkHealth?(): Promise<boolean>;
}

export class CloudflareWorkerSyncAdapter implements SyncAdapter {
  private readonly endpoint: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(endpoint: string, fetchImpl?: typeof fetch, timeoutMs = 10000) {
    this.endpoint = normalizeEndpoint(endpoint);
    if (!this.endpoint) {
      throw new Error('请填写同步服务地址');
    }
    this.fetchImpl = fetchImpl
      ? (input, init) => fetchImpl.call(globalThis, input, init)
      : (input, init) => globalThis.fetch(input, init);
    this.timeoutMs = timeoutMs;
  }

  private async requestWithTimeout(url: string, init?: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const doFetch = this.fetchImpl;
    try {
      return await doFetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('连接同步服务超时，请检查网络或服务地址');
      }
      throw new Error(
        `无法连接同步服务（${err instanceof Error ? err.message : '网络错误'}）`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async pull(syncKey: string): Promise<SyncSnapshotV2 | null> {
    const res = await this.requestWithTimeout(`${this.endpoint}/api/sync/${syncKey}`, {
      method: 'GET',
      cache: 'no-store',
    });

    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`云端拉取失败（HTTP ${res.status}）`);
    }

    const rawText = await res.text();
    const parsed = parseFullBackupJson(rawText);
    return {
      version: 2,
      updatedAt: parsed.updatedAt ?? Date.now(),
      progress: parsed.progress,
      vocabOverrides: parsed.vocabOverrides ?? createEmptyVocabOverrides(),
    };
  }

  async push(syncKey: string, snapshot: SyncSnapshotV2): Promise<{ updatedAt: number }> {
    const res = await this.requestWithTimeout(`${this.endpoint}/api/sync/${syncKey}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(snapshot),
    });

    if (!res.ok) {
      if (res.status === 413) {
        throw new Error('同步数据体积超出限制');
      }
      throw new Error(`云端保存失败（HTTP ${res.status}）`);
    }

    try {
      const body = (await res.json()) as { updatedAt?: unknown };
      if (typeof body.updatedAt === 'number') {
        return { updatedAt: body.updatedAt };
      }
    } catch {
      // Fallback to local snapshot timestamp if server returned empty/non-json 200
    }
    return { updatedAt: snapshot.updatedAt };
  }

  async checkHealth(): Promise<boolean> {
    try {
      const res = await this.requestWithTimeout(`${this.endpoint}/api/health`, {
        method: 'GET',
        cache: 'no-store',
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
