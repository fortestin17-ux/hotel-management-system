import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { managerRefundLimitRemote, setManagerRefundLimitRemote } from '../../services/hotelRepository';

interface Props { organisationId: string }

/** Owner only (DEC-20, DEC-22): the most a manager may refund on one booking. Empty = no limit. */
export const ManagerRefundLimitPanel: React.FC<Props> = ({ organisationId }) => {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void managerRefundLimitRemote(organisationId).then(v => { if (live) setValue(v === null ? '' : String(v)); }).catch(() => {});
    return () => { live = false; };
  }, [organisationId]);

  const save = async () => {
    const trimmed = value.trim();
    const n = trimmed === '' ? null : Number(trimmed);
    if (n !== null && (!Number.isFinite(n) || n < 0)) { setMsg({ ok: false, text: t('settings.refundLimitInvalid') }); return; }
    setBusy(true);
    const r = await setManagerRefundLimitRemote(organisationId, n);
    setBusy(false);
    setMsg(r.success ? { ok: true, text: t('settings.refundLimitSaved') } : { ok: false, text: r.error || t('settings.refundLimitInvalid') });
  };

  return (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-2" data-testid="refund-limit-panel">
      <label htmlFor="refund-limit" className="font-semibold text-slate-700 dark:text-slate-200 block">{t('settings.refundLimitTitle')}</label>
      <p className="text-[11px] text-slate-500">{t('settings.refundLimitHelp')}</p>
      <div className="flex gap-2 items-center">
        <span className="text-slate-500">$</span>
        <input id="refund-limit" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)}
          placeholder={t('settings.refundLimitNone')}
          className="w-32 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
        <button type="button" disabled={busy} onClick={save}
          className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50">{t('settings.refundLimitSave')}</button>
      </div>
      {msg && <p role="status" className={msg.ok ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>{msg.text}</p>}
    </div>
  );
};
