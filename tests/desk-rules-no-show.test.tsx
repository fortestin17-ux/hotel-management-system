// DEC-06 / DEC-11: front-desk limits in the dialog, the no-show window, and the no-show money.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, renderHook } from '@testing-library/react';
import React from 'react';
import { computeFolio, derivePaymentStatus, endedWithFee } from '../src/utils/folio';
import { noShowDueMs, suggestNoShowFee } from '../src/utils/cancellationPolicy';
import { CancelBookingDialog } from '../src/components/admin/CancelBookingDialog';
import { useHotelStore } from '../src/services/store';

const zone = { timeZone: 'Australia/Sydney', checkInTime: '15:00', checkOutTime: '10:00' };
const res = (over: object = {}) => ({
  id: 'r', referenceNumber: 'VEL-1', totalPriceAUD: 600, depositPaidAUD: 200, cancellationFeeAUD: 0,
  bookingStatus: 'confirmed', checkInDate: '2027-03-10', checkOutDate: '2027-03-13', baseRatePerNightAUD: 200, ...over
}) as any;

describe('no-show money follows the same formula as a cancellation', () => {
  it('endedWithFee covers cancelled and no_show only', () => {
    expect(endedWithFee('cancelled')).toBe(true);
    expect(endedWithFee('no_show')).toBe(true);
    expect(endedWithFee('confirmed')).toBe(false);
    expect(endedWithFee('checked_in')).toBe(false);
  });
  it('a no-show owes the fee, not the stay', () => {
    expect(computeFolio(res({ bookingStatus: 'no_show', cancellationFeeAUD: 200 }))).toMatchObject({ dueAUD: 200, balanceAUD: 0, refundDueAUD: 0 });
    expect(computeFolio(res({ bookingStatus: 'no_show', cancellationFeeAUD: 0 }))).toMatchObject({ dueAUD: 0, refundDueAUD: 200 });
  });
  it('payment status for a no-show mirrors a cancellation', () => {
    expect(derivePaymentStatus(res({ bookingStatus: 'no_show', cancellationFeeAUD: 200 }))).toBe('paid');
    expect(derivePaymentStatus(res({ bookingStatus: 'no_show', depositPaidAUD: 0 }), 200)).toBe('refunded');
  });
});

describe('no-show window (hotel clock)', () => {
  it('opens at check-out time on the day AFTER arrival', () => {
    // 11 Mar 2027 10:00 in Sydney (daylight time, UTC+11) = 10 Mar 23:00 UTC
    expect(new Date(noShowDueMs('2027-03-10', zone)).toISOString()).toBe('2027-03-10T23:00:00.000Z');
  });
  it('follows the hotel zone, not the browser', () => {
    expect(new Date(noShowDueMs('2027-03-10', { timeZone: 'Australia/Perth', checkOutTime: '10:00' })).toISOString()).toBe('2027-03-11T02:00:00.000Z');
  });
  it('crosses a month end', () => {
    expect(new Date(noShowDueMs('2027-02-28', zone)).toISOString()).toBe('2027-02-28T23:00:00.000Z');
  });
  it('suggested fee is one night, never above the total', () => {
    expect(suggestNoShowFee({ baseRatePerNightAUD: 200, totalPriceAUD: 600 })).toBe(200);
    expect(suggestNoShowFee({ baseRatePerNightAUD: 200, totalPriceAUD: 150 })).toBe(150);
  });
});

