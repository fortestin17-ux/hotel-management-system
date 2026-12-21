import { describe, it, expect } from 'vitest';
import { checkHubRequest, hmacHex, safeEqual } from '../supabase/functions/_shared/hubSignature';
import { renderEmail, aud, manageUrl } from '../supabase/functions/_shared/emailTemplates';

const secret = 'shared-secret';
const body = JSON.stringify({ event_id: 'e1', type: 'org.provisioned', hub_org_id: 'h1' });
const now = Date.UTC(2026, 11, 17, 3, 0, 0);

describe('hub webhook checks', () => {
  it('accepts a correct signature on a fresh timestamp', async () => {
    const sig = await hmacHex(secret, body);
    expect(await checkHubRequest({ rawBody: body, signature: sig, timestamp: String(now / 1000), secret, nowMs: now })).toEqual({ ok: true });
    expect((await checkHubRequest({ rawBody: body, signature: 'sha256=' + sig.toUpperCase(), timestamp: String(now), secret, nowMs: now })).ok).toBe(true);
  });
  it('refuses a wrong signature, a changed body and a wrong secret', async () => {
    const sig = await hmacHex(secret, body);
    expect(await checkHubRequest({ rawBody: body, signature: '0'.repeat(64), timestamp: String(now / 1000), secret, nowMs: now })).toMatchObject({ ok: false, status: 401, reason: 'bad_signature' });
    expect(await checkHubRequest({ rawBody: body + ' ', signature: sig, timestamp: String(now / 1000), secret, nowMs: now })).toMatchObject({ ok: false, reason: 'bad_signature' });
    expect(await checkHubRequest({ rawBody: body, signature: sig, timestamp: String(now / 1000), secret: 'other', nowMs: now })).toMatchObject({ ok: false, reason: 'bad_signature' });
  });
  it('refuses an old or future timestamp (replay)', async () => {
    const sig = await hmacHex(secret, body);
    expect(await checkHubRequest({ rawBody: body, signature: sig, timestamp: String(now / 1000 - 600), secret, nowMs: now })).toMatchObject({ ok: false, reason: 'stale' });
    expect(await checkHubRequest({ rawBody: body, signature: sig, timestamp: String(now / 1000 + 600), secret, nowMs: now })).toMatchObject({ ok: false, reason: 'stale' });
  });
  it('refuses missing headers, a bad timestamp and an empty secret', async () => {
    const sig = await hmacHex(secret, body);
    expect(await checkHubRequest({ rawBody: body, signature: null, timestamp: '1', secret, nowMs: now })).toMatchObject({ ok: false, status: 400 });
    expect(await checkHubRequest({ rawBody: body, signature: sig, timestamp: 'abc', secret, nowMs: now })).toMatchObject({ ok: false, reason: 'bad_timestamp' });
    expect(await checkHubRequest({ rawBody: body, signature: sig, timestamp: String(now / 1000), secret: '', nowMs: now })).toMatchObject({ ok: false });
  });
  it('safeEqual compares whole strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

const data = {
  reference: 'VEL-AB12CD34', guest_name: 'Ann Smith', property_name: 'Seaside', room_type_name: 'Ocean Suite',
  check_in: '2027-03-10', check_out: '2027-03-12', total_cents: 80000, deposit_cents: 40000, paid_cents: 40000, fee_cents: 0,
  time_zone: 'Australia/Sydney', cancel_deadline: '2027-03-08T03:00:00Z', hotel_email: 'desk@seaside.example', manage_token: 'tok/+ 1'
};

describe('emails', () => {
  it('booking email: facts, deposit, deadline in hotel time, an escaped manage link', () => {
    const m = renderEmail('booking_received', data, 'https://book.example/');
    expect(m.subject).toBe('Booking VEL-AB12CD34 at Seaside');
    expect(m.text).toContain('$800.00');
    expect(m.text).toContain('$400.00');
    expect(m.text).toMatch(/Free cancellation until 8 Mar 2027, 2:00 pm AEDT/);
    expect(m.text).toContain('https://book.example/customer/manage/tok%2F%2B%201');
    expect(m.text).toContain('desk@seaside.example');
  });
  it('cancel email: fee and refund', () => {
    const free = renderEmail('booking_cancelled', data, 'https://x');
    expect(free.text).toContain('No cancellation fee');
    expect(free.text).toContain('$400.00 will be refunded');
    const late = renderEmail('booking_cancelled', { ...data, fee_cents: 40000 }, 'https://x');
    expect(late.text).toContain('A cancellation fee of $400.00');
    expect(late.text).not.toContain('will be refunded');
  });
  it('change email: accepted and declined with reason', () => {
    expect(renderEmail('change_decided', { ...data, decision: 'accepted' }, 'https://x').subject).toMatch(/^Change accepted/);
    const d = renderEmail('change_decided', { ...data, decision: 'declined', reason: 'Fully booked' }, 'https://x');
    expect(d.text).toContain('Reason: Fully booked');
    expect(d.text).toContain('stays as it was');
  });
  it('html escapes guest-supplied text', () => {
    const m = renderEmail('booking_received', { ...data, guest_name: '<script>alert(1)</script>' }, 'https://x');
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
  });
  it('unknown kinds fail loudly; helpers behave', () => {
    expect(() => renderEmail('nope', data, 'https://x')).toThrow(/unknown_email_kind/);
    expect(aud(12345)).toBe('$123.45');
    expect(manageUrl('https://x///', 'a b')).toBe('https://x/customer/manage/a%20b');
  });
});
