/**
 * Hotel Management System - Authentication & Authorization context.
 *
 * SECURITY MODEL
 * --------------
 * 1. A single React context holds session state, so every component observes the
 *    same session. Previously useAuth was a plain hook: each call site created
 *    its own isolated state and a successful login never propagated.
 *
 * 2. Roles are NEVER read back from browser storage. Browser storage holds, at
 *    most, an email + portal hint. The authoritative role is re-derived on every
 *    load from Supabase staff-membership records (configured mode) or from the
 *    in-memory local account table (development fallback). Tampering with
 *    localStorage therefore cannot grant privileges.
 *
 * 3. Admin portal access requires BOTH a verified credential AND a staff role.
 *    Successful authentication alone never implies administrative authority.
 *
 * 4. Passwords are verified against a PBKDF2-SHA256 hash, or delegated entirely
 *    to Supabase Auth. No plaintext comparison exists anywhere in the codebase.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { UserRole, UserSession } from '../types/hotel';
import { supabase, isSupabaseConfigured, STAFF_MEMBERSHIP_TABLE, RPC } from './supabaseClient';
import { verifyPassword } from './passwordHash';
import { setExtraDuty } from './permissions';
import { findLocalAccount, isLocalAuthEnabled } from './localAccounts';

/** Roles permitted to load the administrative portal. */
export const STAFF_ROLES: readonly UserRole[] = ['admin', 'reception', 'housekeeping', 'accounts', 'manager', 'owner'];

/** Most privileged first. Used to pick the role when someone is staff in several organisations. */
const ROLE_RANK: UserRole[] = ['owner', 'admin', 'manager', 'reception', 'accounts', 'housekeeping'];

const ACTIVE_ORG_KEY = 'hotel.activeOrganisation';

export interface StaffOrganisation { id: string; name: string; role: UserRole }

export function isStaffRole(role: UserRole | undefined | null): boolean {
  return Boolean(role && STAFF_ROLES.includes(role));
}

/**
 * Non-authoritative hints only. The role is deliberately excluded so that it
 * cannot be injected by editing browser storage.
 */
const CUSTOMER_HINT_KEY = 'sample_customer_hint_v2';
const ADMIN_HINT_KEY = 'sample_admin_hint_v2';

/** Legacy keys from the pre-hardening implementation, which stored roles. */
const LEGACY_KEYS = ['sample_customer_session_v1', 'sample_admin_session_v1'];

export interface AuthResult {
  success: boolean;
  error?: string;
  user?: UserSession;
  /** Sign-up succeeded but no session exists yet: the guest must confirm their email first. */
  needsEmailConfirmation?: boolean;
}

