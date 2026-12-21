/**
 * Hotel Management System - Local fallback account store (DEVELOPMENT ONLY).
 *
 * SECURITY MODEL
 * --------------
 * These records exist so the application can be run and demonstrated offline,
 * before Supabase credentials are provisioned. They are gated by
 * `isLocalAuthEnabled()` and are UNAVAILABLE in a production build unless the
 * operator explicitly opts in with VITE_ENABLE_DEMO_AUTH=true.
 *
 * - No plaintext password is stored in this file; only a PBKDF2-SHA256 salt+hash.
 * - These are fictional demonstration identities, not production credentials.
 * - Demo passwords are documented in docs/authentication/README.md, never in the UI.
 * - When Supabase is configured, this store is bypassed entirely and roles are
 *   resolved server-side from staff membership records.
 */

import { UserRole } from '../types/hotel';
import { isSupabaseConfigured } from './supabaseClient';
import { PBKDF2_ITERATIONS } from './passwordHash';

export interface LocalAccount {
  id: string;
  username: string;
  email: string;
  name: string;
  /** Authoritative role for the local fallback store. Never read from the browser. */
  role: UserRole;
  organizationId?: string;
  saltB64: string;
  hashB64: string;
  iterations: number;
}

/**
 * Local fallback authentication is permitted only when there is no real
 * authentication backend AND we are either in a dev server or the operator has
 * explicitly opted in. Production builds fail closed: no backend => no login.
 */
export function isLocalAuthEnabled(): boolean {
  if (isSupabaseConfigured) return false;
  if (import.meta.env.VITE_ENABLE_DEMO_AUTH === 'true') return true;
  return Boolean(import.meta.env.DEV);
}

/**
 * Fictional demonstration accounts. Passwords are rotated away from any value
 * that previously appeared in source control or in the login UI.
 */
export const LOCAL_ACCOUNTS: LocalAccount[] = [
  {
    id: 'user_cust_1',
    username: 'sophia.m',
    email: 'sophia.m@sydneytech.com.au',
    name: 'Sophia Montgomery',
    role: 'customer',
    saltB64: 'aXp1JG1jiBzapXTMXClYnw==',
    hashB64: 'Use4Q3vgxbA/RigB7pGz5QEARFFB75RyOyQOA7w8Ci0=',
    iterations: PBKDF2_ITERATIONS
  },
  {
    id: 'user_admin_1',
    username: 'admin',
    email: 'admin@sample.com.au',
    name: 'Harrison Vance',
    role: 'admin',
    organizationId: 'org_sample_australia',
    saltB64: 'xRXLWdy1z/hJIW5JlWr8Ig==',
    hashB64: 'nVwP6vZyV0pqYvyjBra4KlIORgWEd887Tcwcm0Y/rRo=',
    iterations: PBKDF2_ITERATIONS
  },
  {
    id: 'user_rec_1',
    username: 'reception',
    email: 'reception@sample.com.au',
    name: 'Chloe Bennett',
    role: 'reception',
    organizationId: 'org_sample_australia',
    saltB64: '+ba3plEQE8VA6jHDcVTgaA==',
    hashB64: 'Z9wAhVIUdliDKA8xpuIN/dg/3UOWX4PR4VJmLapQz+s=',
    iterations: PBKDF2_ITERATIONS
  },
  {
    id: 'user_hk_1',
    username: 'cleaner',
    email: 'cleaner@sample.com.au',
    name: 'Sarah Jenkins',
    role: 'housekeeping',
    organizationId: 'org_sample_australia',
    saltB64: 'lnwtFcMpWJJVVI3RGuqrjg==',
    hashB64: 'yu3PP9VpMuLlM8sei/KrsKixPs7zDWGYunKDQtfTqzA=',
    iterations: PBKDF2_ITERATIONS
  }
];

export function findLocalAccount(identifier: string): LocalAccount | undefined {
  const needle = identifier.trim().toLowerCase();
  return LOCAL_ACCOUNTS.find(
    account => account.email.toLowerCase() === needle || account.username.toLowerCase() === needle
  );
}
