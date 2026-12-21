/**
 * Hotel management - overview reporting figures.
 *
 * The admin overview previously printed fixed "+4.2%" and "+12.8%" deltas,
 * labelled lifetime revenue as "month-to-date", and drew a Mon-Sun chart from
 * hardcoded values unrelated to the property. These tests cover the computed
 * figures that replaced them.
 */

import { describe, it, expect } from 'vitest';
import { computePropertyMetrics, computeDailyPerformance } from '../src/utils/bookingEngine';
import { Reservation, RoomUnit } from '../src/types/hotel';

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

const units = [unit('u1'), unit('u2'), unit('u3'), unit('u4')];

describe('month-to-date revenue', () => {
  it('apportions a stay straddling a month boundary to its in-month nights', () => {
    // 4 nights at $250: 30 and 31 July, then 1 and 2 August.
    const straddling = res('r1', {
      checkInDate: '2026-07-30',
      checkOutDate: '2026-08-03',
      totalNights: 4,
      totalPriceAUD: 1000
    });

    const july = computePropertyMetrics(PROP, '2026-07-31', units, [straddling]);
    expect(july.mtdRevenueAUD).toBe(500);

    const august = computePropertyMetrics(PROP, '2026-08-02', units, [straddling]);
    expect(august.mtdRevenueAUD).toBe(500);

    // The lifetime contract value stays whole in both months.
    expect(july.totalRevenueAUD).toBe(1000);
  });

  it('counts only nights up to and including today', () => {
    const m = computePropertyMetrics(PROP, '2026-07-10', units, [
      res('r1', {
        checkInDate: '2026-07-09',
        checkOutDate: '2026-07-13',
        totalNights: 4,
        totalPriceAUD: 400
      })
    ]);
    // The nights of the 9th and 10th have elapsed; the 11th and 12th have not.
    expect(m.mtdRevenueAUD).toBe(200);
  });

  it('excludes cancelled stays from recognised revenue', () => {
    const m = computePropertyMetrics(PROP, '2026-07-11', units, [
      res('r1', { bookingStatus: 'cancelled' })
    ]);
    expect(m.mtdRevenueAUD).toBe(0);
  });

  it('reports no change when the prior period earned nothing', () => {
    const m = computePropertyMetrics(PROP, '2026-07-11', units, [res('r1')]);
    expect(m.revenueChangePct).toBeNull();
  });

  it('compares against the same elapsed days of the previous month', () => {
    const m = computePropertyMetrics(PROP, '2026-07-05', units, [
      // June: 2 nights totalling $200, inside the first five days.
      res('prev', {
        checkInDate: '2026-06-02',
        checkOutDate: '2026-06-04',
        totalNights: 2,
        totalPriceAUD: 200
      }),
      // July: 2 nights totalling $300, inside the first five days.
      res('curr', {
        checkInDate: '2026-07-02',
        checkOutDate: '2026-07-04',
        totalNights: 2,
        totalPriceAUD: 300
      })
    ]);
    expect(m.mtdRevenueAUD).toBe(300);
    expect(m.revenueChangePct).toBe(50);
  });

  it('ignores prior-month nights falling outside the elapsed window', () => {
    const m = computePropertyMetrics(PROP, '2026-07-03', units, [
      // 20 June is past the first three days, so it must not inflate the base.
      res('late', {
        checkInDate: '2026-06-20',
        checkOutDate: '2026-06-21',
        totalNights: 1,
        totalPriceAUD: 900
      }),
      res('base', {
        checkInDate: '2026-06-01',
        checkOutDate: '2026-06-02',
        totalNights: 1,
        totalPriceAUD: 100
      }),
      res('curr', {
        checkInDate: '2026-07-01',
        checkOutDate: '2026-07-02',
        totalNights: 1,
        totalPriceAUD: 200
      })
    ]);
    expect(m.revenueChangePct).toBe(100);
  });

  it('clamps a 31st to the length of a shorter previous month', () => {
    // 31 March compares against 1-28 February, never spilling into March.
    const m = computePropertyMetrics(PROP, '2026-03-31', units, [
      res('march', {
        checkInDate: '2026-03-01',
        checkOutDate: '2026-03-02',
        totalNights: 1,
        totalPriceAUD: 100
      }),
      res('feb', {
        checkInDate: '2026-02-10',
        checkOutDate: '2026-02-11',
        totalNights: 1,
        totalPriceAUD: 100
      })
    ]);
    expect(m.mtdRevenueAUD).toBe(100);
    expect(m.revenueChangePct).toBe(0);
  });
});

