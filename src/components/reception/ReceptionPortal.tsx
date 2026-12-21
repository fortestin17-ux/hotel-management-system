import React, { useState } from 'react';
import { endedWithFee } from '../../utils/folio';
import { useCheckOutFlow } from '../admin/CheckOutBalanceDialog';
import { Property, Reservation } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatDateAU, formatAUD, getTodayISO } from '../../utils/formatters';
import { 
  UserCheck, 
  Search, 
  ArrowRight, 
  Plus, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  Building2
} from 'lucide-react';
import { addDays, priceStayForRoomType } from '../../utils/bookingEngine';
import { computeFolio } from '../../utils/folio';

interface ReceptionPortalProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const ReceptionPortal: React.FC<ReceptionPortalProps> = ({ property, store }) => {
  const { state, checkInGuest, createReservation } = store;
  const checkout = useCheckOutFlow(store);
  const todayStr = getTodayISO(property.timeZone);

  const [activeTab, setActiveTab] = useState<'arrivals' | 'departures' | 'inhouse'>('arrivals');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showWalkInModal, setShowWalkInModal] = useState<boolean>(false);

  // Walk-in state
  const [walkInName, setWalkInName] = useState<string>('');
  const [walkInEmail, setWalkInEmail] = useState<string>('');
  const [walkInPhone, setWalkInPhone] = useState<string>('');
  const [walkInUnitId, setWalkInUnitId] = useState<string>('');
  const [walkInNights, setWalkInNights] = useState<number>(2);

  const activeRes = state.reservations.filter(
    r => r.propertyId === property.id && !endedWithFee(r.bookingStatus)
  );

  const todayArrivals = activeRes.filter(r => r.checkInDate === todayStr && r.bookingStatus !== 'checked_out');
  const todayDepartures = activeRes.filter(r => r.checkOutDate === todayStr && r.bookingStatus === 'checked_in');
  const inHouseList = activeRes.filter(r => r.bookingStatus === 'checked_in');

  const currentList = activeTab === 'arrivals' ? todayArrivals : activeTab === 'departures' ? todayDepartures : inHouseList;

  const filteredList = currentList.filter(
    r => r.guestName.toLowerCase().includes(searchTerm.toLowerCase()) ||
         r.referenceNumber.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleCreateWalkIn = async () => {
    if (!walkInName || !walkInEmail || !walkInUnitId) {
      alert('Please complete all walk-in fields.');
      return;
    }

    const unit = state.roomUnits.find(u => u.id === walkInUnitId);
    const rt = state.roomTypes.find(t => t.id === unit?.roomTypeId);
    if (!unit || !rt) return;

    const checkOutStr = addDays(todayStr, walkInNights);
    const stayPrice = priceStayForRoomType(rt.basePriceAUD, rt.id, property.id, todayStr, checkOutStr, state.seasonalRates);

    const result = await createReservation({
      propertyId: property.id,
      roomTypeId: rt.id,
      roomUnitId: unit.id,
      guestName: walkInName,
      guestEmail: walkInEmail,
      guestPhone: walkInPhone,
      guestCount: { adults: 2, children: 0 },
      checkInDate: todayStr,
      checkOutDate: checkOutStr,
      baseRatePerNightAUD: rt.basePriceAUD,
      totalPriceAUD: stayPrice.grossTotalAUD,
      depositPaidAUD: stayPrice.grossTotalAUD,
      paymentStatus: 'paid',
      bookingStatus: 'checked_in', // Immediate walk-in check in
      bookingSource: 'Phone/Walk-in',
      optionalServices: [],
      checkedInAt: new Date().toISOString()
    });

    if (result.success) {
      setShowWalkInModal(false);
      setWalkInName('');
    } else {
      alert(result.error || 'Walk-in creation failed.');
    }
  };

  return (
    <div className="space-y-6">
      {checkout.dialog}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-emerald-600" />
            Front Desk Reception Portal
          </h2>
          <p className="text-xs text-slate-500">
            Rapid arrivals check-in, departures check-out, and walk-in guest management for {property.name}.
          </p>
        </div>

        <button
          onClick={() => setShowWalkInModal(true)}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-xl shadow-xs transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Express Walk-in Booking</span>
        </button>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setActiveTab('arrivals')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'arrivals'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Today's Arrivals ({todayArrivals.length})
          </button>

          <button
            onClick={() => setActiveTab('departures')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'departures'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Today's Departures ({todayDepartures.length})
          </button>

          <button
            onClick={() => setActiveTab('inhouse')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'inhouse'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            In-House Guests ({inHouseList.length})
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search guest name..."
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none w-56"
          />
        </div>
      </div>

      {/* Guest Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredList.map(res => {
          const roomType = state.roomTypes.find(t => t.id === res.roomTypeId);
          const unit = state.roomUnits.find(u => u.id === res.roomUnitId);

          return (
            <div
              key={res.id}
              className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    {res.referenceNumber}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                    Room {unit?.roomNumber || 'Unassigned'}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
                    {res.guestName}
                  </h3>
                  <span className="text-xs text-slate-500 block">{roomType?.name}</span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl text-xs space-y-1">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Dates:</span>
                    <span className="font-semibold">{formatDateAU(res.checkInDate)} – {formatDateAU(res.checkOutDate)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Folio Balance:</span>
                    <span className="font-bold tabular-nums">{formatAUD(computeFolio(res).balanceAUD)} ({res.paymentStatus})</span>
                  </div>
                </div>

                {res.specialRequests && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 italic bg-amber-50 dark:bg-amber-950/30 p-2 rounded-lg">
                    "{res.specialRequests}"
                  </p>
                )}
              </div>

              {/* Front Desk Action Buttons */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                {res.bookingStatus === 'confirmed' && (
                  <button
                    onClick={() => checkInGuest(res.id)}
                    className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl transition-colors shadow-xs"
                  >
                    Check In Guest Now
                  </button>
                )}

                {res.bookingStatus === 'checked_in' && (
                  <button
                    onClick={() => checkout.start(res.id)}
                    className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl transition-colors shadow-xs"
                  >
                    Check Out & Flag Dirty
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Walk-in Modal */}
      {showWalkInModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                Express Walk-in Check-in
              </h3>
              <button onClick={() => setShowWalkInModal(false)} className="text-slate-400">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Guest Full Name *</label>
                <input
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="e.g. Jack Miller"
                  className="w-full bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Guest Phone (optional)</label>
                <input
                  type="tel"
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                  placeholder="Leave empty if not given"
                  className="w-full bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Guest Email *</label>
                <input
                  type="email"
                  value={walkInEmail}
                  onChange={(e) => setWalkInEmail(e.target.value)}
                  placeholder="jack@example.com"
                  className="w-full bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Select Available Room Unit *</label>
                <select
                  value={walkInUnitId}
                  onChange={(e) => setWalkInUnitId(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-mono font-medium"
                >
                  <option value="">-- Choose Clean Available Room --</option>
                  {state.roomUnits.filter(u => u.propertyId === property.id && (u.status === 'clean' || u.status === 'inspected')).map(u => {
                    const rt = state.roomTypes.find(t => t.id === u.roomTypeId);
                    return (
                      <option key={u.id} value={u.id}>
                        Room {u.roomNumber} — {rt?.name} ({formatAUD(rt?.basePriceAUD || 0)}/n)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Stay Duration (Nights)</label>
                <select
                  value={walkInNights}
                  onChange={(e) => setWalkInNights(Number(e.target.value))}
                  className="w-full bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  {[1,2,3,4,7].map(n => <option key={n} value={n}>{n} {n === 1 ? 'Night' : 'Nights'}</option>)}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setShowWalkInModal(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateWalkIn}
                className="px-4 py-2 bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs"
              >
                Complete Walk-in Check In
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
