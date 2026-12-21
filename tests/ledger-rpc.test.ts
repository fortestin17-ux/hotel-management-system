// B05/B06/B18 online path: the browser calls the ledger functions and never
// sends an organisation id or writes money columns itself.
import { describe, it, expect, vi } from 'vitest';

const calls: Array<{ url: string; method: string; body: any }> = [];
vi.mock('../src/services/supabaseClient', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://fake.local', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    }
  });
  return { supabase: client, isSupabaseConfigured: true, STAFF_MEMBERSHIP_TABLE: 'staff_memberships' };
});

import { recordPaymentRemote, settleBalanceRemote, cancelReservationRemote, applyCancellationRemote } from '../src/services/hotelRepository';

describe('ledger RPC calls', () => {
  it('B05: record payment sends the booking id and cents only, no organisation', async () => {
    calls.length = 0;
    const r = await recordPaymentRemote('res-1', 200.5, 'manual');
    expect(r.success).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/rpc/record_payment');
    expect(calls[0].body).toEqual({ p_reservation: 'res-1', p_amount_cents: 20050, p_method: 'manual', p_allow_above_balance: false, p_reason: null });
  });
  it('DEC-04: an owner-approved payment above the balance sends the flag and the reason', async () => {
    calls.length = 0;
    await recordPaymentRemote('res-1', 500, 'cash', { allowAboveBalance: true, reason: 'Prepaid extras' });
    expect(calls[0].body).toEqual({ p_reservation: 'res-1', p_amount_cents: 50000, p_method: 'cash', p_allow_above_balance: true, p_reason: 'Prepaid extras' });
  });
  it('B06: settle balance is one call with no amount (the database works it out)', async () => {
    calls.length = 0;
    await settleBalanceRemote('res-1');
    expect(calls[0].url).toContain('/rpc/settle_balance');
    expect(calls[0].body).toEqual({ p_reservation: 'res-1', p_method: 'manual' });
  });
  it('B18: cancel sends the fee in cents and the refund choice', async () => {
    calls.length = 0;
    await cancelReservationRemote('res-1', { feeAUD: 200, refund: true, reason: 'Late' });
    expect(calls[0].url).toContain('/rpc/cancel_reservation');
    expect(calls[0].body).toEqual({ p_reservation: 'res-1', p_fee_cents: 20000, p_refund: true, p_reason: 'Late' });
    calls.length = 0;
    await applyCancellationRemote('res-1', { feeAUD: 0, refund: false });
    expect(calls[0].url).toContain('/rpc/apply_cancellation');
  });
});
