// DEC-04 assumptions: overpayment is owner-only and held as credit; a manager/owner returns it; day-end cash close.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, renderHook } from '@testing-library/react';
import React from 'react';
import { RecordPaymentPanel } from '../src/components/admin/RecordPaymentPanel';
import { useHotelStore } from '../src/services/store';
import { computeFolio } from '../src/utils/folio';

vi.mock('../src/services/authContext', () => ({ useAuth: () => ({ customerUser: null, adminUser: null }) }));

const res = (over: object = {}) => ({
  id: 'r', referenceNumber: 'VEL-9', totalPriceAUD: 600, depositPaidAUD: 200, cancellationFeeAUD: 0,
  bookingStatus: 'confirmed', checkInDate: '2027-03-10', checkOutDate: '2027-03-13', baseRatePerNightAUD: 200, ...over
}) as any;
const ok = async () => ({ success: true });
const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

const panel = (p: Partial<React.ComponentProps<typeof RecordPaymentPanel>> = {}) => render(
  <RecordPaymentPanel reservation={res()} canTakePayment isOwner={false} canRefundCredit={false} onRecord={ok} onRefundCredit={ok} {...p} />
);

describe('RecordPaymentPanel', () => {
  it('an amount within the balance records with no warning', async () => {
    const rec = vi.fn(ok);
    panel({ onRecord: rec });
    type('credit.amountLabel', '150');
    expect(screen.queryByTestId('above-balance-warning')).toBeNull();
    fireEvent.click(screen.getByText('credit.record'));
    await waitFor(() => expect(rec).toHaveBeenCalledWith(150, 'cash', {}));
  });

  it('front desk: above the balance is warned and blocked', () => {
    panel();
    type('credit.amountLabel', '500');
    expect(screen.getByTestId('above-balance-warning')).toBeTruthy();
    expect(screen.getByTestId('owner-only-note')).toBeTruthy();
    expect((screen.getByText('credit.record') as HTMLButtonElement).disabled).toBe(true);
  });

  it('owner: needs the allow box and a reason, then records above the balance', async () => {
    const rec = vi.fn(ok);
    panel({ isOwner: true, onRecord: rec });
    type('credit.amountLabel', '500');
    expect((screen.getByText('credit.record') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('credit.allowLabel'));
    expect((screen.getByText('credit.record') as HTMLButtonElement).disabled).toBe(true);
    type('credit.reasonLabel', 'Guest prepaying extras');
    fireEvent.click(screen.getByText('credit.record'));
    await waitFor(() => expect(rec).toHaveBeenCalledWith(500, 'cash', { allowAboveBalance: true, reason: 'Guest prepaying extras' }));
  });

  it('shows held credit; only a manager/owner gets the refund button, and a reason is required', async () => {
    const over = res({ depositPaidAUD: 700 });
    const { unmount } = panel({ reservation: over });
    expect(screen.getByTestId('credit-held').textContent).toContain('credit.heldAmount');
    expect(screen.queryByText('credit.refundBtn')).toBeNull();
    unmount();

    const refund = vi.fn(ok);
    panel({ reservation: over, canRefundCredit: true, onRefundCredit: refund });
    fireEvent.click(screen.getByText('credit.refundBtn'));
    fireEvent.click(screen.getByText('credit.refundConfirm'));
    expect(refund).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('credit.reasonRequired');
    type('credit.reasonLabel', 'Guest asked for it back');
    fireEvent.click(screen.getByText('credit.refundConfirm'));
    await waitFor(() => expect(refund).toHaveBeenCalledWith(null, 'Guest asked for it back'));
  });

  it('a cancelled booking that ended with a fee does not show held credit here', () => {
    panel({ reservation: res({ bookingStatus: 'cancelled', depositPaidAUD: 700, cancellationFeeAUD: 100 }) });
    expect(screen.queryByTestId('credit-held')).toBeNull();
  });
});

describe('store: overpayment credit and day close (demo)', () => {
  beforeEach(() => localStorage.clear());
  const make = async (r: ReturnType<typeof renderHook<ReturnType<typeof useHotelStore>, unknown>>['result']) => {
    const property = r.current.state.properties[0];
    const unit = r.current.state.roomUnits.find(u => u.propertyId === property.id)!;
    let created: any;
    await act(async () => {
      created = await r.current.createReservation({
        propertyId: property.id, roomTypeId: unit.roomTypeId, roomUnitId: unit.id, guestName: 'Over', guestEmail: 'ov@example.com',
        guestPhone: '+61400000000', guestCount: { adults: 1, children: 0 }, checkInDate: '2027-03-10', checkOutDate: '2027-03-12',
        baseRatePerNightAUD: 500, totalPriceAUD: 1000, depositPaidAUD: 400, paymentStatus: 'deposit_paid' as const,
        bookingStatus: 'confirmed' as const, bookingSource: 'Direct Website' as const, optionalServices: []
      } as any);
    });
    return { id: created.reservation.id as string, property };
  };

  it('a plain overpayment is refused; the owner-allowed one is held as credit and can be refunded', async () => {
    const { result } = renderHook(() => useHotelStore());
    const { id } = await make(result);
    let r: any;
    await act(async () => { r = await result.current.recordPayment(id, 700, 'cash'); });
    expect(r.success).toBe(false);

    await act(async () => { r = await result.current.recordPayment(id, 700, 'cash', { allowAboveBalance: true, reason: 'Prepaid' }); });
    expect(r.success).toBe(true);
    let live = result.current.state.reservations.find(x => x.id === id)!;
    expect(computeFolio(live).balanceAUD).toBe(0);
    expect(computeFolio(live).refundDueAUD).toBe(100);

    await act(async () => { r = await result.current.refundCredit(id, null, ''); });
    expect(r.success).toBe(false);
    await act(async () => { r = await result.current.refundCredit(id, null, 'Guest asked'); });
    expect(r.success).toBe(true);
    live = result.current.state.reservations.find(x => x.id === id)!;
    expect(computeFolio(live).refundDueAUD).toBe(0);
  });

  it('day close: expected is the cash taken, a difference needs a note, and a day closes once', async () => {
    const { result } = renderHook(() => useHotelStore());
    const { id, property } = await make(result);
    await act(async () => { await result.current.recordPayment(id, 250, 'cash'); });
    await act(async () => { await result.current.recordPayment(id, 100, 'card'); });
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: property.timeZone }).format(new Date());

    let exp: any;
    await act(async () => { exp = await result.current.getDayCashExpected(property.id, date); });
    expect(exp.success).toBe(true);
    expect(exp.expectedAUD).toBe(250);

    let r: any;
    await act(async () => { r = await result.current.closeDay(property.id, date, 240); });
    expect(r.success).toBe(false);
    await act(async () => { r = await result.current.closeDay(property.id, date, 240, 'Paid a taxi'); });
    expect(r.success).toBe(true);
    await act(async () => { r = await result.current.closeDay(property.id, date, 250); });
    expect(r.success).toBe(false);

    let closed: any;
    await act(async () => { closed = await result.current.getDayClose(property.id, date); });
    expect(closed.expectedAUD).toBe(250);
    expect(closed.countedAUD).toBe(240);
    expect(closed.differenceAUD).toBe(-10);
  });
});
