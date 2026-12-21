import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { cancellationPreview } from '../src/utils/folio';
import { CancelBookingDialog } from '../src/components/admin/CancelBookingDialog';

const res = (over: object = {}) => ({ id: 'r', referenceNumber: 'VEL-1', totalPriceAUD: 2937, depositPaidAUD: 2937, cancellationFeeAUD: 0, bookingStatus: 'cancelled', checkInDate: '2027-03-10', baseRatePerNightAUD: 979, cancelledAt: null, ...over }) as never;

describe('cancellationPreview', () => {
  it('new fee, keep the money: fee taken from payments, rest held', () => {
    expect(cancellationPreview(res(), 500, false)).toEqual({ feeAUD: 500, keptAUD: 500, owingAUD: 0, refundAUD: 0, heldAUD: 2437 });
  });
  it('new fee with refund', () => {
    expect(cancellationPreview(res(), 500, true)).toMatchObject({ refundAUD: 2437, heldAUD: 0 });
  });
  it('live regression: fee already $500, typed 0, refund -> refunds $2,437 (not $2,937)', () => {
    expect(cancellationPreview(res({ cancellationFeeAUD: 500 }), 0, true)).toEqual({ feeAUD: 500, keptAUD: 500, owingAUD: 0, refundAUD: 2437, heldAUD: 0 });
  });
  it('fee above what was paid leaves the rest owing', () => {
    expect(cancellationPreview(res({ depositPaidAUD: 100 }), 500, true)).toMatchObject({ keptAUD: 100, owingAUD: 400, refundAUD: 0 });
  });
});

describe('CancelBookingDialog in set-fee mode on a booking that already has a fee', () => {
  it('shows the existing fee read-only and submits fee 0 with the refund choice', () => {
    const onSubmit = vi.fn(async () => ({ success: true }));
    render(<CancelBookingDialog reservation={res({ cancellationFeeAUD: 500 })} property={{ timeZone: "Australia/Sydney", checkInTime: "15:00" }} mode="apply" onSubmit={onSubmit} onClose={() => {}} />);
    const input = screen.getByRole('spinbutton') as HTMLInputElement;
    expect(input.value).toBe('500');
    expect(input.readOnly).toBe(true);
    fireEvent.click(screen.getByText('folio.confirmApply'));
    expect(onSubmit).toHaveBeenCalledWith({ feeAUD: 0, refund: true, reason: undefined });
  });
});