export interface AuthContextValue {
  customerUser: UserSession | null;
  adminUser: UserSession | null;
  /** True until the initial session restoration attempt has settled. */
  loading: boolean;
  /** True when no authentication backend is configured and local fallback is off. */
  authUnavailable: boolean;
  /** True when operating against the development-only local account store. */
  usingLocalFallback: boolean;
  loginCustomer: (email: string, password: string) => Promise<AuthResult>;
  loginAdmin: (email: string, password: string) => Promise<AuthResult>;
  registerCustomer: (email: string, password: string, name: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  logoutCustomer: () => Promise<void>;
  logoutAdmin: () => Promise<void>;
  /** B31: every organisation this person is active staff in (more than one shows a picker). */
  staffOrganisations: StaffOrganisation[];
  /** B31: work in another organisation; the role is the one held there. */
  switchOrganisation: (organisationId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readHint(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeHint(key: string, email: string | null): void {
  try {
    if (email) localStorage.setItem(key, email);
    else localStorage.removeItem(key);
  } catch {
    /* storage unavailable (private mode) - session simply will not persist */
  }
}

function purgeLegacySessions(): void {
  try {
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

/**
 * Supabase password auth accepts an email only. For a username, this calls a
 * SECURITY DEFINER function which returns the matching email only after the
 * supplied password has already matched the Auth password hash. Consequently
 * the public API cannot be used to enumerate usernames or recover emails.
 */
async function resolvePasswordLoginEmail(identifier: string, password: string): Promise<string | null> {
  const normalised = identifier.trim().toLowerCase();
  if (normalised.includes('@')) return normalised;
  if (!supabase || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalised)) return null;

  const { data, error } = await supabase.rpc(RPC.resolveLoginIdentifier, {
    p_username: normalised,
    p_password: password
  });

  return !error && typeof data === 'string' && data.includes('@') ? data.toLowerCase() : null;
}

/**
 * Resolves the authoritative staff role for an authenticated Supabase user.
 *
 * Fails CLOSED: if the membership table is unreachable or holds no active
 * record for this user, no staff role is granted.
 */
export async function resolveStaffMembership(
  userId: string,
  /** B31: the organisation the person chose to work in, if they belong to several. */
  preferredOrganisationId?: string | null
): Promise<{ role: UserRole; extraRole?: UserRole; organizationId?: string } | null> {
  if (!supabase) return null;

  try {
    // B31: a person can be staff in several organisations. `.maybeSingle()`
    // errors on more than one row, which denied exactly those users. Read all
    // active memberships and take the most privileged one.
    // `extra_role` (a second duty) exists once the 20261217130000 migration is run. Until then
    // read without it, so a build deployed first never locks every staff member out.
    let { data, error } = (await supabase
      .from(STAFF_MEMBERSHIP_TABLE)
      .select('role, extra_role, organisation_id, is_active')
      .eq('user_id', userId)
      .eq('is_active', true)) as { data: any[] | null; error: any };
    if (error) {
      ({ data, error } = await supabase
        .from(STAFF_MEMBERSHIP_TABLE)
        .select('role, organisation_id, is_active')
        .eq('user_id', userId)
        .eq('is_active', true));
    }

    if (error || !data || data.length === 0) return null;

    const staffRows = data
      .filter(row => isStaffRole(row.role as UserRole))
      .sort((a, b) => ROLE_RANK.indexOf(a.role as UserRole) - ROLE_RANK.indexOf(b.role as UserRole));
    // B31: honour the organisation the person picked; otherwise the most privileged one.
    const best = staffRows.find(r => preferredOrganisationId && r.organisation_id === preferredOrganisationId) ?? staffRows[0];
    if (!best) return null;

    const extra = (best as { extra_role?: string | null }).extra_role;
    return {
      role: best.role as UserRole,
      extraRole: extra && isStaffRole(extra as UserRole) ? (extra as UserRole) : undefined,
      organizationId: best.organisation_id ?? undefined
    };
  } catch {
    return null;
  }
}

/** B31: the organisations this person can work in, most privileged role per organisation, names for the picker. */
export async function listStaffOrganisations(userId: string): Promise<StaffOrganisation[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from(STAFF_MEMBERSHIP_TABLE)
      .select('role, organisation_id')
      .eq('user_id', userId)
      .eq('is_active', true);
    if (error || !data) return [];
    const rows = data.filter(r => isStaffRole(r.role as UserRole) && r.organisation_id);
    if (rows.length < 2) return rows.map(r => ({ id: r.organisation_id as string, name: '', role: r.role as UserRole }));
    const names = new Map<string, string>();
    try {
      const orgs = await supabase.from('organisations').select('id, name').in('id', rows.map(r => r.organisation_id as string));
      for (const o of orgs.data ?? []) names.set(o.id, o.name);
    } catch { /* fall back to ids */ }
    return rows
      .map(r => ({ id: r.organisation_id as string, name: names.get(r.organisation_id as string) ?? (r.organisation_id as string).slice(0, 8), role: r.role as UserRole }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

function sessionFromLocalAccount(email: string, portal: 'customer' | 'admin'): UserSession | null {
  const account = findLocalAccount(email);
  if (!account) return null;

  if (portal === 'admin' && !isStaffRole(account.role)) return null;

  return {
    id: account.id,
    email: account.email,
    name: account.name,
    // Role comes from the account table, not from storage.
    role: portal === 'customer' ? 'customer' : account.role,
    portal,
    organizationId: portal === 'admin' ? account.organizationId : undefined
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customerUser, setCustomerUser] = useState<UserSession | null>(null);
  const [adminUser, setAdminUser] = useState<UserSession | null>(null);
  // A second duty belongs to a signed-in staff member only; clear it whenever there is none.
  useEffect(() => { if (!adminUser) setExtraDuty(null, null); }, [adminUser]);
  const [loading, setLoading] = useState<boolean>(true);
  const [staffOrganisations, setStaffOrganisations] = useState<StaffOrganisation[]>([]);

  const usingLocalFallback = !isSupabaseConfigured && isLocalAuthEnabled();
  const authUnavailable = !isSupabaseConfigured && !isLocalAuthEnabled();

  /** Rebuilds both sessions from authoritative sources. */
  const restoreSessions = useCallback(async () => {
    purgeLegacySessions();

    // ---- Configured mode: Supabase Auth is the source of truth ----
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user ?? null;

      if (!user) {
        setCustomerUser(null);
        setAdminUser(null);
        return;
      }

      const email = user.email ?? '';
      const displayName =
        (user.user_metadata?.full_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined) ||
        email.split('@')[0];

      // Every authenticated user is a customer of the hotel brand.
      setCustomerUser({
        id: user.id,
        email,
        name: displayName,
        role: 'customer',
        portal: 'customer',
        avatarUrl: user.user_metadata?.avatar_url as string | undefined
      });

      // Administrative authority requires a verified staff membership record.
      let preferred: string | null = null;
      try { preferred = window.localStorage.getItem(ACTIVE_ORG_KEY); } catch { /* storage blocked */ }
      const membership = await resolveStaffMembership(user.id, preferred);
      setStaffOrganisations(await listStaffOrganisations(user.id));
      setExtraDuty(membership?.role, membership?.extraRole);
      if (membership) {
        setAdminUser({
          id: user.id,
          email,
          name: displayName,
          role: membership.role,
          portal: 'admin',
          organizationId: membership.organizationId,
          avatarUrl: user.user_metadata?.avatar_url as string | undefined
        });
      } else {
        setAdminUser(null);
      }
      return;
    }

    // ---- Development fallback: re-derive from the local account table ----
    if (isLocalAuthEnabled()) {
      const custEmail = readHint(CUSTOMER_HINT_KEY);
      const admEmail = readHint(ADMIN_HINT_KEY);
      setCustomerUser(custEmail ? sessionFromLocalAccount(custEmail, 'customer') : null);
      setAdminUser(admEmail ? sessionFromLocalAccount(admEmail, 'admin') : null);
      return;
    }

    setCustomerUser(null);
    setAdminUser(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        await restoreSessions();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    // Keep sessions in step with Supabase auth events (OAuth redirect, token
    // refresh, sign-out in another tab).
    if (isSupabaseConfigured && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange(() => {
        void restoreSessions();
      });
      return () => {
        cancelled = true;
        sub.subscription.unsubscribe();
      };
    }

    return () => {
      cancelled = true;
    };
  }, [restoreSessions]);

  const loginCustomer = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const normalised = email.trim().toLowerCase();
      if (!normalised || !password) {
        return { success: false, error: 'Email or username and password are required.' };
      }

      if (isSupabaseConfigured && supabase) {
        const loginEmail = await resolvePasswordLoginEmail(normalised, password);
        if (!loginEmail) return { success: false, error: 'Invalid email, username or password.' };
        const { data, error } = await supabase.auth.signInWithPassword({
          email: loginEmail,
          password
        });
        if (error || !data.user) {
          return { success: false, error: 'Invalid email, username or password.' };
        }
        await restoreSessions();
        return { success: true };
      }

      if (!isLocalAuthEnabled()) {
        return { success: false, error: 'Authentication backend is not configured.' };
      }

      const account = findLocalAccount(normalised);
      // Always run a verification step so that a missing account and a wrong
      // password are indistinguishable to the caller.
      const ok = account
        ? await verifyPassword(password, account.saltB64, account.hashB64, account.iterations)
        : false;

      if (!ok || !account) {
        return { success: false, error: 'Invalid email, username or password.' };
      }

      const session = sessionFromLocalAccount(account.email, 'customer');
      if (!session) return { success: false, error: 'Invalid email, username or password.' };

      writeHint(CUSTOMER_HINT_KEY, account.email);
      setCustomerUser(session);
      return { success: true, user: session };
    },
    [restoreSessions]
  );

  const loginAdmin = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const normalised = email.trim().toLowerCase();
      if (!normalised || !password) {
        return { success: false, error: 'Email or username and password are required.' };
      }

      const denied = 'Access denied. The admin portal requires an authorised staff account.';

      if (isSupabaseConfigured && supabase) {
        const loginEmail = await resolvePasswordLoginEmail(normalised, password);
        if (!loginEmail) return { success: false, error: 'Invalid email, username or password.' };
        const { data, error } = await supabase.auth.signInWithPassword({
          email: loginEmail,
          password
        });
        if (error || !data.user) {
          return { success: false, error: 'Invalid email, username or password.' };
        }

        // Authentication succeeded; authorisation is a separate, server-side check.
        const membership = await resolveStaffMembership(data.user.id);
        if (!membership) {
          await supabase.auth.signOut();
          return { success: false, error: denied };
        }

        await restoreSessions();
        return { success: true };
      }

      if (!isLocalAuthEnabled()) {
        return { success: false, error: 'Authentication backend is not configured.' };
      }

      const account = findLocalAccount(normalised);
      const ok = account
        ? await verifyPassword(password, account.saltB64, account.hashB64, account.iterations)
        : false;

      if (!ok || !account) {
        return { success: false, error: 'Invalid email, username or password.' };
      }

      if (!isStaffRole(account.role)) {
        return { success: false, error: denied };
      }

      const session = sessionFromLocalAccount(account.email, 'admin');
      if (!session) return { success: false, error: denied };

      writeHint(ADMIN_HINT_KEY, account.email);
      setAdminUser(session);
      return { success: true, user: session };
    },
    [restoreSessions]
  );

  const registerCustomer = useCallback(
    async (email: string, password: string, name: string): Promise<AuthResult> => {
      const normalised = email.trim().toLowerCase();
      if (!normalised || !password) {
        return { success: false, error: 'Email and password are both required.' };
      }
      if (password.length < 10) {
        return { success: false, error: 'Please choose a password of at least 10 characters.' };
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: normalised,
          password,
          options: { data: { full_name: name } }
        });
        if (error) {
          return { success: false, error: error.message };
        }
        // B29: with email confirmation enabled Supabase returns no session.
        if (!data.session) {
          return { success: true, needsEmailConfirmation: true };
        }
        await restoreSessions();
        return { success: true };
      }

      return {
        success: false,
        error:
          'Account registration requires the Supabase backend. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      };
    },
    [restoreSessions]
  );

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    const normalised = email.trim().toLowerCase();
    if (!normalised) return { success: false, error: 'Enter your email address first.' };

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(normalised, {
        redirectTo: `${window.location.origin}/customer/reset-password`
      });
      // Do not disclose whether the address exists.
      if (error) return { success: false, error: 'Unable to send the reset email right now.' };
      return { success: true };
    }

    return {
      success: false,
      error: 'Password reset requires the Supabase backend to be configured.'
    };
  }, []);

