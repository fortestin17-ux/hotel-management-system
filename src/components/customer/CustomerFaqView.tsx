import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { ChevronDown, HelpCircle, ChevronRight } from 'lucide-react';

interface CustomerFaqViewProps {
  property: Property;
  onNavigate: (path: string) => void;
}

/** Keys resolved against `faq.items.*` in every locale. */
const FAQ_KEYS = [
  'checkInOut',
  'cancellation',
  'deposit',
  'children',
  'parking',
  'payment'
] as const;

/**
 * Frequently asked questions.
 *
 * The `/customer/faq` route is linked from both the header and the footer but
 * previously rendered the homepage component, so visitors landed on duplicated
 * homepage content instead of an FAQ.
 */
export const CustomerFaqView: React.FC<CustomerFaqViewProps> = ({ property, onNavigate }) => {
  const { t } = useTranslation();
  const [openKey, setOpenKey] = useState<string | null>(FAQ_KEYS[0]);

  return (
    <div className="space-y-12 animate-in fade-in duration-200">

      <section className="text-center space-y-4 max-w-2xl mx-auto pt-4">
        <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto">
          <HelpCircle className="w-6 h-6" />
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white">
          {t('faq.title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 font-light">
          {t('faq.subtitle')}
        </p>
      </section>

      <section className="max-w-3xl mx-auto w-full space-y-3">
        {FAQ_KEYS.map(key => {
          const isOpen = openKey === key;
          const panelId = `faq-panel-${key}`;
          const buttonId = `faq-button-${key}`;

          return (
            <div
              key={key}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
            >
              <h2>
                <button
                  id={buttonId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenKey(isOpen ? null : key)}
                  className="w-full flex items-center justify-between gap-4 text-left px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t(`faq.items.${key}.q`)}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </h2>

              {isOpen && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className="px-5 pb-5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-light"
                >
                  {t(`faq.items.${key}.a`, {
                    checkIn: property.checkInTime,
                    checkOut: property.checkOutTime,
                    phone: property.phone,
                    email: property.email
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="bg-slate-900 text-white rounded-3xl p-8 sm:p-12 text-center space-y-5 shadow-2xl max-w-3xl mx-auto w-full">
        <h2 className="text-2xl sm:text-3xl font-bold font-display">{t('faq.stillNeedHelpTitle')}</h2>
        <p className="text-xs sm:text-sm text-slate-300 font-light max-w-lg mx-auto">
          {t('faq.stillNeedHelpBody')}
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-1">
          <button
            onClick={() => onNavigate('/customer/contact')}
            className="flex items-center gap-2 px-6 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-all uppercase tracking-wider cursor-pointer"
          >
            <span>{t('faq.contactUs')}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => onNavigate('/customer/rooms')}
            className="px-6 py-3 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs rounded-xl transition-all uppercase tracking-wider cursor-pointer"
          >
            {t('nav.bookYourStay')}
          </button>
        </div>
      </section>

    </div>
  );
};
