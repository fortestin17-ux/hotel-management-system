// DEC-04: check-out with a balance, "amounts owed", first-night deposit, manual payment on live bookings.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, renderHook } from '@testing-library/react';
import React from 'react';
import { CheckOutBalanceDialog } from '../src/components/admin/CheckOutBalanceDialog';
import { useHotelStore } from '../src/services/store';
import { computeFolio } from '../src/utils/folio';

vi.mock('../src/services/authContext', () => ({ useAuth: () => ({ customerUser: null, adminUser: null }) }));

const res = (over: object = {}) => ({
  id: 'r', referenceNumber: 'VEL-9', totalPriceAUD: 600, depositPaidAUD: 200, cancellationFeeAUD: 0,
  bookingStatus: 'checked_in', checkInDate: '2027-03-10', checkOutDate: '2027-03-13', baseRatePerNightAUD: 200, ...over
}) as any;
const ok = async () => ({ success: true });

describe('CheckOutBalanceDialog', () => {
  it('shows the amount owing', () => {
    render(<CheckOutBalanceDialog reservation={res()} canTakePayment canApprove onSettleAndCheckOut={ok} onApprove={ok} onClose={vi.fn()} />);
    expect(screen.getByTestId('checkout-owing').textContent).toContain('settlement.checkoutOwing');
  });

  it('front desk: can collect and check out, but cannot approve', () => {
    render(<CheckOutBalanceDialog reservation={res()} canTakePayment canApprove={false} onSettleAndCheckOut={ok} onApprove={ok} onClose={vi.fn()} />);
    expect(screen.getByText('settlement.checkoutSettle')).toBeTruthy();
    expect(screen.queryByText('settlement.checkoutApproveBtn')).toBeNull();
    expect(screen.getByTestId('checkout-ask-manager')).toBeTruthy();
  });

  it('collecting runs the settle-and-check-out action and closes', async () => {
    const settle = vi.fn(ok); const onClose = vi.fn();
    render(<CheckOutBalanceDialog reservation={res()} canTakePayment canApprove={false} onSettleAndCheckOut={settle} onApprove={ok} onClose={onClose} />);
    fireEvent.click(screen.getByText('settlement.checkoutSettle'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('manager: approval needs a reason', async () => {
    const approve = vi.fn(ok);
    render(<CheckOutBalanceDialog reservation={res()} canTakePayment canApprove onSettleAndCheckOut={ok} onApprove={approve} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('settlement.checkoutApproveBtn'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('settlement.checkoutReasonRequired'));
    expect(approve).not.toHaveBeenCalled();
  });

  it('manager: approval sends the reason', async () => {
    const approve = vi.fn(ok);
    render(<CheckOutBalanceDialog reservation={res()} canTakePayment canApprove onSettleAndCheckOut={ok} onApprove={approve} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Card declined  ' } });
    fireEvent.click(screen.getByText('settlement.checkoutApproveBtn'));
    await waitFor(() => expect(approve).toHaveBeenCalledWith('Card declined'));
  });

  it('shows the server refusal instead of closing', async () => {
    const approve = vi.fn(async () => ({ success: false, error: 'Please give a reason.' }));
    const onClose = vi.fn();
    render(<CheckOutBalanceDialog reservation={res()} canTakePayment canApprove onSettleAndCheckOut={ok} onApprove={approve} onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
    fireEvent.click(screen.getByText('settlement.checkoutApproveBtn'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Please give a reason.'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('store: amounts owed after an approved check-out', () => {
  beforeEach(() => localStorage.clear());
  it('the booking stays owing and can be settled later', async () => {
    const { result } = renderHook(() => useHotelStore());
    const property = result.current.state.properties[0];
    const unit = result.current.state.roomUnits.find(u => u.propertyId === property.id)!;
    let created: any;
    await act(async () => {
      created = await result.current.createReservation({
        propertyId: property.id, roomTypeId: unit.roomTypeId, roomUnitId: unit.id, guestName: 'Owes', guestEmail: 'o@example.com',
        guestPhone: '+61400000000', guestCount: { adults: 1, children: 0 }, checkInDate: '2027-03-10', checkOutDate: '2027-03-12',
        baseRatePerNightAUD: 500, totalPriceAUD: 1000, depositPaidAUD: 400, paymentStatus: 'deposit_paid' as const,
        bookingStatus: 'confirmed' as const, bookingSource: 'Direct Website' as const, optionalServices: []
      } as any);
    });
    const id = created.reservation.id;
    await act(async () => { await result.current.checkInGuest(id); });
    await act(async () => { await result.current.checkOutGuest(id, { approveReason: 'Will pay Friday' }); });

    let r = result.current.state.reservations.find(x => x.id === id)!;
    expect(r.bookingStatus).toBe('checked_out');
    expect(computeFolio(r).balanceAUD).toBe(600);          // in "amounts owed"

    await act(async () => { await result.current.settleBalance(id, 'manual'); });
    r = result.current.state.reservations.find(x => x.id === id)!;
    expect(computeFolio(r).balanceAUD).toBe(0);
    expect(r.paymentStatus).toBe('paid');
  });

  it('a fully paid stay checks out with no approval', async () => {
    const { result } = renderHook(() => useHotelStore());
    const property = result.current.state.properties[0];
    const unit = result.current.state.roomUnits.find(u => u.propertyId === property.id)!;
    let created: any;
    await act(async () => {
      created = await result.current.createReservation({
        propertyId: property.id, roomTypeId: unit.roomTypeId, roomUnitId: unit.id, guestName: 'Paid', guestEmail: 'p@example.com',
        guestPhone: '+61400000000', guestCount: { adults: 1, children: 0 }, checkInDate: '2027-03-10', checkOutDate: '2027-03-12',
        baseRatePerNightAUD: 500, totalPriceAUD: 1000, depositPaidAUD: 1000, paymentStatus: 'paid' as const,
        bookingStatus: 'confirmed' as const, bookingSource: 'Direct Website' as const, optionalServices: []
      } as any);
    });
    await act(async () => { await result.current.checkInGuest(created.reservation.id); });
    let out: any;
    await act(async () => { out = await result.current.checkOutGuest(created.reservation.id); });
    expect(out.success).toBe(true);
  });
});

describe('DEC-04: first-night deposit, manual payment on live bookings', () => {
  beforeEach(() => localStorage.clear());

  async function openWizardAtPayment(remote: boolean) {
    const { BookingWizardModal } = await import('../src/components/customer/BookingWizardModal');
    const { result } = renderHook(() => useHotelStore());
    const store = { ...result.current, isRemote: remote } as typeof result.current;
    const property = store.state.properties[0];
    const roomType = store.state.roomTypes.find(r => r.propertyId === property.id)!;
    render(<BookingWizardModal property={property} initialRoomType={roomType} initialCheckIn="2027-07-06" initialCheckOut="2027-07-09"
      initialAdults={2} initialChildren={0} store={store} onClose={() => {}} />);
    fireEvent.click(screen.getByText('wizard.continue'));                       // services -> guest details
    const inputs = document.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: 'Live Guest' } });
    fireEvent.change(inputs[1], { target: { value: 'live@example.com' } });
    fireEvent.change(inputs[2], { target: { value: '+61400000001' } });
    fireEvent.click(screen.getByText('wizard.continue'));                       // -> review
    fireEvent.click(screen.getByText('wizard.continue'));                       // -> payment
    return roomType;
  }

  it('live booking: shows manual-payment instructions and no card fields', async () => {
    await openWizardAtPayment(true);
    expect(screen.getByTestId('manual-pay-panel')).toBeTruthy();
    expect(screen.queryByText('wizard.simulatedPayment')).toBeNull();
    expect(screen.queryByText('wizard.cardNumber')).toBeNull();
    expect(screen.queryByText('wizard.payFull')).toBeNull();
  });

  it('demo booking: keeps the labelled simulated card step', async () => {
    await openWizardAtPayment(false);
    expect(screen.queryByTestId('manual-pay-panel')).toBeNull();
    expect(screen.getByText('wizard.simulatedPayment')).toBeTruthy();
  });
});
