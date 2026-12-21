import { Reservation, RoomUnit, SeasonalRatePlan } from '../types/hotel';

/**
 * Hotel Management System - Accommodation booking engine.
 *
 * DATE MODEL
 * ----------
 * All stay dates are plain calendar dates in 'YYYY-MM-DD' form. A night is
 * identified by the date it begins on, check-in is INCLUSIVE and check-out is
 * EXCLUSIVE, so a 12th->14th stay occupies the nights of the 12th and 13th.
 *
 * Calendar dates are parsed and compared as civil dates, never as instants.
 * `new Date('2026-07-04')` is parsed by JavaScript as UTC midnight, but
 * `.getDay()`/`.getDate()` then report the value in the *viewer's* local zone.
 * For any viewer west of UTC that shifts the day backwards, which previously
 * applied Friday/Saturday weekend pricing to the wrong nights. Parsing into
 * explicit year/month/day components removes the ambiguity entirely, so a stay
 * prices identically in Sydney, Perth and London, and is unaffected by
 * Australian daylight-saving transitions.
 */

/** Parses 'YYYY-MM-DD' into civil date parts. Returns null when malformed. */
export function parseCivilDate(dateStr: string): { y: number; m: number; d: number } | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;

  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;

  // Reject impossible civil dates such as 2026-02-30.
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return null;
  }

  return { y, m, d };
}

/** Days since the epoch for a civil date; timezone independent. */
function civilDayNumber(dateStr: string): number | null {
  const parts = parseCivilDate(dateStr);
  if (!parts) return null;
  return Math.floor(Date.UTC(parts.y, parts.m - 1, parts.d) / 86_400_000);
}

/**
 * Day of week for a calendar date. 0 = Sunday ... 6 = Saturday.
 * Computed from the civil date, so it does not drift with the viewer's zone.
 */
export function civilDayOfWeek(dateStr: string): number | null {
  const parts = parseCivilDate(dateStr);
  if (!parts) return null;
  return new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay();
}

/** Adds `days` to a calendar date and returns 'YYYY-MM-DD'. */
export function addDays(dateStr: string, days: number): string {
  const parts = parseCivilDate(dateStr);
  if (!parts) return dateStr;
  const next = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + days));
  return next.toISOString().slice(0, 10);
}

/**
 * Calculates number of nights between check-in and check-out.
 * Check-in is inclusive, check-out is exclusive.
 */
export function calculateNights(checkInDateStr: string, checkOutDateStr: string): number {
  const inDay = civilDayNumber(checkInDateStr);
  const outDay = civilDayNumber(checkOutDateStr);
  if (inDay === null || outDay === null) return 0;
  const nights = outDay - inDay;
  return nights > 0 ? nights : 0;
}

/**
 * Determines if two date ranges overlap as half-open night intervals.
 * Range 1: [start1, end1), Range 2: [start2, end2)
 *
 * Back-to-back stays therefore do not collide: one guest checking out on the
 * 14th and the next checking in on the 14th share no night.
 */
export function datesOverlap(start1: string, end1: string, start2: string, end2: string): boolean {
  return start1 < end2 && end1 > start2;
}

/** Reservation states that no longer hold inventory. */
const RELEASING_STATUSES = new Set(['cancelled', 'no_show']);

/**
 * Reservations that still hold a physical room for part of the range.
 *
 * A reservation with no assigned room unit still consumes inventory of its room
 * type. Availability checks that keyed only on `roomUnitId` ignored those rows
 * entirely, which allowed a room type to be oversold.
 */
export function heldReservations(
  reservations: Reservation[],
  excludeReservationId?: string
): Reservation[] {
  return reservations.filter(res => {
    if (res.id === excludeReservationId) return false;
    return !RELEASING_STATUSES.has(res.bookingStatus);
  });
}

/**
 * Checks if a specific physical room unit is free for the given dates.
 *
 * `roomUnits` is optional but recommended: when supplied, a unit that is out of
 * service is reported unavailable regardless of its reservation history.
 */
