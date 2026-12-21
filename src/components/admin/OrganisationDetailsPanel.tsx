import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { organisationDetailsRemote, setOrganisationDetailsRemote } from '../../services/hotelRepository';

interface Props { organisationId: string; onSaved?: () => void | Promise<void> }

/** Owner only (DEC-22, B18): the legal name and ABN that print on tax invoices. */
export const OrganisationDetailsPanel: React.FC<Props> = ({ organisationId, onSaved }) => {
  const { t } = useTranslation();
  const [legalName, setLegalName] = useState('');
  const [abn, setAbn] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void organisationDetailsRemote(organisationId)
      .then(d => { if (live) { setLegalName(d.legalName); setAbn(d.abn); } })
      .catch(() => {});
    return () => { live = false; };
  }, [organisationId]);

  const save = async () => {
    const digits = abn.replace(/\s+/g, '');
    if (digits !== '' && !/^\d{11}$/.test(digits)) { setMsg({ ok: false, text: t('settings.orgAbnInvalid') }); return; }
    setBusy(true);
    const r = await setOrganisationDetailsRemote(organisationId, legalName.trim(), digits);
    setBusy(false);
    if (!r.success) {
      setMsg({ ok: false, text: r.error === 'invalid_abn' ? t('settings.orgAbnInvalid') : (r.error || t('settings.orgSaveFailed')) });
      return;
    }
    setMsg({ ok: true, text: t('settings.orgSaved') });
    await onSaved?.();
  };

  const field = 'w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900';
  return (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-2" data-testid="organisation-details-panel">
      <p className="font-semibold text-slate-700 dark:text-slate-200">{t('settings.orgTitle')}</p>
      <p className="text-[11px] text-slate-500">{t('settings.orgHelp')}</p>
      <label htmlFor="org-legal-name" className="block text-slate-600 dark:text-slate-300">{t('settings.orgLegalName')}</label>
      <input id="org-legal-name" value={legalName} onChange={e => setLegalName(e.target.value)} className={field} autoComplete="off" />
      <label htmlFor="org-abn" className="block text-slate-600 dark:text-slate-300">{t('settings.orgAbn')}</label>
      <input id="org-abn" inputMode="numeric" value={abn} onChange={e => setAbn(e.target.value)}
        placeholder="12 345 678 901" className={`${field} sm:w-56 font-mono`} autoComplete="off" />
      <div>
        <button type="button" disabled={busy} onClick={save}
          className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50">{t('settings.orgSave')}</button>
      </div>
      {msg && <p role="status" className={msg.ok ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>{msg.text}</p>}
    </div>
  );
};