describe('occupancy movement', () => {
  it('reports the week-on-week change in percentage points', () => {
    const m = computePropertyMetrics(PROP, '2026-07-11', units, [
      // The night of 4 July, a week earlier: 1 of 4 sellable rooms = 25%.
      res('old', { checkInDate: '2026-07-04', checkOutDate: '2026-07-05', totalNights: 1 }),
      // Three rooms occupied tonight: 3 of 4 = 75%.
      res('a', { checkInDate: '2026-07-11', checkOutDate: '2026-07-12', totalNights: 1 }),
      res('b', { checkInDate: '2026-07-11', checkOutDate: '2026-07-12', totalNights: 1 }),
      res('c', { checkInDate: '2026-07-11', checkOutDate: '2026-07-12', totalNights: 1 })
    ]);
    expect(m.occupancyChangePct).toBe(50);
  });

  it('counts a departed guest on the nights they actually stayed', () => {
    // A checked-out stay is not in house now, but it did hold the room last
    // week, so the comparison period must still see it.
    const m = computePropertyMetrics(PROP, '2026-07-11', units, [
      res('old', {
        checkInDate: '2026-07-04',
        checkOutDate: '2026-07-05',
        totalNights: 1,
        bookingStatus: 'checked_out'
      })
    ]);
    expect(m.occupancyChangePct).toBe(-25);
  });

  it('reports no change when the property was empty a week ago', () => {
    const m = computePropertyMetrics(PROP, '2026-07-11', units, [
      res('a', { checkInDate: '2026-07-11', checkOutDate: '2026-07-12', totalNights: 1 })
    ]);
    expect(m.occupancyChangePct).toBeNull();
  });
});

describe('computeDailyPerformance', () => {
  it('returns the requested nights, oldest first, ending on the given date', () => {
    const series = computeDailyPerformance(PROP, '2026-07-11', 7, units, []);
    expect(series).toHaveLength(7);
    expect(series[0].date).toBe('2026-07-05');
    expect(series[6].date).toBe('2026-07-11');
  });

  it('places revenue and occupancy on the nights the stay covers', () => {
    const series = computeDailyPerformance(PROP, '2026-07-11', 7, units, [
      res('r1', {
        checkInDate: '2026-07-09',
        checkOutDate: '2026-07-11',
        totalNights: 2,
        totalPriceAUD: 600
      })
    ]);
    const byDate = Object.fromEntries(series.map(p => [p.date, p]));

    expect(byDate['2026-07-09'].revenueAUD).toBe(300);
    expect(byDate['2026-07-09'].occupancyPct).toBe(25);
    expect(byDate['2026-07-10'].revenueAUD).toBe(300);
    // Check-out is exclusive, so the departure date carries nothing.
    expect(byDate['2026-07-11'].revenueAUD).toBe(0);
    expect(byDate['2026-07-11'].occupancyPct).toBe(0);
  });

  it('measures occupancy against sellable rooms only', () => {
    const withBlocked = [unit('u1'), unit('u2'), unit('u3'), unit('u4', { status: 'out_of_service' })];
    const series = computeDailyPerformance(PROP, '2026-07-11', 1, withBlocked, [
      res('r1', { checkInDate: '2026-07-11', checkOutDate: '2026-07-12', totalNights: 1 })
    ]);
    // 1 of 3 sellable rooms, not 1 of 4.
    expect(series[0].occupancyPct).toBe(33);
  });

  it('excludes cancelled and no-show stays', () => {
    const series = computeDailyPerformance(PROP, '2026-07-11', 1, units, [
      res('r1', {
        checkInDate: '2026-07-11',
        checkOutDate: '2026-07-12',
        totalNights: 1,
        bookingStatus: 'cancelled'
      }),
      res('r2', {
        checkInDate: '2026-07-11',
        checkOutDate: '2026-07-12',
        totalNights: 1,
        bookingStatus: 'no_show'
      })
    ]);
    expect(series[0].revenueAUD).toBe(0);
    expect(series[0].occupancyPct).toBe(0);
  });

  it('ignores reservations belonging to another property', () => {
    const series = computeDailyPerformance(PROP, '2026-07-11', 1, units, [
      res('r1', {
        propertyId: 'prop_other',
        checkInDate: '2026-07-11',
        checkOutDate: '2026-07-12',
        totalNights: 1
      })
    ]);
    expect(series[0].occupancyPct).toBe(0);
  });

  it('reports the weekday of each night from the civil date', () => {
    // 11 July 2026 is a Saturday.
    const series = computeDailyPerformance(PROP, '2026-07-11', 1, units, []);
    expect(series[0].dayOfWeek).toBe(6);
  });
});
