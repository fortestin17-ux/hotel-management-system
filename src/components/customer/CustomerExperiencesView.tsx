import React from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { amenity_spa_wellness } from '../../assets/images';
import { Sparkles, CheckCircle2 } from 'lucide-react';
import { getLocalizedAmenity } from '../../utils/localization';

interface CustomerExperiencesViewProps {
  property: Property;
  onNavigate: (path: string) => void;
}

export const CustomerExperiencesView: React.FC<CustomerExperiencesViewProps> = ({ property, onNavigate }) => {
  const { t } = useTranslation();

  const activeAmenities = property.amenities || [];

  return (
    <div className="space-y-16 animate-in fade-in duration-200">
      
      {/* Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 min-h-[460px] flex items-center">
        <div className="absolute inset-0">
          <img 
            src={amenity_spa_wellness} 
            alt="Experiences & Amenities" 
            className="w-full h-full object-cover" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />
        </div>

        <div className="relative max-w-4xl mx-auto px-6 py-16 text-white text-center space-y-6">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-300 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full w-fit mx-auto border border-white/10">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('experiences.badge')} • {property.name}</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold font-display tracking-tight text-white leading-tight">
            {t('experiences.title')}
          </h1>

          <p className="text-base sm:text-xl text-slate-200 font-light max-w-2xl mx-auto">
            {t('experiences.subtitle')}
          </p>
        </div>
      </section>

      {/* Property Amenities Feature Cards */}
      <section className="space-y-8">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('experiences.facilitiesBadge')}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('experiences.availableAt', { name: property.name })}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {activeAmenities.map((amenity, idx) => (
            <div key={idx} className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  {getLocalizedAmenity(amenity, t)}
                </h3>
              </div>
              <span className="text-[11px] text-slate-400 font-medium uppercase tracking-wider block">
                {t('experiences.includedAmenity')}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Wellness & Recreation Highlights */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="space-y-6">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('experiences.wellnessBadge')}
          </span>
          <h2 className="text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('experiences.wellnessTitle')}
          </h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm font-light">
            {t('experiences.wellnessDesc')}
          </p>
          <button
            onClick={() => onNavigate('/customer/rooms')}
            className="px-6 py-3 bg-emerald-800 hover:bg-emerald-900 text-white font-medium text-xs rounded-xl shadow-md transition-colors cursor-pointer"
          >
            {t('hero.bookCta')}
          </button>
        </div>

        <div className="relative aspect-4/3 rounded-3xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-800">
          <img src={amenity_spa_wellness} alt="Thermal Spa" className="w-full h-full object-cover" />
        </div>
      </section>

    </div>
  );
};
