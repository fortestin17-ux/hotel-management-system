import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface CustomerFooterProps {
  onNavigate: (path: string) => void;
}

export const CustomerFooter: React.FC<CustomerFooterProps> = ({ onNavigate }) => {
  const { t } = useTranslation();
  const [activeLegalModal, setActiveLegalModal] = useState<'terms' | 'privacy' | 'cancellation' | 'booking' | null>(null);

  return (
    <footer className="mt-auto bg-slate-950 text-slate-300 border-t border-slate-800 rounded-3xl p-8 sm:p-12 space-y-10 text-xs">
      <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8">
        
        {/* Brand Column */}
        <div className="lg:col-span-1 space-y-3">
          <div className="flex items-center gap-2 text-white">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 flex items-center justify-center text-white font-bold font-display text-sm">
              V
            </div>
            <span className="text-base font-bold font-display tracking-wider">
              SAMPLE
            </span>
          </div>
          <p className="text-slate-400 leading-relaxed text-[11px] font-light">
            {t('footer.tagline')}
          </p>
          <div className="pt-2 text-[11px] text-slate-400 space-y-1">
            <p>{t('footer.phone')}</p>
            <p>{t('footer.email')}</p>
            <p>{t('footer.location')}</p>
          </div>
        </div>

        {/* Explore */}
        <div className="space-y-3">
          <span className="font-bold text-white uppercase tracking-wider block">{t('footer.explore')}</span>
          <ul className="space-y-2 text-slate-400 text-[11px]">
            <li>
              <a href="/customer/rooms" onClick={(e) => { e.preventDefault(); onNavigate('/customer/rooms'); }} className="hover:text-white transition-colors">
                {t('footer.rooms')}
              </a>
            </li>
            <li>
              <a href="/customer/dining" onClick={(e) => { e.preventDefault(); onNavigate('/customer/dining'); }} className="hover:text-white transition-colors">
                {t('footer.dining')}
              </a>
            </li>
            <li>
              <a href="/customer/experiences" onClick={(e) => { e.preventDefault(); onNavigate('/customer/experiences'); }} className="hover:text-white transition-colors">
                {t('footer.experiences')}
              </a>
            </li>
            <li>
              <a href="/customer/gallery" onClick={(e) => { e.preventDefault(); onNavigate('/customer/gallery'); }} className="hover:text-white transition-colors">
                {t('footer.gallery')}
              </a>
            </li>
            <li>
              <a href="/customer/properties" onClick={(e) => { e.preventDefault(); onNavigate('/customer/properties'); }} className="hover:text-white transition-colors">
                {t('footer.properties')}
              </a>
            </li>
          </ul>
        </div>

        {/* Sample Brand */}
        <div className="space-y-3">
          <span className="font-bold text-white uppercase tracking-wider block">{t('footer.sample')}</span>
          <ul className="space-y-2 text-slate-400 text-[11px]">
            <li>
              <a href="/customer/about" onClick={(e) => { e.preventDefault(); onNavigate('/customer/about'); }} className="hover:text-white transition-colors">
                {t('footer.about')}
              </a>
            </li>
            <li>
              <a href="/customer/contact" onClick={(e) => { e.preventDefault(); onNavigate('/customer/contact'); }} className="hover:text-white transition-colors">
                {t('footer.contact')}
              </a>
            </li>
            <li>
              <a href="/customer/faq" onClick={(e) => { e.preventDefault(); onNavigate('/customer/faq'); }} className="hover:text-white transition-colors">
                {t('footer.faq')}
              </a>
            </li>
          </ul>
        </div>

        {/* Guest Services */}
        <div className="space-y-3">
          <span className="font-bold text-white uppercase tracking-wider block">{t('footer.guestServices')}</span>
          <ul className="space-y-2 text-slate-400 text-[11px]">
            <li>
              <a href="/customer/my-bookings" onClick={(e) => { e.preventDefault(); onNavigate('/customer/my-bookings'); }} className="hover:text-white transition-colors">
                {t('footer.myReservations')}
              </a>
            </li>
            <li>
              <a href="/customer/login" onClick={(e) => { e.preventDefault(); onNavigate('/customer/login'); }} className="hover:text-white transition-colors">
                {t('footer.signInAccount')}
              </a>
            </li>
            <li>
              <button onClick={() => setActiveLegalModal('booking')} className="hover:text-white text-left underline cursor-pointer">
                {t('footer.bookingPolicies')}
              </button>
            </li>
            <li>
              <button onClick={() => setActiveLegalModal('cancellation')} className="hover:text-white text-left underline cursor-pointer">
                {t('footer.cancellationPolicy')}
              </button>
            </li>
          </ul>
        </div>

        {/* Legal */}
        <div className="space-y-3">
          <span className="font-bold text-white uppercase tracking-wider block">{t('footer.legal')}</span>
          <ul className="space-y-2 text-slate-400 text-[11px]">
            <li>
              <button onClick={() => setActiveLegalModal('privacy')} className="hover:text-white text-left underline cursor-pointer">
                {t('footer.privacyPolicy')}
              </button>
            </li>
            <li>
              <button onClick={() => setActiveLegalModal('terms')} className="hover:text-white text-left underline cursor-pointer">
                {t('footer.termsConditions')}
              </button>
            </li>
          </ul>
        </div>

      </div>

      <div className="pt-6 border-t border-slate-900 text-center text-slate-500 text-[11px]">
        {t('footer.copyright')}
      </div>

      {/* Policy Modals */}
      {activeLegalModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 max-w-lg w-full space-y-4 text-xs text-slate-800 dark:text-slate-200">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-base capitalize">{activeLegalModal} Policy &amp; Terms</h3>
              <button onClick={() => setActiveLegalModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer text-sm">✕</button>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeLegalModal === 'cancellation' 
                ? 'Standard Sample flexible cancellation policy applies. Free cancellation up to 48 hours prior to 15:00 AEST on scheduled arrival date. Cancellations within 48 hours incur a 1-night accommodation charge.'
                : activeLegalModal === 'booking'
                ? 'Reservations require a 1-night deposit or full prepayment depending on rate plan selected. All pricing in Australian Dollars (AUD) inclusive of 10% Goods and Services Tax (GST).'
                : activeLegalModal === 'privacy'
                ? 'Sample Hotel & Resorts respects guest privacy. Personal information and booking records are securely encrypted and handled in compliance with Australian Privacy Principles (APPs).'
                : 'Sample Hotel & Resorts standard terms and conditions of hospitality apply to all stays, dining reservations, and wellness spa treatments.'}
            </p>
            <div className="flex justify-end pt-3">
              <button onClick={() => setActiveLegalModal(null)} className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl cursor-pointer font-medium">Close</button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
