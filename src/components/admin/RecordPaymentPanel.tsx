import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Reservation } from '../../types/hotel';
import { formatAUD } from '../../utils/formatters';
import { computeFolio, endedWithFee } from '../../utils/folio';
import { MutationResult } from '../../services/store';

interface Props {
  reservation: Reservation;
  /** Front desk, manager and owner take payments (DEC-11). */
  canTakePayment: boolean;
  /** Only the owner may take a payment above the balance (DEC-04). */
  isOwner: boolean;
  /** Manager or owner may return credit (DEC-11, DEC-06). */
  canRefundCredit: boolean;
  onRecord: (amountAUD: number, method: string, opts: { allowAboveBalance?: boolean; reason?: string }) => Promise<MutationResult>;
  onRefundCredit: (amountAUD: number | null, reason: string) => Promise<MutationResult>;
}

/**
 * Take a payment of any amount, and return credit. DEC-04: the desk is warned when the amount is more than
 * the balance and is then blocked; only the owner may allow it, with a reason. The excess is held for the
 * guest and shows as a credit that a manager or owner can refund.
 */
export const RecordPaymentPanel: React.FC<Props> = ({ reservation, canTakePayment, isOwner, canRefundCredit, onRecord, onRefundCredit }) => {
  const { t } = useTranslation();
  const folio = computeFolio(reservation);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [allow, setAllow] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const typed = Math.round((parseFloat(amount) || 0) * 100) / 100;
  const above = typed > folio.balanceAUD + 0.004;
  const blocked = typed <= 0 || (above && !(isOwner && allow && reason.trim().length > 0));
  const showForm = canTakePayment && (folio.balanceAUD > 0 || isOwner);
  const credit = !endedWithFee(reservation.bookingStatus) ? folio.refundDueAUD : 0;

  const record = async () => {
    setBusy(true); setError(null);
    const r = await onRecord(typed, method, above ? { allowAboveBalance: true, reason: reason.trim() } : {});
    setBusy(false);
    if (!r.success) { setError(r.error ?? t('folio.failed')); return; }
    setAmount(''); setAllow(false); setReason('');
  };

  const refund = async () => {
    if (!refundReason.trim()) { setError(t('credit.reasonRequired')); return; }
    setBusy(true); setError(null);
    const typedRefund = parseFloat(refundAmount);
    const r = await onRefundCredit(Number.isFinite(typedRefund) && typedRefund > 0 ? typedRefund : null, refundReason.trim());
    setBusy(false);
    if (!r.success) { setError(r.error ?? t('folio.failed')); return; }
    setRefunding(false); setRefundAmount(''); setRefundReason('');
  };

  if (!showForm && credit <= 0) return null;

  return (
    <div className="space-y-3 text-xs" data-testid="record-payment-panel">
      {showForm && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300 block">{t('credit.recordTitle')}</span>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-slate-500">{t('credit.amountLabel')}</span>
              <input type="number" min={0} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} aria-label={t('credit.amountLabel')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">{t('credit.methodLabel')}</span>
              <select value={method} onChange={e => setMethod(e.target.value)} aria-label={t('credit.methodLabel')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="cash">{t('credit.methodCash')}</option>
                <option value="card">{t('credit.methodCard')}</option>
                <option value="bank_transfer">{t('credit.methodTransfer')}</option>
              </select>
            </label>
          </div>

          {above && (
            <div className="rounded-xl p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-2" data-testid="above-balance-warning">
              <p>{t('credit.aboveBalanceWarn', { balance: formatAUD(folio.balanceAUD) })}</p>
              {isOwner ? (
                <>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={allow} onChange={e => setAllow(e.target.checked)} />
                    <span>{t('credit.allowLabel')}</span>
                  </label>
                  {allow && (
                    <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} placeholder={t('credit.reasonLabel')} aria-label={t('credit.reasonLabel')}
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white" />
                  )}
                </>
              ) : (
                <p className="font-semibold" data-testid="owner-only-note">{t('credit.ownerOnly')}</p>
              )}
            </div>
          )}

          <button onClick={record} disabled={busy || blocked}
            className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl disabled:opacity-50">
            {t('credit.record')}
          </button>
        </div>
      )}

      {credit > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2" data-testid="credit-held">
          <p className="font-semibold text-amber-900 dark:text-amber-200">{t('credit.heldTitle')}</p>
          <p className="text-amber-800 dark:text-amber-300">{t('credit.heldAmount', { amount: formatAUD(credit) })}</p>
          {canRefundCredit && !refunding && (
            <button onClick={() => { setError(null); setRefunding(true); }} className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl">
              {t('credit.refundBtn')}
            </button>
          )}
          {canRefundCredit && refunding && (
            <div className="space-y-2">
              <input type="number" min={0} step="0.01" value={refundAmount} onChange={e => setRefundAmount(e.target.value)} placeholder={formatAUD(credit)} aria-label={t('credit.refundAmount')}
                className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 tabular-nums" />
              <input value={refundReason} onChange={e => setRefundReason(e.target.value)} maxLength={200} placeholder={t('credit.reasonLabel')} aria-label={t('credit.reasonLabel')}
                className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950" />
              <div className="flex gap-2">
                <button onClick={refund} disabled={busy} className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl disabled:opacity-50">{t('credit.refundConfirm')}</button>
                <button onClick={() => setRefunding(false)} disabled={busy} className="px-3 py-2 bg-slate-100 dark:bg-slate-800 font-semibold rounded-xl">{t('folio.keepBooking')}</button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-red-600" role="alert">{error}</p>}
    </div>
  );
};
