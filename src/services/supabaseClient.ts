import { createClient } from '@supabase/supabase-js';

// Imported FIRST and for its side effect: it snapshots the auth fragment
// before createClient() below consumes and clears it. See authRedirect.ts.
import { buildRedirectTo } from './authRedirect';
import { TABLES as TABLES_INTERNAL } from './tables';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

/** Physical table and RPC names. See services/tables.ts. */
export { TABLES, RPC } from './tables';

/** Staff membership table consulted to authorise administrative access. */
export const STAFF_MEMBERSHIP_TABLE = TABLES_INTERNAL.staffMemberships;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * The anon key is a public, RLS-gated identifier and is the only Supabase key
 * permitted in browser code. The service-role key must never be referenced from
 * this directory - it bypasses Row Level Security.
 */
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      // No `db.schema` override: Objects are in `public`, separated
      // from other Sample systems by the `` name suffix.
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

/**
 * Initiates Google OAuth Sign-In via Supabase Auth.
 *
 * Authentication only. The portal the user lands in is decided afterwards by
 * `resolveStaffMembership` in authContext.tsx - a successful Google sign-in
 * never by itself confers administrative access.
 */
export async function signInWithGoogleOAuth(
  portal: 'customer' | 'admin'
): Promise<{ success: boolean; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return {
      success: false,
      error:
        'Google sign-in requires Supabase to be configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).'
    };
  }

  // Built from the LIVE origin, never from configuration: a stored origin is
  // the usual cause of redirect_uri_mismatch on preview deployments and on
  // localhost.
  const redirectTo = buildRedirectTo(`/auth/callback`);

  if (!redirectTo) {
    return {
      success: false,
      error:
        'Google sign-in requires a secure origin (https, or localhost during development).'
    };
  }

  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${redirectTo}?portal=${portal}`,
        // Always show Google's account chooser. This prevents an existing
        // browser session from silently signing in with the wrong staff or
        // guest identity, which is especially important on the admin portal.
        queryParams: { prompt: 'select_account' }
      }
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'OAuth initialization failed' };
  }
}
