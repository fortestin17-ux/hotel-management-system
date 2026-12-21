import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EnquiryRow, listEnquiriesRemote, setEnquiryStatusRemote } from '../../services/hotelRepository';

/** Website enquiries for the front desk: Contact messages and table requests. Mark each done once answered. */
export const EnquiriesPanel: React.FC<{ propertyId: string }> = ({ propertyId }) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<EnquiryRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listEnquiriesRemote(propertyId).then(r => { setRows(r); setError(null); }).catch(e => setError(String(e.message ?? e)));
  }, [propertyId]);
  useEffect(load, [load]);

  const toggle = async (row: EnquiryRow) => {
    const r = await setEnquiryStatusRemote(row.id, row.status === 'new');
    if (r.success) load(); else setError(r.error ?? '');
  };
  const open = rows.filter(r => r.status === 'new').length;

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3" data-testid="enquiries-panel">
      <div>
        <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
          {t('enquiries.title')}{open > 0 && <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px]">{open}</span>}
        </h3>
        <p className="text-xs text-slate-500">{t('enquiries.help')}</p>
      </div>
      {error && <p role="alert" className="text-xs text-red-600 font-semibold">{error}</p>}
      {rows.length === 0 && !error && <p className="text-xs text-slate-500">{t('enquiries.none')}</p>}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {rows.map(r => (
          <div key={r.id} className={`py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 ${r.status === 'done' ? 'opacity-60' : ''}`}>
            <div className="space-y-0.5">
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                {r.name} <span className="font-normal text-slate-500">· {t(r.kind === 'dining' ? 'enquiries.dining' : 'enquiries.contact')} · {new Date(r.createdAt).toLocaleString()}</span>
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                <a href={`mailto:${r.email}`} className="underline">{r.email}</a>{r.phone ? ` · ${r.phone}` : ''}
              </div>
              {r.kind === 'dining' && <div>{t('enquiries.guests', { count: r.partySize ?? 0 })}{r.preferredDate ? ` · ${r.preferredDate}` : ''}</div>}
              {r.subject && <div className="font-semibold">{r.subject}</div>}
              {r.message && <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300">{r.message}</p>}
            </div>
            <button type="button" onClick={() => toggle(r)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 font-semibold rounded-lg shrink-0">
              {r.status === 'new' ? t('enquiries.markDone') : t('enquiries.reopen')}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