export function isRoomUnitAvailable(
  roomUnitId: string,
  checkInDate: string,
  checkOutDate: string,
  reservations: Reservation[],
  excludeReservationId?: string,
  roomUnits?: RoomUnit[]
): boolean {
  if (!roomUnitId) return false;
  if (calculateNights(checkInDate, checkOutDate) <= 0) return false;

  if (roomUnits) {
    const unit = roomUnits.find(u => u.id === roomUnitId);
    // Unknown or blocked rooms are never bookable.
    if (!unit || unit.status === 'out_of_service') return false;
  }

  return !heldReservations(reservations, excludeReservationId).some(res => {
    if (res.roomUnitId !== roomUnitId) return false;
    return datesOverlap(checkInDate, checkOutDate, res.checkInDate, res.checkOutDate);
  });
}

/**
 * Returns the physical room units of a room type that are free for the range.
 */
export function getAvailableRoomUnits(
  propertyId: string,
  roomTypeId: string,
  checkInDate: string,
  checkOutDate: string,
  roomUnits: RoomUnit[],
  reservations: Reservation[],
  excludeReservationId?: string
): RoomUnit[] {
  if (calculateNights(checkInDate, checkOutDate) <= 0) return [];

  const unitsForType = roomUnits.filter(
    u => u.propertyId === propertyId && u.roomTypeId === roomTypeId && u.status !== 'out_of_service'
  );

  const held = heldReservations(reservations, excludeReservationId);

  // Reservations of this room type that overlap the range but have no room
  // assigned yet. Each one still consumes one unit of this type's inventory.
  const unassignedOverlapping = held.filter(
    res =>
      !res.roomUnitId &&
      res.propertyId === propertyId &&
      res.roomTypeId === roomTypeId &&
      datesOverlap(checkInDate, checkOutDate, res.checkInDate, res.checkOutDate)
  ).length;

  const physicallyFree = unitsForType.filter(unit =>
    isRoomUnitAvailable(unit.id, checkInDate, checkOutDate, held, excludeReservationId, roomUnits)
  );

  // Withhold one free unit per unassigned reservation so the same inventory is
  // not promised twice.
  return unassignedOverlapping > 0 ? physicallyFree.slice(unassignedOverlapping) : physicallyFree;
}

/**
 * Number of bookable units of a room type for a date range.
 */
export function countAvailableUnits(
  propertyId: string,
  roomTypeId: string,
  checkInDate: string,
  checkOutDate: string,
  roomUnits: RoomUnit[],
  reservations: Reservation[],
  excludeReservationId?: string
): number {
  return getAvailableRoomUnits(
    propertyId,
    roomTypeId,
    checkInDate,
    checkOutDate,
    roomUnits,
    reservations,
    excludeReservationId
  ).length;
}

/**
 * Price calculation engine with weekend multipliers & GST (10% Australian Tax).
 */
export interface PricingBreakdown {
  nights: number;
  baseNightRateAUD: number;
  subtotalNightsAUD: number;
  weekendSurchargeAUD: number;
  seasonalSurchargeAUD: number;
  optionalServicesAUD: number;
  grossTotalAUD: number;
  /** GST component already contained in grossTotalAUD (Australian prices are tax-inclusive). */
  gstAmountAUD: number;
  /** grossTotalAUD excluding the GST component. */
  netTotalAUD: number;
  /** DEC-04: the deposit is the first night (with its own weekend / seasonal surcharge), never more than the total. */
  depositRequiredAUD: number;
}

/** Weekend nights are those beginning on a Friday or Saturday. */
export const WEEKEND_SURCHARGE_RATE = 0.15;
/** Australian GST is 1/11th of a tax-inclusive amount. */
const GST_DIVISOR = 11;

