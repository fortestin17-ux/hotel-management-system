import React from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { hero_coastal_resort, room_ocean_suite } from '../../assets/images';
import { Star, Sparkles, ChevronRight } from 'lucide-react';

interface CustomerAboutViewProps {
  property: Property;
  onNavigate: (path: string) => void;
}

export const CustomerAboutView: React.FC<CustomerAboutViewProps> = ({ onNavigate }) => {
  const { t } = useTranslation();

  const benefits = [
    t('about.benefit1'),
    t('about.benefit2'),
    t('about.benefit3'),
    t('about.benefit4')
  ];

  return (
    <div className="space-y-16 animate-in fade-in duration-200">
      
      {/* Hero Section */}
      <section className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 min-h-[460px] flex items-center">
        <div className="absolute inset-0">
          <img 
            src={hero_coastal_resort} 
            alt="Sample Hotel & Resorts" 
            className="w-full h-full object-cover" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />
        </div>

        <div className="relative max-w-4xl mx-auto px-6 py-16 text-white text-center space-y-6">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-300 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full w-fit mx-auto border border-white/10">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            <span>SAMPLE HOTEL &amp; RESORTS</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold font-display tracking-tight text-white leading-tight">
            {t('about.title')}
          </h1>

          <p className="text-base sm:text-xl text-slate-200 font-light max-w-2xl mx-auto leading-relaxed">
            {t('about.description')}
          </p>
        </div>
      </section>

      {/* Brand Story & Philosophy */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="space-y-6">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('about.philosophyBadge')}
          </span>
          <h2 className="text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('about.philosophyTitle')}
          </h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm font-light">
            {t('about.philosophyParagraph')}
          </p>
          <div className="space-y-3 pt-2">
            {benefits.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 font-medium">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative aspect-4/3 rounded-3xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-800">
          <img src={room_ocean_suite} alt="Sample Luxury Suite" className="w-full h-full object-cover" />
        </div>
      </section>

      {/* Why Book Direct */}
      <section className="bg-slate-900 text-white rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl">
        <h2 className="text-3xl sm:text-4xl font-bold font-display">
          {t('about.whyBookDirectTitle')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto font-light">
          {t('about.whyBookDirectSubtitle')}
        </p>

        <div className="pt-2 flex flex-wrap justify-center gap-4">
          <button
            onClick={() => onNavigate('/customer/rooms')}
            className="flex items-center gap-2 px-8 py-3.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-all uppercase tracking-wider cursor-pointer"
          >
            <span>{t('nav.bookYourStay')}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </section>

    </div>
  );
};
