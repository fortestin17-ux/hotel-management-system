// B35 reproduction: pressing "reset seed data" while connected to the database.
// Does the user get any visible feedback (the error toast)?
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../src/components/common/ErrorToaster', () => ({ reportOperationError: toast }));
vi.mock('../src/services/supabaseClient', () => ({ isSupabaseConfigured: true, supabase: {} }));
vi.mock('../src/services/hotelRepository', () => ({
  loadSnapshot: vi.fn(async () => ({ properties: [], roomTypes: [], roomUnits: [], reservations: [] }))
}));

import { useHotelStore } from '../src/services/store';

beforeEach(() => { localStorage.clear(); toast.mockClear(); });

describe('B35 reproduction', () => {
  it('tells the user why when reset is pressed against the database', async () => {
    const { result } = renderHook(() => useHotelStore());
    await waitFor(() => expect(result.current.isRemote).toBe(true));
    let r: any;
    act(() => { r = result.current.resetToDefaultData(); });
    expect(r.success).toBe(false);
    expect(toast).toHaveBeenCalled();
  });
});
