/**
 * Hotel Management System - Supabase data access.
 *
 * The single place that reads and writes hotel business data. Every table
 * name comes from `tables.ts`, so nothing here can accidentally address
 * another Sample project's rows in the shared `public` schema.
 *
 * MONEY: the database stores integer cents; the domain model works in whole
 * AUD. Conversion happens here and nowhere else.
 *
 * WRITES: mutations go to Postgres first and only update local state after
 * the row comes back. A failed write therefore leaves the UI showing what the
 * database actually holds, rather than an optimistic value that never landed.
 */

import { supabase } from './supabaseClient';
import { TABLES, RPC } from './tables';
import {
  Property,
  RoomType,
  RoomUnit,
  Reservation,
  OptionalService,
  HousekeepingStatus,
  BookingStatus,
  PaymentStatus,
  BookingSource,
  PropertyType
} from '../types/hotel';
import {
  amenity_spa_wellness,
  dining_sample_restaurant,
  hero_coastal_resort,
  property_alpine_lodge,
  room_boutique_deluxe,
  room_ocean_suite,
  room_timber_chalet
} from '../assets/images';

const COASTAL_GALLERY = [
  hero_coastal_resort,
  room_ocean_suite,
  dining_sample_restaurant,
  amenity_spa_wellness,
  room_boutique_deluxe
];

const ALPINE_GALLERY = [
  property_alpine_lodge,
  room_timber_chalet,
  amenity_spa_wellness,
  room_boutique_deluxe
];

/** Stable bundled fallbacks for database rows that do not yet carry media URLs. */
export function propertyImageFallback(type?: string | null): string {
  return type === 'alpine_lodge' ? property_alpine_lodge : hero_coastal_resort;
}

export function propertyGalleryFallback(type?: string | null): string[] {
  return type === 'alpine_lodge' ? [...ALPINE_GALLERY] : [...COASTAL_GALLERY];
}

export function roomImageFallback(code?: string | null, category?: string | null): string {
  const value = `${code ?? ''} ${category ?? ''}`.toLowerCase();
  if (value.includes('timber') || value.includes('chalet') || value.includes('alpine')) {
    return room_timber_chalet;
  }
  if (value.includes('ocean') || value.includes('suite') || value.includes('ovr')) {
    return room_ocean_suite;
  }
  return room_boutique_deluxe;
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export const centsToAud = (cents: number | null | undefined): number =>
  Math.round((cents ?? 0) / 100);

export const audToCents = (aud: number | null | undefined): number =>
  Math.round((aud ?? 0) * 100);

// ---------------------------------------------------------------------------
// Booking source mapping (domain labels <-> database enum)
// ---------------------------------------------------------------------------

const SOURCE_TO_DB: Record<BookingSource, string> = {
  'Direct Website': 'direct_website',
  'Phone/Walk-in': 'walk_in',
  'Booking.com': 'booking_com',
  Expedia: 'expedia',
  Airbnb: 'airbnb'
};

const SOURCE_FROM_DB: Record<string, BookingSource> = {
  direct_website: 'Direct Website',
  phone: 'Phone/Walk-in',
  walk_in: 'Phone/Walk-in',
  booking_com: 'Booking.com',
  expedia: 'Expedia',
  airbnb: 'Airbnb'
};

// ---------------------------------------------------------------------------
// Row -> domain
// ---------------------------------------------------------------------------

/** '51824753556' -> '51 824 753 556'. Anything that is not 11 digits is returned unchanged. */
export function formatAbn(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const digits = raw.replace(/\s+/g, '');
  return /^\d{11}$/.test(digits)
    ? `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`
    : raw.trim();
}

function toProperty(r: any, org?: { abn?: unknown; legal_name?: unknown }): Property {
  return {
    id: r.id,
    organisationId: r.organisation_id ?? undefined,
    name: r.name,
    code: r.code,
    type: (r.type ?? 'boutique_hotel') as PropertyType,
    tagline: r.tagline ?? '',
    location: r.locality ?? '',
    address: r.address_line ?? '',
    state: r.state_code ?? '',
    timeZone: r.time_zone ?? 'Australia/Sydney',
    currency: 'AUD',
    description: r.description ?? '',
    heroImage: r.hero_image_url || propertyImageFallback(r.type),
    galleryImages: propertyGalleryFallback(r.type),
    rating: Number(r.rating ?? 0),
    reviewCount: r.review_count ?? 0,
    checkInTime: (r.check_in_time ?? '14:00').slice(0, 5),
    checkOutTime: (r.check_out_time ?? '10:00').slice(0, 5),
    phone: r.phone ?? '',
    email: r.email ?? '',
    abn: formatAbn(org?.abn),
    legalName: typeof org?.legal_name === 'string' && org.legal_name.trim() ? org.legal_name.trim() : undefined,
    amenities: []
  };
}

function toRoomType(r: any): RoomType {
  return {
    id: r.id,
    propertyId: r.property_id,
    name: r.name,
    code: r.code,
    category: (r.category ?? 'Deluxe') as RoomType['category'],
    description: r.description ?? '',
    basePriceAUD: centsToAud(r.base_rate_cents),
    maxAdults: r.max_adults ?? 2,
    maxChildren: r.max_children ?? 0,
    sizeSqm: r.size_sqm ?? 0,
    bedConfig: r.bed_config ?? {},
    amenities: [],
    image: r.image_url || roomImageFallback(r.code, r.category),
    totalUnitsCount: 0
  };
}

function toRoomUnit(r: any): RoomUnit {
  return {
    id: r.id,
    propertyId: r.property_id,
    roomTypeId: r.room_type_id,
    roomNumber: r.room_number,
    floor: r.floor ?? '',
    building: r.building ?? undefined,
    status: r.status as HousekeepingStatus,
    notes: r.notes ?? undefined,
    lastCleanedAt: r.last_cleaned_at ?? undefined
  };
}

function toReservation(r: any): Reservation {
  const guest = r.guest ?? {};
  return {
    id: r.id,
    referenceNumber: r.reference,
    propertyId: r.property_id,
    roomTypeId: r.room_type_id,
    roomUnitId: r.room_unit_id ?? '',
    guestName: guest.full_name ?? '',
    guestEmail: guest.email ?? '',
    guestPhone: guest.phone ?? '',
    guestCount: { adults: r.adults ?? 1, children: r.children ?? 0 },
    checkInDate: r.check_in,
    checkOutDate: r.check_out,
    totalNights: r.nights ?? 0,
    baseRatePerNightAUD: centsToAud(r.base_rate_cents),
    totalPriceAUD: centsToAud(r.total_amount_cents),
    depositPaidAUD: centsToAud(r.amount_paid_cents),
    paymentStatus: r.payment_status as PaymentStatus,
    bookingStatus: r.booking_status as BookingStatus,
    bookingSource: SOURCE_FROM_DB[r.source] ?? 'Direct Website',
    optionalServices: [],
    specialRequests: r.special_requests ?? undefined,
    notes: r.internal_notes ?? undefined,
    createdAt: r.created_at,
    checkedInAt: r.checked_in_at ?? undefined,
    checkedOutAt: r.checked_out_at ?? undefined,
    cancelledAt: r.cancelled_at ?? undefined,
    cancelReason: r.cancel_reason ?? undefined,
    cancellationFeeAUD: centsToAud(r.cancellation_fee_cents ?? 0)
  };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface RemoteSnapshot {
  properties: Property[];
  roomTypes: RoomType[];
  roomUnits: RoomUnit[];
  reservations: Reservation[];
}

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  return supabase;
}

/** PostgREST returns at most 1000 rows per request by default. */
export const RESERVATION_PAGE_SIZE = 1000;
/** Safety stop (50,000 bookings) so a runaway table cannot loop forever. */
export const RESERVATION_MAX_PAGES = 50;
/**
 * B34: the console loads open bookings plus every stay that ended in the last 548 days
 * (about 18 months, enough for a year-on-year report). Older history stays in the database
 * and in the finance ledger; it is no longer pulled into the browser on every load.
 */
export const RESERVATION_WINDOW_DAYS = 548;

/** The first day inside the window, as a date string `YYYY-MM-DD`. */
export function reservationWindowStart(now: Date = new Date(), days: number = RESERVATION_WINDOW_DAYS): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days));
  return d.toISOString().slice(0, 10);
}

