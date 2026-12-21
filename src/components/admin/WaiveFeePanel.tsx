import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Reservation } from '../../types/hotel';
import { formatAUD } from '../../utils/formatters';

interface Props {
  reservation: Reservation;
  onWaive: (reason: string) => Promise<{ success: boolean; error?: string }>;
}

/**
 * Manager or owner: remove a cancellation fee that was charged (a late guest cancel, a no-show).
 * A reason is required and is written to the log. Any money the guest already paid then shows
 * as owed back in the folio.
 */
export const WaiveFeePanel: React.FC<Props> = ({ reservation, onWaive }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!(reservation.cancellationFeeAUD && reservation.cancellationFeeAUD > 0)) return null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await onWaive(reason);
    setBusy(false);
    if (r.success) { setOpen(false); setReason(''); } else setError(r.error ?? t('ops.waiveFailed'));
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="px-3 py-2 border border-amber-600 text-amber-700 dark:text-amber-400 text-xs font-semibold rounded-xl"
      >
        {t('ops.waiveButton')}
      </button>
    );
  }

  return (
    <div className="w-full bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-3 space-y-2 text-xs">
      <p className="font-semibold text-slate-900 dark:text-white">
        {t('ops.waiveTitle', { fee: formatAUD(reservation.cancellationFeeAUD ?? 0) })}
      </p>
      <label className="block">
        <span className="text-slate-600 dark:text-slate-300">{t('ops.waiveReasonLabel')}</span>
        <input
          value={reason}
          onChange={e => setReason(e.target.value)}
          maxLength={200}
          className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
        />
      </label>
      {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={() => { setOpen(false); setError(null); }} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
          {t('ops.cancel')}
        </button>
        <button
          onClick={submit}
          disabled={busy || reason.trim() === ''}
          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold disabled:opacity-50"
        >
          {t('ops.waiveButton')}
        </button>
      </div>
    </div>
  );
};