describe('CancelBookingDialog: front desk', () => {
  it('shows no fee, refund or preview, only a reason', () => {
    render(<CancelBookingDialog reservation={res({ depositPaidAUD: 0 })} property={zone} mode="cancel" desk onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId('desk-note')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByTestId('policy-line')).toBeNull();
  });
  it('will not submit without a reason', async () => {
    const onSubmit = vi.fn(async () => ({ success: true }));
    render(<CancelBookingDialog reservation={res({ depositPaidAUD: 0 })} property={zone} mode="cancel" desk onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('folio.confirmCancel'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('folio.reasonRequired'));
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('submits fee 0, no refund and the reason', async () => {
    const onSubmit = vi.fn(async () => ({ success: true }));
    render(<CancelBookingDialog reservation={res({ depositPaidAUD: 0 })} property={zone} mode="cancel" desk onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Guest called' } });
    fireEvent.click(screen.getByText('folio.confirmCancel'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ feeAUD: 0, refund: false, reason: 'Guest called' }));
  });
});

describe('CancelBookingDialog: no-show', () => {
  it('pre-fills one night and states when the window opened', () => {
    render(<CancelBookingDialog reservation={res()} property={zone} mode="noShow" onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('200');
    expect(screen.getByTestId('policy-line').textContent).toContain('folio.noShowPolicy');
    expect(screen.getByText('folio.confirmNoShow')).toBeTruthy();
  });
  it('sends the typed fee and the refund choice', async () => {
    const onSubmit = vi.fn(async () => ({ success: true }));
    render(<CancelBookingDialog reservation={res()} property={zone} mode="noShow" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox'));       // refund off
    fireEvent.click(screen.getByText('folio.confirmNoShow'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ feeAUD: 200, refund: false, reason: undefined }));
  });
});

describe('store.markNoShow (demo mode)', () => {
  beforeEach(() => localStorage.clear());
  const make = (store: ReturnType<typeof useHotelStore>, over: object) => {
    const property = store.state.properties[0];
    const unit = store.state.roomUnits.find(u => u.propertyId === property.id)!;
    return {
      propertyId: property.id, roomTypeId: unit.roomTypeId, roomUnitId: unit.id, guestName: 'NS', guestEmail: 'ns@example.com',
      guestPhone: '+61400000000', guestCount: { adults: 1, children: 0 }, checkInDate: '2027-03-10', checkOutDate: '2027-03-13',
      baseRatePerNightAUD: 200, totalPriceAUD: 600, depositPaidAUD: 200, paymentStatus: 'deposit_paid' as const,
      bookingStatus: 'confirmed' as const, bookingSource: 'Direct Website' as const, optionalServices: [], ...over
    } as any;
  };

  it('refuses before the window opens', async () => {
    const { result } = renderHook(() => useHotelStore());
    let created: any;
    await act(async () => { created = await result.current.createReservation(make(result.current, { checkInDate: '2099-03-10', checkOutDate: '2099-03-13' })); });
    let r: any;
    await act(async () => { r = await result.current.markNoShow(created.reservation.id, { feeAUD: 200, refund: false }); });
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/after check-out time/);
  });

  it('confirms a no-show once the window has opened: fee kept, stay released', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-11T00:30:00Z')); // 11:30 Sydney on 11 Mar, past the 10:00 mark
    const { result } = renderHook(() => useHotelStore());
    let created: any;
    await act(async () => { created = await result.current.createReservation(make(result.current, {})); });
    let r: any;
    await act(async () => { r = await result.current.markNoShow(created.reservation.id, { feeAUD: 200, refund: false }); });
    const after = result.current.state.reservations.find(x => x.id === created.reservation.id)!;
    expect(r.success).toBe(true);
    expect(after.bookingStatus).toBe('no_show');
    expect(after.cancellationFeeAUD).toBe(200);
    expect(after.paymentStatus).toBe('paid');
    // the same room and dates can be booked again
    let again: any;
    await act(async () => { again = await result.current.createReservation(make(result.current, { roomUnitId: created.reservation.roomUnitId })); });
    expect(again.success).toBe(true);
    vi.useRealTimers();
  });

  it('only a booking that has not checked in can be a no-show', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-11T00:30:00Z'));
    const { result } = renderHook(() => useHotelStore());
    let created: any;
    await act(async () => { created = await result.current.createReservation(make(result.current, { bookingStatus: 'checked_in' })); });
    let r: any;
    await act(async () => { r = await result.current.markNoShow(created.reservation.id, { feeAUD: 0, refund: false }); });
    expect(r.success).toBe(false);
    vi.useRealTimers();
  });
});