/**
 * Reads a query page by page until everything has been read.
 * `fetchPage(from, to)` is an inclusive row range, as PostgREST `range()` uses.
 * It may also return `count`, the total row count (ask for it on the first page only).
 *
 * - The next page starts after the rows actually RECEIVED, so a server that caps a
 *   response below `pageSize` (PostgREST `max_rows`) cannot make rows get skipped.
 * - With a count, it keeps reading until it has the total, rather than trusting that
 *   a short page means "last page".
 * - A row whose `id` was already seen is dropped: a booking made between two page
 *   requests pushes rows down by one, so the last row of a page can come back first
 *   on the next.
 * Stops with an error, never with a silently truncated list.
 */
export async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count?: number | null }>,
  pageSize: number,
  maxPages: number
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  const seen = new Set<unknown>();
  let received = 0;
  let total: number | null = null;

  for (let page = 0; page < maxPages; page++) {
    const { data, error, count } = await fetchPage(received, received + pageSize - 1);
    if (error) return { data: all, error };
    if (total === null && typeof count === 'number') total = count;
    const rows = data ?? [];
    received += rows.length;
    for (const row of rows) {
      const id = (row as { id?: unknown } | null)?.id;
      if (id !== undefined && id !== null) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      all.push(row);
    }

    const done = total !== null ? received >= total || rows.length === 0 : rows.length < pageSize;
    if (done) {
      if (total !== null && received < total) {
        return { data: all, error: { message: `Loaded ${received} of ${total} reservations; refusing to show a partial list.` } };
      }
      return { data: all, error: null };
    }
  }
  return {
    data: all,
    error: { message: `More than ${maxPages * pageSize} reservations; refusing to show a partial list.` }
  };
}

/**
 * Loads everything the console and the website need in one pass.
 *
 * Reservations join the guest record so the UI keeps showing a name without a
 * second round trip. RLS decides which rows come back: a guest sees only their
 * own reservations, staff see their organisation's.
 */
export async function loadSnapshot(): Promise<RemoteSnapshot> {
  const db = requireClient();

  const [props, types, units, reservations] = await Promise.all([
    db.from(TABLES.properties).select('*').eq('is_active', true).order('name'),
    db.from(TABLES.roomTypes).select('*').eq('is_active', true).order('base_rate_cents'),
    db.from(TABLES.roomUnits).select('*').order('room_number'),
    // B34: this used to be `.limit(1000)`, which silently dropped every older
    // booking. Read all pages; `id` is a tiebreaker so rows that share a
    // created_at are neither skipped nor repeated between pages.
    fetchAllPages(
      (from, to) =>
        db
          .from(TABLES.reservations)
          // The exact total is requested on the first page only, to check nothing was missed.
          .select(`*, guest:${TABLES.guests}(full_name, email, phone)`, from === 0 ? { count: 'exact' } : undefined)
          // B34 window: still-open bookings always, finished ones only if recent.
          .or(`check_out.gte.${reservationWindowStart()},booking_status.in.(pending,confirmed,checked_in)`)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      RESERVATION_PAGE_SIZE,
      RESERVATION_MAX_PAGES
    )
  ]);

  for (const res of [props, types, units, reservations]) {
    if (res.error) throw new Error(res.error.message);
  }

  // B18: the ABN lives on the organisation, not in the invoice template. Read it
  // separately and tolerate failure (RLS lets only staff read organisations):
  // a missing ABN must never stop the app loading, and no ABN is printed then.
  const orgById = new Map<string, { abn?: unknown; legal_name?: unknown }>();
  try {
    const orgs = await db.from(TABLES.organisations).select('id, abn, legal_name');
    if (!orgs.error) for (const o of orgs.data ?? []) orgById.set(o.id, o);
  } catch {
    /* no ABN shown */
  }

  const roomTypes = (types.data ?? []).map(toRoomType);
  const roomUnits = (units.data ?? []).map(toRoomUnit);

  // `totalUnitsCount` is derived rather than stored, so it cannot drift.
  for (const rt of roomTypes) {
    rt.totalUnitsCount = roomUnits.filter(u => u.roomTypeId === rt.id).length;
  }

  return {
    properties: (props.data ?? []).map((p: any) => toProperty(p, orgById.get(p.organisation_id))),
    roomTypes,
    roomUnits,
    reservations: (reservations.data ?? []).map(toReservation)
  };
}

