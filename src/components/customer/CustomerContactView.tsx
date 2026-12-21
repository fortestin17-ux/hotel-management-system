import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { Phone, Mail, MapPin, Clock, Send, CheckCircle2, AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { submitEnquiryRemote } from '../../services/hotelRepository';

interface CustomerContactViewProps {
  property: Property;
  properties: Property[];
  onNavigate: (path: string) => void;
}

/**
 * Contact page for SAMPLE HOTEL & RESORTS.
 *
 * The brief requires a Contact page; no route or component existed.
 *
 * The enquiry form is deliberately honest about its backend: there is no
 * transactional email provider configured, so rather than showing a fake
 * "message sent" confirmation the form hands the guest a prepared mailto:
 * draft and states what is required to deliver enquiries server-side.
 */
export const CustomerContactView: React.FC<CustomerContactViewProps> = ({ property, properties }) => {
  const { t } = useTranslation();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [handedOff, setHandedOff] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // With a database the enquiry is saved and the desk sees it; without one the form falls back to the visitor's mail app.
  const saves = isSupabaseConfigured;

  const canSubmit = name.trim() && email.trim() && message.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    if (saves) {
      setBusy(true); setSendError(null);
      const r = await submitEnquiryRemote({ propertyId: property.id, kind: 'contact', name, email, subject, message });
      setBusy(false);
      if (r.success) { setSent(true); setName(''); setEmail(''); setSubject(''); setMessage(''); }
      else setSendError(r.error ?? t('contact.enquiryFailed'));
      return;
    }

    const body = [
      `${t('contact.formName')}: ${name}`,
      `${t('contact.formEmail')}: ${email}`,
      `${t('contact.property')}: ${property.name}`,
      '',
      message
    ].join('\n');

    const href =
      `mailto:${property.email}` +
      `?subject=${encodeURIComponent(subject || t('contact.defaultSubject'))}` +
      `&body=${encodeURIComponent(body)}`;

    window.location.href = href;
    setHandedOff(true);
  };

  return (
    <div className="space-y-12 animate-in fade-in duration-200">

      <section className="text-center space-y-4 max-w-2xl mx-auto pt-4">
        <h1 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white">
          {t('contact.title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 font-light">
          {t('contact.subtitle')}
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">

        {/* Direct contact details for the active property */}
        <aside className="lg:col-span-2 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                {t('contact.reservationsDesk')}
              </span>
              <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white mt-1">
                {property.name}
              </h2>
            </div>

            <dl className="space-y-3.5 text-xs">
              <div className="flex gap-3">
                <Phone className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-white">{t('contact.phone')}</dt>
                  <dd>
                    <a href={`tel:${property.phone.replace(/\s/g, '')}`} className="text-slate-600 dark:text-slate-300 hover:underline">
                      {property.phone}
                    </a>
                  </dd>
                </div>
              </div>

              <div className="flex gap-3">
                <Mail className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <dt className="font-semibold text-slate-900 dark:text-white">{t('contact.email')}</dt>
                  <dd className="truncate">
                    <a href={`mailto:${property.email}`} className="text-slate-600 dark:text-slate-300 hover:underline">
                      {property.email}
                    </a>
                  </dd>
                </div>
              </div>

              <div className="flex gap-3">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-white">{t('contact.address')}</dt>
                  <dd className="text-slate-600 dark:text-slate-300">
                    {property.address}, {property.state}
                  </dd>
                </div>
              </div>

              <div className="flex gap-3">
                <Clock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <dt className="font-semibold text-slate-900 dark:text-white">{t('contact.hours')}</dt>
                  <dd className="text-slate-600 dark:text-slate-300">
                    {t('contact.checkInOutLine', {
                      checkIn: property.checkInTime,
                      checkOut: property.checkOutTime
                    })}
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          {/* Every property, so guests can reach the right front desk */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500">
              {t('contact.allProperties')}
            </h3>
            <ul className="space-y-2.5 text-xs">
              {properties.map(p => (
                <li key={p.id} className="flex flex-col">
                  <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                  <span className="text-slate-500">{p.location}</span>
                  <a href={`tel:${p.phone.replace(/\s/g, '')}`} className="text-emerald-700 dark:text-emerald-400 hover:underline">
                    {p.phone}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Enquiry form */}
        <section className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
          <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
            {t('contact.formTitle')}
          </h2>
          <p className="text-xs text-slate-500 mt-1 mb-5">{t('contact.formSubtitle')}</p>

          {!saves && (
            <div className="mb-5 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl flex gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-900 dark:text-amber-200">
                {t('contact.noMailBackendNotice')}
              </p>
            </div>
          )}

          {sent && (
            <div role="status" className="mb-5 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl flex gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-emerald-900 dark:text-emerald-200">{t('contact.enquirySent')}</p>
            </div>
          )}
          {sendError && <p role="alert" className="mb-5 text-[11px] font-semibold text-red-700 dark:text-red-400">{sendError}</p>}

          {handedOff && (
            <div role="status" className="mb-5 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl flex gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-emerald-900 dark:text-emerald-200">
                {t('contact.draftOpened')}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="contact-name" className="font-semibold text-slate-700 dark:text-slate-300">
                  {t('contact.formName')}
                </label>
                <input
                  id="contact-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-3 rounded-xl border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="contact-email" className="font-semibold text-slate-700 dark:text-slate-300">
                  {t('contact.formEmail')}
                </label>
                <input
                  id="contact-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-3 rounded-xl border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="contact-subject" className="font-semibold text-slate-700 dark:text-slate-300">
                {t('contact.formSubject')}
              </label>
              <input
                id="contact-subject"
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-3 rounded-xl border border-slate-200 dark:border-slate-700"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="contact-message" className="font-semibold text-slate-700 dark:text-slate-300">
                {t('contact.formMessage')}
              </label>
              <textarea
                id="contact-message"
                rows={6}
                value={message}
                onChange={e => setMessage(e.target.value)}
                required
                className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-3 rounded-xl border border-slate-200 dark:border-slate-700 resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={!canSubmit || busy}
              className="flex items-center gap-2 px-6 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors shadow-md"
            >
              <Send className="w-4 h-4" />
              <span>{saves ? t('contact.formSend') : t('contact.formSubmit')}</span>
            </button>
          </form>
        </section>

      </div>
    </div>
  );
};
