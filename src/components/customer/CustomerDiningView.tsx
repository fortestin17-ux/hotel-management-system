import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { dining_sample_restaurant, hero_coastal_resort, room_boutique_deluxe } from '../../assets/images';
import { Utensils, Wine, CheckCircle2 } from 'lucide-react';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { submitEnquiryRemote } from '../../services/hotelRepository';

interface CustomerDiningViewProps {
  property: Property;
  onNavigate: (path: string) => void;
}

export const CustomerDiningView: React.FC<CustomerDiningViewProps> = ({ property, onNavigate }) => {
  const { t } = useTranslation();
  const [enquirySuccess, setEnquirySuccess] = useState(false);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [partySize, setPartySize] = useState('2');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // With a database the request is saved and the desk sees it; without one it opens the visitor's mail app.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const size = Number(partySize);
    if (!name.trim() || !email.trim() || !Number.isInteger(size) || size < 1 || size > 50) return;
    if (!isSupabaseConfigured) {
      const body = `${name}\n${email}\n${t('dining.partySize')}: ${size}\n${date}`;
      window.location.href = `mailto:${property.email}?subject=${encodeURIComponent(t('dining.requestTableCta'))}&body=${encodeURIComponent(body)}`;
      setEnquirySuccess(true);
      return;
    }
    setBusy(true); setError(null);
    const r = await submitEnquiryRemote({ propertyId: property.id, kind: 'dining', name, email, partySize: size, preferredDate: date || undefined });
    setBusy(false);
    if (r.success) setEnquirySuccess(true); else setError(r.error ?? t('contact.enquiryFailed'));
  };

  return (
    <div className="space-y-16 animate-in fade-in duration-200">
      
      {/* Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 min-h-[460px] flex items-center">
        <div className="absolute inset-0">
          <img 
            src={dining_sample_restaurant} 
            alt="Dining at Sample" 
            className="w-full h-full object-cover" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20" />
        </div>

        <div className="relative max-w-4xl mx-auto px-6 py-16 text-white text-center space-y-6">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-300 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full w-fit mx-auto border border-white/10">
            <Utensils className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('dining.badge')} • {property.name}</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold font-display tracking-tight text-white leading-tight">
            {t('dining.title')}
          </h1>

          <p className="text-base sm:text-xl text-slate-200 font-light max-w-2xl mx-auto italic">
            "{t('dining.quote')}"
          </p>

          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl mx-auto font-light leading-relaxed">
            {t('dining.description')}
          </p>
        </div>
      </section>

      {/* Featured Restaurant Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="space-y-6">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('dining.pavilionBadge')}
          </span>
          <h2 className="text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('dining.pavilionTitle')}
          </h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm font-light">
            {t('dining.pavilionDesc')}
          </p>
          
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
              <span className="font-bold text-slate-900 dark:text-white block flex items-center gap-1.5">
                <Utensils className="w-4 h-4 text-amber-600" />
                {t('dining.breakfastService')}
              </span>
              <span className="text-slate-500">{t('dining.breakfastHours')}</span>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
              <span className="font-bold text-slate-900 dark:text-white block flex items-center gap-1.5">
                <Wine className="w-4 h-4 text-emerald-600" />
                {t('dining.dinnerService')}
              </span>
              <span className="text-slate-500">{t('dining.dinnerHours')}</span>
            </div>
          </div>
        </div>

        <div className="relative aspect-4/3 rounded-3xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-800">
          <img src={dining_sample_restaurant} alt="Sample Culinary" className="w-full h-full object-cover" />
        </div>
      </section>

      {/* Dining Highlights Grid */}
      <section className="space-y-8">
        <div className="text-center max-w-xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('dining.offeringsBadge')}
          </span>
          <h2 className="text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('dining.offeringsTitle')}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              title: t('dining.breakfast'),
              image: room_boutique_deluxe,
              desc: t('dining.breakfastDesc')
            },
            {
              title: t('dining.lounge'),
              image: dining_sample_restaurant,
              desc: t('dining.loungeDesc')
            },
            {
              title: t('dining.inRoomTitle'),
              image: hero_coastal_resort,
              desc: t('dining.inRoomDesc')
            }
          ].map((item, idx) => (
            <div key={idx} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs space-y-4 p-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="aspect-16/9 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <img src={item.image} alt={item.title} className="w-full h-full object-cover" />
                </div>
                <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">{item.title}</h3>
                <p className="text-xs text-slate-500 font-light leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Reservation & Enquiry CTA */}
      <section className="bg-slate-900 text-white rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl">
        <h2 className="text-3xl font-bold font-display">{t('dining.reserveTitle')}</h2>
        <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto font-light">
          {t('dining.reserveSubtitle')}
        </p>

        {enquirySuccess ? (
          <div className="p-4 bg-emerald-950 text-emerald-300 rounded-2xl border border-emerald-800 text-xs font-semibold max-w-md mx-auto flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{t('dining.enquiryReceived')}</span>
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-4">
            <button
              onClick={() => setOpen(true)}
              className="px-6 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-all uppercase tracking-wider cursor-pointer"
            >
              {t('dining.requestTableCta')}
            </button>
            <button
              onClick={() => onNavigate('/customer/rooms')}
              className="px-6 py-3 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-xl border border-white/20 transition-all cursor-pointer"
            >
              {t('nav.bookYourStay')}
            </button>
          </div>
        )}

        {open && !enquirySuccess && (
          <form onSubmit={submit} className="max-w-md mx-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-left text-xs" data-testid="dining-form">
            <label className="space-y-1"><span className="block text-slate-300">{t('contact.formName')}</span>
              <input required value={name} onChange={e => setName(e.target.value)} autoComplete="name" className="w-full p-2.5 rounded-lg text-slate-900" /></label>
            <label className="space-y-1"><span className="block text-slate-300">{t('contact.formEmail')}</span>
              <input required type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" className="w-full p-2.5 rounded-lg text-slate-900" /></label>
            <label className="space-y-1"><span className="block text-slate-300">{t('dining.partySize')}</span>
              <input required type="number" min={1} max={50} value={partySize} onChange={e => setPartySize(e.target.value)} className="w-full p-2.5 rounded-lg text-slate-900" /></label>
            <label className="space-y-1"><span className="block text-slate-300">{t('dining.preferredDate')}</span>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full p-2.5 rounded-lg text-slate-900" /></label>
            {error && <p role="alert" className="sm:col-span-2 text-red-300 font-semibold">{error}</p>}
            <button type="submit" disabled={busy} className="sm:col-span-2 px-6 py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold rounded-xl uppercase tracking-wider">{t('dining.sendRequest')}</button>
          </form>
        )}
      </section>

    </div>
  );
};
