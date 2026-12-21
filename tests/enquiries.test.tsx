import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import '../src/i18n/config';

const submit = vi.fn();
const list = vi.fn();
const setStatus = vi.fn();
vi.mock('../src/services/supabaseClient', () => ({ isSupabaseConfigured: true, supabase: null }));
vi.mock('../src/services/hotelRepository', () => ({
  submitEnquiryRemote: (...a: unknown[]) => submit(...a),
  listEnquiriesRemote: (...a: unknown[]) => list(...a),
  setEnquiryStatusRemote: (...a: unknown[]) => setStatus(...a)
}));
import { CustomerContactView } from '../src/components/customer/CustomerContactView';
import { CustomerDiningView } from '../src/components/customer/CustomerDiningView';
import { EnquiriesPanel } from '../src/components/admin/EnquiriesPanel';

const property = { id: 'p1', name: 'Sample Byron Bay', email: 'desk@example.com', phone: '', address: '', location: '', checkInTime: '14:00', checkOutTime: '10:00', timeZone: 'Australia/Sydney' } as any;

beforeEach(() => { submit.mockReset(); list.mockReset(); setStatus.mockReset(); });

describe('Contact page (CS-81)', () => {
  it('saves the enquiry for the hotel instead of opening the mail app', async () => {
    submit.mockResolvedValue({ success: true });
    render(<CustomerContactView property={property} properties={[property]} onNavigate={() => {}} />);
    fireEvent.change(document.getElementById('contact-name')!, { target: { value: 'Ann Lee' } });
    fireEvent.change(document.getElementById('contact-email')!, { target: { value: 'ann@example.com' } });
    fireEvent.change(document.getElementById('contact-message')!, { target: { value: 'Do you allow dogs?' } });
    fireEvent.click(screen.getByRole('button', { name: /send my enquiry/i }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ propertyId: 'p1', kind: 'contact', name: 'Ann Lee', email: 'ann@example.com', message: 'Do you allow dogs?' })));
    expect(await screen.findByText(/we have your message/i)).toBeTruthy();
    expect(screen.queryByText(/no mail service is connected/i)).toBeNull();
  });

  it('shows the refusal and does not claim success', async () => {
    submit.mockResolvedValue({ success: false, error: 'Please check your name, email and message and try again.' });
    render(<CustomerContactView property={property} properties={[property]} onNavigate={() => {}} />);
    fireEvent.change(document.getElementById('contact-name')!, { target: { value: 'A' } });
    fireEvent.change(document.getElementById('contact-email')!, { target: { value: 'a@example.com' } });
    fireEvent.change(document.getElementById('contact-message')!, { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: /send my enquiry/i }));
    expect(await screen.findByText(/please check your name/i)).toBeTruthy();
    expect(screen.queryByText(/we have your message/i)).toBeNull();
  });
});

describe('Dining page (CS-104)', () => {
  it('"Request a table" asks for details and saves a real request', async () => {
    submit.mockResolvedValue({ success: true });
    render(<CustomerDiningView property={property} onNavigate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /request table reservation/i }));
    expect(submit).not.toHaveBeenCalled();
    const form = screen.getByTestId('dining-form');
    const inputs = form.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: 'Bo Chan' } });
    fireEvent.change(inputs[1], { target: { value: 'bo@example.com' } });
    fireEvent.change(inputs[2], { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: /send my request/i }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ propertyId: 'p1', kind: 'dining', partySize: 4, name: 'Bo Chan' })));
  });
});

describe('EnquiriesPanel', () => {
  const rows = [
    { id: 'a', kind: 'dining', name: 'Bo Chan', email: 'bo@example.com', phone: '', subject: '', message: '', partySize: 4, preferredDate: '2027-01-10', status: 'new', createdAt: '2026-12-16T01:00:00Z' },
    { id: 'b', kind: 'contact', name: 'Ann Lee', email: 'ann@example.com', phone: '', subject: 'Pets', message: 'Do you allow dogs?', partySize: null, preferredDate: null, status: 'done', createdAt: '2026-12-15T01:00:00Z' }
  ];
  it('lists enquiries and marks one done', async () => {
    list.mockResolvedValue(rows); setStatus.mockResolvedValue({ success: true });
    render(<EnquiriesPanel propertyId="p1" />);
    expect(await screen.findByText('Bo Chan')).toBeTruthy();
    expect(screen.getByText('Do you allow dogs?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /mark done/i }));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('a', true));
    fireEvent.click(screen.getByRole('button', { name: /reopen/i }));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('b', false));
  });
  it('says so when there are none', async () => {
    list.mockResolvedValue([]);
    render(<EnquiriesPanel propertyId="p1" />);
    expect(await screen.findByText(/no enquiries yet/i)).toBeTruthy();
  });
});
