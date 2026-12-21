import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, RoomType } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { HomepageSearch } from './HomepageSearch';
import { GuestAccountView } from './GuestAccountView';
import { BookingWizardModal } from './BookingWizardModal';
import { Search, UserCheck } from 'lucide-react';

interface CustomerPortalProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const CustomerPortal: React.FC<CustomerPortalProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'search' | 'account'>('search');
  const [wizardRoom, setWizardRoom] = useState<{
    roomType: RoomType;
    checkIn: string;
    checkOut: string;
    adults: number;
    children: number;
  } | null>(null);

  return (
    <div className="space-y-8">
      {/* Navigation Sub-header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-2 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab('search')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
              activeTab === 'search'
                ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>{t('nav.bookYourStay')}</span>
          </button>
          <button
            onClick={() => setActiveTab('account')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
              activeTab === 'account'
                ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>{t('nav.myBookings')}</span>
          </button>
        </div>

        <div className="text-xs font-medium text-slate-500 hidden sm:block pr-3">
          {t('nav.guestPortal')} • <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{property.name}</span>
        </div>
      </div>

      {activeTab === 'search' && (
        <HomepageSearch
          property={property}
          store={store}
          onSelectRoomForBooking={(roomType, checkIn, checkOut, adults, children) => {
            setWizardRoom({ roomType, checkIn, checkOut, adults, children });
          }}
        />
      )}

      {activeTab === 'account' && (
        <GuestAccountView
          property={property}
          store={store}
        />
      )}

      {/* Booking Wizard Modal */}
      {wizardRoom && (
        <BookingWizardModal
          property={property}
          initialRoomType={wizardRoom.roomType}
          initialCheckIn={wizardRoom.checkIn}
          initialCheckOut={wizardRoom.checkOut}
          initialAdults={wizardRoom.adults}
          initialChildren={wizardRoom.children}
          store={store}
          onClose={() => setWizardRoom(null)}
          onBookingCompleted={() => {
            // Confirmation view
          }}
        />
      )}
    </div>
  );
};