export function calculatePriceBreakdown(
  basePriceAUD: number,
  checkInDateStr: string,
  checkOutDateStr: string,
  optionalServicesTotal: number = 0,
  seasonalMultiplier: number = 1.0,
  /** B22: plans for THIS room type; the best multiplier covering each night applies. */
  seasonalPlans: SeasonalRatePlan[] = []
): PricingBreakdown {
  const nights = calculateNights(checkInDateStr, checkOutDateStr);

  if (nights <= 0) {
    const gross = optionalServicesTotal;
    const gst = Math.round(gross / GST_DIVISOR);
    return {
      nights: 0,
      baseNightRateAUD: basePriceAUD,
      subtotalNightsAUD: 0,
      weekendSurchargeAUD: 0,
      seasonalSurchargeAUD: 0,
      optionalServicesAUD: optionalServicesTotal,
      grossTotalAUD: gross,
      gstAmountAUD: gst,
      netTotalAUD: gross - gst,
      depositRequiredAUD: gross
    };
  }

  let subtotalNights = 0;
  let weekendSurcharge = 0;
  let seasonalSurcharge = 0;
  let firstNight = 0;

  for (let i = 0; i < nights; i++) {
    const nightDate = addDays(checkInDateStr, i);
    const dayOfWeek = civilDayOfWeek(nightDate);

    subtotalNights += basePriceAUD;

    let nightMultiplier = seasonalMultiplier;
    for (const plan of seasonalPlans) {
      if (nightDate >= plan.startDate && nightDate <= plan.endDate && plan.multiplier > nightMultiplier) {
        nightMultiplier = plan.multiplier;
      }
    }
    let nightPrice = basePriceAUD;
    if (nightMultiplier > 1.0) {
      seasonalSurcharge += basePriceAUD * (nightMultiplier - 1.0);
      nightPrice += basePriceAUD * (nightMultiplier - 1.0);
    }

    // 5 = Friday, 6 = Saturday
    if (dayOfWeek === 5 || dayOfWeek === 6) {
      weekendSurcharge += basePriceAUD * WEEKEND_SURCHARGE_RATE;
      nightPrice += basePriceAUD * WEEKEND_SURCHARGE_RATE;
    }
    if (i === 0) firstNight = nightPrice;
  }

  const roomTotal = subtotalNights + weekendSurcharge + seasonalSurcharge;
  const grossTotal = Math.round(roomTotal + optionalServicesTotal);

  const gstAmount = Math.round(grossTotal / GST_DIVISOR);
  const netTotal = grossTotal - gstAmount;
  const depositRequired = Math.min(grossTotal, Math.round(firstNight));

  return {
    nights,
    baseNightRateAUD: basePriceAUD,
    subtotalNightsAUD: subtotalNights,
    weekendSurchargeAUD: Math.round(weekendSurcharge),
    seasonalSurchargeAUD: Math.round(seasonalSurcharge),
    optionalServicesAUD: optionalServicesTotal,
    grossTotalAUD: grossTotal,
    gstAmountAUD: gstAmount,
    netTotalAUD: netTotal,
    depositRequiredAUD: depositRequired
  };
}

/**
 * Calculates operational PMS metrics for a property on a given date.
 */
export interface PropertyMetrics {
  totalRooms: number;
  availableRoomsToday: number;
  occupiedRoomsToday: number;
  outOfServiceCount: number;
  dirtyCount: number;
  occupancyRatePct: number;
  todayArrivalsCount: number;
  todayDeparturesCount: number;
  /** Lifetime contract value of every reservation that still holds inventory. */
  totalRevenueAUD: number;
  /**
   * Revenue recognised for the nights from the 1st of `todayStr`'s month up to
   * and including `todayStr`. Each stay's value is apportioned per night, so a
   * booking straddling a month boundary contributes only its in-month nights.
   */
  mtdRevenueAUD: number;
  /** Average Daily Rate: room revenue divided by nights sold. */
  adrAUD: number;
  /** Revenue Per Available Room for the single day `todayStr`. */
  revParAUD: number;
  pendingPaymentCount: number;
  /**
   * Month-to-date revenue against the same elapsed days of the previous month,
   * as a percentage. Null when the prior period earned nothing, because a
   * change from zero has no defined percentage.
   */
  revenueChangePct: number | null;
  /**
   * Occupancy on `todayStr` against the same weekday seven days earlier, in
   * percentage points. Null when no rooms were sellable a week ago.
   */
  occupancyChangePct: number | null;
}

/** Per-night value of a stay, used to apportion revenue across its nights. */
function nightlyValueAUD(res: Reservation): number {
  return res.totalNights > 0 ? res.totalPriceAUD / res.totalNights : 0;
}

/** True when the stay covers the night that begins on `dateStr`. */
function coversNight(res: Reservation, dateStr: string): boolean {
  return res.checkInDate <= dateStr && res.checkOutDate > dateStr;
}

/**
 * Revenue apportioned to the nights in [fromStr, toStr], both inclusive.
 * Iterating nights rather than whole stays is what keeps a month boundary
 * honest; summing `totalPriceAUD` would credit a whole stay to one month.
 */
