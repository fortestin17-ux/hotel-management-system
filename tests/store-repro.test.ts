// B34 reproduction: 2503 reservations exist; how many does loadSnapshot return?
// The fake mimics PostgREST: every response is capped at 1000 rows (max-rows).
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/services/supabaseClient', () => {
  const SERVER_MAX_ROWS = 1000;
  const all = Array.from({ length: 2503 }, (_, i) => ({
    id: `r${String(i).padStart(5, '0')}`, reference: `VEL-${i}`, property_id: 'p', room_type_id: 't', room_unit_id: null,
    check_in: '2027-01-01', check_out: '2027-01-02', nights: 1, base_rate_cents: 100, total_amount_cents: 100,
    amount_paid_cents: 0, payment_status: 'pending', booking_status: 'confirmed', source: 'direct_website',
    created_at: new Date(2026, 0, 1, 0, 0, 2503 - i).toISOString(), guest: null
  }));
  class Q {
    private orders: Array<[string, boolean]> = []; private lim = Infinity; private rng: [number, number] | null = null;
    constructor(private table: string) {}
    select() { return this; } eq() { return this; }
    or(filter: string) { (globalThis as any).__lastOrFilter = filter; return this; }
    order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending !== false]); return this; }
    limit(n: number) { this.lim = n; return this; }
    range(a: number, b: number) { this.rng = [a, b]; return this; }
    then(res: any, rej: any) {
      let rows: any[] = this.table.includes('reservations') ? [...all] : [];
      for (const [c, asc] of [...this.orders].reverse()) rows.sort((x, y) => (x[c] < y[c] ? -1 : x[c] > y[c] ? 1 : 0) * (asc ? 1 : -1));
      if (this.rng) rows = rows.slice(this.rng[0], this.rng[1] + 1);
      rows = rows.slice(0, Math.min(this.lim, SERVER_MAX_ROWS));
      return Promise.resolve({ data: rows, error: null }).then(res, rej);
    }
  }
  return { isSupabaseConfigured: true, supabase: { from: (t: string) => new Q(t) } };
});

import { loadSnapshot } from '../src/services/hotelRepository';

describe('B34 reproduction', () => {
  it('loadSnapshot returns all 2503 reservations, not just the newest 1000', async () => {
    const snap = await loadSnapshot();
    console.log('REPRO B34: reservations returned =', snap.reservations.length, 'of 2503');
    expect(snap.reservations.length).toBe(2503);
    expect(new Set(snap.reservations.map(r => r.id)).size).toBe(2503);
  });

  it('asks the database for the 548-day window, and keeps open bookings whatever their age', async () => {
    await loadSnapshot();
    const f = (globalThis as any).__lastOrFilter as string;
    expect(f).toMatch(/^check_out\.gte\.\d{4}-\d{2}-\d{2},booking_status\.in\.\(pending,confirmed,checked_in\)$/);
  });
});
