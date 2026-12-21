import { describe, it, expect } from 'vitest';
import { validateBasePriceAUD, MAX_BASE_PRICE_AUD } from '../src/services/store';
import { fetchAllPages, reservationWindowStart, RESERVATION_WINDOW_DAYS } from '../src/services/hotelRepository';

describe('B25 base price validation', () => {
  it('accepts ordinary prices', () => {
    expect(validateBasePriceAUD(1)).toBeNull();
    expect(validateBasePriceAUD(289.5)).toBeNull();
    expect(validateBasePriceAUD(MAX_BASE_PRICE_AUD)).toBeNull();
  });

  it('rejects zero, negative, NaN, infinite and oversized prices', () => {
    for (const bad of [0, -5, NaN, Infinity, -Infinity, MAX_BASE_PRICE_AUD + 1, 5e9]) {
      expect(validateBasePriceAUD(bad), String(bad)).toEqual(expect.any(String));
    }
  });
});

describe('B34 fetchAllPages', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => i);
  const source = (total: number) => async (from: number, to: number) => ({
    data: rows(total).slice(from, to + 1),
    error: null
  });

  it('returns every row across several pages, not just the first page', async () => {
    const res = await fetchAllPages(source(2503), 1000, 50);
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(2503);
    expect(res.data[0]).toBe(0);
    expect(res.data[2502]).toBe(2502);
  });

  it('handles a total that is an exact multiple of the page size', async () => {
    const res = await fetchAllPages(source(2000), 1000, 50);
    expect(res.data).toHaveLength(2000);
    expect(res.error).toBeNull();
  });

  it('handles an empty table and a single short page', async () => {
    expect((await fetchAllPages(source(0), 1000, 50)).data).toHaveLength(0);
    expect((await fetchAllPages(source(7), 1000, 50)).data).toHaveLength(7);
  });

  it('asks for inclusive, contiguous ranges', async () => {
    const seen: Array<[number, number]> = [];
    await fetchAllPages(async (from, to) => {
      seen.push([from, to]);
      return { data: rows(1000).slice(0, to - from + 1), error: from >= 2000 ? null : null };
    }, 1000, 3).catch(() => undefined);
    expect(seen).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('reports an error mid-way instead of returning a partial list as complete', async () => {
    const res = await fetchAllPages(async (from) =>
      from === 0 ? { data: rows(1000), error: null } : { data: null, error: { message: 'boom' } }, 1000, 50);
    expect(res.error).toEqual({ message: 'boom' });
  });

  it('refuses to return a silently truncated list when the safety cap is hit', async () => {
    const res = await fetchAllPages(async () => ({ data: rows(1000), error: null }), 1000, 3);
    expect(res.error?.message).toMatch(/refusing to show a partial list/);
  });
});

describe('B34 date window', () => {
  it('starts 548 days back, on a calendar date', () => {
    expect(RESERVATION_WINDOW_DAYS).toBe(548);
    expect(reservationWindowStart(new Date('2026-12-16T10:00:00Z'))).toBe('2025-06-16');
  });
  it('handles a month and year boundary', () => {
    expect(reservationWindowStart(new Date('2026-01-01T00:00:00Z'), 1)).toBe('2025-12-31');
  });
});
