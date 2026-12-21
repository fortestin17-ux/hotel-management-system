// @vitest-environment node

import { describe, it, expect } from 'vitest';
import { classifyRedirect, buildRedirectTo } from '../src/services/authRedirect';

/**
 * Covers the Google OAuth redirect pitfalls that apply to this app.
 */

describe('classifyRedirect', () => {
  it('reports nothing for a plain page load', () => {
    expect(classifyRedirect('', '').kind).toBe('none');
  });

  it('recognises a completed sign-in from the token fragment', () => {
    const out = classifyRedirect('#access_token=abc123&expires_in=3600', '?portal=customer');
    expect(out.kind).toBe('signin');
    expect(out.portal).toBe('customer');
  });

  it('recognises a PKCE code in the query string', () => {
    expect(classifyRedirect('', '?code=xyz').kind).toBe('signin');
  });

  /** Pitfall 3: a recovery link must never be treated as a sign-in. */
  it('separates a recovery link from a sign-in', () => {
    expect(classifyRedirect('#type=recovery&access_token=abc', '').kind).toBe('recovery');
    expect(classifyRedirect('', '?type=recovery').kind).toBe('recovery');
  });

  /** Pitfall 4: a closed provider window is a cancellation, not a failure. */
  it('treats access_denied as a cancellation rather than an error', () => {
    const out = classifyRedirect('#error=access_denied&error_description=User+cancelled', '');
    expect(out.kind).toBe('cancelled');
    expect(out.code).toBe('access_denied');
  });

  it('reports a genuine provider failure as an error', () => {
    const out = classifyRedirect('#error=server_error&error_code=500&error_description=Boom', '');
    expect(out.kind).toBe('error');
    expect(out.code).toBe('500');
    expect(out.description).toBe('Boom');
  });

  it('prefers an error over a token when both are present', () => {
    expect(classifyRedirect('#access_token=abc&error=server_error', '').kind).toBe('error');
  });

  it('carries the admin portal hint through the round trip', () => {
    expect(classifyRedirect('#access_token=a', '?portal=admin').portal).toBe('admin');
  });

  it('ignores an unrecognised portal value rather than trusting it', () => {
    expect(classifyRedirect('#access_token=a', '?portal=root').portal).toBeUndefined();
    expect(classifyRedirect('#access_token=a', '?portal=../admin').portal).toBeUndefined();
  });
});

describe('buildRedirectTo', () => {
  /** Pitfall 1: build from the live origin, and only from a secure one. */
  it('accepts an https origin', () => {
    expect(buildRedirectTo('/auth/callback', 'https://system-e.com')).toBe(
      'https://system-e.com/auth/callback'
    );
  });

  it('accepts localhost during development', () => {
    expect(buildRedirectTo('/auth/callback', 'http://localhost:3000')).toBe(
      'http://localhost:3000/auth/callback'
    );
    expect(buildRedirectTo('/auth/callback', 'http://127.0.0.1:3000')).toBe(
      'http://127.0.0.1:3000/auth/callback'
    );
  });

  it('refuses a plain-http public origin', () => {
    expect(buildRedirectTo('/auth/callback', 'http://system-e.com')).toBeNull();
  });

  it('refuses a malformed or empty origin', () => {
    expect(buildRedirectTo('/auth/callback', 'not-a-url')).toBeNull();
    expect(buildRedirectTo('/auth/callback', '')).toBeNull();
  });

  /** Pitfall 7: an open redirect must not be constructible. */
  it('refuses a protocol-relative path that would leave the site', () => {
    expect(buildRedirectTo('//evil.test/steal', 'https://system-e.com')).toBeNull();
  });

  it('refuses a path that does not start with a slash', () => {
    expect(buildRedirectTo('auth/callback', 'https://system-e.com')).toBeNull();
    expect(buildRedirectTo('https://evil.test', 'https://system-e.com')).toBeNull();
  });

  it('drops any path already present on the origin', () => {
    // Only the origin is used, so a configured sub-path cannot smuggle in.
    expect(buildRedirectTo('/auth/callback', 'https://system-e.com/some/base')).toBe(
      'https://system-e.com/auth/callback'
    );
  });
});