/** Server-side availability for a room type over a date range. */
export async function remoteAvailableUnitCount(
  propertyId: string,
  roomTypeId: string,
  checkIn: string,
  checkOut: string
): Promise<number> {
  const db = requireClient();
  const { data, error } = await db.rpc(RPC.availableUnitCount, {
    p_property_id: propertyId,
    p_room_type_id: roomTypeId,
    p_check_in: checkIn,
    p_check_out: checkOut
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export interface CreateReservationInput {
  propertyId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  totalPriceAUD: number;
  source: BookingSource;
  specialRequests?: string;
  /** What the client expects the extras to cost: only a check, the server prices them from its list. */
  extrasAUD?: number;
  /** Codes of the extras the guest picked (the hotel's price list, `property_extras`). */
  extraCodes?: string[];
  /** One key per click of "Book": a repeated request makes one booking (B12). */
  idempotencyKey?: string;
}

/** Postgres error codes the booking path translates into plain language. */
function describeBookingError(error: { code?: string; message?: string }): string {
  const msg = error.message ?? '';

  // Raised by create_reservation.
  if (msg.includes('no_availability')) {
    return 'Those dates have just sold out. Please choose another room or date.';
  }
  if (msg.includes('below_min_stay')) {
    return 'This room has a minimum stay requirement for those dates.';
  }
  if (msg.includes('above_max_stay')) {
    return 'That stay is longer than this room allows.';
  }
  if (msg.includes('invalid_stay')) {
    return 'Check-out date must be after check-in date.';
  }
  if (msg.includes('unknown_room_type')) {
    return 'That room is no longer offered.';
  }
  // 23505 = unique_violation (e.g. a duplicate room number within a property).
  if (error.code === '23505') {
    return 'That value already exists (for example, a room number already used at this property).';
  }
  // 23P01 = exclusion_violation: the overlap constraint caught a race that
  // slipped past the availability check.
  if (error.code === '23P01' || msg.includes('exclusion')) {
    return 'That room was taken a moment ago. Please try again.';
  }
  if (msg.includes('rate_limited')) return 'Too many bookings from this connection. Please try again in an hour, or call the hotel.';
  if (msg.includes('org_suspended')) return 'This hotel is not taking bookings or enquiries right now.';
  if (msg.includes('invalid_enquiry')) return 'Please check your name, email and message and try again.';
  if (msg.includes('unknown_extra') || msg.includes('invalid_extras')) {
    return 'One of the extras is no longer offered. Please review your choices and try again.';
  }
  if (msg.includes('refund_over_limit')) return 'This refund is over the limit the owner set for managers. The owner can approve it.';
  if (msg.includes('no_fee_to_waive')) return 'There is no cancellation fee left to waive.';
  if (msg.includes('price_changed')) return 'The price has changed. Please review the new total and try again.';
  if (msg.includes('too_many_unpaid')) return 'There are already two unpaid bookings for this email. Please pay or cancel one first.';
  if (msg.includes('check_in_in_past')) return 'The check-in date cannot be in the past.';
  if (msg.includes('too_far_ahead')) return 'Bookings open up to 365 days ahead.';
  if (msg.includes('change_not_offered')) return 'This booking can no longer be changed online. Please contact the hotel.';
  if (msg.includes('change_already_pending')) return 'A change request is already waiting for the hotel.';
  if (msg.includes('request_not_pending')) return 'That request has already been decided.';
  if (msg.includes('invalid_email')) return 'Enter a valid email address.';
  if (msg.includes('not_editable')) return 'This booking can no longer be edited.';
  if (msg.includes('wrong_room_type')) return 'That room is not of the type booked.';
  if (msg.includes('room_out_of_service')) return 'That room is out of service.';
  if (msg.includes('room_blocked')) return 'That room is blocked for maintenance on those dates.';
  if (msg.includes('room_not_assignable')) return 'A room can be assigned only before check-in.';
  if (msg.includes('reservations_no_overlapping_stay')) return 'That room is already taken for those dates.';
  if (msg.includes('nothing_owing')) return 'Nothing is owing on this booking.';
  if (msg.includes('balance_owing')) return 'A balance is still owing. Collect it first, or ask a manager or owner to approve the check-out.';
  if (msg.includes('not_checked_in')) return 'Only a guest who is checked in can be checked out.';
  if (msg.includes('reason_required')) return 'Please give a reason.';
  if (msg.includes('overpayment_owner_only')) return 'Only the owner can take a payment above the balance.';
  if (msg.includes('nothing_to_refund')) return 'There is no credit to refund on this booking.';
  if (msg.includes('exceeds_refundable')) return 'That is more than the credit held for this booking.';
  if (msg.includes('already_closed')) return 'This day has already been closed.';
  if (msg.includes('difference_needs_note')) return 'The count differs from the expected cash. Add a note to close the day.';
  if (msg.includes('day_in_future')) return 'A day that has not happened yet cannot be closed.';
  if (msg.includes('invalid_count')) return 'Enter the counted cash as zero or more.';
  if (msg.includes('exceeds_balance')) return 'That is more than the balance owing.';
  if (msg.includes('amount_must_be_positive')) return 'Enter a payment amount greater than zero.';
  if (msg.includes('fee_out_of_range')) return 'The cancellation fee cannot be negative or more than the booking total.';
  if (msg.includes('already_cancelled')) return 'This booking is already cancelled.';
  if (msg.includes('not_cancelled')) return 'The booking must be cancelled first.';
  if (msg.includes('no_show_too_early')) return 'A no-show can be confirmed only after check-out time on the day after arrival.';
  if (msg.includes('not_eligible_for_no_show')) return 'Only a booking that has not checked in can be marked as a no-show.';
  if (msg.includes('fee_already_set')) return 'A cancellation fee has already been recorded for this booking.';
  if (error.code === '42501' || msg.toLowerCase().includes('row-level security')) {
    return 'You do not have permission to make that change.';
  }
  return msg || 'The booking could not be completed.';
}

/**
 * Creates a reservation through the transactional RPC.
 *
 * Pricing, availability and stay rules are all re-evaluated server-side, so a
 * tampered payload cannot underpay or oversell. Returns the new row.
 */
export async function createReservationRemote(
  input: CreateReservationInput
): Promise<{ success: boolean; reservation?: Reservation; manageToken?: string; depositAUD?: number; error?: string }> {
  const db = requireClient();

  // The website books through create_booking: it needs no account, and it
  // hands back a one-time manage token because a visitor cannot read the row.
  if (input.source === 'Direct Website') {
    const { data, error } = await db.rpc('create_booking', {
      p_property_id: input.propertyId,
      p_room_type_id: input.roomTypeId,
      p_check_in: input.checkInDate,
      p_check_out: input.checkOutDate,
      p_adults: input.adults,
      p_children: input.children,
      p_guest_name: input.guestName,
      p_guest_email: input.guestEmail,
      p_guest_phone: (input.guestPhone ?? '').trim() || null,
      p_total_cents: audToCents(input.totalPriceAUD),
      p_special_requests: input.specialRequests ?? null,
      p_extras_cents: audToCents(input.extrasAUD ?? 0),
      p_idempotency_key: input.idempotencyKey ?? null,
      p_extra_codes: input.extraCodes?.length ? input.extraCodes : null
    });
    if (error) return { success: false, error: describeBookingError(error) };
    const r = data as { id: string; reference: string; total_cents: number; deposit_cents: number; manage_token: string | null };
    const nights = Math.max(0, Math.round((Date.parse(input.checkOutDate) - Date.parse(input.checkInDate)) / 86_400_000));
    const reservation: Reservation = {
      id: r.id,
      referenceNumber: r.reference,
      propertyId: input.propertyId,
      roomTypeId: input.roomTypeId,
      roomUnitId: '',
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      guestPhone: input.guestPhone ?? '',
      guestCount: { adults: input.adults, children: input.children },
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      totalNights: nights,
      baseRatePerNightAUD: nights > 0 ? centsToAud(r.total_cents) / nights : 0,
      totalPriceAUD: centsToAud(r.total_cents),
      depositPaidAUD: 0,
      paymentStatus: 'pending',
      bookingStatus: 'confirmed',
      bookingSource: 'Direct Website',
      optionalServices: [],
      specialRequests: input.specialRequests,
      createdAt: new Date().toISOString()
    };
    return { success: true, reservation, manageToken: r.manage_token ?? undefined, depositAUD: centsToAud(r.deposit_cents) };
  }

  const { data: newId, error } = await db.rpc(RPC.createReservation, {
    p_property_id: input.propertyId,
    p_room_type_id: input.roomTypeId,
    p_check_in: input.checkInDate,
    p_check_out: input.checkOutDate,
    p_adults: input.adults,
    p_children: input.children,
    p_guest_name: input.guestName,
    p_guest_email: input.guestEmail,
    p_guest_phone: (input.guestPhone ?? '').trim() || null,
    p_total_cents: audToCents(input.totalPriceAUD),
    p_source: SOURCE_TO_DB[input.source] ?? 'direct_website',
    p_special_requests: input.specialRequests ?? null,
    p_extras_cents: audToCents(input.extrasAUD ?? 0),
    p_idempotency_key: input.idempotencyKey ?? null,
    p_extra_codes: input.extraCodes?.length ? input.extraCodes : null
  });

  if (error) {
    return { success: false, error: describeBookingError(error) };
  }

  const { data: row, error: readError } = await db
    .from(TABLES.reservations)
    .select(`*, guest:${TABLES.guests}(full_name, email, phone)`)
    .eq('id', newId)
    .single();

  if (readError || !row) {
    // The booking exists; only the read-back failed.
    return { success: true };
  }

  return { success: true, reservation: toReservation(row) };
}

// ---------------------------------------------------------------------------
// Manage a booking by link (DEC-02): last name + check-in date prove who asks.
// ---------------------------------------------------------------------------

export interface ManagedBooking {
  reference: string;
  status: BookingStatus;
  source: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  roomTypeId: string;
  roomTypeName: string;
  propertyId: string;
  propertyName: string;
  timeZone: string;
  checkInTime: string;
  totalAUD: number;
  paidAUD: number;
  specialRequests?: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  cancelDeadline: string;
  late: boolean;
  feeIfCancelledAUD: number;
  cancellationFeeAUD: number;
  canCancel: boolean;
  canChange: boolean;
  pendingChange?: { id: string; newCheckIn: string; newCheckOut: string; newRoomTypeId: string; oldTotalAUD: number; newTotalAUD: number; note?: string };
  lastChange?: { status: 'accepted' | 'declined'; reason?: string };
}

export type ManageError = 'booking_not_found' | 'details_dont_match' | 'too_many_attempts';

function toManaged(b: any): ManagedBooking {
  return {
    reference: b.reference, status: b.status, source: b.source,
    checkIn: b.check_in, checkOut: b.check_out, nights: b.nights, adults: b.adults, children: b.children,
    roomTypeId: b.room_type_id, roomTypeName: b.room_type_name, propertyId: b.property_id, propertyName: b.property_name,
    timeZone: b.time_zone, checkInTime: b.check_in_time,
    totalAUD: centsToAud(b.total_cents), paidAUD: centsToAud(b.paid_cents),
    specialRequests: b.special_requests ?? undefined,
    guestName: b.guest_name ?? '', guestEmail: b.guest_email ?? '', guestPhone: b.guest_phone ?? '',
    cancelDeadline: b.cancel_deadline, late: !!b.late,
    feeIfCancelledAUD: centsToAud(b.fee_if_cancelled_cents), cancellationFeeAUD: centsToAud(b.cancellation_fee_cents),
    canCancel: !!b.can_cancel, canChange: !!b.can_change,
    pendingChange: b.pending_change ? {
      id: b.pending_change.id, newCheckIn: b.pending_change.new_check_in, newCheckOut: b.pending_change.new_check_out,
      newRoomTypeId: b.pending_change.new_room_type_id, oldTotalAUD: centsToAud(b.pending_change.old_total_cents),
      newTotalAUD: centsToAud(b.pending_change.new_total_cents), note: b.pending_change.note ?? undefined
    } : undefined,
    lastChange: b.last_change ? { status: b.last_change.status, reason: b.last_change.reason ?? undefined } : undefined
  };
}

export interface ManageProof { token: string; lastName: string; checkIn: string }
export type ManageResult = { ok: true; booking: ManagedBooking; feeAUD?: number; newTotalAUD?: number } | { ok: false; error: string; code?: ManageError };

async function manageCall(fn: string, proof: ManageProof, extra: Record<string, unknown> = {}): Promise<ManageResult> {
  const db = requireClient();
  const { data, error } = await db.rpc(fn, { p_token: proof.token, p_last_name: proof.lastName, p_check_in: proof.checkIn, ...extra });
  if (error) return { ok: false, error: describeBookingError(error) };
  const r = data as any;
  if (!r?.ok) {
    const code = r?.error as ManageError;
    const text = code === 'too_many_attempts' ? 'Too many wrong answers. Please wait 15 minutes and try again.'
      : code === 'booking_not_found' ? 'This link is not valid. Check that you copied all of it.'
      : 'The last name or check-in date does not match this booking.';
    return { ok: false, error: text, code };
  }
  return { ok: true, booking: toManaged(r.booking), feeAUD: r.fee_cents !== undefined ? centsToAud(r.fee_cents) : undefined,
           newTotalAUD: r.new_total_cents !== undefined ? centsToAud(r.new_total_cents) : undefined };
}

export const manageGetRemote = (p: ManageProof) => manageCall('manage_get', p);
export const manageUpdateRemote = (p: ManageProof, v: { phone: string; email: string; specialRequests: string }) =>
  manageCall('manage_update', p, { p_phone: v.phone, p_email: v.email, p_special_requests: v.specialRequests });
export const manageCancelRemote = (p: ManageProof, reason?: string) =>
  manageCall('manage_cancel', p, { p_reason: reason ?? null });
export const manageWithdrawChangeRemote = (p: ManageProof) => manageCall('manage_withdraw_change', p);
export const manageRequestChangeRemote = (p: ManageProof, v: { checkIn: string; checkOut: string; roomTypeId: string; adults: number; children: number; note?: string }) =>
  manageCall('manage_request_change', p, {
    p_new_check_in: v.checkIn, p_new_check_out: v.checkOut, p_new_room_type_id: v.roomTypeId,
    p_adults: v.adults, p_children: v.children, p_note: v.note ?? null
  });

/** The price the server will charge for a stay (DEC-05); the wizard shows it before the guest books. */
export async function quoteStayRemote(
  propertyId: string, roomTypeId: string, checkIn: string, checkOut: string
): Promise<{ totalAUD: number; depositAUD: number } | null> {
  const db = requireClient();
  const { data, error } = await db.rpc('quote_stay', {
    p_property_id: propertyId, p_room_type_id: roomTypeId, p_check_in: checkIn, p_check_out: checkOut
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return null;
  return { totalAUD: centsToAud(row.total_cents), depositAUD: centsToAud(row.deposit_cents) };
}

// ---- Staff: change requests and room assignment ---------------------------

export interface ChangeRequest {
  id: string;
  reservationId: string;
  newCheckIn: string;
  newCheckOut: string;
  newRoomTypeId: string;
  newAdults: number;
  newChildren: number;
  oldTotalAUD: number;
  newTotalAUD: number;
  note?: string;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn';
  decisionReason?: string;
  createdAt: string;
}

export async function listChangeRequestsRemote(status: ChangeRequest['status'] = 'pending'): Promise<ChangeRequest[]> {
  const db = requireClient();
  const { data, error } = await db
    .from('change_requests').select('*').eq('status', status).order('created_at', { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((c: any) => ({
    id: c.id, reservationId: c.reservation_id, newCheckIn: c.new_check_in, newCheckOut: c.new_check_out,
    newRoomTypeId: c.new_room_type_id, newAdults: c.new_adults, newChildren: c.new_children,
    oldTotalAUD: centsToAud(c.old_total_cents), newTotalAUD: centsToAud(c.new_total_cents),
    note: c.note ?? undefined, status: c.status, decisionReason: c.decision_reason ?? undefined, createdAt: c.created_at
  }));
}

export async function decideChangeRemote(id: string, accept: boolean, reason?: string): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('decide_change', { p_request: id, p_accept: accept, p_reason: reason ?? null });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

export interface GuestExportRow { fullName: string; email: string; phone: string; bookings: number; firstCheckIn: string; lastCheckIn: string; totalPaidAUD: number }

/** Owner only. Every call writes an audit row on the server (DEC-23). */
export async function exportGuestListRemote(propertyId: string): Promise<{ success: boolean; rows?: GuestExportRow[]; error?: string }> {
  const db = requireClient();
  const { data, error } = await db.rpc('export_guest_list', { p_property: propertyId });
  if (error) return { success: false, error: describeBookingError(error) };
  return {
    success: true,
    rows: (data ?? []).map((r: any) => ({
      fullName: r.full_name ?? '', email: r.email ?? '', phone: r.phone ?? '', bookings: r.bookings,
      firstCheckIn: r.first_check_in, lastCheckIn: r.last_check_in, totalPaidAUD: Number(r.total_spent_cents ?? 0) / 100
    }))
  };
}

/** 'active' or 'suspended' (the Sample hub can suspend a hotel). Null when it cannot be read. */
export async function organisationStatusRemote(organisationId: string): Promise<'active' | 'suspended' | null> {
  const db = requireClient();
  const { data, error } = await db.rpc('my_organisation_status', { p_org: organisationId });
  return !error && (data === 'active' || data === 'suspended') ? data : null;
}

/** DEC-03: the room type is sold; staff choose the room before or at check-in. */
export async function assignRoomRemote(reservationId: string, unitId: string | null): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = unitId
    ? await db.rpc('assign_room', { p_reservation: reservationId, p_unit: unitId })
    : await db.rpc('unassign_room', { p_reservation: reservationId });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: string;
  reservationId?: string;
  propertyId?: string;
  readAt?: string;
  createdAt: string;
}

/** Reads only the signed-in user's notifications; RLS enforces ownership. */
export async function listNotificationsRemote(limit = 20): Promise<AppNotification[]> {
  const db = requireClient();
  const { data, error } = await db
    .from(TABLES.notifications)
    .select('id,title,body,category,reservation_id,property_id,read_at,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []).map(row => ({
    id: row.id,
    title: row.title,
    body: row.body ?? '',
    category: row.category,
    reservationId: row.reservation_id ?? undefined,
    propertyId: row.property_id ?? undefined,
    readAt: row.read_at ?? undefined,
    createdAt: row.created_at
  }));
}

export async function markNotificationReadRemote(id: string): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from(TABLES.notifications)
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .is('read_at', null);
  if (error) throw error;
}

export async function markAllNotificationsReadRemote(): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from(TABLES.notifications)
    .update({ read_at: new Date().toISOString() })
    .is('read_at', null);
  if (error) throw error;
}

/** Realtime where enabled, with the AdminLayout polling as a reliable fallback. */
export function subscribeToNotifications(onChange: () => void): () => void {
  if (!supabase) return () => undefined;
  const db = supabase;
  const channel = db
    .channel('notifications')
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLES.notifications }, onChange)
    .subscribe();
  return () => { void db.removeChannel(channel); };
}

