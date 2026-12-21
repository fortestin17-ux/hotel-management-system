import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHotelStore } from '../src/services/store';
import { Reservation } from '../src/types/hotel';

/**
 * Store behaviour tests.
 *
 * The store seeds itself from mockData and persists to localStorage, so each
 * test starts from a clean slate and then resets to the known seed.
 */

function newBooking(
  store: ReturnType<typeof useHotelStore>,
  over: Partial<Omit<Reservation, 'id' | 'referenceNumber' | 'createdAt' | 'totalNights'>> = {}
) {
  const property = store.state.properties[0];
  const unit = store.state.roomUnits.find(u => u.propertyId === property.id)!;

  return {
    propertyId: property.id,
    roomTypeId: unit.roomTypeId,
    roomUnitId: unit.id,
    guestName: 'Concurrency Test',
    guestEmail: 'test@example.com',
    guestPhone: '+61400000000',
    guestCount: { adults: 2, children: 0 },
    checkInDate: '2027-03-10',
    checkOutDate: '2027-03-12',
    baseRatePerNightAUD: 500,
    totalPriceAUD: 1000,
    depositPaidAUD: 0,
    paymentStatus: 'pending' as const,
    bookingStatus: 'confirmed' as const,
    bookingSource: 'Direct Website' as const,
    optionalServices: [],
    ...over
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('createReservation', () => {
  it('creates a reservation and computes its nights', async () => {
    const { result } = renderHook(() => useHotelStore());

    let outcome: any;
    await act(async () => {
      outcome = await result.current.createReservation(newBooking(result.current));
    });

    expect(outcome.success).toBe(true);
    expect(outcome.reservation.totalNights).toBe(2);
    expect(outcome.reservation.referenceNumber).toMatch(/^VEL-/);
    expect(result.current.state.reservations.some(r => r.id === outcome.reservation.id)).toBe(true);
  });

  it('refuses a stay whose check-out is not after check-in', async () => {
    const { result } = renderHook(() => useHotelStore());

    let outcome: any;
    await act(async () => {
      outcome = await result.current.createReservation(
        newBooking(result.current, { checkInDate: '2027-03-10', checkOutDate: '2027-03-10' })
      );
    });

    expect(outcome.success).toBe(false);
    expect(outcome.error).toMatch(/after check-in/i);
  });

  /**
   * REGRESSION — the central concurrency defect.
   *
   * The original implementation validated availability against the `state`
   * captured by its closure and then called setState. React batches state
   * updates, so two bookings dispatched in the same tick both read the same
   * pre-update snapshot, both passed the availability check, and both were
   * inserted: one physical room, two overlapping guests.
   *
   * The store now checks and claims against a synchronously-updated ledger,
   * so the second attempt observes the first.
   */
  it('rejects a second booking of the same room in the same tick', async () => {
    const { result } = renderHook(() => useHotelStore());

    let first: any;
    let second: any;

    await act(async () => {
      // Both dispatched before React can flush either update.
      first = await result.current.createReservation(newBooking(result.current));
      second = await result.current.createReservation(newBooking(result.current));
    });

    expect(first.success).toBe(true);
    expect(second.success).toBe(false);
    expect(second.error).toMatch(/no longer available/i);

    // Exactly one reservation may hold that room over those nights.
    const holders = result.current.state.reservations.filter(
      r =>
        r.roomUnitId === first.reservation.roomUnitId &&
        r.bookingStatus !== 'cancelled' &&
        r.checkInDate < '2027-03-12' &&
        r.checkOutDate > '2027-03-10'
    );
    expect(holders).toHaveLength(1);
  });

  it('admits a back-to-back booking on the same room', async () => {
    const { result } = renderHook(() => useHotelStore());

    let first: any;
    let second: any;
    await act(async () => {
      first = await result.current.createReservation(newBooking(result.current));
      second = await result.current.createReservation(
        newBooking(result.current, { checkInDate: '2027-03-12', checkOutDate: '2027-03-14' })
      );
    });

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
  });

  it('issues a distinct id to each reservation created in one tick', async () => {
    const { result } = renderHook(() => useHotelStore());

    const ids: string[] = [];
    await act(async () => {
      for (let i = 0; i < 5; i++) {
        const unitId = result.current.state.roomUnits[i]?.id;
        if (!unitId) continue;
        const r = await result.current.createReservation(
          newBooking(result.current, { roomUnitId: unitId })
        );
        if (r.success && r.reservation) ids.push(r.reservation.id);
      }
    });

    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('updateReservation', () => {
  it('recomputes nights when the dates move', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });

    await act(async () => {
      await result.current.updateReservation(created.reservation.id, { checkOutDate: '2027-03-15' });
    });

    const updated = result.current.state.reservations.find(r => r.id === created.reservation.id)!;
    expect(updated.totalNights).toBe(5);
  });

  it('refuses to move a reservation onto an occupied room', async () => {
    const { result } = renderHook(() => useHotelStore());

    const units = result.current.state.roomUnits.filter(
      u => u.propertyId === result.current.state.properties[0].id
    );

    let a: any;
    let b: any;
    await act(async () => {
      a = await result.current.createReservation(newBooking(result.current, { roomUnitId: units[0].id }));
      b = await result.current.createReservation(newBooking(result.current, { roomUnitId: units[1].id }));
    });
    expect(a.success && b.success).toBe(true);

    let moved: any;
    await act(async () => {
      moved = await result.current.updateReservation(b.reservation.id, { roomUnitId: units[0].id });
    });

    expect(moved.success).toBe(false);
    expect(moved.error).toMatch(/already occupied/i);
  });

  it('rejects an update that would invert the stay', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });

    let outcome: any;
    await act(async () => {
      outcome = await result.current.updateReservation(created.reservation.id, { checkOutDate: '2027-03-09' });
    });

    expect(outcome.success).toBe(false);
  });

  it('reports a missing reservation rather than failing silently', async () => {
    const { result } = renderHook(() => useHotelStore());
    let outcome: any;
    await act(async () => {
      outcome = await result.current.updateReservation('does-not-exist', { bookingStatus: 'cancelled' });
    });
    expect(outcome.success).toBe(false);
    expect(outcome.error).toMatch(/not found/i);
  });
});

