import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, RoomType } from '../../types/hotel';
import { formatAUD, formatDateAU, getTodayISO } from '../../utils/formatters';
import { getAvailableRoomUnits, calculateNights } from '../../utils/bookingEngine';
import { useHotelStore } from '../../services/store';
import { remoteAvailableUnitCount } from '../../services/hotelRepository';
import { 
  getLocalizedPropertyDescription, 
  getLocalizedPropertyTagline, 
  getLocalizedAmenity, 
  getLocalizedCategory,
  getLocalizedRoomName,
  getLocalizedRoomDescription
} from '../../utils/localization';
import { 
  Calendar as CalendarIcon, 
  Users, 
  CheckCircle2, 
  BedDouble, 
  Maximize2, 
  Sparkles,
  MapPin,
  ChevronRight,
  SlidersHorizontal
} from 'lucide-react';
import { addDays } from '../../utils/bookingEngine';

interface HomepageSearchProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
  onSelectRoomForBooking: (roomType: RoomType, checkIn: string, checkOut: string, adults: number, children: number) => void;
}

export const HomepageSearch: React.FC<HomepageSearchProps> = ({ property, store, onSelectRoomForBooking }) => {
  const { t } = useTranslation();
  const { state } = store;

  // Search state
  const todayStr = getTodayISO();
  const tomorrowStr = addDays(getTodayISO(), 3); // 3 nights default

  const [checkInDate, setCheckInDate] = useState<string>(todayStr);
  const [checkOutDate, setCheckOutDate] = useState<string>(tomorrowStr);
  const [adults, setAdults] = useState<number>(2);
  const [children, setChildren] = useState<number>(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [comparingRoomTypes, setComparingRoomTypes] = useState<RoomType[]>([]);
  const [compareNotice, setCompareNotice] = useState('');
  const [availabilityByType, setAvailabilityByType] = useState<Record<string, number> | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const propertyRoomTypes = state.roomTypes.filter(rt => rt.propertyId === property.id);

  const matchingRoomTypes = propertyRoomTypes.filter(rt =>
    rt.maxAdults >= adults &&
    rt.maxChildren >= children &&
    (availabilityByType === null || (availabilityByType[rt.id] ?? 0) > 0)
  );

  const filteredRoomTypes = selectedCategory === 'all'
    ? matchingRoomTypes
    : matchingRoomTypes.filter(rt => rt.category.toLowerCase() === selectedCategory.toLowerCase());

  const totalNights = calculateNights(checkInDate, checkOutDate);

  const executeSearch = async () => {
    setSearchError('');
    if (totalNights <= 0) {
      setAvailabilityByType({});
      setSearchError('Check-out must be after check-in.');
      return;
    }

    setIsSearching(true);
    const capacityMatches = propertyRoomTypes.filter(
      rt => rt.maxAdults >= adults && rt.maxChildren >= children
    );

    const counts = await Promise.all(capacityMatches.map(async roomType => {
      try {
        return [roomType.id, await remoteAvailableUnitCount(
          property.id,
          roomType.id,
          checkInDate,
          checkOutDate
        )] as const;
      } catch {
        return [roomType.id, getAvailableRoomUnits(
          property.id,
          roomType.id,
          checkInDate,
          checkOutDate,
          state.roomUnits,
          state.reservations
        ).length] as const;
      }
    }));

    setAvailabilityByType(Object.fromEntries(counts));
    setSelectedCategory('all');
    setIsSearching(false);
    requestAnimationFrame(() => document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' }));
  };

  const toggleCompare = (rt: RoomType) => {
    setCompareNotice('');
    if (comparingRoomTypes.some(c => c.id === rt.id)) {
      setComparingRoomTypes(comparingRoomTypes.filter(c => c.id !== rt.id));
    } else {
      if (comparingRoomTypes.length >= 3) {
        setCompareNotice(t('search.compareMax'));
        return;
      }
      setComparingRoomTypes([...comparingRoomTypes, rt]);
    }
  };

  return (
    <div className="space-y-12">
      {/* Hospitality Hero Section */}
      <section className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800">
        <div className="absolute inset-0">
          <img 
            src={property.heroImage} 
            alt={property.name} 
            className="w-full h-full object-cover" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />
        </div>

        <div className="relative max-w-7xl mx-auto px-6 lg:px-10 py-16 sm:py-24 text-white space-y-6">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-amber-300">
            <MapPin className="w-3.5 h-3.5 text-white/80" />
            <span>{property.location}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold font-display tracking-tight text-white leading-tight max-w-3xl">
            {property.name}
          </h1>

          <p className="text-base sm:text-xl text-slate-200 max-w-2xl font-light leading-relaxed">
            {getLocalizedPropertyTagline(property.id, property.tagline, t, property.code)}
          </p>

          {/* Interactive Date & Availability Search Bar */}
          <div className="pt-4">
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 sm:p-6 rounded-2xl shadow-xl border border-white/20 dark:border-slate-700/50 text-slate-900 dark:text-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              
              {/* Check-in */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t('search.checkIn')}
                </label>
                <input
                  type="date"
                  value={checkInDate}
                  min={todayStr}
                  onChange={(e) => { setCheckInDate(e.target.value); setAvailabilityByType(null); }}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {/* Check-out */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t('search.checkOut')} ({t('search.nightCount', { count: totalNights })})
                </label>
                <input
                  type="date"
                  value={checkOutDate}
                  min={checkInDate || todayStr}
                  onChange={(e) => { setCheckOutDate(e.target.value); setAvailabilityByType(null); }}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {/* Guests */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t('hero.guests')}
                </label>
                <div className="flex gap-2">
                  <select
                    value={adults}
                    onChange={(e) => { setAdults(Number(e.target.value)); setAvailabilityByType(null); }}
                    className="w-1/2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium px-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    {[1,2,3,4,6].map(n => <option key={n} value={n}>{t('search.adultCount', { count: n })}</option>)}
                  </select>
                  <select
                    value={children}
                    onChange={(e) => { setChildren(Number(e.target.value)); setAvailabilityByType(null); }}
                    className="w-1/2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium px-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    {[0,1,2,3].map(n => <option key={n} value={n}>{t('search.childCount', { count: n })}</option>)}
                  </select>
                </div>
              </div>

              {/* Search CTA */}
              <div>
                <button
                  type="button"
                  onClick={executeSearch}
                  disabled={isSearching}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-medium rounded-xl shadow-md transition-all text-sm whitespace-nowrap"
                >
                  <span>{isSearching ? t('search.checkingAvailability') : t('search.checkRatesAvailability')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

            </div>
          </div>
        </div>
      </section>

      {/* Property Overview & Amenities */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
            {t('search.aboutProperty', { name: property.name })}
          </h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm sm:text-base font-light">
            {getLocalizedPropertyDescription(property.id, property.description, t, property.code)}
          </p>
          <div className="pt-2 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{t('search.checkIn')}:</span> {property.checkInTime} AEST
            <span aria-hidden="true">•</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">{t('search.checkOut')}:</span> {property.checkOutTime} AEST
            <span aria-hidden="true">•</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">{t('search.timezone')}:</span> {property.timeZone}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            {t('search.featuredAmenities')}
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs text-slate-700 dark:text-slate-300 font-medium">
            {property.amenities.map(am => (
              <div key={am} className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{getLocalizedAmenity(am, t)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Room Category Filters & Compare Floating Bar */}
      <section id="rooms" className="space-y-6 pt-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
              {t('search.availableAccommodations')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('search.showingStay', { count: totalNights })} ({formatDateAU(checkInDate)} – {formatDateAU(checkOutDate)})
            </p>
          </div>

          {/* Segmented Category Buttons */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
            {['all', 'Suite', 'Villa', 'Deluxe', 'Chalet', 'Studio'].map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCategory.toLowerCase() === cat.toLowerCase()
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {getLocalizedCategory(cat, t)}
              </button>
            ))}
          </div>
        </div>

        {/* Comparison Drawer Banner if any selected */}
        {comparingRoomTypes.length > 0 && (
          <div className="bg-emerald-900 text-white p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
            <div className="flex items-center gap-3">
              <SlidersHorizontal className="w-5 h-5 text-emerald-300" />
              <div className="text-xs sm:text-sm">
                <span className="font-semibold">{t('search.selectedForCompare', { count: comparingRoomTypes.length })}</span>
                <span className="text-emerald-200 block sm:inline sm:ml-2">
                  ({comparingRoomTypes.map(c => getLocalizedRoomName(c.id, c.name, t, c.code)).join(', ')})
                </span>
              </div>
            </div>
            <button
              onClick={() => {
                // B33: with two or more selected the panel is already rendered
                // further down the page; bring it into view. Fewer than two:
                // say what is missing instead of doing nothing.
                if (comparingRoomTypes.length < 2) {
                  setCompareNotice(t('search.compareNeedTwo'));
                  return;
                }
                setCompareNotice('');
                document.getElementById('room-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('search.compareSideBySide')}
            </button>
            {compareNotice && <p className="basis-full text-xs text-amber-200" role="alert">{compareNotice}</p>}
          </div>
        )}

        {/* Room Types Grid */}
        {searchError && <p className="text-sm text-red-600">{t('search.invalidDates')}</p>}
        {availabilityByType !== null && filteredRoomTypes.length === 0 && !searchError && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            {t('search.noMatchingRooms')}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
          {filteredRoomTypes.map(roomType => {
            const availUnits = getAvailableRoomUnits(
              property.id,
              roomType.id,
              checkInDate,
              checkOutDate,
              state.roomUnits,
              state.reservations
            );

            const availableCount = availabilityByType?.[roomType.id] ?? availUnits.length;
            const isAvailable = availableCount > 0;
            const isComparing = comparingRoomTypes.some(c => c.id === roomType.id);

            return (
              <div 
                key={roomType.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
              >
                <div>
                  {/* Room Image */}
                  <div className="relative aspect-4/3 overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img 
                      src={roomType.image} 
                      alt={roomType.name} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md text-white text-xs font-semibold px-2.5 py-1 rounded-md">
                      {getLocalizedCategory(roomType.category, t)}
                    </div>
                    
                    {/* Compare checkbox */}
                    <button
                      onClick={() => toggleCompare(roomType)}
                      className={`absolute top-3 right-3 text-xs font-medium px-2.5 py-1 rounded-md backdrop-blur-md border transition-colors cursor-pointer ${
                        isComparing 
                          ? 'bg-emerald-600 text-white border-emerald-500' 
                          : 'bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 border-white/20'
                      }`}
                    >
                      {isComparing ? t('search.comparing') : t('search.addCompare')}
                    </button>
                  </div>

                  {/* Details */}
                  <div className="p-5 space-y-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                          {getLocalizedRoomName(roomType.id, roomType.name, t, roomType.code)}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1 font-light">
                        {getLocalizedRoomDescription(roomType.id, roomType.description, t, roomType.code)}
                      </p>
                    </div>

                    {/* Specs */}
                    <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{t('rooms.upTo', { count: roomType.maxAdults })}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <BedDouble className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{t('rooms.kingBed')}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Maximize2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{roomType.sizeSqm} m²</span>
                      </div>
                    </div>

                    {/* Key Amenities */}
                    <div className="flex flex-wrap gap-1.5 text-xs text-slate-500">
                      {roomType.amenities.slice(0, 3).map(a => (
                        <span key={a} className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded-md text-[11px]">
                          {getLocalizedAmenity(a, t)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer Pricing & Reserve CTA */}
                <div className="p-5 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                  <div>
                    <span className="text-2xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                      {formatAUD(roomType.basePriceAUD)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">
                      {t('search.perNightExclTax')}
                    </span>
                    {totalNights > 0 && (
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 block tabular-nums">
                        {t('search.totalNights', { count: totalNights })}: {formatAUD(roomType.basePriceAUD * totalNights)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    {isAvailable ? (
                      <button
                        onClick={() => onSelectRoomForBooking(roomType, checkInDate, checkOutDate, adults, children)}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-medium text-xs rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {t('search.selectRoom')}
                      </button>
                    ) : (
                      <span className="px-3 py-1.5 bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-semibold rounded-lg">
                        {t('search.soldOutDates')}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">
                      {t('search.unitsLeft', { count: availableCount })}
                    </span>
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      </section>

      {/* Side-by-Side Room Comparison Modal if triggered */}
      {comparingRoomTypes.length >= 2 && (
        <div id="room-compare" tabIndex={-1} className="scroll-mt-24 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-emerald-600" />
              {t('search.roomTypeComparison')}
            </h3>
            <button
              onClick={() => setComparingRoomTypes([])}
              className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
            >
              {t('search.clearComparison')}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className="p-3 font-semibold text-slate-500 w-1/4">{t('search.feature')}</th>
                  {comparingRoomTypes.map(c => (
                    <th key={c.id} className="p-3 font-bold text-slate-900 dark:text-white text-sm w-1/4">
                      {getLocalizedRoomName(c.id, c.name, t, c.code)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="p-3 font-medium text-slate-500">{t('search.nightlyRate')}</td>
                  {comparingRoomTypes.map(c => (
                    <td key={c.id} className="p-3 font-bold text-emerald-700 dark:text-emerald-400 text-base tabular-nums">
                      {formatAUD(c.basePriceAUD)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">{t('search.maxOccupancy')}</td>
                  {comparingRoomTypes.map(c => (
                    <td key={c.id} className="p-3 font-semibold">
                      {t('search.occupancySummary', { adults: c.maxAdults, children: c.maxChildren })}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">{t('search.roomSize')}</td>
                  {comparingRoomTypes.map(c => (
                    <td key={c.id} className="p-3">
                      {c.sizeSqm} m²
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">{t('search.bedSetup')}</td>
                  {comparingRoomTypes.map(c => (
                    <td key={c.id} className="p-3">
                      {c.bedConfig.king ? `${c.bedConfig.king} King Bed` : 'Queen Bed'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">{t('search.featuredAmenities')}</td>
                  {comparingRoomTypes.map(c => (
                    <td key={c.id} className="p-3 space-y-1">
                      {c.amenities.map(a => (
                        <div key={a} className="flex items-center gap-1.5 text-[11px]">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>{getLocalizedAmenity(a, t)}</span>
                        </div>
                      ))}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-500">{t('search.action')}</td>
                  {comparingRoomTypes.map(c => (
                    <td key={c.id} className="p-3">
                      <button
                        onClick={() => onSelectRoomForBooking(c, checkInDate, checkOutDate, adults, children)}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-medium rounded-xl text-xs cursor-pointer"
                      >
                        {t('search.bookRoom', { name: getLocalizedRoomName(c.id, c.name, t, c.code) })}
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