/** Fields of a reservation the application may change. */
export interface ReservationPatch {
  roomUnitId?: string;
  checkInDate?: string;
  checkOutDate?: string;
  roomTypeId?: string;
  bookingStatus?: BookingStatus;
  paymentStatus?: PaymentStatus;
  checkedInAt?: string;
  checkedOutAt?: string;
  specialRequests?: string;
  notes?: string;
}

export async function updateReservationRemote(
  id: string,
  patch: ReservationPatch
): Promise<{ success: boolean; reservation?: Reservation; error?: string }> {
  const db = requireClient();

  const row: Record<string, unknown> = {};
  if (patch.roomTypeId !== undefined) row.room_type_id = patch.roomTypeId;
  if (patch.roomUnitId !== undefined) row.room_unit_id = patch.roomUnitId || null;
  if (patch.checkInDate !== undefined) row.check_in = patch.checkInDate;
  if (patch.checkOutDate !== undefined) row.check_out = patch.checkOutDate;
  if (patch.bookingStatus !== undefined) {
    row.booking_status = patch.bookingStatus;
    // The DB requires cancelled_at to be set exactly when status is cancelled.
    row.cancelled_at = patch.bookingStatus === 'cancelled' ? new Date().toISOString() : null;
  }
  // payment_status is derived from payment rows by the database (C4); it is
  // never written from the client.
  if (patch.checkedInAt !== undefined) row.checked_in_at = patch.checkedInAt;
  if (patch.checkedOutAt !== undefined) row.checked_out_at = patch.checkedOutAt;
  if (patch.specialRequests !== undefined) row.special_requests = patch.specialRequests;
  if (patch.notes !== undefined) row.internal_notes = patch.notes;

  if (Object.keys(row).length === 0) return { success: true };

  const { data, error } = await db
    .from(TABLES.reservations)
    .update(row)
    .eq('id', id)
    .select(`*, guest:${TABLES.guests}(full_name, email, phone)`)
    .single();

  if (error) {
    return { success: false, error: describeBookingError(error) };
  }

  return { success: true, reservation: data ? toReservation(data) : undefined };
}