describe('cancelReservation', () => {
  it('releases the room so it can be rebooked', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });

    await act(async () => {
      await result.current.cancelReservation(created.reservation.id);
    });

    const cancelled = result.current.state.reservations.find(r => r.id === created.reservation.id)!;
    expect(cancelled.bookingStatus).toBe('cancelled');

    // The same room and dates are now bookable again.
    let rebooked: any;
    await act(async () => {
      rebooked = await result.current.createReservation(
        newBooking(result.current, { roomUnitId: created.reservation.roomUnitId })
      );
    });
    expect(rebooked.success).toBe(true);
  });

  it('refuses to cancel a completed stay', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });
    await act(async () => {
      await result.current.checkInGuest(created.reservation.id);
    });
    await act(async () => {
      await result.current.checkOutGuest(created.reservation.id, { approveReason: 'test' });
    });

    let outcome: any;
    await act(async () => {
      outcome = await result.current.cancelReservation(created.reservation.id);
    });
    expect(outcome.success).toBe(false);
  });
});

describe('check-in and check-out', () => {
  /**
   * Also covers the `??` fix in updateReservation: with the previous `||`
   * fallback, clearing a room assignment silently kept the old room, so a
   * booking could never be unassigned.
   */
  it('will not check in a guest whose room assignment has been cleared', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });
    expect(created.success).toBe(true);

    let unassigned: any;
    await act(async () => {
      unassigned = await result.current.updateReservation(created.reservation.id, { roomUnitId: '' });
    });
    expect(unassigned.success).toBe(true);

    // The assignment really was cleared, rather than falling back to the old room.
    const stored = result.current.state.reservations.find(r => r.id === created.reservation.id)!;
    expect(stored.roomUnitId).toBe('');

    let outcome: any;
    await act(async () => {
      outcome = await result.current.checkInGuest(created.reservation.id);
    });

    expect(outcome.success).toBe(false);
    expect(outcome.error).toMatch(/assign a physical room/i);
  });

  it('rejects a reservation created with no room assigned', async () => {
    const { result } = renderHook(() => useHotelStore());

    let outcome: any;
    await act(async () => {
      outcome = await result.current.createReservation(newBooking(result.current, { roomUnitId: '' }));
    });

    // The local store requires a room at creation time; see the known
    // limitations note in docs/audit/SYSTEM_E_COMPLIANCE_AUDIT.md.
    expect(outcome.success).toBe(false);
  });

  it('flags the room for housekeeping on check-out', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });
    await act(async () => {
      await result.current.checkInGuest(created.reservation.id);
    });
    await act(async () => {
      await result.current.checkOutGuest(created.reservation.id, { approveReason: 'test' });
    });

    const unit = result.current.state.roomUnits.find(u => u.id === created.reservation.roomUnitId)!;
    expect(unit.status).toBe('dirty');
  });

  /**
   * REGRESSION — check-out used to set `paymentStatus: 'paid'`
   * unconditionally, fabricating a settled account. Revenue reports then
   * showed money no transaction supported.
   */
  it('does not mark an unpaid stay as paid on check-out', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(
        newBooking(result.current, { paymentStatus: 'pending', depositPaidAUD: 0, totalPriceAUD: 1000 })
      );
    });
    await act(async () => {
      await result.current.checkInGuest(created.reservation.id);
    });

    // DEC-04: without a manager's approval the check-out does not happen, and the balance is reported.
    let blocked: any;
    await act(async () => {
      blocked = await result.current.checkOutGuest(created.reservation.id);
    });
    expect(blocked.success).toBe(false);
    expect(blocked.needsBalanceDecision).toBe(true);
    expect(blocked.outstandingAUD).toBe(1000);
    expect(result.current.state.reservations.find(r => r.id === created.reservation.id)!.bookingStatus).toBe('checked_in');

    let outcome: any;
    await act(async () => {
      outcome = await result.current.checkOutGuest(created.reservation.id, { approveReason: 'Guest will transfer Friday' });
    });

    const settled = result.current.state.reservations.find(r => r.id === created.reservation.id)!;
    expect(settled.bookingStatus).toBe('checked_out');
    expect(settled.paymentStatus).not.toBe('paid');
    // The outstanding balance is surfaced, not hidden.
    expect(outcome.outstandingAUD).toBe(1000);
  });

  it('refuses to check out a guest who never checked in', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });

    let outcome: any;
    await act(async () => {
      outcome = await result.current.checkOutGuest(created.reservation.id);
    });
    expect(outcome.success).toBe(false);
  });
});

