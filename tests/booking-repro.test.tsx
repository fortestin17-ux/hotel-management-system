// B25 reproduction (offline demo store): can a room type be saved at $0 / negative / NaN?
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHotelStore } from '../src/services/store';

beforeEach(() => localStorage.clear());

describe('B25 reproduction', () => {
  it('refuses a base price of 0, negative and NaN, and keeps the old price', async () => {
    const { result } = renderHook(() => useHotelStore());
    const rt = result.current.state.roomTypes[0];
    const before = rt.basePriceAUD;
    const outcomes: string[] = [];
    for (const bad of [0, -50, NaN]) {
      let r: any;
      await act(async () => { r = await result.current.updateRoomTypePrice(rt.id, bad); });
      const now = result.current.state.roomTypes.find(x => x.id === rt.id)!.basePriceAUD;
      outcomes.push(`price ${bad} -> success=${r.success}, stored=${now}`);
    }
    console.log('REPRO B25:\n  ' + outcomes.join('\n  ') + `\n  (original price ${before})`);
    expect(result.current.state.roomTypes.find(x => x.id === rt.id)!.basePriceAUD).toBe(before);
  });
});
