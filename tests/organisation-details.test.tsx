import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const setRemote = vi.fn(async () => ({ success: true }));
vi.mock('../src/services/hotelRepository', () => ({
  organisationDetailsRemote: vi.fn(async () => ({ legalName: 'Sample Pty Ltd', abn: '' })),
  setOrganisationDetailsRemote: (...a: unknown[]) => (setRemote as any)(...a)
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { OrganisationDetailsPanel } from '../src/components/admin/OrganisationDetailsPanel';

describe('OrganisationDetailsPanel (B18)', () => {
  beforeEach(() => setRemote.mockClear());

  it('loads the current legal name', async () => {
    render(<OrganisationDetailsPanel organisationId="o1" />);
    await waitFor(() => expect((screen.getByLabelText('settings.orgLegalName') as HTMLInputElement).value).toBe('Sample Pty Ltd'));
  });

  it('refuses a bad ABN without calling the server', async () => {
    render(<OrganisationDetailsPanel organisationId="o1" />);
    fireEvent.change(screen.getByLabelText('settings.orgAbn'), { target: { value: '1234' } });
    fireEvent.click(screen.getByText('settings.orgSave'));
    expect(await screen.findByText('settings.orgAbnInvalid')).toBeTruthy();
    expect(setRemote).not.toHaveBeenCalled();
  });

  it('saves digits only and refreshes the invoice data', async () => {
    const onSaved = vi.fn();
    render(<OrganisationDetailsPanel organisationId="o1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('settings.orgAbn'), { target: { value: '12 345 678 901' } });
    fireEvent.click(screen.getByText('settings.orgSave'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(setRemote).toHaveBeenCalledWith('o1', expect.any(String), '12345678901');
  });
});
