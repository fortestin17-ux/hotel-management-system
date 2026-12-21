import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, Reservation } from '../../types/hotel';
import { formatAUD, isolateLtr } from '../../utils/formatters';
import { cancellationPreview } from '../../utils/folio';
import { suggestCancellationFee, suggestNoShowFee, noShowDueMs, formatInZone } from '../../utils/cancellationPolicy';
import { MutationResult } from '../../services/store';

interface CancelBookingDialogProps {
  reservation: Reservation;
  /** Hotel time zone and check-in time: the cancellation deadline is worked out on the hotel's own clock. */
  property: Pick<Property, 'timeZone' | 'checkInTime'> & Partial<Pick<Property, 'checkOutTime'>>;
  /** 'cancel' cancels a live booking; 'apply' sets the fee on one the guest already cancelled; 'noShow' confirms a no-show. */
  mode: 'cancel' | 'apply' | 'noShow';
  /** Front desk: no fee and no refund, only a reason (DEC-06). A manager decides anything involving money. */
  desk?: boolean;
  onSubmit: (input: { feeAUD: number; refund: boolean; reason?: string }) => Promise<MutationResult>;
  onClose: () => void;
}

/**
 * Staff confirm the cancellation fee for THIS booking. It is pre-filled from the
 * decided policy (DEC-06: free until 48 h before check-in, then one night) and
 * can be changed; what is entered is saved with the booking and printed on the invoice.
 */
export const CancelBookingDialog: React.FC<CancelBookingDialogProps> = ({ reservation, property, mode, desk = false, onSubmit, onClose }) => {
  const { t, i18n } = useTranslation();
  // 'apply' on a booking that already has a fee: the fee is fixed and shown, only the refund can still change.
  const existingFee = mode === 'apply' ? reservation.cancellationFeeAUD ?? 0 : 0;
  // When the guest cancelled earlier (apply mode) the deadline is judged at that moment; otherwise now.
  const cancelledMs = reservation.cancelledAt ? Date.parse(reservation.cancelledAt) : NaN;
  const atMs = mode === 'apply' && !Number.isNaN(cancelledMs) ? cancelledMs : Date.now();
  const policy = useMemo(() => suggestCancellationFee(reservation, property, atMs), [reservation, property, atMs]);
  const noShow = mode === 'noShow';
  const suggested = noShow ? suggestNoShowFee(reservation) : policy.feeAUD;
  const [feeText, setFeeText] = useState(String(existingFee > 0 ? existingFee : suggested));
  const [refund, setRefund] = useState(true);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const typedFee = Math.round((parseFloat(feeText) || 0) * 100) / 100;
  const preview = cancellationPreview(reservation, typedFee, refund);
  const fee = preview.feeAUD;
  const paid = reservation.depositPaidAUD;
  const feeInvalid = fee < 0 || fee > reservation.totalPriceAUD;

  const submit = async () => {
    if (feeInvalid) { setError(t('folio.feeInvalid', { max: formatAUD(reservation.totalPriceAUD) })); return; }
    if (desk && !reason.trim()) { setError(t('folio.reasonRequired')); return; }
    setBusy(true); setError(null);
    // A fee already on the booking is not sent again: the database refuses a second fee.
    const r = await onSubmit(desk
      ? { feeAUD: 0, refund: false, reason: reason.trim() }
      : { feeAUD: existingFee > 0 ? 0 : typedFee, refund, reason: reason.trim() || undefined });
    setBusy(false);
    if (!r.success) setError(r.error ?? t('folio.failed'));
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="cancel-dlg-title">
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-4">
        <h3 id="cancel-dlg-title" className="text-lg font-bold font-display text-slate-900 dark:text-white">
          {mode === 'cancel' ? t('folio.cancelTitle', { ref: reservation.referenceNumber }) : noShow ? t('folio.noShowTitle', { ref: reservation.referenceNumber }) : t('folio.applyTitle', { ref: reservation.referenceNumber })}
        </h3>

        <div className="text-xs bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 space-y-1">
          <div className="flex justify-between"><span>{t('reservationDetails.total')}</span><span className="tabular-nums">{formatAUD(reservation.totalPriceAUD)}</span></div>
          <div className="flex justify-between"><span>{t('reservationDetails.paid')}</span><span className="tabular-nums">{formatAUD(paid)}</span></div>
        </div>

        {desk && (
          <p className="text-xs rounded-xl p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200" data-testid="desk-note">
            {t('folio.deskNote')}
          </p>
        )}

        {!desk && noShow && (
          <p className="text-xs rounded-xl p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200" data-testid="policy-line">
            {t('folio.noShowPolicy', {
              due: formatInZone(noShowDueMs(reservation.checkInDate, property), property.timeZone, i18n.language),
              fee: formatAUD(suggested)
            })}
          </p>
        )}

        {!desk && !noShow && existingFee === 0 && (
          <p className="text-xs rounded-xl p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200" data-testid="policy-line">
            {t(policy.late ? 'folio.policyAfter' : 'folio.policyBefore', {
              deadline: formatInZone(policy.deadlineMs, property.timeZone, i18n.language),
              fee: isolateLtr(formatAUD(policy.feeAUD))
            })}
          </p>
        )}

        {!desk && (<>
        <label className="block text-xs space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">{t('folio.feeLabel')}</span>
          <input
            type="number" min={0} max={reservation.totalPriceAUD} step="0.01" value={feeText} readOnly={existingFee > 0}
            onChange={e => setFeeText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
          />
          <span className="text-[11px] text-slate-500 block">{t('folio.feeHelp')}</span>
        </label>

        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={refund} onChange={e => setRefund(e.target.checked)} />
          <span>{t('folio.refundLabel')}</span>
        </label>

        </>)}

        <label className="block text-xs space-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-300">{t('folio.reasonLabel')}</span>
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </label>

        {!desk && (
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200" role="status">
          {t('folio.preview', {
            fee: isolateLtr(formatAUD(preview.keptAUD)),
            refund: isolateLtr(formatAUD(preview.refundAUD)),
            held: isolateLtr(formatAUD(preview.heldAUD)),
            owing: isolateLtr(formatAUD(preview.owingAUD))
          })}
        </p>
        )}

        {error && <p className="text-xs text-red-600" role="alert">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800">
            {t('folio.keepBooking')}
          </button>
          <button onClick={submit} disabled={busy || feeInvalid} className="px-3 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-50">
            {mode === 'cancel' ? t('folio.confirmCancel') : noShow ? t('folio.confirmNoShow') : t('folio.confirmApply')}
          </button>
        </div>
      </div>
    </div>
  );
};
