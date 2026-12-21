import { Reservation } from '../types/hotel';

export interface BoardFacts {
  roomUnitId: string;
  arriving: boolean;
  staying: boolean;
  leaving: boolean;
  guests: number;
}

/**
 * Today's arriving / staying / leaving per room, worked out from bookings the signed-in
 * user is allowed to read (front desk, manager, owner). The housekeeping role cannot read
 * bookings and gets the same facts from `housekeeping_board` instead (DEC-19).
 */
export function buildHousekeepingBoard(
  reservations: Reservation[],
  propertyId: string,
  today: string
): Map<string, BoardFacts> {
  const m = new Map<string, BoardFacts>();
  for (const r of reservations) {
    if (r.propertyId !== propertyId || !r.roomUnitId) continue;
    const open = r.bookingStatus === 'confirmed' || r.bookingStatus === 'checked_in';
    if (!open || r.checkInDate > today || r.checkOutDate < today) continue;
    m.set(r.roomUnitId, {
      roomUnitId: r.roomUnitId,
      arriving: r.checkInDate === today && r.bookingStatus !== 'checked_in',
      staying: r.bookingStatus === 'checked_in' && r.checkInDate <= today && r.checkOutDate > today,
      leaving: r.bookingStatus === 'checked_in' && r.checkOutDate === today,
      guests: r.guestCount.adults + r.guestCount.children
    });
  }
  return m;
}
