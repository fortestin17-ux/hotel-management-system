import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import '../src/i18n/config';

const rows = [
  { id: 'e1', code: 'breakfast', name: 'Breakfast', description: '', costAUD: 45, perPerson: true, perNight: true, isActive: true },
  { id: 'e2', code: 'late', name: 'Late check-out', description: '', costAUD: 95, perPerson: false, perNight: false, isActive: false }
];
const list = vi.fn();
const update = vi.fn();
vi.mock('../src/services/hotelRepository', () => ({
  listExtrasAdminRemote: (...a: unknown[]) => list(...a),
  updateExtraRemote: (...a: unknown[]) => update(...a)
}));
import { ExtrasPriceList } from '../src/components/admin/ExtrasPriceList';

describe('ExtrasPriceList', () => {
  beforeEach(() => { list.mockReset().mockResolvedValue(rows); update.mockReset().mockResolvedValue({ success: true }); });

  it('lists every extra, including a switched-off one', async () => {
    render(<ExtrasPriceList organisationId="o" canEdit />);
    expect(await screen.findByText('Breakfast')).toBeTruthy();
    expect(screen.getByText('Late check-out')).toBeTruthy();
  });

  it('saves a new price in dollars', async () => {
    render(<ExtrasPriceList organisationId="o" canEdit />);
    const input = await screen.findByLabelText(/price for breakfast/i);
    fireEvent.change(input, { target: { value: '50' } });
    fireEvent.click(screen.getAllByRole('button', { name: /save price/i })[0]);
    await waitFor(() => expect(update).toHaveBeenCalledWith('e1', { costAUD: 50 }));
  });

  it('refuses a negative price without calling the server', async () => {
    render(<ExtrasPriceList organisationId="o" canEdit />);
    fireEvent.change(await screen.findByLabelText(/price for breakfast/i), { target: { value: '-1' } });
    fireEvent.click(screen.getAllByRole('button', { name: /save price/i })[0]);
    expect(await screen.findByText(/0 or more/i)).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });

  it('switches an extra off and on', async () => {
    render(<ExtrasPriceList organisationId="o" canEdit />);
    await screen.findByText('Breakfast');
    fireEvent.click(screen.getByRole('button', { name: /switch off/i }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('e1', { isActive: false }));
    fireEvent.click(screen.getByRole('button', { name: /switch on/i }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('e2', { isActive: true }));
  });

  it('is read-only for someone who cannot edit', async () => {
    render(<ExtrasPriceList organisationId="o" canEdit={false} />);
    await screen.findByText('Breakfast');
    expect(screen.queryByRole('button', { name: /save price/i })).toBeNull();
  });
});