export async function updateRoomUnitStatusRemote(
  unitId: string,
  status: HousekeepingStatus,
  notes?: string
): Promise<{ success: boolean; roomUnit?: RoomUnit; error?: string }> {
  const db = requireClient();

  const row: Record<string, unknown> = { status };
  if (notes !== undefined) row.notes = notes;
  if (status === 'clean' || status === 'inspected') {
    row.last_cleaned_at = new Date().toISOString();
  }

  const { data, error } = await db
    .from(TABLES.roomUnits)
    .update(row)
    .eq('id', unitId)
    .select('*')
    .single();

  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true, roomUnit: data ? toRoomUnit(data) : undefined };
}

export async function updateRoomTypePriceRemote(
  roomTypeId: string,
  priceAUD: number
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db
    .from(TABLES.roomTypes)
    .update({ base_rate_cents: audToCents(priceAUD) })
    .eq('id', roomTypeId);

  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

export async function addRoomUnitRemote(
  unit: Omit<RoomUnit, 'id'>
): Promise<{ success: boolean; roomUnit?: RoomUnit; error?: string }> {
  const db = requireClient();

  const { data, error } = await db
    .from(TABLES.roomUnits)
    .insert({
      property_id: unit.propertyId,
      room_type_id: unit.roomTypeId,
      room_number: unit.roomNumber,
      floor: unit.floor || null,
      building: unit.building || null,
      status: unit.status,
      notes: unit.notes || null
    })
    .select('*')
    .single();

  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true, roomUnit: data ? toRoomUnit(data) : undefined };
}

