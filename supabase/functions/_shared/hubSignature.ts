/**
 * Hub webhook checks (V1 §10.4): HMAC-SHA256 of the raw body, a fresh timestamp.
 * Plain TypeScript on Web Crypto, so the same code runs in the Edge Function (Deno) and in the tests (Node).
 */
export interface HubCheckInput {
  rawBody: string;
  /** X-Hub-Signature: hex HMAC-SHA256 of the raw body, optionally prefixed "sha256=". */
  signature: string | null;
  /** X-Hub-Timestamp: seconds since the epoch (or milliseconds; both are accepted). */
  timestamp: string | null;
  secret: string;
  nowMs?: number;
  /** Requests older (or further in the future) than this are refused. Default 5 minutes. */
  maxSkewMs?: number;
}

export type HubCheck = { ok: true } | { ok: false; status: 400 | 401; reason: 'missing_headers' | 'bad_timestamp' | 'stale' | 'bad_signature' };

const enc = new TextEncoder();

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, '0')).join('');
}

/** Compares without stopping at the first difference. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkHubRequest(i: HubCheckInput): Promise<HubCheck> {
  if (!i.signature || !i.timestamp || !i.secret) return { ok: false, status: 400, reason: 'missing_headers' };
  const n = Number(i.timestamp);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, status: 400, reason: 'bad_timestamp' };
  const tsMs = n < 1e12 ? n * 1000 : n;
  const now = i.nowMs ?? Date.now();
  if (Math.abs(now - tsMs) > (i.maxSkewMs ?? 5 * 60_000)) return { ok: false, status: 401, reason: 'stale' };
  const expected = await hmacHex(i.secret, i.rawBody);
  const given = i.signature.trim().toLowerCase().replace(/^sha256=/, '');
  return safeEqual(expected, given) ? { ok: true } : { ok: false, status: 401, reason: 'bad_signature' };
}