  const logoutCustomer = useCallback(async () => {
    writeHint(CUSTOMER_HINT_KEY, null);
    setCustomerUser(null);
    if (isSupabaseConfigured && supabase) {
      // A single Supabase session backs both portals.
      writeHint(ADMIN_HINT_KEY, null);
      setAdminUser(null);
      await supabase.auth.signOut();
    }
  }, []);

  const logoutAdmin = useCallback(async () => {
    writeHint(ADMIN_HINT_KEY, null);
    setAdminUser(null);
    setStaffOrganisations([]);
    if (isSupabaseConfigured && supabase) {
      writeHint(CUSTOMER_HINT_KEY, null);
      setCustomerUser(null);
      await supabase.auth.signOut();
    }
  }, []);

  const switchOrganisation = useCallback(async (organisationId: string) => {
    try { window.localStorage.setItem(ACTIVE_ORG_KEY, organisationId); } catch { /* storage blocked */ }
    await restoreSessions();
  }, [restoreSessions]);

  const value = useMemo<AuthContextValue>(
    () => ({
      customerUser,
      adminUser,
      loading,
      authUnavailable,
      usingLocalFallback,
      loginCustomer,
      loginAdmin,
      registerCustomer,
      requestPasswordReset,
      logoutCustomer,
      logoutAdmin,
      staffOrganisations,
      switchOrganisation
    }),
    [
      customerUser,
      adminUser,
      loading,
      authUnavailable,
      usingLocalFallback,
      loginCustomer,
      loginAdmin,
      registerCustomer,
      requestPasswordReset,
      logoutCustomer,
      logoutAdmin,
      staffOrganisations,
      switchOrganisation
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>. Wrap the application root in main.tsx.');
  }
  return ctx;
}