describe('recordPayment', () => {
  it('derives deposit_paid from a partial payment and paid from full settlement', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(
        newBooking(result.current, { totalPriceAUD: 1000, depositPaidAUD: 0, paymentStatus: 'pending' })
      );
    });

    await act(async () => {
      await result.current.recordPayment(created.reservation.id, 500);
    });
    let r = result.current.state.reservations.find(x => x.id === created.reservation.id)!;
    expect(r.depositPaidAUD).toBe(500);
    expect(r.paymentStatus).toBe('deposit_paid');

    await act(async () => {
      await result.current.recordPayment(created.reservation.id, 500);
    });
    r = result.current.state.reservations.find(x => x.id === created.reservation.id)!;
    expect(r.depositPaidAUD).toBe(1000);
    expect(r.paymentStatus).toBe('paid');
  });

  it('refuses a payment above the balance owing instead of silently clamping it', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(
        newBooking(result.current, { totalPriceAUD: 1000, depositPaidAUD: 0 })
      );
    });
    let outcome: any;
    await act(async () => {
      outcome = await result.current.recordPayment(created.reservation.id, 5000);
    });

    const r = result.current.state.reservations.find(x => x.id === created.reservation.id)!;
    expect(outcome.success).toBe(false);
    expect(r.depositPaidAUD).toBe(0);
    expect(r.paymentStatus).toBe('pending');
  });

  it('rejects a zero or negative amount', async () => {
    const { result } = renderHook(() => useHotelStore());

    let created: any;
    await act(async () => {
      created = await result.current.createReservation(newBooking(result.current));
    });

    let zero: any;
    let negative: any;
    await act(async () => {
      zero = await result.current.recordPayment(created.reservation.id, 0);
      negative = await result.current.recordPayment(created.reservation.id, -100);
    });
    expect(zero.success).toBe(false);
    expect(negative.success).toBe(false);
  });
});

describe('room status', () => {
  it('stores a sortable timestamp when a room is cleaned', async () => {
    const { result } = renderHook(() => useHotelStore());
    const unitId = result.current.state.roomUnits[0].id;

    await act(async () => {
      await result.current.updateRoomUnitStatus(unitId, 'clean', 'Departure clean complete');
    });

    const unit = result.current.state.roomUnits.find(u => u.id === unitId)!;
    expect(unit.status).toBe('clean');
    expect(unit.notes).toBe('Departure clean complete');
    // An ISO instant, not a locale time string like "02:15 pm".
    expect(unit.lastCleanedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Number.isNaN(Date.parse(unit.lastCleanedAt!))).toBe(false);
  });

  it('does not offer an out-of-service room for booking', async () => {
    const { result } = renderHook(() => useHotelStore());
    const property = result.current.state.properties[0];
    const unit = result.current.state.roomUnits.find(u => u.propertyId === property.id)!;

    await act(async () => {
      await result.current.updateRoomUnitStatus(unit.id, 'out_of_service', 'Burst pipe');
    });

    let outcome: any;
    await act(async () => {
      outcome = await result.current.createReservation(newBooking(result.current, { roomUnitId: unit.id }));
    });

    expect(outcome.success).toBe(false);
  });
});
