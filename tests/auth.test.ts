// @vitest-environment node
//
// Node environment: PBKDF2 runs against Node's WebCrypto implementation.

import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, PBKDF2_ITERATIONS } from '../src/services/passwordHash';
import { LOCAL_ACCOUNTS, findLocalAccount } from '../src/services/localAccounts';
import { isStaffRole, STAFF_ROLES } from '../src/services/authContext';
import { UserRole } from '../src/types/hotel';

describe('password hashing', () => {
  it('verifies a correct password', async () => {
    const { saltB64, hashB64, iterations } = await hashPassword('correct horse battery staple');
    await expect(verifyPassword('correct horse battery staple', saltB64, hashB64, iterations)).resolves.toBe(true);
  });

  it('rejects a wrong password, including near misses', async () => {
    const { saltB64, hashB64, iterations } = await hashPassword('SampleDemo#Admin2026');
    for (const wrong of ['', 'sampledemo#admin2026', 'SampleDemo#Admin202', 'SampleDemo#Admin20266']) {
      await expect(verifyPassword(wrong, saltB64, hashB64, iterations)).resolves.toBe(false);
    }
  });

  it('produces a different salt and hash each time for the same password', async () => {
    const a = await hashPassword('same-password');
    const b = await hashPassword('same-password');
    expect(a.saltB64).not.toBe(b.saltB64);
    expect(a.hashB64).not.toBe(b.hashB64);
  });

  it('uses a deliberately high iteration count', () => {
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(200_000);
  });

  it('returns false rather than throwing on malformed stored material', async () => {
    await expect(verifyPassword('x', '', '')).resolves.toBe(false);
    await expect(verifyPassword('x', 'not-base64!!', 'also-bad!!')).resolves.toBe(false);
    await expect(verifyPassword('', 'c2FsdA==', 'aGFzaA==')).resolves.toBe(false);
  });

  it('fails verification when the iteration count does not match', async () => {
    const { saltB64, hashB64 } = await hashPassword('iteration-bound');
    await expect(verifyPassword('iteration-bound', saltB64, hashB64, 1000)).resolves.toBe(false);
  });
});

describe('local account store', () => {
  /**
   * The pre-audit implementation stored `passwordHash: 'demo123'` — a
   * plaintext password in source, compared with ===. No account record may
   * carry a plaintext secret or a usable default.
   */
  it('stores no plaintext password material', () => {
    for (const account of LOCAL_ACCOUNTS) {
      const serialised = JSON.stringify(account);
      for (const burned of ['demo123', 'admin123', 'staff123', 'password']) {
        expect(serialised, `${account.email} must not contain ${burned}`).not.toContain(burned);
      }
      expect(account).not.toHaveProperty('password');
      expect(account.saltB64.length).toBeGreaterThan(0);
      expect(account.hashB64.length).toBeGreaterThan(0);
      expect(account.iterations).toBeGreaterThanOrEqual(200_000);
    }
  });

  it('gives every account a distinct salt', () => {
    const salts = LOCAL_ACCOUNTS.map(a => a.saltB64);
    expect(new Set(salts).size).toBe(salts.length);
  });

  it('verifies each documented demo password against its stored hash', async () => {
    const expected: Record<string, string> = {
      'sophia.m@sydneytech.com.au': 'SampleDemo#Guest2026',
      'admin@sample.com.au': 'SampleDemo#Admin2026',
      'reception@sample.com.au': 'SampleDemo#Front2026',
      'cleaner@sample.com.au': 'SampleDemo#Keep2026'
    };

    for (const account of LOCAL_ACCOUNTS) {
      const password = expected[account.email];
      expect(password, `no documented password for ${account.email}`).toBeDefined();
      await expect(
        verifyPassword(password, account.saltB64, account.hashB64, account.iterations)
      ).resolves.toBe(true);
    }
  });

  it('does not accept a previously leaked password for any account', async () => {
    for (const account of LOCAL_ACCOUNTS) {
      for (const burned of ['demo123', 'admin123', 'staff123']) {
        await expect(
          verifyPassword(burned, account.saltB64, account.hashB64, account.iterations)
        ).resolves.toBe(false);
      }
    }
  });

  it('looks accounts up case-insensitively and trims input', () => {
    expect(findLocalAccount('ADMIN@SAMPLE.COM.AU')?.role).toBe('admin');
    expect(findLocalAccount('  admin@sample.com.au  ')?.role).toBe('admin');
    expect(findLocalAccount('nobody@example.com')).toBeUndefined();
  });

  it('looks accounts up by username as well as email', () => {
    expect(findLocalAccount('ADMIN')?.email).toBe('admin@sample.com.au');
    expect(findLocalAccount('  sophia.m  ')?.role).toBe('customer');
    expect(findLocalAccount('unknown-user')).toBeUndefined();
  });

  it('keeps exactly one non-staff demo identity', () => {
    const customers = LOCAL_ACCOUNTS.filter(a => !isStaffRole(a.role));
    expect(customers).toHaveLength(1);
    expect(customers[0].role).toBe('customer');
  });
});

describe('staff role gate', () => {
  it('admits every operational role', () => {
    for (const role of ['owner', 'admin', 'manager', 'reception', 'housekeeping'] as UserRole[]) {
      expect(isStaffRole(role)).toBe(true);
    }
  });

  /** The gate that keeps a guest out of the admin console. */
  it('rejects a customer and any absent or unknown role', () => {
    expect(isStaffRole('customer')).toBe(false);
    expect(isStaffRole(undefined)).toBe(false);
    expect(isStaffRole(null)).toBe(false);
    expect(isStaffRole('superuser' as UserRole)).toBe(false);
    expect(isStaffRole('' as UserRole)).toBe(false);
  });

  it('never lists customer among the staff roles', () => {
    expect(STAFF_ROLES).not.toContain('customer');
  });
});
