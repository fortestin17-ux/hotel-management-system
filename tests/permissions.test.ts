import { describe, it, expect } from 'vitest';
import { can, canView, visibleModules, AdminModule, ModuleAction } from '../src/services/permissions';
import { UserRole } from '../src/types/hotel';

const ALL_MODULES: AdminModule[] = [
  'dashboard', 'calendar', 'reservations', 'frontdesk', 'rooms', 'properties',
  'guests', 'housekeeping', 'maintenance', 'pricing', 'payments', 'reports',
  'staff', 'settings', 'audit'
];
const ALL_ACTIONS: ModuleAction[] = ['view', 'create', 'edit', 'delete'];

describe('RBAC — privileged roles', () => {
  it('grants owner and admin every action on every module', () => {
    for (const role of ['owner', 'admin'] as UserRole[]) {
      for (const m of ALL_MODULES) {
        for (const a of ALL_ACTIONS) {
          expect(can(role, m, a), `${role} ${m}.${a}`).toBe(true);
        }
      }
    }
  });
});

describe('RBAC — a customer has no administrative surface', () => {
  it('denies every module and action to the customer role', () => {
    for (const m of ALL_MODULES) {
      for (const a of ALL_ACTIONS) {
        expect(can('customer', m, a), `customer ${m}.${a}`).toBe(false);
      }
    }
  });

  it('reports no visible modules for a customer', () => {
    expect(visibleModules('customer')).toEqual([]);
  });
});

describe('RBAC — housekeeping is confined to its own work', () => {
  /**
   * A room attendant has no business reason to read guest bookings or
   * revenue. This is the check that keeps the console's financial and guest
   * data away from the housekeeping role.
   */
  it('denies housekeeping any access to guest, money and reporting modules', () => {
    const forbidden: AdminModule[] = [
      'reservations', 'calendar', 'frontdesk', 'guests',
      'payments', 'pricing', 'reports', 'staff', 'settings', 'audit', 'properties'
    ];
    for (const m of forbidden) {
      for (const a of ALL_ACTIONS) {
        expect(can('housekeeping', m, a), `housekeeping must not ${a} ${m}`).toBe(false);
      }
    }
  });

  it('lets housekeeping view and update its own queue', () => {
    expect(can('housekeeping', 'housekeeping', 'view')).toBe(true);
    expect(can('housekeeping', 'housekeeping', 'edit')).toBe(true);
    expect(can('housekeeping', 'maintenance', 'create')).toBe(true);
    expect(can('housekeeping', 'rooms', 'view')).toBe(true);
  });

  it('does not let housekeeping create or delete rooms', () => {
    expect(can('housekeeping', 'rooms', 'create')).toBe(false);
    expect(can('housekeeping', 'rooms', 'delete')).toBe(false);
  });

  it('exposes only its own modules in the menu', () => {
    expect(visibleModules('housekeeping')).toEqual(['rooms', 'housekeeping', 'maintenance']);
  });
});

describe('RBAC — reception', () => {
  it('can run the front desk and take bookings', () => {
    expect(can('reception', 'frontdesk', 'create')).toBe(true);
    expect(can('reception', 'reservations', 'create')).toBe(true);
    expect(can('reception', 'reservations', 'edit')).toBe(true);
    expect(can('reception', 'guests', 'edit')).toBe(true);
  });

  it('cannot delete a reservation or a guest record', () => {
    expect(can('reception', 'reservations', 'delete')).toBe(false);
    expect(can('reception', 'guests', 'delete')).toBe(false);
  });

  it('can read payments but not record or amend them', () => {
    expect(can('reception', 'payments', 'view')).toBe(true);
    expect(can('reception', 'payments', 'create')).toBe(true); // DEC-11: desk takes payments
    expect(can('reception', 'payments', 'edit')).toBe(false); // no refund / edit
    expect(can('reception', 'payments', 'delete')).toBe(false);
  });

  it('cannot reach revenue reporting, pricing, staff or settings', () => {
    expect(canView('reception', 'reports')).toBe(false);
    expect(canView('reception', 'pricing')).toBe(false);
    expect(canView('reception', 'staff')).toBe(false);
    expect(canView('reception', 'settings')).toBe(false);
  });
});

