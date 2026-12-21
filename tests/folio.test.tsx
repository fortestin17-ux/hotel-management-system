import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { computeFolio, derivePaymentStatus, gstIncluded, checkPayment } from '../src/utils/folio';
import { useHotelStore } from '../src/services/store';
import { formatAbn } from '../src/services/hotelRepository';

const base = { totalPriceAUD: 600, depositPaidAUD: 0, bookingStatus: 'confirmed' as const, cancellationFeeAUD: 0 };

describe('computeFolio: one formula for what is owed (B19)', () => {
  it('live booking: balance = total - paid', () => {
    expect(computeFolio({ ...base, depositPaidAUD: 200 })).toEqual({ dueAUD: 600, paidAUD: 200, balanceAUD: 400, refundDueAUD: 0 });
  });
  it('cancelled with a fee: owes the fee only, never the original total', () => {
    const f = computeFolio({ ...base, bookingStatus: 'cancelled', cancellationFeeAUD: 200, depositPaidAUD: 100 });
    expect(f).toEqual({ dueAUD: 200, paidAUD: 100, balanceAUD: 100, refundDueAUD: 0 });
  });
  it('cancelled, paid more than the fee: the rest is a refund due', () => {
    const f = computeFolio({ ...base, bookingStatus: 'cancelled', cancellationFeeAUD: 50, depositPaidAUD: 200 });
    expect(f.refundDueAUD).toBe(150); expect(f.balanceAUD).toBe(0);
  });
  it('cancelled with no fee and nothing paid: nothing owed', () => {
    expect(computeFolio({ ...base, bookingStatus: 'cancelled' })).toEqual({ dueAUD: 0, paidAUD: 0, balanceAUD: 0, refundDueAUD: 0 });
  });
  it('no floating-point dust', () => {
    expect(computeFolio({ ...base, totalPriceAUD: 0.3, depositPaidAUD: 0.1 }).balanceAUD).toBe(0.2);
  });
});

describe('derivePaymentStatus mirrors the database', () => {
  it.each([
    [{ ...base }, 'pending'],
    [{ ...base, depositPaidAUD: 100 }, 'deposit_paid'],
    [{ ...base, depositPaidAUD: 600 }, 'paid'],
    [{ ...base, bookingStatus: 'cancelled' as const, cancellationFeeAUD: 200, depositPaidAUD: 200 }, 'paid'],
    [{ ...base, bookingStatus: 'cancelled' as const, cancellationFeeAUD: 200, depositPaidAUD: 100 }, 'deposit_paid'],
  ])('%j -> %s', (res, expected) => { expect(derivePaymentStatus(res as never)).toBe(expected); });
  it('free cancellation after a full refund is refunded', () => {
    expect(derivePaymentStatus({ ...base, bookingStatus: 'cancelled' }, 200)).toBe('refunded');
  });
});

describe('checkPayment', () => {
  it('rejects zero, over-balance and nothing-owing', () => {
    expect(checkPayment({ ...base, depositPaidAUD: 200 }, 0).ok).toBe(false);
    expect(checkPayment({ ...base, depositPaidAUD: 200 }, 400.01).ok).toBe(false);
    expect(checkPayment({ ...base, depositPaidAUD: 600 }, 1).ok).toBe(false);
    expect(checkPayment({ ...base, depositPaidAUD: 200 }, 400).ok).toBe(true);
  });
});

describe('GST and ABN', () => {
  it('GST is 1/11 to the cent (not rounded to whole dollars)', () => { expect(gstIncluded(200)).toBe(18.18); });
  it('formats an ABN', () => { expect(formatAbn('51824753556')).toBe('51 824 753 556'); expect(formatAbn(null)).toBeUndefined(); });
});

