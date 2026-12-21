import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import '../src/i18n/config';
import { WaiveFeePanel } from '../src/components/admin/WaiveFeePanel';

const res = (fee: number) => ({ id: 'r', referenceNumber: 'VEL-1', totalPriceAUD: 400, depositPaidAUD: 400, cancellationFeeAUD: fee, bookingStatus: 'cancelled' }) as any;

describe('WaiveFeePanel', () => {
  it('shows nothing when no fee was kept', () => {
    const { container } = render(<WaiveFeePanel reservation={res(0)} onWaive={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('needs a reason before the fee can be waived, then sends it', async () => {
    const onWaive = vi.fn().mockResolvedValue({ success: true });
    render(<WaiveFeePanel reservation={res(200)} onWaive={onWaive} />);
    fireEvent.click(screen.getByRole('button', { name: /waive fee/i }));
    const confirm = screen.getByRole('button', { name: /waive fee/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Guest was ill' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(onWaive).toHaveBeenCalledWith('Guest was ill'));
  });

  it('shows the server\'s refusal and stays open', async () => {
    const onWaive = vi.fn().mockResolvedValue({ success: false, error: 'Only a manager or owner may waive a cancellation fee.' });
    render(<WaiveFeePanel reservation={res(200)} onWaive={onWaive} />);
    fireEvent.click(screen.getByRole('button', { name: /waive fee/i }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: /waive fee/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/manager or owner/);
  });
});