/**
 * Records a payment through the ledger function. The database takes the
 * organisation from the booking itself (B05) and refuses amounts above the
 * balance owing. It also derives the booking's paid total and status.
 * No payment provider is configured, so this does not move money.
 */
export async function recordPaymentRemote(
  reservationId: string,
  amountAUD: number,
  method: string = 'card',
  /** Owner only: record more than the balance, with a reason. The excess is credit. */
  opts: { allowAboveBalance?: boolean; reason?: string } = {}
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('record_payment', {
    p_reservation: reservationId,
    p_amount_cents: audToCents(amountAUD),
    p_method: method,
    p_allow_above_balance: opts.allowAboveBalance ?? false,
    p_reason: opts.reason ?? null
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Settle Balance (B06): one ledger entry for exactly what is owing. */
export async function settleBalanceRemote(
  reservationId: string,
  method: string = 'manual'
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('settle_balance', { p_reservation: reservationId, p_method: method });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

export interface CancellationInput {
  feeAUD: number;
  refund: boolean;
  reason?: string;
}

/** The hotel's price list for optional extras, read through a function so a guest sees only that hotel's. */
export async function listExtrasRemote(propertyId: string): Promise<OptionalService[]> {
  const db = requireClient();
  const { data, error } = await db.rpc('property_extras', { p_property: propertyId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map(e => ({
    id: e.code,
    name: e.name,
    description: e.description ?? '',
    costAUD: centsToAud(e.cost_cents),
    perPerson: !!e.per_person,
    perNight: !!e.per_night
  }));
}

// ---------------------------------------------------------------------------
// Staff screen (owner), finance ledger (accounts) and housekeeping board
// ---------------------------------------------------------------------------

export interface StaffMember {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string;
  role: string;
  extraRole: string | null;
  isActive: boolean;
  isMasterOwner: boolean;
  propertyIds: string[];
}

export async function staffDirectoryRemote(): Promise<StaffMember[]> {
  const db = requireClient();
  const { data, error } = await db.rpc('staff_directory');
  if (error) throw new Error(describeBookingError(error));
  return ((data ?? []) as any[]).map(r => ({
    membershipId: r.membership_id,
    userId: r.user_id,
    email: r.email ?? '',
    fullName: r.full_name ?? '',
    role: r.role,
    extraRole: r.extra_role ?? null,
    isActive: !!r.is_active,
    isMasterOwner: !!r.is_master_owner,
    propertyIds: r.property_ids ?? []
  }));
}

type Outcome = { success: boolean; error?: string };
async function callOutcome(fn: string, args: Record<string, unknown>): Promise<Outcome> {
  const { error } = await requireClient().rpc(fn, args);
  return error ? { success: false, error: describeBookingError(error) } : { success: true };
}
export const setStaffPropertiesRemote = (membershipId: string, propertyIds: string[]) =>
  callOutcome('set_staff_properties', { p_membership: membershipId, p_properties: propertyIds });
export const setStaffDutiesRemote = (membershipId: string, role: string, extraRole: string | null) =>
  callOutcome('set_staff_duties', { p_membership: membershipId, p_role: role, p_extra: extraRole });
export const retireAdminRemote = (membershipId: string, newRole: 'manager' | 'owner') =>
  callOutcome('retire_admin', { p_membership: membershipId, p_new_role: newRole });
export const transferMasterOwnerRemote = (newOwnerUserId: string) =>
  callOutcome('transfer_master_owner', { p_new_owner_user: newOwnerUserId });

export interface LedgerRow {
  reference: string;
  checkIn: string;
  checkOut: string;
  bookingStatus: string;
  paymentStatus: string;
  totalAUD: number;
  paidAUD: number;
  feeAUD: number;
  balanceAUD: number;
}

/** The accounts view of money: no guest names or contacts, only amounts per booking reference. */
export async function financeLedgerRemote(propertyId: string, from: string, to: string): Promise<LedgerRow[]> {
  const { data, error } = await requireClient().rpc('finance_ledger', { p_property: propertyId, p_from: from, p_to: to });
  if (error) throw new Error(describeBookingError(error));
  return ((data ?? []) as any[]).map(r => ({
    reference: r.reference,
    checkIn: r.check_in,
    checkOut: r.check_out,
    bookingStatus: r.booking_status,
    paymentStatus: r.payment_status,
    totalAUD: centsToAud(r.total_cents),
    paidAUD: centsToAud(r.paid_cents),
    feeAUD: centsToAud(r.fee_cents),
    balanceAUD: centsToAud(r.balance_cents)
  }));
}

export interface BoardRow {
  roomUnitId: string;
  arriving: boolean;
  staying: boolean;
  leaving: boolean;
  guests: number;
}

/** What housekeeping sees of the bookings (DEC-19): arriving, staying, leaving and a head count. No names. */
export async function housekeepingBoardRemote(propertyId: string, date: string): Promise<BoardRow[]> {
  const { data, error } = await requireClient().rpc('housekeeping_board', { p_property: propertyId, p_date: date });
  if (error) throw new Error(describeBookingError(error));
  return ((data ?? []) as any[]).map(r => ({
    roomUnitId: r.room_unit_id,
    arriving: !!r.arriving,
    staying: !!r.staying,
    leaving: !!r.leaving,
    guests: r.guests ?? 0
  }));
}

/** Manager or owner: remove the fee from a cancelled or no-show booking, with a reason. */
export async function waiveCancellationFeeRemote(
  reservationId: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('waive_cancellation_fee', { p_reservation: reservationId, p_reason: reason });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Cancels a booking; staff also set the fee and refund, a guest's fee is always 0. */
export async function cancelReservationRemote(
  reservationId: string,
  input: CancellationInput
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('cancel_reservation', {
    p_reservation: reservationId,
    p_fee_cents: audToCents(input.feeAUD),
    p_refund: input.refund,
    p_reason: input.reason ?? null
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Staff: set the fee / refund on a booking the guest already cancelled. */
export async function applyCancellationRemote(
  reservationId: string,
  input: CancellationInput
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('apply_cancellation', {
    p_reservation: reservationId,
    p_fee_cents: audToCents(input.feeAUD),
    p_refund: input.refund,
    p_reason: input.reason ?? null
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Manager or owner: confirm a no-show (the stay is released, the fee is saved and invoiced). */
export async function markNoShowRemote(
  reservationId: string,
  input: CancellationInput
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('mark_no_show', {
    p_reservation: reservationId,
    p_fee_cents: audToCents(input.feeAUD),
    p_refund: input.refund,
    p_reason: input.reason ?? null
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Check a guest out. With a balance owing only a manager or owner may, and must give a reason (DEC-04). */
export async function checkOutRemote(
  reservationId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('check_out', { p_reservation: reservationId, p_reason: reason ?? null });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Manager or owner: return money held above what is owed (overpayment credit). */
export async function refundCreditRemote(
  reservationId: string,
  amountAUD: number | null,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('refund_credit', {
    p_reservation: reservationId,
    p_amount_cents: amountAUD === null ? null : audToCents(amountAUD),
    p_reason: reason
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Manager refund limit per booking in AUD (DEC-20). Null when none is set or it cannot be read. */
export async function managerRefundLimitRemote(organisationId: string): Promise<number | null> {
  const db = requireClient();
  const { data, error } = await db.from(TABLES.organisations).select('manager_refund_limit_cents').eq('id', organisationId).maybeSingle();
  const cents = (data as { manager_refund_limit_cents?: number | null } | null)?.manager_refund_limit_cents;
  return !error && typeof cents === 'number' ? centsToAud(cents) : null;
}

/** Owner only. Null clears the limit (a manager may then refund any amount). */
export async function setManagerRefundLimitRemote(
  organisationId: string,
  limitAUD: number | null
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('set_manager_refund_limit', {
    p_org: organisationId,
    p_cents: limitAUD === null ? null : audToCents(limitAUD)
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** The legal name and ABN printed on tax invoices (B18). Staff can read them; empty when unset. */
export async function organisationDetailsRemote(organisationId: string): Promise<{ legalName: string; abn: string }> {
  const db = requireClient();
  const { data, error } = await db.from(TABLES.organisations).select('legal_name, abn').eq('id', organisationId).maybeSingle();
  const row = (!error ? data : null) as { legal_name?: string | null; abn?: string | null } | null;
  return { legalName: row?.legal_name ?? '', abn: formatAbn(row?.abn) ?? '' };
}

/** Owner only (DEC-22). An empty ABN clears it; otherwise it must be 11 digits (spaces allowed). */
export async function setOrganisationDetailsRemote(
  organisationId: string,
  legalName: string,
  abn: string
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('set_organisation_details', {
    p_org: organisationId,
    p_legal_name: legalName,
    p_abn: abn
  });
  if (error) return { success: false, error: error.message?.includes('invalid_abn') ? 'invalid_abn' : describeBookingError(error) };
  return { success: true };
}

export const OLDER_SEARCH_LIMIT = 100;

/**
 * Staff: look up bookings that ended before the console's 548-day window (B34). Read-only.
 * Filters: a booking reference (part of it) and/or a check-out date range. Returns at most
 * OLDER_SEARCH_LIMIT rows, newest first; `more` is true when there were more than that.
 */
export async function searchOlderReservationsRemote(
  filters: { reference?: string; from?: string; to?: string },
  now: Date = new Date()
): Promise<{ rows: Reservation[]; more: boolean }> {
  const db = requireClient();
  let q = db.from(TABLES.reservations)
    .select(`*, guest:${TABLES.guests}(full_name, email, phone)`)
    .lt('check_out', reservationWindowStart(now))
    .order('check_out', { ascending: false })
    .limit(OLDER_SEARCH_LIMIT + 1);
  const ref = filters.reference?.trim().replace(/[%,()]/g, '');
  if (ref) q = q.ilike('reference', `%${ref}%`);
  if (filters.from) q = q.gte('check_out', filters.from);
  if (filters.to) q = q.lte('check_out', filters.to);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const all = (data ?? []).map(toReservation);
  return { rows: all.slice(0, OLDER_SEARCH_LIMIT), more: all.length > OLDER_SEARCH_LIMIT };
}

export interface EnquiryInput {
  propertyId: string;
  kind: 'contact' | 'dining';
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message?: string;
  partySize?: number;
  preferredDate?: string;
}

/** A visitor's enquiry (Contact page or "Request a table"). Saved against the hotel; the desk sees it in the console. */
export async function submitEnquiryRemote(input: EnquiryInput): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('submit_enquiry', {
    p_property_id: input.propertyId,
    p_kind: input.kind,
    p_name: input.name,
    p_email: input.email,
    p_phone: input.phone?.trim() || null,
    p_subject: input.subject?.trim() || null,
    p_message: input.message?.trim() || null,
    p_party_size: input.partySize ?? null,
    p_preferred_date: input.preferredDate || null
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

export interface EnquiryRow {
  id: string; kind: 'contact' | 'dining'; name: string; email: string; phone: string; subject: string;
  message: string; partySize: number | null; preferredDate: string | null; status: 'new' | 'done'; createdAt: string;
}

/** Staff (front desk, manager, owner): the hotel's enquiries, newest first. */
export async function listEnquiriesRemote(propertyId: string): Promise<EnquiryRow[]> {
  const db = requireClient();
  const { data, error } = await db.from('enquiries')
    .select('id, kind, name, email, phone, subject, message, party_size, preferred_date, status, created_at')
    .eq('property_id', propertyId).order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map(e => ({
    id: e.id, kind: e.kind, name: e.name, email: e.email, phone: e.phone ?? '', subject: e.subject ?? '',
    message: e.message ?? '', partySize: e.party_size ?? null, preferredDate: e.preferred_date ?? null,
    status: e.status, createdAt: e.created_at
  }));
}

export async function setEnquiryStatusRemote(id: string, done: boolean): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('set_enquiry_status', { p_id: id, p_done: done });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

export interface ExtraRow { id: string; code: string; name: string; description: string; costAUD: number; perPerson: boolean; perNight: boolean; isActive: boolean }

/** Staff: every extra of the organisation, including switched-off ones (owner or manager may change them). */
export async function listExtrasAdminRemote(organisationId: string): Promise<ExtraRow[]> {
  const db = requireClient();
  const { data, error } = await db.from('extras')
    .select('id, code, name, description, cost_cents, per_person, per_night, is_active')
    .eq('organisation_id', organisationId).order('created_at');
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map(e => ({
    id: e.id, code: e.code, name: e.name, description: e.description ?? '',
    costAUD: centsToAud(e.cost_cents), perPerson: !!e.per_person, perNight: !!e.per_night, isActive: !!e.is_active
  }));
}

/** Owner or manager: change the price or switch an extra on or off. The booking price is always read from this table. */
export async function updateExtraRemote(
  id: string,
  patch: { costAUD?: number; isActive?: boolean }
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const row: Record<string, unknown> = {};
  if (patch.costAUD !== undefined) row.cost_cents = audToCents(patch.costAUD);
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  const { data, error } = await db.from('extras').update(row).eq('id', id).select('id');
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0) return { success: false, error: 'Only an owner or manager can change extras.' };
  return { success: true };
}

export interface DayClose { date: string; expectedAUD: number; countedAUD: number; differenceAUD: number; note?: string }

/** Cash expected in the drawer for a business date (cash payments less cash refunds, hotel time zone). */
export async function dayCashExpectedRemote(
  propertyId: string,
  date: string
): Promise<{ success: boolean; expectedAUD?: number; error?: string }> {
  const db = requireClient();
  const { data, error } = await db.rpc('day_cash_expected', { p_property: propertyId, p_date: date });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true, expectedAUD: Number(data ?? 0) / 100 };
}

/** The saved close for a date, if there is one. */
export async function fetchDayCloseRemote(propertyId: string, date: string): Promise<DayClose | null> {
  const db = requireClient();
  const { data } = await db
    .from('day_closes')
    .select('business_date, expected_cash_cents, counted_cash_cents, difference_cents, note')
    .eq('property_id', propertyId)
    .eq('business_date', date)
    .maybeSingle();
  if (!data) return null;
  return {
    date: data.business_date,
    expectedAUD: data.expected_cash_cents / 100,
    countedAUD: data.counted_cash_cents / 100,
    differenceAUD: data.difference_cents / 100,
    note: data.note ?? undefined
  };
}

/** Manager or owner: record the counted cash and close the day (once per day). */
export async function closeDayRemote(
  propertyId: string,
  date: string,
  countedAUD: number,
  note?: string
): Promise<{ success: boolean; error?: string }> {
  const db = requireClient();
  const { error } = await db.rpc('close_day', {
    p_property: propertyId, p_date: date, p_counted_cents: audToCents(countedAUD), p_note: note ?? null
  });
  if (error) return { success: false, error: describeBookingError(error) };
  return { success: true };
}

/** Re-reads one reservation, for refreshing after a trigger-driven change. */
export async function refetchReservation(id: string): Promise<Reservation | null> {
  const db = requireClient();
  const { data, error } = await db
    .from(TABLES.reservations)
    .select(`*, guest:${TABLES.guests}(full_name, email, phone)`)
    .eq('id', id)
    .single();

  if (error || !data) return null;
  return toReservation(data);
}
