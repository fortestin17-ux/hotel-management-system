// Demo checkout: a fake card charge that behaves like a payment but is always labelled fake.
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook, render, screen } from '@testing-library/react';
import React from 'react';
import { useHotelStore } from '../src/services/store';
import { simulateCardCharge } from '../src/utils/simulatedPayment';
import { PaymentHistory } from '../src/components/admin/PaymentHistory';

const NOW = new Date('2026-12-16T00:00:00Z');
const GOOD = { number: '4242 4242 4242 4242', expiry: '12/30', cvc: '123' };

describe('simulateCardCharge', () => {
  it('accepts the success test card', () => {
    expect(simulateCardCharge('4242 4242 4242 4242', '12/30', '123', NOW)).toEqual({ ok: true });
  });
  it('declines the decline test card', () => {
    expect(simulateCardCharge('4000 0000 0000 0002', '12/30', '123', NOW)).toEqual({ ok: false, reason: 'declined' });
  });
  it('rejects numbers that are not 16 digits or fail the Luhn check, before any charge', () => {
    expect(simulateCardCharge('4242 4242 4242 4241', '12/30', '123', NOW)).toEqual({ ok: false, reason: 'invalid_card' });
    expect(simulateCardCharge('4242', '12/30', '123', NOW)).toEqual({ ok: false, reason: 'invalid_card' });
    expect(simulateCardCharge('4532 •••• •••• 8892', '12/30', '123', NOW)).toEqual({ ok: false, reason: 'invalid_card' });
  });
  it('rejects an expired or malformed expiry, and a bad CVC', () => {
    expect(simulateCardCharge('4242424242424242', '11/26', '123', NOW)).toEqual({ ok: false, reason: 'invalid_expiry' });
    expect(simulateCardCharge('4242424242424242', '12/26', '123', NOW)).toEqual({ ok: true }); // valid through the end of Dec 2026
    expect(simulateCardCharge('4242424242424242', '1230', '123', NOW)).toEqual({ ok: false, reason: 'invalid_expiry' });
    expect(simulateCardCharge('4242424242424242', '13/30', '123', NOW)).toEqual({ ok: false, reason: 'invalid_expiry' });
    expect(simulateCardCharge('4242424242424242', '12/30', '12', NOW)).toEqual({ ok: false, reason: 'invalid_cvc' });
  });
});

async function booking(store: ReturnType<typeof useHotelStore>, total = 1000) {
  const property = store.state.properties[0];
  const unit = store.state.roomUnits.find(u => u.propertyId === property.id)!;
  const r = await store.createReservation({
    propertyId: property.id, roomTypeId: unit.roomTypeId, roomUnitId: unit.id,
    guestName: 'Sim Guest', guestEmail: 'sim@example.com', guestPhone: '+61400000000',
    guestCount: { adults: 2, children: 0 }, checkInDate: '2027-05-10', checkOutDate: '2027-05-12',
    baseRatePerNightAUD: total / 2, totalPriceAUD: total, depositPaidAUD: 0, paymentStatus: 'pending',
    bookingStatus: 'confirmed', bookingSource: 'Direct Website', optionalServices: []
  });
  return r.reservation!;
}
const find = (store: ReturnType<typeof useHotelStore>, id: string) => store.state.reservations.find(x => x.id === id)!;

