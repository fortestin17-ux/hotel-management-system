import React, { useState } from 'react';
import { endedWithFee } from '../../utils/folio';
import { useCheckOutFlow } from './CheckOutBalanceDialog';
import { Property, Reservation, RoomUnit, RoomType } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD, formatDateAU, formatDateShortAU, getTodayISO } from '../../utils/formatters';
import { isRoomUnitAvailable, calculateNights } from '../../utils/bookingEngine';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  BedDouble, 
  User, 
  Clock, 
  AlertTriangle,
  Wrench,
  CheckCircle2,
  XCircle,
  Edit2
} from 'lucide-react';
import { addDays, priceStayForRoomType } from '../../utils/bookingEngine';

interface TapeChartCalendarProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const TapeChartCalendar: React.FC<TapeChartCalendarProps> = ({ property, store }) => {
  const { state, updateReservation, checkInGuest, cancelReservation, updateRoomUnitStatus, createReservation } = store;

  const checkout = useCheckOutFlow(store);

  // Timeline view range: 7 days, 14 days, or 30 days
  const [viewDays, setViewDays] = useState<number>(14);
  const [startDateStr, setStartDateStr] = useState<string>(() => {
    // Show 2 days back for context. Pure calendar arithmetic: no Date objects,
    // so daylight saving cannot shift or repeat a column (B16).
    return addDays(getTodayISO(property.timeZone), -2);
  });

  const [selectedRoomCategory, setSelectedRoomCategory] = useState<string>('all');
  const [selectedRes, setSelectedRes] = useState<Reservation | null>(null);
  const [isEditingRes, setIsEditingRes] = useState<boolean>(false);
  
  // Reassignment / Edit modal state
  const [editTargetUnitId, setEditTargetUnitId] = useState<string>('');
  const [editCheckIn, setEditCheckIn] = useState<string>('');
  const [editCheckOut, setEditCheckOut] = useState<string>('');
  const [reassignError, setReassignError] = useState<string | null>(null);

  // Manual new booking modal state
  const [showNewBookingModal, setShowNewBookingModal] = useState<boolean>(false);
  const [newGuestName, setNewGuestName] = useState<string>('');
  const [newGuestEmail, setNewGuestEmail] = useState<string>('');
  const [newRoomTypeId, setNewRoomTypeId] = useState<string>('');
  const [newRoomUnitId, setNewRoomUnitId] = useState<string>('');
  const [newCheckIn, setNewCheckIn] = useState<string>(startDateStr);
  const [newCheckOut, setNewCheckOut] = useState<string>(() => {
    return addDays(startDateStr, 3);
  });

  // Calculate array of Date objects for columns
  const datesList: string[] = [];
  for (let i = 0; i < viewDays; i++) {
    datesList.push(addDays(startDateStr, i));
  }
  const todayStr = getTodayISO(property.timeZone);
  // Noon avoids a UTC-parsed midnight landing on the previous local day.
  const civil = (dateStr: string) => new Date(`${dateStr}T12:00:00`);

  // Filter units for property & category
  const propertyUnits = state.roomUnits.filter(u => u.propertyId === property.id);
  const filteredUnits = selectedRoomCategory === 'all'
    ? propertyUnits
    : propertyUnits.filter(u => {
        const rt = state.roomTypes.find(type => type.id === u.roomTypeId);
        return rt?.category.toLowerCase() === selectedRoomCategory.toLowerCase();
      });

  const activeReservations = state.reservations.filter(
    r => r.propertyId === property.id && !endedWithFee(r.bookingStatus)
  );

  const shiftDays = (delta: number) => {
    setStartDateStr(addDays(startDateStr, delta));
  };

  const handleOpenEditModal = (res: Reservation) => {
    setSelectedRes(res);
    setEditTargetUnitId(res.roomUnitId);
    setEditCheckIn(res.checkInDate);
    setEditCheckOut(res.checkOutDate);
    setReassignError(null);
    setIsEditingRes(true);
  };

  const handleSaveReassignment = async () => {
    if (!selectedRes) return;
    setReassignError(null);

    const result = await updateReservation(selectedRes.id, {
      roomUnitId: editTargetUnitId,
      checkInDate: editCheckIn,
      checkOutDate: editCheckOut
    });

    if (result.success) {
      setIsEditingRes(false);
      setSelectedRes(null);
    } else {
      setReassignError(result.error || 'Failed to reassign room unit.');
    }
  };

