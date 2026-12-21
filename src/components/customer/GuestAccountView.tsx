import React, { useState } from 'react';
import { endedWithFee } from '../../utils/folio';
import { useTranslation } from 'react-i18next';
import { Property, Reservation } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD, formatDateAU, getTodayISO } from '../../utils/formatters';
import { 
  Calendar as CalendarIcon, 
  FileText, 
  Printer
} from 'lucide-react';
import { useAuth } from '../../services/authContext';

interface GuestAccountViewProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const GuestAccountView: React.FC<GuestAccountViewProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { state, cancelReservation } = store;
  const { customerUser } = useAuth();
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past' | 'cancelled'>('upcoming');
  const [selectedRes, setSelectedRes] = useState<Reservation | null>(null);

  const todayStr = getTodayISO(property.timeZone);

  // B10: "My bookings" means the signed-in guest's own bookings, not every
  // booking at the property. (Postgres RLS is the real boundary; this keeps the
  // view correct for staff-visible data and the local demo store as well.)
  const myEmail = customerUser?.email?.trim().toLowerCase() ?? '';
  const propertyRes = state.reservations.filter(
    r => r.propertyId === property.id && !!myEmail && r.guestEmail?.trim().toLowerCase() === myEmail
  );

  const upcomingStays = propertyRes.filter(r => !endedWithFee(r.bookingStatus) && r.checkOutDate >= todayStr);
  const pastStays = propertyRes.filter(r => !endedWithFee(r.bookingStatus) && r.checkOutDate < todayStr);
  const cancelledStays = propertyRes.filter(r => endedWithFee(r.bookingStatus));

  const currentList = activeTab === 'upcoming' ? upcomingStays : activeTab === 'past' ? pastStays : cancelledStays;

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'confirmed': return t('myBookings.statusConfirmed');
      case 'checked_in': return t('myBookings.statusCheckedIn');
      case 'checked_out': return t('myBookings.statusCheckedOut');
      case 'cancelled': return t('myBookings.statusCancelled');
      case 'no_show': return t('statuses.noShow');
      default: return status;
    }
  };

  return (
    <div className="space-y-8">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
            {t('myBookings.title')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('myBookings.subtitle')}
          </p>
        </div>

        {/* Tab Buttons */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setActiveTab('upcoming')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'upcoming'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('myBookings.activeBookings')} ({upcomingStays.length})
          </button>
          <button
            onClick={() => setActiveTab('past')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'past'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('myBookings.pastBookings')} ({pastStays.length})
          </button>
          <button
            onClick={() => setActiveTab('cancelled')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'cancelled'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('myBookings.statusCancelled')} ({cancelledStays.length})
          </button>
        </div>
      </div>

      {/* List Grid */}
      {currentList.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
          <CalendarIcon className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-semibold text-slate-700 dark:text-slate-300">{t('myBookings.noBookings')}</h3>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {currentList.map(res => {
            const roomType = state.roomTypes.find(rt => rt.id === res.roomTypeId);
            const unit = state.roomUnits.find(u => u.id === res.roomUnitId);

            return (
              <div
                key={res.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {res.referenceNumber}
                    </span>
                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-md capitalize ${
                      res.bookingStatus === 'confirmed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                      res.bookingStatus === 'checked_in' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                      res.bookingStatus === 'checked_out' ? 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300' :
                      'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                    }`}>
                      {getStatusLabel(res.bookingStatus)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      {res.guestName}
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      {roomType?.name || 'Suite'} {unit ? `(Room ${unit.roomNumber})` : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 py-2 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('hero.checkIn')}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-200">{formatDateAU(res.checkInDate)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-semibold">{t('hero.checkOut')} ({res.totalNights} nights)</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-200">{formatDateAU(res.checkOutDate)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-500">Total Charged</span>
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums text-sm">
                      {formatAUD(res.totalPriceAUD)}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => setSelectedRes(res)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-xl transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{t('myBookings.viewDetails')}</span>
                  </button>

                  {res.bookingStatus === 'confirmed' && (
                    <button
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to cancel reservation ${res.referenceNumber}?`)) {
                          cancelReservation(res.id);
                        }
                      }}
                      className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {t('myBookings.cancelBooking')}
                    </button>
                  )}
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* Tax Invoice & Detail Modal */}
      {selectedRes && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider block">TAX INVOICE &amp; RECEIPT</span>
                <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                  Ref #{selectedRes.referenceNumber}
                </h3>
              </div>
              <button
                onClick={() => setSelectedRes(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl">
                <div>
                  <span className="text-slate-400 block">{t('wizard.fullName')}</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-sm">{selectedRes.guestName}</span>
                  <span className="text-slate-500 block">{selectedRes.guestEmail}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Property Sanctuary</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-sm">{property.name}</span>
                  <span className="text-slate-500 block">{property.location}</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>{t('hero.checkIn')}</span>
                  <span className="font-semibold">{formatDateAU(selectedRes.checkInDate)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>{t('hero.checkOut')}</span>
                  <span className="font-semibold">{formatDateAU(selectedRes.checkOutDate)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Nights Duration</span>
                  <span className="font-semibold">{selectedRes.totalNights} Nights</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Total Amount Paid</span>
                  <span className="font-bold text-emerald-600 tabular-nums">{formatAUD(selectedRes.totalPriceAUD)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white font-medium text-xs rounded-xl cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{t('wizard.printConfirmation')}</span>
              </button>
              <button
                onClick={() => setSelectedRes(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
              >
                {t('wizard.close')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
