// DEC-06: free until 48 h before the hotel's check-in time (hotel zone), then one night.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { freeCancellationDeadlineMs, suggestCancellationFee, formatInZone } from '../src/utils/cancellationPolicy';
import { CancelBookingDialog } from '../src/components/admin/CancelBookingDialog';

const syd = { timeZone: 'Australia/Sydney', checkInTime: '15:00' };
const booking = { checkInDate: '2027-03-10', baseRatePerNightAUD: 200, totalPriceAUD: 600 };

describe('deadline', () => {
  it('is 48 h before 15:00 hotel time on arrival day (AEDT, UTC+11)', () => {
    expect(new Date(freeCancellationDeadlineMs('2027-03-10', syd)).toISOString()).toBe('2027-03-08T04:00:00.000Z');
  });
  it('uses the hotel check-in time, not a fixed 15:00', () => {
    expect(new Date(freeCancellationDeadlineMs('2027-03-10', { ...syd, checkInTime: '14:00' })).toISOString()).toBe('2027-03-08T03:00:00.000Z');
  });
  it('holds across the daylight-saving change (check-in after DST ends is UTC+10)', () => {
    expect(new Date(freeCancellationDeadlineMs('2027-04-06', syd)).toISOString()).toBe('2027-04-04T05:00:00.000Z');
  });
  it('is read on the hotel clock, so another zone gives another instant', () => {
    const perth = freeCancellationDeadlineMs('2027-03-10', { timeZone: 'Australia/Perth', checkInTime: '15:00' });
    expect(new Date(perth).toISOString()).toBe('2027-03-08T07:00:00.000Z');
  });
});

describe('suggested fee', () => {
  const deadline = Date.parse('2027-03-08T04:00:00.000Z');
  it('is 0 before the deadline and exactly at it', () => {
    expect(suggestCancellationFee(booking, syd, deadline - 1)).toMatchObject({ late: false, feeAUD: 0 });
    expect(suggestCancellationFee(booking, syd, deadline)).toMatchObject({ late: false, feeAUD: 0 });
  });
  it('is one night after the deadline', () => {
    expect(suggestCancellationFee(booking, syd, deadline + 1)).toMatchObject({ late: true, feeAUD: 200 });
  });
  it('never exceeds the booking total', () => {
    expect(suggestCancellationFee({ ...booking, totalPriceAUD: 150 }, syd, deadline + 1).feeAUD).toBe(150);
  });
  it('formats the deadline on the hotel clock', () => {
    expect(formatInZone(deadline, 'Australia/Sydney')).toMatch(/8 Mar 2027/);
    expect(formatInZone(deadline, 'Australia/Sydney')).toMatch(/3:00\s?pm/i);
  });
  it('always shows the short English zone name, never a bare GMT offset', () => {
    for (const lang of ['en', 'vi', 'ar', 'zh-CN', 'ko']) {
      const out = formatInZone(deadline, 'Australia/Sydney', lang);
      expect(out, lang).toContain('AEDT');
      expect(out, lang).not.toMatch(/GMT/);
    }
    expect(formatInZone(Date.parse('2027-06-01T00:00:00Z'), 'Australia/Perth', 'vi')).toContain('AWST');
  });
  it('follows the UI language but keeps Latin digits, isolated for right-to-left text', () => {
    const vi = formatInZone(deadline, 'Australia/Sydney', 'vi');
    const ar = formatInZone(deadline, 'Australia/Sydney', 'ar');
    expect(vi).toMatch(/2027/);
    expect(vi).not.toMatch(/Mar/);          // not the English month name
    expect(ar).toMatch(/2027/);             // Latin digits, not Arabic-Indic
    expect(ar.startsWith('\u2068') && ar.endsWith('\u2069')).toBe(true);
    expect(formatInZone(deadline, 'Australia/Sydney', 'zz_zz')).toMatch(/8 Mar 2027/); // bad locale falls back
  });
});

const res = (over: object = {}) => ({ id: 'r', referenceNumber: 'VEL-1', totalPriceAUD: 600, depositPaidAUD: 600, cancellationFeeAUD: 0,
  bookingStatus: 'confirmed', checkInDate: '2027-03-10', baseRatePerNightAUD: 200, cancelledAt: null, ...over }) as never;
const feeInput = () => screen.getByRole('spinbutton') as HTMLInputElement;

describe('cancel dialog pre-fill', () => {
  it('before the deadline: fee pre-filled 0 and the free-cancellation line shown', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-03-01T00:00:00Z'));
    render(<CancelBookingDialog reservation={res()} property={syd} mode="cancel" onSubmit={async () => ({ success: true })} onClose={() => {}} />);
    expect(feeInput().value).toBe('0');
    expect(screen.getByTestId('policy-line').textContent).toContain('folio.policyBefore');
    vi.useRealTimers();
  });
  it('after the deadline: fee pre-filled with one night and the deadline line shown', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-03-09T00:00:00Z'));
    render(<CancelBookingDialog reservation={res()} property={syd} mode="cancel" onSubmit={async () => ({ success: true })} onClose={() => {}} />);
    expect(feeInput().value).toBe('200');
    expect(screen.getByTestId('policy-line').textContent).toContain('folio.policyAfter');
    vi.useRealTimers();
  });
  it('staff can still change the pre-filled fee, and the changed fee is what is sent', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-03-09T00:00:00Z'));
    const onSubmit = vi.fn(async () => ({ success: true }));
    render(<CancelBookingDialog reservation={res()} property={syd} mode="cancel" onSubmit={onSubmit} onClose={() => {}} />);
    fireEvent.change(feeInput(), { target: { value: '50' } });
    fireEvent.click(screen.getByText('folio.confirmCancel'));
    expect(onSubmit).toHaveBeenCalledWith({ feeAUD: 50, refund: true, reason: undefined });
    vi.useRealTimers();
  });
  it('set-fee mode judges the deadline at the time the guest cancelled, not now', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-03-20T00:00:00Z')); // long after check-in
    render(<CancelBookingDialog reservation={res({ bookingStatus: 'cancelled', cancelledAt: '2027-03-01T00:00:00Z' })} property={syd} mode="apply" onSubmit={async () => ({ success: true })} onClose={() => {}} />);
    expect(feeInput().value).toBe('0'); // guest cancelled in time
    vi.useRealTimers();
  });
  it('a fee already on the booking stays and the policy line is hidden', () => {
    render(<CancelBookingDialog reservation={res({ bookingStatus: 'cancelled', cancellationFeeAUD: 500 })} property={syd} mode="apply" onSubmit={async () => ({ success: true })} onClose={() => {}} />);
    expect(feeInput().value).toBe('500');
    expect(screen.queryByTestId('policy-line')).toBeNull();
  });
});