// Demo-mode store: same rules as the database functions.
describe('store (demo mode): payments and cancellation follow the ledger rules', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  async function newBooking(unitIdx: number) {
    const { result } = renderHook(() => useHotelStore());
    const s = () => result.current;
    const property = s().state.properties[0];
    const unit = s().state.roomUnits.filter(u => u.propertyId === property.id)[unitIdx];
    await act(async () => {
      await s().createReservation({
        propertyId: property.id, roomTypeId: unit.roomTypeId, roomUnitId: unit.id,
        guestName: 'Mock Guest', guestEmail: 'mock@example.com', guestPhone: '+61400000000',
        guestCount: { adults: 2, children: 0 }, checkInDate: '2027-03-10', checkOutDate: '2027-03-13',
        baseRatePerNightAUD: 200, totalPriceAUD: 600, depositPaidAUD: 0, paymentStatus: 'pending',
        bookingStatus: 'confirmed', bookingSource: 'Direct Website', optionalServices: []
      } as never);
    });
    const id = s().state.reservations.find(r => r.guestEmail === 'mock@example.com')!.id;
    const get = () => s().state.reservations.find(r => r.id === id)!;
    return { s, id, get };
  }

  it('B20: a new online booking is unpaid', async () => {
    const { get } = await newBooking(0);
    expect(get().paymentStatus).toBe('pending'); expect(get().depositPaidAUD).toBe(0);
  });

  it('B05/B19: payment over the balance is refused; a valid one updates paid and status', async () => {
    const { s, id, get } = await newBooking(0);
    let r: any; await act(async () => { r = await s().recordPayment(id, 700, 'card'); });
    expect(r.success).toBe(false);
    await act(async () => { r = await s().recordPayment(id, 200, 'card'); });
    expect(r.success).toBe(true); expect(get().depositPaidAUD).toBe(200); expect(get().paymentStatus).toBe('deposit_paid');
  });

  it('B06: Settle Balance pays exactly what is owing, then refuses a second time', async () => {
    const { s, id, get } = await newBooking(0);
    await act(async () => { await s().recordPayment(id, 200, 'card'); });
    let r: any; await act(async () => { r = await s().settleBalance(id); });
    expect(r.success).toBe(true); expect(get().depositPaidAUD).toBe(600); expect(get().paymentStatus).toBe('paid');
    await act(async () => { r = await s().settleBalance(id); });
    expect(r.success).toBe(false);
  });

  it('B18: staff cancel with a fee and refund: fee saved, remainder refunded, status follows', async () => {
    const { s, id, get } = await newBooking(0);
    await act(async () => { await s().recordPayment(id, 300, 'card'); });
    await act(async () => { await s().cancelReservation(id, { feeAUD: 200, refund: true }); });
    expect(get().bookingStatus).toBe('cancelled'); expect(get().cancellationFeeAUD).toBe(200);
    expect(get().depositPaidAUD).toBe(200); expect(get().paymentStatus).toBe('paid');
    expect(computeFolio(get())).toMatchObject({ balanceAUD: 0, refundDueAUD: 0 });
  });

  it('B18: fee higher than the booking total is refused', async () => {
    const { s, id, get } = await newBooking(0);
    let r: any; await act(async () => { r = await s().cancelReservation(id, { feeAUD: 601, refund: false }); });
    expect(r.success).toBe(false); expect(get().bookingStatus).toBe('confirmed');
  });

  it('B18: a guest-style cancel (no input) charges no fee; staff then apply it once', async () => {
    const { s, id, get } = await newBooking(0);
    await act(async () => { await s().recordPayment(id, 200, 'card'); });
    await act(async () => { await s().cancelReservation(id); });
    expect(get().cancellationFeeAUD).toBe(0); expect(computeFolio(get()).refundDueAUD).toBe(200);
    let r: any; await act(async () => { r = await s().applyCancellation(id, { feeAUD: 200, refund: false }); });
    expect(r.success).toBe(true); expect(get().paymentStatus).toBe('paid');
    await act(async () => { r = await s().applyCancellation(id, { feeAUD: 50, refund: false }); });
    expect(r.success).toBe(false);
  });
});
