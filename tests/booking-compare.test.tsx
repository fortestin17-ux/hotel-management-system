// B33 Compare side by side (offline demo store, so no Supabase mock here).
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, renderHook } from '@testing-library/react';
import React from 'react';
import { HomepageSearch } from '../src/components/customer/HomepageSearch';
import { useHotelStore } from '../src/services/store';

describe('B33 Compare side by side', () => {
  it('scrolls to the comparison panel with 2 selected, and says what is missing with 1 (no alert)', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useHotelStore());
    const property = result.current.state.properties[0];
    render(<HomepageSearch property={property} store={result.current} onSelectRoomForBooking={() => {}} />);

    const addButtons = () => screen.getAllByText('search.addCompare');
    fireEvent.click(addButtons()[0]);
    fireEvent.click(screen.getByText('search.compareSideBySide'));
    expect(screen.getByRole('alert').textContent).toBe('search.compareNeedTwo');
    expect(alertSpy).not.toHaveBeenCalled();

    fireEvent.click(addButtons()[0]);
    expect(document.getElementById('room-compare')).not.toBeNull();
    scroll.mockClear();
    fireEvent.click(screen.getByText('search.compareSideBySide'));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
