import React from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD } from '../../utils/formatters';
import { MapPin, ChevronRight, BedDouble, Check } from 'lucide-react';

interface CustomerPropertiesViewProps {
  activeProperty: Property;
  properties: Property[];
  store: ReturnType<typeof useHotelStore>;
  onSelectProperty: (id: string) => void;
  onNavigate: (path: string) => void;
}

/**
 * Property / destination selection.
 *
 * `/customer/properties` previously rendered the homepage component, so the
 * route existed but showed duplicate homepage content rather than a comparable
 * list of the brand's properties.
 *
 * Each card derives its room count and lead-in rate from the store for that
 * specific property, so the figures shown always belong to the property named
 * on the card.
 */
export const CustomerPropertiesView: React.FC<CustomerPropertiesViewProps> = ({
  activeProperty,
  properties,
  store,
  onSelectProperty,
  onNavigate
}) => {
  const { t } = useTranslation();
  const { state } = store;

  const handleChoose = (id: string) => {
    onSelectProperty(id);
    onNavigate('/customer/rooms');
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-200">

      <section className="text-center space-y-4 max-w-2xl mx-auto pt-4">
        <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
          {t('properties.badge')}
        </span>
        <h1 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white">
          {t('properties.title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 font-light">
          {t('properties.subtitle')}
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {properties.map(prop => {
          // Figures scoped to THIS property, never the globally active one.
          const roomTypes = state.roomTypes.filter(rt => rt.propertyId === prop.id);
          const unitCount = state.roomUnits.filter(u => u.propertyId === prop.id).length;
          const leadRate = roomTypes.length
            ? Math.min(...roomTypes.map(rt => rt.basePriceAUD))
            : 0;
          const isActive = prop.id === activeProperty.id;

          return (
            <article
              key={prop.id}
              className={`bg-white dark:bg-slate-900 rounded-3xl overflow-hidden border shadow-xs flex flex-col transition-all ${
                isActive
                  ? 'border-emerald-600 ring-2 ring-emerald-600/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="relative aspect-16/10 overflow-hidden">
                <img
                  src={prop.heroImage}
                  alt={prop.name}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                {isActive && (
                  <span className="absolute top-3 left-3 flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-wider rounded-full">
                    <Check className="w-3 h-3" />
                    {t('properties.currentlyViewing')}
                  </span>
                )}
              </div>

              <div className="p-5 space-y-3 flex-1 flex flex-col">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                    {prop.name}
                  </h2>
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    {prop.location}
                  </p>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 font-light leading-relaxed line-clamp-3">
                  {prop.tagline}
                </p>

                <dl className="grid grid-cols-2 gap-3 pt-1 text-[11px]">
                  <div>
                    <dt className="text-slate-500">{t('properties.roomsAvailable')}</dt>
                    <dd className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                      <BedDouble className="w-3.5 h-3.5 text-emerald-600" />
                      {unitCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t('properties.fromPerNight')}</dt>
                    <dd className="font-bold text-slate-900 dark:text-white">
                      {leadRate > 0 ? formatAUD(leadRate) : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="pt-3 mt-auto">
                  <button
                    onClick={() => handleChoose(prop.id)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white font-bold text-xs rounded-xl transition-colors uppercase tracking-wider cursor-pointer"
                  >
                    <span>{t('properties.viewRooms')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>

    </div>
  );
};