describe('store.simulatePayment (demo mode)', () => {
  beforeEach(() => { localStorage.clear(); });

  it('a successful fake charge is paid on the booking and recorded as simulated', async () => {
    const { result } = renderHook(() => useHotelStore());
    let res: any, out: any;
    await act(async () => { res = await booking(result.current); });
    await act(async () => { out = await result.current.simulatePayment(res.id, 1000, GOOD); });
    expect(out.success).toBe(true);
    const r = find(result.current, res.id);
    expect(r.depositPaidAUD).toBe(1000);
    expect(r.paymentStatus).toBe('paid');
    expect(r.payments).toHaveLength(1);
    expect(r.payments![0]).toMatchObject({ simulated: true, status: 'succeeded', amountAUD: 1000, method: 'Card (simulated)' });
  });

  it('a deposit leaves the booking deposit_paid and the rest owing', async () => {
    const { result } = renderHook(() => useHotelStore());
    let res: any;
    await act(async () => { res = await booking(result.current); });
    await act(async () => { await result.current.simulatePayment(res.id, 300, GOOD); });
    const r = find(result.current, res.id);
    expect(r.paymentStatus).toBe('deposit_paid');
    expect(r.depositPaidAUD).toBe(300);
  });

  it('a declined card is kept as a failed attempt and pays nothing, and can then be retried', async () => {
    const { result } = renderHook(() => useHotelStore());
    let res: any, out: any;
    await act(async () => { res = await booking(result.current); });
    await act(async () => { out = await result.current.simulatePayment(res.id, 1000, { ...GOOD, number: '4000 0000 0000 0002' }); });
    expect(out).toMatchObject({ success: false, reason: 'declined' });
    let r = find(result.current, res.id);
    expect(r.depositPaidAUD).toBe(0);
    expect(r.paymentStatus).toBe('pending');
    expect(r.payments![0]).toMatchObject({ status: 'failed', simulated: true, note: 'declined' });

    await act(async () => { out = await result.current.simulatePayment(res.id, 1000, GOOD); });
    expect(out.success).toBe(true);
    r = find(result.current, res.id);
    expect(r.paymentStatus).toBe('paid');
    expect(r.payments!.map(p => p.status)).toEqual(['failed', 'succeeded']);
  });

  it('an invalid card is refused before any charge and records nothing', async () => {
    const { result } = renderHook(() => useHotelStore());
    let res: any, out: any;
    await act(async () => { res = await booking(result.current); });
    await act(async () => { out = await result.current.simulatePayment(res.id, 1000, { ...GOOD, number: '1234' }); });
    expect(out).toMatchObject({ success: false, reason: 'invalid_card' });
    expect(find(result.current, res.id).payments ?? []).toHaveLength(0);
  });

  it('refuses more than the balance, like a real payment', async () => {
    const { result } = renderHook(() => useHotelStore());
    let res: any, out: any;
    await act(async () => { res = await booking(result.current); });
    await act(async () => { out = await result.current.simulatePayment(res.id, 1500, GOOD); });
    expect(out.success).toBe(false);
    expect(find(result.current, res.id).depositPaidAUD).toBe(0);
  });

  it('a staff payment is recorded as a real (not simulated) entry', async () => {
    const { result } = renderHook(() => useHotelStore());
    let res: any;
    await act(async () => { res = await booking(result.current); });
    await act(async () => { await result.current.recordPayment(res.id, 400, 'cash'); });
    expect(find(result.current, res.id).payments![0]).toMatchObject({ simulated: false, status: 'succeeded', method: 'cash', amountAUD: 400 });
  });
});

describe('PaymentHistory on the staff screens', () => {
  it('labels a simulated payment and a failed attempt, and shows nothing when there are none', () => {
    const { container, rerender } = render(<PaymentHistory payments={[]} />);
    expect(container.innerHTML).toBe('');
    rerender(<PaymentHistory payments={[
      { id: 'a', at: '2026-12-16T01:00:00Z', amountAUD: 1000, method: 'Card (simulated)', simulated: true, status: 'failed', note: 'declined' },
      { id: 'b', at: '2026-12-16T01:01:00Z', amountAUD: 1000, method: 'Card (simulated)', simulated: true, status: 'succeeded' },
      { id: 'c', at: '2026-12-16T02:00:00Z', amountAUD: 50, method: 'cash', simulated: false, status: 'succeeded' }
    ]} />);
    expect(screen.getAllByTestId('sim-tag')).toHaveLength(2); // only the fake ones are tagged
    expect(screen.getByText('folio.paymentFailed')).toBeTruthy();
  });
});
