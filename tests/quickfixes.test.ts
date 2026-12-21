import { describe, it, expect } from 'vitest';
import { getTodayISO } from '../src/utils/formatters';
import { addDays, calculatePriceBreakdown } from '../src/utils/bookingEngine';
import { getLocalizedStatus } from '../src/utils/localization';

describe('B11 today in the property time zone', () => {
  it('is already the next day in Sydney while UTC is still the previous evening', () => {
    const now = new Date('2026-12-09T20:00:00Z'); // 07:00 on 10 Dec in Sydney (AEDT)
    expect(getTodayISO('Australia/Sydney', now)).toBe('2026-12-10');
    expect(getTodayISO('UTC', now)).toBe('2026-12-09');
  });
});

describe('B16 calendar arithmetic across daylight saving', () => {
  it('produces 14 distinct consecutive days over the October DST change', () => {
    const days = Array.from({ length: 14 }, (_, i) => addDays('2026-09-28', i));
    expect(new Set(days).size).toBe(14);
    expect(days[13]).toBe('2026-10-11');
  });
});

describe('B22 seasonal plans apply per night', () => {
  it('surcharges only the nights inside the plan window', () => {
    const plan = { id: 's', propertyId: 'p', roomTypeId: 'r', name: 'Peak', startDate: '2026-12-20', endDate: '2026-12-21', multiplier: 1.5, minStayNights: 1 };
    const plain = calculatePriceBreakdown(100, '2026-12-14', '2026-12-16', 0, 1, [plan]);
    expect(plain.seasonalSurchargeAUD).toBe(0);
    const peak = calculatePriceBreakdown(100, '2026-12-20', '2026-12-22', 0, 1, [plan]);
    expect(peak.seasonalSurchargeAUD).toBe(100); // 2 nights x 100 x 0.5
  });
});

describe('B28 status labels', () => {
  it('replaces every underscore in unknown statuses', () => {
    const t = ((k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? k) as never;
    expect(getLocalizedStatus('a_b_c', t)).toBe('a b c');
  });
});
