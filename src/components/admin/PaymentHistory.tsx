import React from 'react';
import { useTranslation } from 'react-i18next';
import { PaymentEntry } from '../../types/hotel';
import { formatAUD } from '../../utils/formatters';

/** Payment attempts on a booking (offline/demo store). Fake ones are always labelled. */
export const PaymentHistory: React.FC<{ payments?: PaymentEntry[] }> = ({ payments }) => {
  const { t, i18n } = useTranslation();
  if (!payments || payments.length === 0) return null;
  const when = (iso: string) => {
    const lang = i18n?.language && i18n.language !== 'en' ? i18n.language : 'en-AU';
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
    try { return new Intl.DateTimeFormat(`${lang}-u-nu-latn`, opts).format(new Date(iso)); }
    catch { return new Intl.DateTimeFormat('en-AU', opts).format(new Date(iso)); }
  };

  return (
    <div className="text-xs space-y-1.5" data-testid="payment-history">
      <span className="font-semibold text-slate-700 dark:text-slate-300 block">{t('folio.paymentsTitle')}</span>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
        {payments.map(p => (
          <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500">{when(p.at)}</span>
              <span>{p.method}</span>
              {p.simulated && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-bold uppercase tracking-wide" data-testid="sim-tag">
                  {t('folio.simulatedTag')}
                </span>
              )}
              {p.status === 'failed' && (
                <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 text-[10px] font-bold uppercase tracking-wide">
                  {t('folio.paymentFailed')}
                </span>
              )}
            </span>
            <span className={`tabular-nums font-semibold ${p.status === 'failed' ? 'text-slate-400 line-through' : ''}`}>{formatAUD(p.amountAUD)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
