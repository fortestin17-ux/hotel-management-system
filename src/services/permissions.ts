/**
 * Hotel Management System - Role Based Access Control.
 *
 * Authorisation is decided on a (role, module, action) triple rather than per
 * account, so adding a staff member never requires a code change.
 *
 * IMPORTANT: these checks drive the user interface only. They decide which
 * navigation entries and controls are rendered. They are NOT a security
 * boundary - the authoritative enforcement lives in Postgres Row Level
 * Security policies (see supabase/migrations/). A caller who bypasses the UI
 * still cannot read or write rows that RLS denies.
 */

import { UserRole } from '../types/hotel';

export type AdminModule =
  | 'dashboard'
  | 'calendar'
  | 'reservations'
  | 'frontdesk'
  | 'rooms'
  | 'properties'
  | 'guests'
  | 'housekeeping'
  | 'maintenance'
  | 'pricing'
  | 'payments'
  | 'reports'
  | 'staff'
  | 'settings'
  | 'audit';

export type ModuleAction = 'view' | 'create' | 'edit' | 'delete';

const ALL: ModuleAction[] = ['view', 'create', 'edit', 'delete'];
const VIEW_ONLY: ModuleAction[] = ['view'];
const VIEW_EDIT: ModuleAction[] = ['view', 'edit'];
const VIEW_CREATE_EDIT: ModuleAction[] = ['view', 'create', 'edit'];

type Matrix = Partial<Record<AdminModule, ModuleAction[]>>;

/**
 * Owner and admin hold full control. Operational roles are scoped to the
 * modules they actually work in - a housekeeper has no reason to read revenue.
 */
const ROLE_MATRIX: Record<UserRole, Matrix | 'all'> = {
  owner: 'all',
  admin: 'all',

  manager: {
    dashboard: VIEW_ONLY,
    calendar: ALL,
    reservations: ALL,
    frontdesk: ALL,
    rooms: VIEW_CREATE_EDIT,
    properties: VIEW_ONLY,
    guests: VIEW_CREATE_EDIT,
    housekeeping: ALL,
    maintenance: ALL,
    pricing: VIEW_EDIT,
    payments: VIEW_CREATE_EDIT,
    reports: VIEW_ONLY,
    // C12 / DEC-01: managers have no Staff or Settings module at all; only owners do.
    audit: VIEW_ONLY
  },

  // Q10: the bookkeeper views payments, invoices and financial reports. No bookings, guests or edits.
  accounts: {
    payments: VIEW_ONLY,
    reports: VIEW_ONLY
  },

  reception: {
    dashboard: VIEW_ONLY,
    calendar: VIEW_CREATE_EDIT,
    reservations: VIEW_CREATE_EDIT,
    frontdesk: VIEW_CREATE_EDIT,
    rooms: VIEW_ONLY,
    guests: VIEW_CREATE_EDIT,
    housekeeping: VIEW_ONLY,
    maintenance: VIEW_CREATE_EDIT,
    // DEC-11: front desk takes payments (view + create). It cannot edit or
    // refund one, and cannot mark a booking paid except by recording a payment.
    payments: ['view', 'create']
  },

  housekeeping: {
    housekeeping: VIEW_EDIT,
    rooms: VIEW_ONLY,
    maintenance: VIEW_CREATE_EDIT
  },

  // A customer has no administrative surface whatsoever.
  customer: {}
};

/**
 * Returns true when `role` may perform `action` on `module`.
 */
export function can(role: UserRole | undefined | null, module: AdminModule, action: ModuleAction): boolean {
  if (!role) return false;
  if (roleAllows(role, module, action)) return true;
  // A second duty (for example front desk and accounts) adds that duty's rights to the person's own role only.
  return Boolean(extraDuty && extraDuty.role === role && roleAllows(extraDuty.extra, module, action));
}

function roleAllows(role: UserRole, module: AdminModule, action: ModuleAction): boolean {
  const matrix = ROLE_MATRIX[role];
  if (matrix === undefined) return false;
  if (matrix === 'all') return true;
  const allowed = matrix[module];
  return Boolean(allowed && allowed.includes(action));
}

let extraDuty: { role: UserRole; extra: UserRole } | null = null;

/**
 * Sets the signed-in person's second duty (or clears it). Like everything in this file it only
 * decides what the screen shows; the database checks the same duty through `has_org_role`.
 */
export function setExtraDuty(role: UserRole | undefined | null, extra: UserRole | undefined | null): void {
  extraDuty = role && extra && extra !== role ? { role, extra } : null;
}

/** Convenience helper for navigation rendering. */
export function canView(role: UserRole | undefined | null, module: AdminModule): boolean {
  return can(role, module, 'view');
}

/**
 * The modules a role may open, in menu order. Used to pick a safe landing
 * module for staff whose role cannot view the default dashboard.
 */
export function visibleModules(role: UserRole | undefined | null): AdminModule[] {
  const order: AdminModule[] = [
    'dashboard',
    'calendar',
    'reservations',
    'frontdesk',
    'rooms',
    'properties',
    'guests',
    'housekeeping',
    'maintenance',
    'pricing',
    'payments',
    'reports',
    'staff',
    'settings',
    'audit'
  ];
  return order.filter(m => canView(role, m));
}