  const handleCreateManualBooking = async () => {
    if (!newGuestName || !newGuestEmail || !newRoomUnitId) {
      alert('Please fill out all required fields for the manual reservation.');
      return;
    }

    const unit = state.roomUnits.find(u => u.id === newRoomUnitId);
    const rt = state.roomTypes.find(t => t.id === (unit?.roomTypeId || newRoomTypeId));

    if (!unit || !rt) return;

    const stayPrice = priceStayForRoomType(rt.basePriceAUD, rt.id, property.id, newCheckIn, newCheckOut, state.seasonalRates);

    const res = await createReservation({
      propertyId: property.id,
      roomTypeId: rt.id,
      roomUnitId: unit.id,
      guestName: newGuestName,
      guestEmail: newGuestEmail,
      guestPhone: '',
      guestCount: { adults: 2, children: 0 },
      checkInDate: newCheckIn,
      checkOutDate: newCheckOut,
      baseRatePerNightAUD: rt.basePriceAUD,
      totalPriceAUD: stayPrice.grossTotalAUD,
      depositPaidAUD: stayPrice.grossTotalAUD,
      paymentStatus: 'paid',
      bookingStatus: 'confirmed',
      bookingSource: 'Phone/Walk-in',
      optionalServices: []
    });

    if (res.success) {
      setShowNewBookingModal(false);
      setNewGuestName('');
      setNewGuestEmail('');
    } else {
      alert(res.error || 'Conflict detected!');
    }
  };

