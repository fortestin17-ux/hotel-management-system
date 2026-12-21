// Regression test for B31. Run against the pre-fix code, the 'TWO organisations' case returns null
// (staff_memberships allows one row per user per organisation, and the old maybeSingle() lookup
// errored on 2 rows, so the user was denied). Uses the real supabase-js client with a fake network layer.
import { describe, it, expect, vi } from 'vitest';

// Real supabase-js client + a fake network layer that behaves like PostgREST:
// it returns whatever membership rows the scenario provides.
let rows: Array<Record<string, unknown>> = [];
vi.mock('../src/services/supabaseClient', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('http://fake.local', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async () =>
        new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
  });
  return { supabase: client, isSupabaseConfigured: true, STAFF_MEMBERSHIP_TABLE: 'staff_memberships' };
});

import { resolveStaffMembership } from '../src/services/authContext';

const row = (role: string, org: string) => ({ role, organisation_id: org, is_active: true });

describe('B31 staff in several organisations', () => {
  it('control: staff in ONE organisation is resolved', async () => {
    rows = [row('reception', 'org-A')];
    expect(await resolveStaffMembership('user-1')).toEqual({ role: 'reception', organizationId: 'org-A' });
  });

  it('staff in TWO organisations is resolved (not denied)', async () => {
    rows = [row('reception', 'org-A'), row('manager', 'org-B')];
    const result = await resolveStaffMembership('user-1');
    expect(result).not.toBeNull();
    expect(result?.role).toBe('manager');
  });
});

describe('B31 organisation picker', () => {
  it('honours the organisation the person chose, with the role held there', async () => {
    rows = [row('owner', 'org-A'), row('reception', 'org-B')];
    expect(await resolveStaffMembership('user-1', 'org-B')).toEqual({ role: 'reception', organizationId: 'org-B' });
  });
  it('falls back to the most privileged organisation when the choice is unknown', async () => {
    rows = [row('owner', 'org-A'), row('reception', 'org-B')];
    expect(await resolveStaffMembership('user-1', 'org-ZZ')).toEqual({ role: 'owner', organizationId: 'org-A' });
  });
  it('ranks accounts above housekeeping and below front desk', async () => {
    rows = [row('housekeeping', 'org-A'), row('accounts', 'org-B')];
    expect((await resolveStaffMembership('user-1'))?.role).toBe('accounts');
  });
  it('lists every organisation for the picker', async () => {
    const { listStaffOrganisations } = await import('../src/services/authContext');
    rows = [{ role: 'owner', organisation_id: 'org-A' }, { role: 'manager', organisation_id: 'org-B' }];
    const list = await listStaffOrganisations('user-1');
    expect(list.map(o => o.id).sort()).toEqual(['org-A', 'org-B']);
  });
});
