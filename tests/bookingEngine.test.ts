import { describe, it, expect } from 'vitest';
import {
  parseCivilDate,
  civilDayOfWeek,
  addDays,
  calculateNights,
  datesOverlap,
  isRoomUnitAvailable,
  getAvailableRoomUnits,
  countAvailableUnits,
  calculatePriceBreakdown,
  computePropertyMetrics
} from '../src/utils/bookingEngine';
import { Reservation, RoomUnit } from '../src/types/hotel';

// --------------------------------------------------------------------------
// Fixtures
// --------------------------------------------------------------------------

const PROP = 'prop_coastal';
const TYPE = 'rt_ocean_suite';

function unit(id: string, over: Partial<RoomUnit> = {}): RoomUnit {
  return {
    id,
    propertyId: PROP,
    roomTypeId: TYPE,
    roomNumber: id.toUpperCase(),
    floor: '1',
    status: 'clean',
    ...over
  };
}

function res(id: string, over: Partial<Reservation> = {}): Reservation {
  return {
    id,
    referenceNumber: `VEL-${id}`,
    propertyId: PROP,
    roomTypeId: TYPE,
    roomUnitId: 'u1',
    guestName: 'Test Guest',
    guestEmail: 'guest@example.com',
    guestPhone: '+61400000000',
    guestCount: { adults: 2, children: 0 },
    checkInDate: '2026-07-10',
    checkOutDate: '2026-07-12',
    totalNights: 2,
    baseRatePerNightAUD: 500,
    totalPriceAUD: 1000,
    depositPaidAUD: 0,
    paymentStatus: 'pending',
    bookingStatus: 'confirmed',
    bookingSource: 'Direct Website',
    optionalServices: [],
    createdAt: '2026-07-01T00:00:00.000Z',
    ...over
  };
}

// --------------------------------------------------------------------------

