/**
 * Hotel Management System - Password hashing helpers (PBKDF2-SHA256 via WebCrypto).
 *
 * SCOPE: these helpers exist ONLY for the offline local-fallback account store
 * used during local development. In any configured environment, authentication
 * is delegated to Supabase Auth and no password material is handled here.
 *
 * Passwords are never stored or compared in plaintext.
 */

export const PBKDF2_ITERATIONS = 210_000;
const KEY_LENGTH_BITS = 256;

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Derives a PBKDF2-SHA256 key from a password and salt.
 */
async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    KEY_LENGTH_BITS
  );

  return new Uint8Array(derived);
}

/**
 * Hashes a password with a freshly generated random salt.
 * Returns base64 salt + base64 hash for storage.
 */
export async function hashPassword(password: string): Promise<{ saltB64: string; hashB64: string; iterations: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  return {
    saltB64: bytesToBase64(salt),
    hashB64: bytesToBase64(derived),
    iterations: PBKDF2_ITERATIONS
  };
}

/**
 * Constant-time comparison of two byte arrays.
 * Avoids leaking how many leading bytes matched via timing.
 */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Verifies a candidate password against a stored salt + hash.
 */
export async function verifyPassword(
  candidate: string,
  saltB64: string,
  expectedHashB64: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<boolean> {
  if (!candidate || !saltB64 || !expectedHashB64) return false;

  try {
    const salt = base64ToBytes(saltB64);
    const expected = base64ToBytes(expectedHashB64);
    const actual = await deriveKey(candidate, salt, iterations);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