describe('RBAC — manager', () => {
  it('can run operations and read reports', () => {
    expect(can('manager', 'reservations', 'delete')).toBe(true);
    expect(can('manager', 'housekeeping', 'delete')).toBe(true);
    expect(can('manager', 'reports', 'view')).toBe(true);
    expect(can('manager', 'pricing', 'edit')).toBe(true);
  });

  it('cannot alter staff access or system settings', () => {
    expect(can('manager', 'staff', 'edit')).toBe(false);
    expect(can('manager', 'staff', 'create')).toBe(false);
    expect(can('manager', 'settings', 'edit')).toBe(false);
  });

  it('cannot delete audit history', () => {
    expect(can('manager', 'audit', 'delete')).toBe(false);
  });
});

describe('RBAC — defensive behaviour', () => {
  it('denies undefined, null and unknown roles', () => {
    expect(can(undefined, 'dashboard', 'view')).toBe(false);
    expect(can(null, 'dashboard', 'view')).toBe(false);
    expect(can('nonsense' as UserRole, 'dashboard', 'view')).toBe(false);
    expect(canView(undefined, 'settings')).toBe(false);
  });

  it('denies an unknown module for an otherwise scoped role', () => {
    expect(can('reception', 'nonexistent' as AdminModule, 'view')).toBe(false);
  });

  it('never implies a write from a read', () => {
    // Every role that can only view a module must not be able to mutate it.
    const roles: UserRole[] = ['manager', 'reception', 'housekeeping'];
    for (const role of roles) {
      for (const m of ALL_MODULES) {
        // DEC-11 exception: front desk takes payments (create) but cannot edit one.
        if (role === 'reception' && m === 'payments') continue;
        if (can(role, m, 'view') && !can(role, m, 'edit')) {
          expect(can(role, m, 'create'), `${role} ${m}`).toBe(false);
          expect(can(role, m, 'delete'), `${role} ${m}`).toBe(false);
        }
      }
    }
  });

  it('returns visible modules in stable menu order', () => {
    const mods = visibleModules('manager');
    const expectedOrder = ALL_MODULES.filter(m => mods.includes(m));
    expect(mods).toEqual(expectedOrder);
  });
});

describe('RBAC — C12 managers have no Staff or Settings module (DEC-01)', () => {
  it('manager cannot even view Staff or Settings', () => {
    expect(canView('manager', 'staff')).toBe(false);
    expect(canView('manager', 'settings')).toBe(false);
    expect(visibleModules('manager')).not.toContain('staff');
    expect(visibleModules('manager')).not.toContain('settings');
  });
  it('owner still has both', () => {
    expect(canView('owner', 'staff')).toBe(true);
    expect(canView('owner', 'settings')).toBe(true);
  });
});

describe('RBAC — accounts is read-only finance (Q10)', () => {
  it('views payments and reports only', () => {
    expect(visibleModules('accounts' as UserRole)).toEqual(['payments', 'reports']);
  });
  it('can never create, edit or delete', () => {
    for (const m of ALL_MODULES) for (const a of ['create', 'edit', 'delete'] as ModuleAction[]) {
      expect(can('accounts' as UserRole, m, a), `accounts ${m}.${a}`).toBe(false);
    }
  });
  it('sees no bookings, guests or rooms', () => {
    for (const m of ['reservations', 'guests', 'frontdesk', 'calendar', 'housekeeping'] as AdminModule[]) {
      expect(canView('accounts' as UserRole, m)).toBe(false);
    }
  });
});

describe('a second duty', () => {
  it('adds the second duty to the person\'s own role only, and can be cleared', async () => {
    const { setExtraDuty } = await import('../src/services/permissions');
    expect(can('reception', 'reports', 'view')).toBe(false);
    setExtraDuty('reception', 'accounts');
    expect(can('reception', 'reports', 'view')).toBe(true);      // accounts right, through the second duty
    expect(can('reception', 'payments', 'create')).toBe(true);   // own right kept
    expect(can('housekeeping', 'reports', 'view')).toBe(false);  // someone else's role is not affected
    expect(can('reception', 'staff', 'edit')).toBe(false);       // nothing beyond the two duties
    setExtraDuty(null, null);
    expect(can('reception', 'reports', 'view')).toBe(false);
  });
});
