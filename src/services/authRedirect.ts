/**
 * Hotel Management System - OAuth / recovery redirect classification.
 *
 * Applies the Google OAuth redirect rules
 *
 *
 *   Pitfall 1 - a stored origin. The redirect URL is built from the LIVE
 *               `location.origin`, not from configuration, which is the usual
 *               cure for redirect_uri_mismatch on preview deployments and on
 *               localhost. Anything that is not https (or localhost) is
 *               refused.
 *   Pitfall 2 - reading the fragment too late. Supabase consumes and clears
 *               the `#...` fragment when it initialises, so the error code and
 *               the `type=recovery` marker are gone by the time component code
 *               looks. This module snapshots the fragment at import time and
 *               is imported by supabaseClient BEFORE the client is created.
 *   Pitfall 3 - a recovery link treated as a sign-in drops the user into the
 *               app without ever setting a password.
 *   Pitfall 4 - `access_denied` is the user closing the Google window. It is
 *               not an error to show in red.
 *   Pitfall 7 - open redirect. A returned path must start with exactly one
 *               '/', so '//evil.test' is refused.
 */

export type RedirectKind = 'none' | 'signin' | 'recovery' | 'cancelled' | 'error';

export interface RedirectOutcome {
  kind: RedirectKind;
  /** Provider error code, when one was returned. */
  code?: string;
  /** Human-readable description from the provider, when supplied. */
  description?: string;
  /** The `portal` query parameter carried through the round trip. */
  portal?: 'customer' | 'admin';
}

function parseFragment(hash: string): URLSearchParams {
  return new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
}

/**
 * Classifies the auth fragment. Exported separately from the snapshot so it
 * can be unit tested without a browser.
 */
export function classifyRedirect(hash: string, search: string): RedirectOutcome {
  const frag = parseFragment(hash || '');
  const query = new URLSearchParams(search || '');

  const rawPortal = query.get('portal');
  const portal = rawPortal === 'admin' ? 'admin' : rawPortal === 'customer' ? 'customer' : undefined;

  const error = frag.get('error') || query.get('error');
  const errorCode = frag.get('error_code') || query.get('error_code') || undefined;
  const description =
    frag.get('error_description') || query.get('error_description') || undefined;

  if (error) {
    // Pitfall 4: a closed provider window is a cancellation, not a failure.
    if (error === 'access_denied') {
      return { kind: 'cancelled', code: error, description, portal };
    }
    return { kind: 'error', code: errorCode || error, description, portal };
  }

  // Pitfall 3: a recovery link must route to "set a new password", never
  // straight into the application.
  if (frag.get('type') === 'recovery' || query.get('type') === 'recovery') {
    return { kind: 'recovery', portal };
  }

  if (frag.get('access_token') || query.get('code')) {
    return { kind: 'signin', portal };
  }

  return { kind: 'none', portal };
}

/**
 * Snapshot taken at module import, before the Supabase client can clear the
 * fragment. `supabaseClient.ts` imports this module first for that reason.
 */
export const initialRedirect: RedirectOutcome =
  typeof window === 'undefined'
    ? { kind: 'none' }
    : classifyRedirect(window.location.hash, window.location.search);

/**
 * Builds an OAuth return URL from the live origin.
 *
 * Returns null when the origin is not a safe context, rather than handing an
 * unusable value to the provider.
 */
export function buildRedirectTo(path: string = '/auth/callback', origin?: string): string | null {
  const liveOrigin = origin ?? (typeof window === 'undefined' ? '' : window.location.origin);
  if (!liveOrigin) return null;

  let parsed: URL;
  try {
    parsed = new URL(liveOrigin);
  } catch {
    return null;
  }

  const isLocalhost =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '[::1]';

  // Pitfall 1: refuse anything that is not https, except local development.
  if (parsed.protocol !== 'https:' && !isLocalhost) return null;

  // Pitfall 7: exactly one leading slash, so '//evil.test' cannot pass.
  if (!path.startsWith('/') || path.startsWith('//')) return null;

  return `${parsed.origin}${path}`;
}
