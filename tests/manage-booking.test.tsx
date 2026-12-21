import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

// The page talks to the database only through these repository calls.
const repo = vi.hoisted(() => ({
  manageGetRemote: vi.fn(),
  manageCancelRemote: vi.fn(),
  manageUpdateRemote: vi.fn(),
  manageRequestChangeRemote: vi.fn(),
  manageWithdrawChangeRemote: vi.fn(),
  quoteStayRemote: vi.fn(async () => ({ totalAUD: 900, depositAUD: 450 }))
}));
vi.mock('../src/services/hotelRepository', () => repo);

import { ManageBookingView } from '../src/components/customer/ManageBookingView';

const booking = (over: object = {}) => ({
  reference: 'VEL-ABCD1234', status: 'confirmed', source: 'direct_website', checkIn: '2027-03-10', checkOut: '2027-03-12', nights: 2,
  adults: 2, children: 0, roomTypeId: 'rt1', roomTypeName: 'Ocean Suite', propertyId: 'p1', propertyName: 'Sample Coastal',
  timeZone: 'Australia/Sydney', checkInTime: '14:00', totalAUD: 800, paidAUD: 400, guestName: 'Ann Smith', guestEmail: 'a@x.com',
  guestPhone: '0400', cancelDeadline: '2027-03-08T03:00:00Z', late: false, feeIfCancelledAUD: 0, cancellationFeeAUD: 0,
  canCancel: true, canChange: true, ...over
});
const store = { state: { roomTypes: [{ id: 'rt1', propertyId: 'p1', name: 'Ocean Suite' }, { id: 'rt2', propertyId: 'p1', name: 'Timber Chalet' }] } } as never;
const property = { id: 'p1', name: 'Sample Coastal', timeZone: 'Australia/Sydney' } as never;

function open() {
  render(<ManageBookingView token="tok123" property={property} store={store} onNavigate={() => {}} />);
  fireEvent.change(screen.getByLabelText('manage.lastName'), { target: { value: 'Smith' } });
  fireEvent.change(screen.getByLabelText('manage.checkInDate'), { target: { value: '2027-03-10' } });
  fireEvent.click(screen.getByText('manage.open'));
}

describe('ManageBookingView', () => {
  beforeEach(() => Object.values(repo).forEach(f => 'mockClear' in f && f.mockClear()));

  it('asks for the last name and check-in date first and shows the server refusal', async () => {
    repo.manageGetRemote.mockResolvedValue({ ok: false, error: 'The last name or check-in date does not match this booking.' });
    open();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('does not match'));
    expect(repo.manageGetRemote).toHaveBeenCalledWith({ token: 'tok123', lastName: 'Smith', checkIn: '2027-03-10' });
    expect(screen.queryByTestId('manage-booking')).toBeNull();
  });

  it('opens the booking with the right answers', async () => {
    repo.manageGetRemote.mockResolvedValue({ ok: true, booking: booking() });
    open();
    await waitFor(() => expect(screen.getByTestId('manage-booking')).toBeTruthy());
    expect(screen.getByText('#VEL-ABCD1234')).toBeTruthy();
  });

  it('cancel shows the deadline and the free-cancel refund, then cancels', async () => {
    repo.manageGetRemote.mockResolvedValue({ ok: true, booking: booking() });
    repo.manageCancelRemote.mockResolvedValue({ ok: true, booking: booking({ status: 'cancelled', canCancel: false, canChange: false }) });
    open();
    await waitFor(() => screen.getByText('manage.cancel'));
    fireEvent.click(screen.getByText('manage.cancel'));
    expect(screen.getByTestId('cancel-box').textContent).toContain('manage.cancelFree');
    fireEvent.click(screen.getByText('manage.confirmCancel'));
    await waitFor(() => expect(repo.manageCancelRemote).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('manage.cancel')).toBeNull());
  });

  it('after the deadline the cancel box shows the late fee wording', async () => {
    repo.manageGetRemote.mockResolvedValue({ ok: true, booking: booking({ late: true, feeIfCancelledAUD: 400, canChange: false }) });
    open();
    await waitFor(() => screen.getByText('manage.cancel'));
    // no change button inside the late window (F3 4b)
    expect(screen.queryByText('manage.requestChange')).toBeNull();
    expect(screen.getByText('manage.changeNotOffered')).toBeTruthy();
    fireEvent.click(screen.getByText('manage.cancel'));
    expect(screen.getByTestId('cancel-box').textContent).toContain('manage.cancelLate');
  });

  it('a change request shows the server price first and sends the request', async () => {
    repo.manageGetRemote.mockResolvedValue({ ok: true, booking: booking() });
    repo.manageRequestChangeRemote.mockResolvedValue({ ok: true, booking: booking({ canChange: false, pendingChange: { id: 'c1', newCheckIn: '2027-03-17', newCheckOut: '2027-03-19', newRoomTypeId: 'rt2', oldTotalAUD: 800, newTotalAUD: 900 } }) });
    open();
    await waitFor(() => screen.getByText('manage.requestChange'));
    fireEvent.click(screen.getByText('manage.requestChange'));
    fireEvent.change(screen.getByLabelText('search.checkIn'), { target: { value: '2027-03-17' } });
    fireEvent.change(screen.getByLabelText('search.checkOut'), { target: { value: '2027-03-19' } });
    await waitFor(() => expect(screen.getByTestId('change-quote')).toBeTruthy());
    expect(repo.quoteStayRemote).toHaveBeenCalledWith('p1', 'rt1', '2027-03-17', '2027-03-19');
    fireEvent.click(screen.getByText('manage.sendRequest'));
    await waitFor(() => expect(repo.manageRequestChangeRemote).toHaveBeenCalled());
    expect(repo.manageRequestChangeRemote.mock.calls[0][1]).toMatchObject({ checkIn: '2027-03-17', checkOut: '2027-03-19', roomTypeId: 'rt1', adults: 2 });
    await waitFor(() => expect(screen.getByTestId('pending-change')).toBeTruthy());
  });
});
