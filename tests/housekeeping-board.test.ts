import { describe, it, expect } from 'vitest';
import { buildHousekeepingBoard } from '../src/utils/housekeepingBoard';
import type { Reservation } from '../src/types/hotel';

const res = (o: Partial<Reservation>): Reservation => ({
  id: 'r', propertyId: 'p', roomUnitId: 'u1', bookingStatus: 'confirmed',
  checkInDate: '2026-12-16', checkOutDate: '2026-12-18', guestCount: { adults: 2, children: 1 },
  ...o
} as Reservation);

describe('buildHousekeepingBoard (reception and manager board)', () => {
  const today = '2026-12-16';
  it('marks a confirmed booking that starts today as arriving, with a head count', () => {
    const b = buildHousekeepingBoard([res({})], 'p', today).get('u1')!;
    expect(b).toMatchObject({ arriving: true, staying: false, leaving: false, guests: 3 });
  });
  it('marks a checked-in stay as staying, and as leaving on its last day', () => {
    const stay = buildHousekeepingBoard([res({ bookingStatus: 'checked_in', checkInDate: '2026-12-14' })], 'p', today).get('u1')!;
    expect(stay).toMatchObject({ arriving: false, staying: true, leaving: false });
    const out = buildHousekeepingBoard([res({ bookingStatus: 'checked_in', checkInDate: '2026-12-14', checkOutDate: today })], 'p', today).get('u1')!;
    expect(out).toMatchObject({ staying: false, leaving: true });
  });
  it('ignores cancelled, other-property, unassigned and out-of-range bookings', () => {
    const list = [
      res({ id: 'a', bookingStatus: 'cancelled' }),
      res({ id: 'b', propertyId: 'other', roomUnitId: 'u2' }),
      res({ id: 'c', roomUnitId: '' }),
      res({ id: 'd', roomUnitId: 'u4', checkInDate: '2026-12-20', checkOutDate: '2026-12-21' }),
    ];
    expect(buildHousekeepingBoard(list, 'p', today).size).toBe(0);
  });
});
