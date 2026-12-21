import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, RoomType } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD, getTodayISO } from '../../utils/formatters';
import { getAvailableRoomUnits, calculateNights } from '../../utils/bookingEngine';
import { dining_sample_restaurant } from '../../assets/images';
import { 
  getLocalizedRoomName, 
  getLocalizedRoomDescription, 
  getLocalizedCategory 
} from '../../utils/localization';
import { 
  Calendar as CalendarIcon, 
  Users, 
  Search, 
  MapPin, 
  Star, 
  Sparkles, 
  ChevronRight, 
  ChevronDown,
  BedDouble,
  Maximize2,
  HelpCircle,
  Utensils,
  Dumbbell,
  Compass,
  Wine,
  HeartHandshake
} from 'lucide-react';
import { addDays } from '../../utils/bookingEngine';

interface CustomerHomepageProps {
  property: Property;
  properties: Property[];
  store: ReturnType<typeof useHotelStore>;
  onSelectRoomForBooking: (roomType: RoomType, checkIn: string, checkOut: string, adults: number, children: number) => void;
  onNavigate: (path: string) => void;
}

export const CustomerHomepage: React.FC<CustomerHomepageProps> = ({
  property,
  properties,
  store,
  onSelectRoomForBooking,
  onNavigate
}) => {
  const { t } = useTranslation();
  const { state } = store;

  // Search Bar State
  const todayStr = getTodayISO();
  const defaultOutStr = addDays(getTodayISO(), 3);

  const [searchPropertyId, setSearchPropertyId] = useState<string>(property.id);
  const [checkInDate, setCheckInDate] = useState<string>(todayStr);
  const [checkOutDate, setCheckOutDate] = useState<string>(defaultOutStr);
  const [adults, setAdults] = useState<number>(2);
  const [children] = useState<number>(0);

  // FAQ Modal State
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const activeProperty = properties.find(p => p.id === searchPropertyId) || property;
  const propertyRoomTypes = state.roomTypes.filter(rt => rt.propertyId === activeProperty.id);

  const totalNights = calculateNights(checkInDate, checkOutDate);

  const handleExecuteSearch = () => {
    const element = document.getElementById('our-rooms');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const faqItems = [
    { q: t('faq.q1'), a: t('faq.a1') },
    { q: t('faq.q2'), a: t('faq.a2') },
    { q: t('faq.q3'), a: t('faq.a3') },
    { q: t('faq.q4'), a: t('faq.a4') }
  ];

  return (
    <div className="space-y-20">
      
      {/* B. Luxury Hero Section */}
      <section className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 min-h-[580px] flex items-center">
        <div className="absolute inset-0">
          <img 
            src={activeProperty.heroImage} 
            alt="Sample Hotel & Resorts" 
            className="w-full h-full object-cover" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />
        </div>

        <div className="relative max-w-5xl mx-auto px-6 py-16 sm:py-24 text-white space-y-8 w-full">
          <div className="space-y-4 max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-300 bg-black/40 backdrop-blur-md px-3.5 py-1 rounded-full w-fit border border-white/10">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span>{t('hero.badge')} • {activeProperty.location}</span>
            </div>

            <h1 className="text-4xl sm:text-6xl font-bold font-display tracking-tight text-white leading-tight">
              {t('hero.headline')}
            </h1>

            <p className="text-base sm:text-xl text-slate-200 font-light leading-relaxed">
              {t('hero.subtitle')}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={handleExecuteSearch}
                className="px-6 py-3 bg-emerald-800 hover:bg-emerald-700 text-white font-medium text-xs rounded-xl shadow-lg transition-all cursor-pointer"
              >
                {t('hero.bookCta')}
              </button>
              <button
                onClick={() => onNavigate('/customer/rooms')}
                className="px-6 py-3 bg-white/10 hover:bg-white/20 backdrop-blur-md text-white font-medium text-xs rounded-xl border border-white/20 transition-all cursor-pointer"
              >
                {t('hero.exploreCta')}
              </button>
            </div>
          </div>

          {/* Functional Booking Search Bar */}
          <div className="pt-2">
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 sm:p-6 rounded-2xl shadow-2xl border border-white/20 dark:border-slate-700/50 text-slate-900 dark:text-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
              
              {/* Sample Location Selector */}
              <div className="lg:col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t('hero.locationLabel')}
                </label>
                <select
                  value={searchPropertyId}
                  onChange={(e) => setSearchPropertyId(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
                >
                  {properties.map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.state})</option>
                  ))}
                </select>
              </div>

              {/* Check-in */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t('hero.checkIn')}
                </label>
                <input
                  type="date"
                  value={checkInDate}
                  min={todayStr}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
                />
              </div>

              {/* Check-out */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t('hero.checkOut')} ({totalNights}n)
                </label>
                <input
                  type="date"
                  value={checkOutDate}
                  min={checkInDate || todayStr}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
                />
              </div>

              {/* Guests */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t('hero.guests')}
                </label>
                <select
                  value={adults}
                  onChange={(e) => setAdults(Number(e.target.value))}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  <option value={1}>{t('hero.adult')}</option>
                  <option value={2}>{t('hero.adults')}</option>
                  <option value={4}>{t('hero.family')}</option>
                </select>
              </div>

              {/* Search Button */}
              <div>
                <button
                  onClick={handleExecuteSearch}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold rounded-xl shadow-md transition-all text-xs whitespace-nowrap cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>{t('hero.searchBtn')}</span>
                </button>
              </div>

            </div>
          </div>

        </div>
      </section>

      {/* C. Welcome to Sample Section */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="space-y-4">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('welcome.badge')}
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white">
            {t('welcome.title')}
          </h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm sm:text-base font-light">
            {t('welcome.paragraph')}
          </p>
          <div className="pt-2 grid grid-cols-2 gap-4 text-xs text-slate-700 dark:text-slate-300 font-medium border-t border-slate-200 dark:border-slate-800">
            <div>
              <span className="font-bold text-slate-900 dark:text-white block">{t('welcome.byronTitle')}</span>
              <span className="text-slate-500">{t('welcome.byronDesc')}</span>
            </div>
            <div>
              <span className="font-bold text-slate-900 dark:text-white block">{t('welcome.snowyTitle')}</span>
              <span className="text-slate-500">{t('welcome.snowyDesc')}</span>
            </div>
          </div>
        </div>

        <div className="relative aspect-4/3 rounded-3xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-800">
          <img src={activeProperty.galleryImages[1] || activeProperty.heroImage} alt="Welcome to Sample" className="w-full h-full object-cover" />
        </div>
      </section>

      {/* D. Our Rooms & Suites Section */}
      <section id="our-rooms" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
              {t('rooms.badge')}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white">
              {t('rooms.title')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('rooms.showingFor', { name: activeProperty.name, nights: totalNights })}
            </p>
          </div>

          <button
            onClick={() => onNavigate('/customer/rooms')}
            className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>{t('rooms.browseAll')}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {propertyRoomTypes.map(roomType => {
            const availUnits = getAvailableRoomUnits(
              activeProperty.id,
              roomType.id,
              checkInDate,
              checkOutDate,
              state.roomUnits,
              state.reservations
            );

            const isAvailable = availUnits.length > 0;

            return (
              <div 
                key={roomType.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="relative aspect-4/3 overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img 
                      src={roomType.image} 
                      alt={roomType.name} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md text-white text-xs font-semibold px-2.5 py-1 rounded">
                      {getLocalizedCategory(roomType.category, t)}
                    </div>
                  </div>

                  <div className="p-5 space-y-4">
                    <div>
                      <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                        {getLocalizedRoomName(roomType.id, roomType.name, t)}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                        {getLocalizedRoomDescription(roomType.id, roomType.description, t)}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 font-medium">
                      <div className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('rooms.upTo', { count: roomType.maxAdults })}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('rooms.kingBed')}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>{roomType.sizeSqm} {t('rooms.size')}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-5 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                  <div>
                    <span className="text-2xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                      {formatAUD(roomType.basePriceAUD)}
                    </span>
                    <span className="text-xs text-slate-500 block">{t('rooms.perNight')}</span>
                  </div>

                  <button
                    onClick={() => onSelectRoomForBooking(roomType, checkInDate, checkOutDate, adults, children)}
                    disabled={!isAvailable}
                    className={`px-4 py-2 text-white font-medium text-xs rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer ${
                      isAvailable 
                        ? 'bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500' 
                        : 'bg-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {isAvailable ? t('rooms.bookNow') : t('rooms.soldOut')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* E. Dining at Sample Section */}
      <section className="bg-slate-900 text-white rounded-3xl overflow-hidden shadow-2xl grid grid-cols-1 lg:grid-cols-2">
        <div className="p-8 sm:p-12 flex flex-col justify-center space-y-6">
          <span className="text-xs font-bold uppercase tracking-widest text-amber-300 block">
            {t('dining.badge')}
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold font-display leading-tight">
            {t('dining.title')}
          </h2>
          <p className="text-sm text-slate-300 font-light leading-relaxed">
            <em>"{t('dining.quote')}"</em>
          </p>
          <p className="text-xs text-slate-400 leading-relaxed font-light">
            {t('dining.description')}
          </p>
          <div className="pt-2 flex items-center gap-6 text-xs text-amber-200 font-medium">
            <div className="flex items-center gap-2">
              <Utensils className="w-4 h-4 text-amber-400" />
              <span>{t('dining.breakfast')}</span>
            </div>
            <div className="flex items-center gap-2">
              <Wine className="w-4 h-4 text-amber-400" />
              <span>{t('dining.lounge')}</span>
            </div>
          </div>
        </div>

        <div className="relative aspect-16/9 lg:aspect-auto">
          <img src={dining_sample_restaurant} alt="Dining at Sample" className="w-full h-full object-cover" />
        </div>
      </section>

      {/* F. Experiences & Amenities */}
      <section className="space-y-8">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('experiences.badge')}
          </span>
          <h2 className="text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('experiences.title')}
          </h2>
          <p className="text-xs text-slate-500">{t('experiences.subtitle')}</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-center">
          {[
            { icon: <Sparkles className="w-5 h-5 text-emerald-700" />, name: t('experiences.spa') },
            { icon: <Utensils className="w-5 h-5 text-amber-600" />, name: t('experiences.signatureDining') },
            { icon: <Dumbbell className="w-5 h-5 text-blue-600" />, name: t('experiences.fitness') },
            { icon: <Compass className="w-5 h-5 text-purple-600" />, name: t('experiences.concierge') },
            { icon: <Wine className="w-5 h-5 text-red-600" />, name: t('experiences.roomService') },
            { icon: <HeartHandshake className="w-5 h-5 text-teal-600" />, name: t('experiences.events') },
          ].map((item, idx) => (
            <div key={idx} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800 rounded-xl w-fit mx-auto">
                {item.icon}
              </div>
              <span className="font-semibold text-xs text-slate-800 dark:text-slate-200 block">{item.name}</span>
            </div>
          ))}
        </div>
      </section>

      {/* G. Photo Gallery */}
      <section className="space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
            {t('gallery.title')}
          </h2>
          <p className="text-xs text-slate-500">{t('gallery.subtitle')}</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {activeProperty.galleryImages.map((img, idx) => (
            <div key={idx} className="relative aspect-4/3 rounded-2xl overflow-hidden shadow-xs group">
              <img src={img} alt="Gallery" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
            </div>
          ))}
        </div>
      </section>

      {/* H. About Sample Brand Story */}
      <section className="bg-slate-50 dark:bg-slate-900/60 p-8 sm:p-12 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
        <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
          {t('about.badge')}
        </span>
        <h2 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white">
          {t('about.title')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-light max-w-3xl">
          {t('about.description')}
        </p>
      </section>

      {/* Guest reviews: removed until a real-review feature exists (DEC-16, CS-82). */}

      {/* J. Final Booking CTA */}
      <section className="bg-emerald-900 text-white rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl">
        <h2 className="text-3xl sm:text-4xl font-bold font-display">
          {t('cta.headline')}
        </h2>
        <p className="text-xs sm:text-sm text-emerald-200 font-light max-w-xl mx-auto">
          {t('cta.subtitle')}
        </p>
        <button
          onClick={handleExecuteSearch}
          className="px-8 py-3.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-all uppercase tracking-wider cursor-pointer"
        >
          {t('cta.button')}
        </button>
      </section>

      {/* FAQ Accordion */}
      <section className="space-y-6 bg-slate-50 dark:bg-slate-900/60 p-8 rounded-3xl border border-slate-200 dark:border-slate-800">
        <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-emerald-700" />
          {t('faq.title')}
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {faqItems.map((item, idx) => (
            <div key={idx} className="py-3">
              <button
                onClick={() => setOpenFaqIndex(openFaqIndex === idx ? null : idx)}
                className="w-full flex justify-between items-center text-left font-bold text-sm text-slate-900 dark:text-white cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${openFaqIndex === idx ? 'rotate-180 text-emerald-700' : 'text-slate-400'}`} />
              </button>
              {openFaqIndex === idx && (
                <p className="mt-2 text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.a}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

    </div>
  );
};