describe('civil date handling', () => {
  it('parses a valid ISO calendar date', () => {
    expect(parseCivilDate('2026-07-04')).toEqual({ y: 2026, m: 7, d: 4 });
  });

  it('rejects malformed and impossible dates', () => {
    expect(parseCivilDate('')).toBeNull();
    expect(parseCivilDate('2026-7-4')).toBeNull();
    expect(parseCivilDate('not-a-date')).toBeNull();
    expect(parseCivilDate('2026-02-30')).toBeNull();
    expect(parseCivilDate('2026-13-01')).toBeNull();
  });

  it('accepts a real leap day and rejects a fake one', () => {
    expect(parseCivilDate('2028-02-29')).toEqual({ y: 2028, m: 2, d: 29 });
    expect(parseCivilDate('2027-02-29')).toBeNull();
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-07-31', 1)).toBe('2026-08-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  /**
   * REGRESSION: `new Date('2026-07-04').getDay()` parses as UTC midnight but
   * reports the local day, so for any viewer west of UTC the weekday shifted
   * back by one and weekend pricing landed on the wrong nights.
   */
  it('reports the weekday of the calendar date itself, not the local instant', () => {
    expect(civilDayOfWeek('2026-07-03')).toBe(5); // Friday
    expect(civilDayOfWeek('2026-07-04')).toBe(6); // Saturday
    expect(civilDayOfWeek('2026-07-05')).toBe(0); // Sunday
  });

  /**
   * Cross-check against Sakamoto's algorithm, which is pure integer
   * arithmetic on the calendar date and so has no notion of a time zone at
   * all. Agreement over four years of consecutive dates demonstrates that
   * `civilDayOfWeek` is a function of the date alone.
   *
   * Note: this machine's Node process ignores the TZ environment variable, so
   * the original offset-dependent failure cannot be reproduced here by
   * changing zones. This test instead pins the correct answer independently.
   */
  it('agrees with an offset-free reference algorithm over four years', () => {
    const sakamoto = (y: number, m: number, d: number): number => {
      const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
      let yy = y;
      if (m < 3) yy -= 1;
      return (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + t[m - 1] + d) % 7;
    };

    let checked = 0;
    let cursor = '2026-01-01';
    // 2028 is a leap year, so the span exercises 29 February.
    while (cursor < '2030-01-01') {
      const parts = parseCivilDate(cursor)!;
      expect(civilDayOfWeek(cursor)).toBe(sakamoto(parts.y, parts.m, parts.d));
      cursor = addDays(cursor, 1);
      checked++;
    }
    expect(checked).toBeGreaterThan(1400);
  });
});

describe('calculateNights', () => {
  it('counts nights with check-in inclusive and check-out exclusive', () => {
    expect(calculateNights('2026-07-12', '2026-07-14')).toBe(2);
    expect(calculateNights('2026-07-12', '2026-07-13')).toBe(1);
  });

  it('returns 0 for a same-day or reversed range', () => {
    expect(calculateNights('2026-07-12', '2026-07-12')).toBe(0);
    expect(calculateNights('2026-07-14', '2026-07-12')).toBe(0);
  });

  it('returns 0 for unusable input instead of NaN', () => {
    expect(calculateNights('', '2026-07-12')).toBe(0);
    expect(calculateNights('2026-07-12', '')).toBe(0);
    expect(calculateNights('garbage', 'garbage')).toBe(0);
  });

  it('spans a month boundary correctly', () => {
    expect(calculateNights('2026-07-30', '2026-08-02')).toBe(3);
  });

  /**
   * Australian daylight saving ends on 2026-04-05 (clocks go back an hour).
   * A night count must be unaffected: these are civil dates, not instants.
   */
  it('is unaffected by an Australian daylight-saving transition', () => {
    expect(calculateNights('2026-04-04', '2026-04-06')).toBe(2);
    // And the start of DST in October.
    expect(calculateNights('2026-10-03', '2026-10-05')).toBe(2);
  });
});

describe('datesOverlap', () => {
  it('treats back-to-back stays as non-overlapping', () => {
    // One guest departs the 14th, the next arrives the 14th: no shared night.
    expect(datesOverlap('2026-07-12', '2026-07-14', '2026-07-14', '2026-07-16')).toBe(false);
  });

  it('detects a contained, straddling and partial overlap', () => {
    expect(datesOverlap('2026-07-12', '2026-07-20', '2026-07-14', '2026-07-16')).toBe(true);
    expect(datesOverlap('2026-07-14', '2026-07-16', '2026-07-12', '2026-07-20')).toBe(true);
    expect(datesOverlap('2026-07-12', '2026-07-15', '2026-07-14', '2026-07-18')).toBe(true);
  });
});

describe('isRoomUnitAvailable', () => {
  it('reports a free room as available', () => {
    expect(isRoomUnitAvailable('u1', '2026-08-01', '2026-08-03', [])).toBe(true);
  });

  it('blocks a room already reserved for overlapping nights', () => {
    const taken = [res('r1', { roomUnitId: 'u1' })];
    expect(isRoomUnitAvailable('u1', '2026-07-11', '2026-07-13', taken)).toBe(false);
  });

  it('allows a back-to-back booking on the same room', () => {
    const taken = [res('r1', { roomUnitId: 'u1', checkInDate: '2026-07-10', checkOutDate: '2026-07-12' })];
    expect(isRoomUnitAvailable('u1', '2026-07-12', '2026-07-14', taken)).toBe(true);
  });

  it('releases the room of a cancelled or no-show reservation', () => {
    const cancelled = [res('r1', { bookingStatus: 'cancelled' })];
    const noShow = [res('r2', { bookingStatus: 'no_show' })];
    expect(isRoomUnitAvailable('u1', '2026-07-10', '2026-07-12', cancelled)).toBe(true);
    expect(isRoomUnitAvailable('u1', '2026-07-10', '2026-07-12', noShow)).toBe(true);
  });

  it('excludes the reservation being edited so it does not conflict with itself', () => {
    const existing = [res('r1', { roomUnitId: 'u1' })];
    expect(isRoomUnitAvailable('u1', '2026-07-10', '2026-07-12', existing, 'r1')).toBe(true);
  });

  /** REGRESSION: an out-of-service room was still offered as bookable. */
  it('never offers an out-of-service room', () => {
    const units = [unit('u1', { status: 'out_of_service' })];
    expect(isRoomUnitAvailable('u1', '2026-08-01', '2026-08-03', [], undefined, units)).toBe(false);
  });

  it('refuses an unknown room id and an empty id', () => {
    expect(isRoomUnitAvailable('nope', '2026-08-01', '2026-08-03', [], undefined, [unit('u1')])).toBe(false);
    expect(isRoomUnitAvailable('', '2026-08-01', '2026-08-03', [])).toBe(false);
  });

  it('refuses a zero-night range', () => {
    expect(isRoomUnitAvailable('u1', '2026-08-01', '2026-08-01', [])).toBe(false);
  });
});

describe('room type inventory', () => {
  const units = [unit('u1'), unit('u2'), unit('u3')];

  it('returns every free unit when nothing is booked', () => {
    expect(countAvailableUnits(PROP, TYPE, '2026-09-01', '2026-09-03', units, [])).toBe(3);
  });

  it('subtracts units held by overlapping reservations', () => {
    const taken = [
      res('r1', { roomUnitId: 'u1', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' })
    ];
    const free = getAvailableRoomUnits(PROP, TYPE, '2026-09-01', '2026-09-03', units, taken);
    expect(free.map(u => u.id)).toEqual(['u2', 'u3']);
  });

  it('excludes out-of-service units from the sellable pool', () => {
    const withBlocked = [unit('u1'), unit('u2', { status: 'out_of_service' }), unit('u3')];
    const free = getAvailableRoomUnits(PROP, TYPE, '2026-09-01', '2026-09-03', withBlocked, []);
    expect(free.map(u => u.id)).toEqual(['u1', 'u3']);
  });

  /**
   * REGRESSION: availability keyed only on `roomUnitId`, so a reservation with
   * no room assigned yet matched nothing and was ignored. The room type could
   * then be oversold.
   */
  it('withholds inventory for reservations that have no room assigned yet', () => {
    const unassigned = [
      res('r1', { roomUnitId: '', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' }),
      res('r2', { roomUnitId: '', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' })
    ];
    expect(countAvailableUnits(PROP, TYPE, '2026-09-01', '2026-09-03', units, unassigned)).toBe(1);
  });

  it('does not withhold inventory for a cancelled unassigned reservation', () => {
    const unassigned = [
      res('r1', { roomUnitId: '', bookingStatus: 'cancelled', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' })
    ];
    expect(countAvailableUnits(PROP, TYPE, '2026-09-01', '2026-09-03', units, unassigned)).toBe(3);
  });

  it('can be fully sold out by a mix of assigned and unassigned bookings', () => {
    const mixed = [
      res('r1', { roomUnitId: 'u1', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' }),
      res('r2', { roomUnitId: '', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' }),
      res('r3', { roomUnitId: '', checkInDate: '2026-09-01', checkOutDate: '2026-09-03' })
    ];
    expect(countAvailableUnits(PROP, TYPE, '2026-09-01', '2026-09-03', units, mixed)).toBe(0);
  });

  it('ignores units belonging to another property or room type', () => {
    const mixedUnits = [
      unit('u1'),
      unit('other', { propertyId: 'prop_alpine' }),
      unit('othertype', { roomTypeId: 'rt_alpine_studio' })
    ];
    expect(countAvailableUnits(PROP, TYPE, '2026-09-01', '2026-09-03', mixedUnits, [])).toBe(1);
  });

  it('reports nothing available for an invalid range', () => {
    expect(countAvailableUnits(PROP, TYPE, '2026-09-03', '2026-09-01', units, [])).toBe(0);
  });
});

describe('calculatePriceBreakdown', () => {
  it('charges one base rate per night', () => {
    // Mon 2026-07-06 -> Wed 2026-07-08: two weekday nights.
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-08');
    expect(p.nights).toBe(2);
    expect(p.subtotalNightsAUD).toBe(800);
    expect(p.weekendSurchargeAUD).toBe(0);
    expect(p.grossTotalAUD).toBe(800);
  });

  /**
   * REGRESSION: the weekday was read in the viewer's local zone, so this
   * surcharge could be applied to the wrong nights.
   */
  it('applies the 15% weekend surcharge to Friday and Saturday nights only', () => {
    // Fri 2026-07-03 -> Mon 2026-07-06: Fri, Sat, Sun. Two weekend nights.
    const p = calculatePriceBreakdown(400, '2026-07-03', '2026-07-06');
    expect(p.nights).toBe(3);
    expect(p.subtotalNightsAUD).toBe(1200);
    expect(p.weekendSurchargeAUD).toBe(120); // 2 x 400 x 0.15
    expect(p.grossTotalAUD).toBe(1320);
  });

  it('does not surcharge a Sunday-to-Tuesday stay', () => {
    const p = calculatePriceBreakdown(400, '2026-07-05', '2026-07-07');
    expect(p.weekendSurchargeAUD).toBe(0);
  });

  it('applies a seasonal multiplier on top of the base rate', () => {
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-08', 0, 1.25);
    expect(p.subtotalNightsAUD).toBe(800);
    expect(p.seasonalSurchargeAUD).toBe(200); // 2 x 400 x 0.25
    expect(p.grossTotalAUD).toBe(1000);
  });

  it('adds optional services to the gross total', () => {
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-08', 150);
    expect(p.optionalServicesAUD).toBe(150);
    expect(p.grossTotalAUD).toBe(950);
  });

  it('treats GST as 1/11th of the tax-inclusive total', () => {
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-08');
    expect(p.grossTotalAUD).toBe(800);
    expect(p.gstAmountAUD).toBe(Math.round(800 / 11));
    expect(p.netTotalAUD).toBe(800 - p.gstAmountAUD);
    // Net plus GST must reconstruct the gross exactly.
    expect(p.netTotalAUD + p.gstAmountAUD).toBe(p.grossTotalAUD);
  });

  it('DEC-04: the deposit is the first night, not a share of the total', () => {
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-08'); // Mon + Tue
    expect(p.grossTotalAUD).toBe(800);
    expect(p.depositRequiredAUD).toBe(400);
    const three = calculatePriceBreakdown(400, '2026-07-06', '2026-07-09'); // 3 nights: 1200 total
    expect(three.depositRequiredAUD).toBe(400);
  });

  it('DEC-04: the first night carries its own weekend surcharge', () => {
    const fri = calculatePriceBreakdown(400, '2026-07-10', '2026-07-12'); // Fri (+15%) then Sat (+15%)
    expect(fri.depositRequiredAUD).toBe(460);
    const mon = calculatePriceBreakdown(400, '2026-07-06', '2026-07-08');
    expect(mon.depositRequiredAUD).toBe(400);
  });

  it('DEC-04: the deposit never exceeds the total', () => {
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-07');
    expect(p.depositRequiredAUD).toBe(p.grossTotalAUD);
  });

  it('prices a zero-night range as services only, without NaN', () => {
    const p = calculatePriceBreakdown(400, '2026-07-06', '2026-07-06', 200);
    expect(p.nights).toBe(0);
    expect(p.subtotalNightsAUD).toBe(0);
    expect(p.grossTotalAUD).toBe(200);
    expect(Number.isNaN(p.gstAmountAUD)).toBe(false);
  });

  it('keeps every component a finite number for a long stay', () => {
    const p = calculatePriceBreakdown(389, '2026-07-01', '2026-08-01');
    expect(p.nights).toBe(31);
    Object.values(p).forEach(v => expect(Number.isFinite(v)).toBe(true));
  });
});

describe('computePropertyMetrics', () => {
  const units = [unit('u1'), unit('u2'), unit('u3'), unit('u4')];
  const today = '2026-07-11';

  it('counts a guest as in-house on a night inside their stay', () => {
    const m = computePropertyMetrics(PROP, today, units, [
      res('r1', { roomUnitId: 'u1', checkInDate: '2026-07-10', checkOutDate: '2026-07-12' })
    ]);
    expect(m.occupiedRoomsToday).toBe(1);
    expect(m.availableRoomsToday).toBe(3);
  });

  it('does not count a guest on their departure date', () => {
    const m = computePropertyMetrics(PROP, today, units, [
      res('r1', { roomUnitId: 'u1', checkInDate: '2026-07-09', checkOutDate: '2026-07-11' })
    ]);
    expect(m.occupiedRoomsToday).toBe(0);
    expect(m.todayDeparturesCount).toBe(1);
  });

  /** Occupancy is measured against sellable rooms, not the raw room count. */
  it('excludes out-of-service rooms from the occupancy denominator', () => {
    const withBlocked = [unit('u1'), unit('u2'), unit('u3'), unit('u4', { status: 'out_of_service' })];
    const m = computePropertyMetrics(PROP, today, withBlocked, [
      res('r1', { roomUnitId: 'u1', checkInDate: '2026-07-10', checkOutDate: '2026-07-12' })
    ]);
    expect(m.totalRooms).toBe(4);
    expect(m.outOfServiceCount).toBe(1);
    // 1 of 3 sellable rooms, not 1 of 4.
    expect(m.occupancyRatePct).toBe(33);
  });

  it('derives ADR from nights sold', () => {
    const m = computePropertyMetrics(PROP, today, units, [
      res('r1', { roomUnitId: 'u1', totalNights: 2, totalPriceAUD: 1000 })
    ]);
    expect(m.adrAUD).toBe(500);
  });

  /**
   * REGRESSION: RevPAR divided lifetime revenue by (totalRooms * 30), mixing a
   * lifetime numerator with an arbitrary 30-day denominator. It is now
   * ADR x occupancy over sellable rooms.
   */
  it('computes RevPAR as ADR times occupancy', () => {
    const m = computePropertyMetrics(PROP, today, units, [
      res('r1', {
        roomUnitId: 'u1',
        checkInDate: '2026-07-10',
        checkOutDate: '2026-07-12',
        totalNights: 2,
        totalPriceAUD: 1000
      })
    ]);
    // ADR 500, 1 of 4 rooms occupied => 125.
    expect(m.revParAUD).toBe(125);
  });

  it('excludes cancelled reservations from revenue and occupancy', () => {
    const m = computePropertyMetrics(PROP, today, units, [
      res('r1', { bookingStatus: 'cancelled', totalPriceAUD: 9999 })
    ]);
    expect(m.totalRevenueAUD).toBe(0);
    expect(m.occupiedRoomsToday).toBe(0);
  });

  it('returns zeroed metrics for a property with no rooms', () => {
    const m = computePropertyMetrics('prop_empty', today, [], []);
    expect(m.totalRooms).toBe(0);
    expect(m.occupancyRatePct).toBe(0);
    expect(m.revParAUD).toBe(0);
    expect(m.adrAUD).toBe(0);
  });

  it('counts rooms awaiting housekeeping', () => {
    const dirty = [unit('u1', { status: 'dirty' }), unit('u2', { status: 'dirty' }), unit('u3')];
    const m = computePropertyMetrics(PROP, today, dirty, []);
    expect(m.dirtyCount).toBe(2);
  });

  it('counts reservations with an outstanding balance', () => {
    const m = computePropertyMetrics(PROP, today, units, [
      res('r1', { paymentStatus: 'pending' }),
      res('r2', { paymentStatus: 'deposit_paid' }),
      res('r3', { paymentStatus: 'paid' })
    ]);
    expect(m.pendingPaymentCount).toBe(2);
  });
});