function revenueForNights(reservations: Reservation[], fromStr: string, toStr: string): number {
  if (fromStr > toStr) return 0;
  let total = 0;
  for (const res of reservations) {
    const nightly = nightlyValueAUD(res);
    if (nightly === 0) continue;
    const start = res.checkInDate > fromStr ? res.checkInDate : fromStr;
    // checkOutDate is exclusive, and toStr is inclusive.
    const endExclusive = res.checkOutDate <= toStr ? res.checkOutDate : addDays(toStr, 1);
    const nights = calculateNights(start, endExclusive);
    total += nightly * nights;
  }
  return total;
}

/**
 * Rooms occupied on a past, present or future night. Unlike the in-house
 * count this ignores booking status beyond release, because a guest who has
 * since checked out still occupied the room on the nights they stayed.
 */
function roomsOccupiedOnNight(reservations: Reservation[], dateStr: string): number {
  return reservations.filter(res => coversNight(res, dateStr)).length;
}

/** One day of the operational trend series. */
export interface DailyPerformancePoint {
  /** 'YYYY-MM-DD' — the date the night begins on. */
  date: string;
  /** 0 = Sunday ... 6 = Saturday, for weekday labelling. */
  dayOfWeek: number;
  revenueAUD: number;
  occupancyPct: number;
}

/**
 * Real revenue and occupancy for the `days` nights ending on `endDateStr`,
 * oldest first. This replaces the fixed Mon-Sun figures the overview chart
 * previously drew, which were illustrative values unrelated to the property.
 */
export function computeDailyPerformance(
  propertyId: string,
  endDateStr: string,
  days: number,
  roomUnits: RoomUnit[],
  reservations: Reservation[]
): DailyPerformancePoint[] {
  const propertyUnits = roomUnits.filter(u => u.propertyId === propertyId);
  const sellableRooms = Math.max(
    0,
    propertyUnits.length - propertyUnits.filter(u => u.status === 'out_of_service').length
  );
  const activeReservations = reservations.filter(
    r => r.propertyId === propertyId && !RELEASING_STATUSES.has(r.bookingStatus)
  );

  const points: DailyPerformancePoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(endDateStr, -offset);
    const occupied = roomsOccupiedOnNight(activeReservations, date);
    points.push({
      date,
      dayOfWeek: civilDayOfWeek(date) ?? 0,
      revenueAUD: Math.round(revenueForNights(activeReservations, date, date)),
      occupancyPct: sellableRooms > 0 ? Math.round((occupied / sellableRooms) * 100) : 0
    });
  }
  return points;
}

