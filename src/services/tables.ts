/**
 * Physical table and function names. Every table reference in the application
 * must come from this map; a literal table name elsewhere is a bug.
 */

export const TABLES = {
  organisations: 'organisations',
  properties: 'properties',
  staffMemberships: 'staff_memberships',
  customerProfiles: 'customer_profiles',
  loginUsernames: 'login_usernames',
  guests: 'guests',
  roomTypes: 'room_types',
  roomUnits: 'room_units',
  amenities: 'amenities',
  roomTypeAmenities: 'room_type_amenities',
  propertyAmenities: 'property_amenities',
  ratePlans: 'rate_plans',
  seasonalRates: 'seasonal_rates',
  availabilityRestrictions: 'availability_restrictions',
  maintenanceBlocks: 'maintenance_blocks',
  reservationHolds: 'reservation_holds',
  reservations: 'reservations',
  payments: 'payments',
  refunds: 'refunds',
  invoices: 'invoices',
  housekeepingTasks: 'housekeeping_tasks',
  notifications: 'notifications',
  auditLogs: 'audit_logs'
} as const;

/** Database functions, same suffix rule. */
export const RPC = {
  createReservation: 'create_reservation',
  availableUnitCount: 'available_unit_count',
  resolveLoginIdentifier: 'resolve_login_identifier'
} as const;

export type TableKey = keyof typeof TABLES;
