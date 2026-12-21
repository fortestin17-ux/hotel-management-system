import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExtraRow, listExtrasAdminRemote, updateExtraRemote } from '../../services/hotelRepository';
import { formatAUD } from '../../utils/formatters';

interface Props { organisationId: string; canEdit: boolean }

/** The price list for optional extras. Owner or manager edits it here; the server prices every booking from it. */
export const ExtrasPriceList: React.FC<Props> = ({ organisationId, canEdit }) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ExtraRow[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    listExtrasAdminRemote(organisationId).then(r => { setRows(r); setDraft({}); }).catch(e => setMsg({ ok: false, text: String(e.message ?? e) }));
  }, [organisationId]);
  useEffect(load, [load]);

  const savePrice = async (row: ExtraRow) => {
    const n = Number(draft[row.id]);
    if (!Number.isFinite(n) || n < 0) { setMsg({ ok: false, text: t('extras.invalidPrice') }); return; }
    setBusy(row.id);
    const r = await updateExtraRemote(row.id, { costAUD: n });
    setBusy(null);
    setMsg(r.success ? { ok: true, text: t('extras.saved', { name: row.name }) } : { ok: false, text: r.error ?? t('extras.invalidPrice') });
    if (r.success) load();
  };
  const toggle = async (row: ExtraRow) => {
    setBusy(row.id);
    const r = await updateExtraRemote(row.id, { isActive: !row.isActive });
    setBusy(null);
    setMsg(r.success ? { ok: true, text: t('extras.saved', { name: row.name }) } : { ok: false, text: r.error ?? '' });
    if (r.success) load();
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-3" data-testid="extras-price-list">
      <div>
        <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">{t('extras.title')}</h3>
        <p className="text-xs text-slate-500">{t('extras.help')}</p>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {rows.map(row => (
          <div key={row.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className={row.isActive ? '' : 'opacity-50'}>
              <span className="font-bold text-slate-900 dark:text-white text-sm block">{row.name}</span>
              <span className="text-slate-500">
                {formatAUD(row.costAUD)}{row.perPerson ? ' ' + t('extras.perPerson') : ''}{row.perNight ? ' ' + t('extras.perNight') : ''}
              </span>
            </div>
            {canEdit && (
              <div className="flex items-center gap-2">
                <span className="text-slate-500">$</span>
                <input aria-label={t('extras.priceFor', { name: row.name })} inputMode="decimal"
                  value={draft[row.id] ?? String(row.costAUD)}
                  onChange={e => setDraft(d => ({ ...d, [row.id]: e.target.value }))}
                  className="w-24 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
                <button type="button" disabled={busy === row.id || draft[row.id] === undefined} onClick={() => savePrice(row)}
                  className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50">{t('extras.save')}</button>
                <button type="button" disabled={busy === row.id} onClick={() => toggle(row)}
                  className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 font-semibold rounded-lg">{row.isActive ? t('extras.switchOff') : t('extras.switchOn')}</button>
              </div>
            )}
          </div>
        ))}
      </div>
      {msg && <p role="status" className={msg.ok ? 'text-emerald-700 font-semibold text-xs' : 'text-red-600 font-semibold text-xs'}>{msg.text}</p>}
    </div>
  );
};
