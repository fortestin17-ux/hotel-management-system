import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Reservation } from '../../types/hotel';
import { formatAUD } from '../../utils/formatters';
import { computeFolio } from '../../utils/folio';
import { useHotelStore, MutationResult } from '../../services/store';
import { useAuth } from '../../services/authContext';
import { can } from '../../services/permissions';

type Store = ReturnType<typeof useHotelStore>;

interface DialogProps {
  reservation: Reservation;
  /** Front desk can take the payment; only a manager or owner can approve leaving with a balance. */
  canTakePayment: boolean;
  canApprove: boolean;
  onSettleAndCheckOut: () => Promise<MutationResult>;
  onApprove: (reason: string) => Promise<MutationResult>;
  onClose: () => void;
}

/**
 * DEC-04: a guest with a balance owing. The desk collects it first. If the guest cannot pay, a manager or
 * owner approves the check-out with a reason, and the booking stays in "amounts owed".
 */
export const CheckOutBalanceDialog: React.FC<DialogProps> = ({
  reservation, canTakePayment, canApprove, onSettleAndCheckOut, onApprove, onClose
}) => {
  const { t } = useTranslation();
  const owing = computeFolio(reservation).balanceAUD;
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<MutationResult>) => {
    setBusy(true); setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.success) setError(r.error ?? t('folio.failed'));
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="checkout-dlg-title">
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-4">
        <h3 id="checkout-dlg-title" className="text-lg font-bold font-display text-slate-900 dark:text-white">
          {t('settlement.checkoutTitle', { ref: reservation.referenceNumber })}
        </h3>

        <p className="text-sm font-semibold text-amber-800 dark:text-amber-300" data-testid="checkout-owing">
          {t('settlement.checkoutOwing', { amount: formatAUD(owing) })}
        </p>

        {canTakePayment && (
          <div className="space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">{t('settlement.checkoutCollect')}</p>
            <button
              onClick={() => run(onSettleAndCheckOut)} disabled={busy}
              className="w-full px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {t('settlement.checkoutSettle', { amount: formatAUD(owing) })}
            </button>
          </div>
        )}

        {canApprove ? (
          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <p className="text-xs text-slate-600 dark:text-slate-400">{t('settlement.checkoutApprove')}</p>
            <label className="block text-xs space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{t('settlement.checkoutReason')}</span>
              <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </label>
            <button
              onClick={() => { if (!reason.trim()) { setError(t('settlement.checkoutReasonRequired')); return; } run(() => onApprove(reason.trim())); }}
              disabled={busy}
              className="w-full px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {t('settlement.checkoutApproveBtn')}
            </button>
          </div>
        ) : (
          <p className="text-xs rounded-xl p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200" data-testid="checkout-ask-manager">
            {t('settlement.checkoutAskManager')}
          </p>
        )}

        {error && <p className="text-xs text-red-600" role="alert">{error}</p>}

        <div className="flex justify-end">
          <button onClick={onClose} disabled={busy} className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800">
            {t('folio.keepBooking')}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Shared by every "Check out" button: runs the check-out, and when a balance is owing opens the dialog
 * instead of failing. Render `dialog` once on the screen.
 */
export function useCheckOutFlow(store: Store) {
  const { adminUser } = useAuth();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const canTakePayment = can(adminUser?.role, 'payments', 'create');
  const canApprove = can(adminUser?.role, 'payments', 'edit');

  const start = async (resId: string): Promise<void> => {
    const r = await store.checkOutGuest(resId);
    if (!r.success && r.needsBalanceDecision) setPendingId(resId);
  };

  const live = pendingId ? store.state.reservations.find(r => r.id === pendingId) : undefined;
  const dialog = live && live.bookingStatus === 'checked_in' ? (
    <CheckOutBalanceDialog
      reservation={live}
      canTakePayment={canTakePayment}
      canApprove={canApprove}
      onSettleAndCheckOut={async () => {
        const paid = await store.settleBalance(live.id, 'manual');
        if (!paid.success) return paid;
        const out = await store.checkOutGuest(live.id);
        return { success: out.success, error: out.error };
      }}
      onApprove={async reason => {
        const out = await store.checkOutGuest(live.id, { approveReason: reason });
        return { success: out.success, error: out.error };
      }}
      onClose={() => setPendingId(null)}
    />
  ) : null;

  return { start, dialog };
}