  return (
    <div className="space-y-6">
      {checkout.dialog}
      {/* Tape Chart Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-emerald-600" />
            Room Planning Tape Chart Calendar
          </h2>
          <p className="text-xs text-slate-500">
            Interactive room inventory matrix for {property.name}. Click any booking bar to reassign rooms, change dates, or check-in guests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Navigation Controls */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              onClick={() => shiftDays(-7)}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 rounded-lg"
              title="Previous Week"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setStartDateStr(todayStr)}
              className="px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 rounded-md"
            >
              Today
            </button>
            <button
              onClick={() => shiftDays(7)}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 rounded-lg"
              title="Next Week"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* View Days Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs">
            {[7, 14, 30].map(days => (
              <button
                key={days}
                onClick={() => setViewDays(days)}
                className={`px-2.5 py-1 font-semibold rounded-lg transition-colors ${
                  viewDays === days 
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' 
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {days}D
              </button>
            ))}
          </div>

          {/* New Booking CTA */}
          <button
            onClick={() => setShowNewBookingModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-xl shadow-xs transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>+ Manual Booking</span>
          </button>
        </div>
      </div>

      {/* Booking Status Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
        <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Status Legend:</span>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-emerald-600" />
          <span>Confirmed</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-blue-600" />
          <span>Checked In</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-slate-400" />
          <span>Checked Out</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-amber-500" />
          <span>Deposit / Pending</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-red-600" />
          <span>Out of Service (Maintenance)</span>
        </div>
      </div>

      {/* Main Grid Timeline Matrix */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <div className="min-w-[900px] divide-y divide-slate-100 dark:divide-slate-800">
            
            {/* Header Row: Dates */}
            <div className="flex bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-20">
              <div className="w-48 shrink-0 p-3 text-xs font-bold font-display uppercase tracking-wider text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 sticky left-0 z-30">
                Physical Rooms ({filteredUnits.length})
              </div>

              <div className="flex-1 flex divide-x divide-slate-200 dark:divide-slate-700/60">
                {datesList.map(dateStr => {
                  const d = civil(dateStr);
                  const isToday = dateStr === todayStr;
                  const isWeekend = d.getDay() === 0 || d.getDay() === 6;

                  return (
                    <div
                      key={dateStr}
                      className={`flex-1 min-w-[50px] p-2 text-center text-[11px] font-semibold transition-colors ${
                        isToday ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold' :
                        isWeekend ? 'bg-slate-200/50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300' :
                        'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span className="block text-[10px] text-slate-400 font-normal">{formatDateShortAU(dateStr).split(',')[0]}</span>
                      <span className="tabular-nums">{d.getDate()} {d.toLocaleString('en-AU', { month: 'narrow' })}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Room Rows */}
            {filteredUnits.map(unit => {
              const roomType = state.roomTypes.find(rt => rt.id === unit.roomTypeId);

              // Find reservations for this room unit
              const unitRes = activeReservations.filter(r => r.roomUnitId === unit.id);

              return (
                <div key={unit.id} className="flex hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors group">
                  
                  {/* Left Room Label */}
                  <div className="w-48 shrink-0 p-3 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky left-0 z-10 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-sm text-slate-900 dark:text-white font-mono block">
                        Room {unit.roomNumber}
                      </span>
                      <span className="text-[10px] text-slate-400 line-clamp-1">
                        {roomType?.name || 'Suite'}
                      </span>
                    </div>

                    {/* Housekeeping Status Badge */}
                    <button
                      onClick={() => {
                        // B14: only toggle clean/dirty. Any other state (out of
                        // service, in cleaning, inspected) is left alone.
                        if (unit.status !== 'clean' && unit.status !== 'dirty') return;
                        updateRoomUnitStatus(unit.id, unit.status === 'clean' ? 'dirty' : 'clean');
                      }}
                      className={`w-2.5 h-2.5 rounded-full ${
                        unit.status === 'clean' ? 'bg-emerald-500' :
                        unit.status === 'dirty' ? 'bg-amber-500' :
                        unit.status === 'inspected' ? 'bg-blue-500' :
                        unit.status === 'in_cleaning' ? 'bg-sky-400' :
                        'bg-red-600'
                      }`}
                      title={unit.status === 'clean' || unit.status === 'dirty' ? `Status: ${unit.status}. Click to toggle clean/dirty.` : `Status: ${unit.status}. Change it from Housekeeping or Rooms.`}
                    />
                  </div>

                  {/* Date Grid Cell & Booking Bars Container */}
                  <div className="flex-1 flex relative items-center min-h-[48px]">
                    
                    {/* Background Grid Lines */}
                    <div className="absolute inset-0 flex divide-x divide-slate-100 dark:divide-slate-800/60 pointer-events-none">
                      {datesList.map(dateStr => {
                        const d = civil(dateStr);
                        const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                        return (
                          <div
                            key={dateStr}
                            className={`flex-1 min-w-[50px] ${
                              isWeekend ? 'bg-slate-100/30 dark:bg-slate-800/10' : ''
                            }`}
                          />
                        );
                      })}
                    </div>

                    {/* Maintenance Strip if Out of Service */}
                    {unit.status === 'out_of_service' && (
                      <div className="absolute inset-x-2 inset-y-1.5 bg-red-950/20 dark:bg-red-900/30 border border-red-500/50 rounded-lg flex items-center px-3 text-red-700 dark:text-red-300 text-xs font-semibold gap-2 z-10">
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Out of Service: {unit.notes || 'Maintenance'}</span>
                      </div>
                    )}

                    {/* Booking Bars */}
                    {unitRes.map(res => {
                      // Calculate offset left % and width % relative to datesList
                      // B13: clamp the bar to the viewed window. A stay that starts
                      // before and/or ends after it is drawn only for the visible part.
                      const firstDay = datesList[0];
                      const afterLastDay = addDays(datesList[datesList.length - 1], 1);
                      if (res.checkOutDate <= firstDay || res.checkInDate >= afterLastDay) return null;

                      const visibleStart = res.checkInDate <= firstDay ? 0 : datesList.indexOf(res.checkInDate);
                      const visibleEnd = res.checkOutDate >= afterLastDay ? datesList.length : datesList.indexOf(res.checkOutDate);
                      const spanDays = Math.max(1, visibleEnd - visibleStart);

                      const leftPct = (visibleStart / viewDays) * 100;
                      const widthPct = (spanDays / viewDays) * 100;

                      // Color based on status
                      const barBg = 
                        res.bookingStatus === 'checked_in' ? 'bg-blue-700 dark:bg-blue-600 text-white' :
                        res.bookingStatus === 'checked_out' ? 'bg-slate-400 text-white' :
                        res.paymentStatus === 'pending' ? 'bg-amber-500 text-white' :
                        'bg-emerald-700 dark:bg-emerald-600 text-white';

                      return (
                        <div
                          key={res.id}
                          onClick={() => setSelectedRes(res)}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`
                          }}
                          className={`absolute inset-y-1.5 z-10 rounded-lg px-2 flex items-center justify-between cursor-pointer shadow-xs hover:ring-2 hover:ring-white/80 transition-all text-xs font-medium truncate ${barBg}`}
                          title={`${res.guestName} (${res.referenceNumber}) • ${formatDateAU(res.checkInDate)} - ${formatDateAU(res.checkOutDate)}`}
                        >
                          <span className="truncate font-semibold text-[11px]">
                            {res.guestName} ({res.referenceNumber})
                          </span>
                          <span className="text-[10px] opacity-80 shrink-0 font-mono hidden sm:inline ml-1">
                            {res.totalNights}n
                          </span>
                        </div>
                      );
                    })}

                  </div>

                </div>
              );
            })}

          </div>
        </div>
      </div>

      {/* Reservation Details & Edit Drawer Modal */}
      {selectedRes && !isEditingRes && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider block">RESERVATION TAPE DETAILS</span>
                <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                  Ref #{selectedRes.referenceNumber}
                </h3>
              </div>
              <button
                onClick={() => setSelectedRes(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Guest Name</span>
                <span className="font-semibold text-slate-900 dark:text-white text-sm">{selectedRes.guestName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Email & Phone</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{selectedRes.guestEmail} • {selectedRes.guestPhone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Assigned Physical Room</span>
                <span className="font-bold font-mono text-emerald-600">
                  Room {state.roomUnits.find(u => u.id === selectedRes.roomUnitId)?.roomNumber || selectedRes.roomUnitId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Dates of Stay</span>
                <span className="font-semibold">
                  {formatDateAU(selectedRes.checkInDate)} – {formatDateAU(selectedRes.checkOutDate)} ({selectedRes.totalNights} nights)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Total Price & Payment</span>
                <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatAUD(selectedRes.totalPriceAUD)} ({selectedRes.paymentStatus})
                </span>
              </div>
              {selectedRes.specialRequests && (
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                  <span className="text-slate-400 block font-semibold text-[10px] uppercase">Guest Requests</span>
                  <p className="text-slate-700 dark:text-slate-300 italic">{selectedRes.specialRequests}</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => handleOpenEditModal(selectedRes)}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-700 text-white font-medium text-xs rounded-xl"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Reassign Room / Change Dates</span>
              </button>

              <div className="flex items-center gap-2">
                {selectedRes.bookingStatus === 'confirmed' && (
                  <button
                    onClick={() => {
                      checkInGuest(selectedRes.id);
                      setSelectedRes(null);
                    }}
                    className="px-3 py-2 bg-blue-600 text-white font-medium text-xs rounded-xl"
                  >
                    Check In Guest
                  </button>
                )}

                {selectedRes.bookingStatus === 'checked_in' && (
                  <button
                    onClick={() => {
                      checkout.start(selectedRes.id);
                      setSelectedRes(null);
                    }}
                    className="px-3 py-2 bg-slate-800 text-white font-medium text-xs rounded-xl"
                  >
                    Check Out Guest
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Reassign Room Unit Modal */}
      {isEditingRes && selectedRes && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                Reassign Room or Change Dates
              </h3>
              <button onClick={() => setIsEditingRes(false)} className="text-slate-400">✕</button>
            </div>

            {reassignError && (
              <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
                {reassignError}
              </div>
            )}

            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Target Physical Room Unit</label>
                <select
                  value={editTargetUnitId}
                  onChange={(e) => setEditTargetUnitId(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-mono font-medium"
                >
                  {propertyUnits.map(u => {
                    const rt = state.roomTypes.find(t => t.id === u.roomTypeId);
                    return (
                      <option key={u.id} value={u.id}>
                        Room {u.roomNumber} — {rt?.name || 'Suite'} ({u.floor})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Check-in Date</label>
                  <input
                    type="date"
                    value={editCheckIn}
                    onChange={(e) => setEditCheckIn(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Check-out Date</label>
                  <input
                    type="date"
                    value={editCheckOut}
                    onChange={(e) => setEditCheckOut(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setIsEditingRes(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveReassignment}
                className="px-4 py-2 bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual New Booking Modal */}
      {showNewBookingModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-emerald-600" />
                Create Manual Front-Desk Booking
              </h3>
              <button onClick={() => setShowNewBookingModal(false)} className="text-slate-400">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Guest Name *</label>
                <input
                  type="text"
                  value={newGuestName}
                  onChange={(e) => setNewGuestName(e.target.value)}
                  placeholder="e.g. David Warner"
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Guest Email *</label>
                <input
                  type="email"
                  value={newGuestEmail}
                  onChange={(e) => setNewGuestEmail(e.target.value)}
                  placeholder="guest@example.com"
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Select Physical Room Unit *</label>
                <select
                  value={newRoomUnitId}
                  onChange={(e) => setNewRoomUnitId(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-mono font-medium"
                >
                  <option value="">-- Choose Available Physical Room --</option>
                  {propertyUnits.map(u => {
                    const rt = state.roomTypes.find(t => t.id === u.roomTypeId);
                    return (
                      <option key={u.id} value={u.id}>
                        Room {u.roomNumber} — {rt?.name} ({formatAUD(rt?.basePriceAUD || 0)}/n)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Check-in Date</label>
                  <input
                    type="date"
                    value={newCheckIn}
                    onChange={(e) => setNewCheckIn(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Check-out Date</label>
                  <input
                    type="date"
                    value={newCheckOut}
                    onChange={(e) => setNewCheckOut(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setShowNewBookingModal(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateManualBooking}
                className="px-4 py-2 bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs"
              >
                Confirm & Create Booking
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