export function computePropertyMetrics(
  propertyId: string,
  todayStr: string,
  roomUnits: RoomUnit[],
  reservations: Reservation[]
): PropertyMetrics {
  const propertyUnits = roomUnits.filter(u => u.propertyId === propertyId);
  const totalRooms = propertyUnits.length;

  const outOfServiceCount = propertyUnits.filter(u => u.status === 'out_of_service').length;
  const dirtyCount = propertyUnits.filter(u => u.status === 'dirty').length;

  const activeReservations = reservations.filter(
    r => r.propertyId === propertyId && !RELEASING_STATUSES.has(r.bookingStatus)
  );

  // Occupying tonight: checkInDate <= today < checkOutDate
  const inHouseToday = activeReservations.filter(
    r =>
      (r.bookingStatus === 'checked_in' || r.bookingStatus === 'confirmed') &&
      r.checkInDate <= todayStr &&
      r.checkOutDate > todayStr
  );

  const occupiedRoomsToday = inHouseToday.length;
  const sellableRooms = Math.max(0, totalRooms - outOfServiceCount);
  const availableRoomsToday = Math.max(0, sellableRooms - occupiedRoomsToday);
  const occupancyRatePct = sellableRooms > 0 ? Math.round((occupiedRoomsToday / sellableRooms) * 100) : 0;

  const todayArrivalsCount = activeReservations.filter(
    r => r.checkInDate === todayStr && r.bookingStatus !== 'checked_out'
  ).length;
  const todayDeparturesCount = activeReservations.filter(r => r.checkOutDate === todayStr).length;

  const totalRevenueAUD = activeReservations.reduce((sum, r) => sum + r.totalPriceAUD, 0);

  const totalNightsSold = activeReservations.reduce((sum, r) => sum + r.totalNights, 0);
  const adrAUD = totalNightsSold > 0 ? Math.round(totalRevenueAUD / totalNightsSold) : 0;

  // RevPAR is a per-day figure: ADR x occupancy. The previous implementation
  // divided lifetime revenue by (totalRooms * 30), which mixed a lifetime
  // numerator with an arbitrary 30-day denominator and produced a number that
  // matched neither a daily nor a monthly RevPAR.
  const revParAUD = sellableRooms > 0 ? Math.round((adrAUD * occupiedRoomsToday) / sellableRooms) : 0;

  const pendingPaymentCount = activeReservations.filter(
    r => r.paymentStatus === 'pending' || r.paymentStatus === 'deposit_paid'
  ).length;

  // Month-to-date revenue, and the same elapsed days of the previous month as
  // the comparison. The overview card labels this figure "month-to-date", so
  // it must be the apportioned in-month total rather than lifetime revenue.
  const today = parseCivilDate(todayStr);
  let mtdRevenueAUD = 0;
  let revenueChangePct: number | null = null;

  if (today) {
    const monthStart = `${todayStr.slice(0, 7)}-01`;
    mtdRevenueAUD = Math.round(revenueForNights(activeReservations, monthStart, todayStr));

    const prevMonthStart = new Date(Date.UTC(today.y, today.m - 2, 1)).toISOString().slice(0, 10);
    // Clamp to the previous month's length so 31 March compares against 28/29
    // February rather than spilling into March.
    const prevMonthLastDay = new Date(Date.UTC(today.y, today.m - 1, 0)).toISOString().slice(0, 10);
    const prevPeriodEndRaw = addDays(prevMonthStart, today.d - 1);
    const prevPeriodEnd = prevPeriodEndRaw > prevMonthLastDay ? prevMonthLastDay : prevPeriodEndRaw;
    const prevRevenue = revenueForNights(activeReservations, prevMonthStart, prevPeriodEnd);

    if (prevRevenue > 0) {
      revenueChangePct = Math.round(((mtdRevenueAUD - prevRevenue) / prevRevenue) * 1000) / 10;
    }
  }

  // Occupancy against the same weekday a week ago. Both sides use the
  // night-coverage count so a stay that has since checked out still counts on
  // the nights it held the room, keeping the two figures comparable.
  let occupancyChangePct: number | null = null;
  const weekAgo = addDays(todayStr, -7);
  if (sellableRooms > 0) {
    const occupiedWeekAgo = roomsOccupiedOnNight(activeReservations, weekAgo);
    const occupiedTonight = roomsOccupiedOnNight(activeReservations, todayStr);
    if (occupiedWeekAgo > 0) {
      const weekAgoPct = Math.round((occupiedWeekAgo / sellableRooms) * 100);
      const tonightPct = Math.round((occupiedTonight / sellableRooms) * 100);
      occupancyChangePct = tonightPct - weekAgoPct;
    }
  }

  return {
    totalRooms,
    availableRoomsToday,
    occupiedRoomsToday,
    outOfServiceCount,
    dirtyCount,
    occupancyRatePct,
    todayArrivalsCount,
    todayDeparturesCount,
    totalRevenueAUD,
    mtdRevenueAUD,
    adrAUD,
    revParAUD,
    pendingPaymentCount,
    revenueChangePct,
    occupancyChangePct
  };
}

/**
 * B23: the one price for a stay, used by the web wizard, reception walk-ins and
 * the tape-chart manual booking, so all three agree (weekend and seasonal rules
 * included).
 */
export function priceStayForRoomType(
  basePriceAUD: number,
  roomTypeId: string,
  propertyId: string,
  checkIn: string,
  checkOut: string,
  seasonalRates: SeasonalRatePlan[],
  optionalServicesTotal: number = 0
): PricingBreakdown {
  return calculatePriceBreakdown(
    basePriceAUD, checkIn, checkOut, optionalServicesTotal, 1.0,
    seasonalRates.filter(sr => sr.propertyId === propertyId && sr.roomTypeId === roomTypeId)
  );
}
