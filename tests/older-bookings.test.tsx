import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import '../src/i18n/config';

const search = vi.fn();
vi.mock('../src/services/hotelRepository', () => ({
  searchOlderReservationsRemote: (...a: unknown[]) => search(...a),
  OLDER_SEARCH_LIMIT: 100
}));
import { OlderBookingsPanel } from '../src/components/admin/OlderBookingsPanel';

const row = (ref: string) => ({ id: ref, referenceNumber: ref, guestName: 'Ann Lee', checkInDate: '2024-01-02', checkOutDate: '2024-01-04', bookingStatus: 'checked_out', totalPriceAUD: 840 });

describe('OlderBookingsPanel', () => {
  beforeEach(() => { search.mockReset(); });

  it('searches with the typed reference and dates, then lists the bookings', async () => {
    search.mockResolvedValue({ rows: [row('VEL-OLD1')], more: false });
    render(<OlderBookingsPanel />);
    fireEvent.change(screen.getByPlaceholderText('VEL-'), { target: { value: 'OLD' } });
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    expect(await screen.findByText('VEL-OLD1')).toBeTruthy();
    expect(search).toHaveBeenCalledWith({ reference: 'OLD', from: undefined, to: undefined });
    expect(screen.getByText('Ann Lee')).toBeTruthy();
  });

  it('says so when nothing matches, and warns when the list was cut', async () => {
    search.mockResolvedValueOnce({ rows: [], more: false });
    render(<OlderBookingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    expect(await screen.findByText(/no older booking/i)).toBeTruthy();
    search.mockResolvedValueOnce({ rows: [row('VEL-A')], more: true });
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    expect(await screen.findByText(/showing the newest 100/i)).toBeTruthy();
  });

  it('shows the error when the lookup fails', async () => {
    search.mockImplementation(async () => { throw new Error('permission denied'); });
    render(<OlderBookingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    await new Promise(r => setTimeout(r, 50));
    expect(document.body.textContent).toContain('permission denied');
  });
});
