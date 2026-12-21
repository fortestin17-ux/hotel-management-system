// Review of the B34 paging fix (hardened) and the B35 top-bar reset button.
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, render, screen } from '@testing-library/react';
import React from 'react';
import { fetchAllPages } from '../src/services/hotelRepository';
import { useHotelStore } from '../src/services/store';
import { Navbar } from '../src/components/common/Navbar';

type Row = { id: string };
const table = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));

/** A fake PostgREST table: `serverCap` is the server's max_rows, `count` is returned on the first page. */
const server = (rows: Row[], serverCap = Infinity, withCount = true) => async (from: number, to: number) => ({
  data: rows.slice(from, Math.min(to + 1, from + serverCap)),
  error: null,
  count: withCount && from === 0 ? rows.length : null
});

describe('B34 paging is robust, not just a higher limit', () => {
  it('reads every row when the server caps responses below the page size', async () => {
    // page size 1000, but the server only ever returns 500 per request
    const res = await fetchAllPages(server(table(1700), 500), 1000, 50);
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1700);
    expect(new Set(res.data.map(r => r.id)).size).toBe(1700);
  });

  it('WITHOUT a count, the same capped server is silently cut short (why the count is requested)', async () => {
    const res = await fetchAllPages(server(table(1700), 500, false), 1000, 50);
    expect(res.data.length).toBeLessThan(1700);
  });

  it('drops a duplicate when a new booking shifts rows between two page requests', async () => {
    const before = table(2200);
    let calls = 0;
    const res = await fetchAllPages(async (from, to) => {
      calls++;
      // after the first page, a new booking arrives at the top: everything moves down one
      const rows = calls === 1 ? before : [{ id: 'new' }, ...before];
      return { data: rows.slice(from, to + 1), error: null, count: from === 0 ? 2200 : null };
    }, 1000, 50);
    const ids = res.data.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);       // no duplicate bookings
    expect(ids).toHaveLength(2200);                   // and none of the original bookings lost
    expect(ids).toContain('r0');
    expect(ids).toContain('r2199');
  });

  it('errors instead of returning a partial list when the rows stop short of the total', async () => {
    const res = await fetchAllPages(async (from) =>
      from === 0 ? { data: table(1000), error: null, count: 2500 } : { data: [], error: null, count: null }, 1000, 50);
    expect(res.error?.message).toMatch(/Loaded 1000 of 2500/);
  });

  it('still behaves for small tables and for rows without ids', async () => {
    expect((await fetchAllPages(server(table(7)), 1000, 50)).data).toHaveLength(7);
    const nums = async (from: number, to: number) => ({ data: [1, 2, 3].slice(from, to + 1), error: null });
    expect((await fetchAllPages(nums, 1000, 50)).data).toEqual([1, 2, 3]);
  });
});

describe('B35 top-bar reset button', () => {
  beforeEach(() => { localStorage.clear(); });
  const renderBar = (isRemote: boolean) => {
    const { result } = renderHook(() => useHotelStore());
    render(<Navbar store={{ ...result.current, isRemote }} onOpenArchDocs={() => {}} />);
  };

  it('is offered with the offline dataset', () => {
    renderBar(false);
    expect(screen.queryByTitle('Reset Seeded Demo Data')).not.toBeNull();
  });
  it('is hidden when a database is connected, where it can only fail', () => {
    renderBar(true);
    expect(screen.queryByTitle('Reset Seeded Demo Data')).toBeNull();
  });
});
