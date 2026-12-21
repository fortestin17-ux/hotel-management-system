import { DayEndPanel } from './DayEndPanel';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, Reservation } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD, formatAUDExact, formatDateAU } from '../../utils/formatters';
import { useAuth } from '../../services/authContext';
import { can } from '../../services/permissions';
import { DollarSign, FileText, Printer, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { getLocalizedStatus } from '../../utils/localization';
import { endedWithFee, computeFolio, gstIncluded } from '../../utils/folio';

interface PaymentsInvoicesProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const PaymentsInvoices: React.FC<PaymentsInvoicesProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { state, settleBalance } = store;
  const { adminUser } = useAuth();
  const canTakePayment = can(adminUser?.role, 'payments', 'create');
  const canCloseDay = can(adminUser?.role, 'payments', 'edit');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [selectedRes, setSelectedRes] = useState<Reservation | null>(null);

  const propertyRes = state.reservations.filter(r => r.propertyId === property.id);
  // DEC-04: guests who left with a balance still owing (a manager approved the check-out).
  const amountsOwed = propertyRes
    .filter(r => r.bookingStatus === 'checked_out' && computeFolio(r).balanceAUD > 0)
    .map(r => ({ res: r, owing: computeFolio(r).balanceAUD }));

  // B19: cash actually received counts for every booking (a cancelled booking
  // may still have kept a deposit), but only live bookings can owe a balance,
  // and a balance is never negative.
  // B19: every figure comes from computeFolio, the same formula the database
  // uses. "Collected" is money currently held (payments minus refunds).
  const folios = propertyRes.map(r => ({ res: r, folio: computeFolio(r) }));
  const totalCollectedAUD = folios.reduce((sum, f) => sum + f.folio.paidAUD, 0);
  // Demo checkout payments are fake: they count as paid but are called out.
  const simulatedAUD = propertyRes.reduce(
    (sum, r) => sum + (r.payments ?? []).filter(p => p.simulated && p.status === 'succeeded').reduce((a, p) => a + p.amountAUD, 0), 0);
  const pendingBalanceAUD = folios.reduce((sum, f) => sum + f.folio.balanceAUD, 0);
  const cancellationFeesAUD = propertyRes.reduce((sum, r) => sum + (endedWithFee(r.bookingStatus) ? r.cancellationFeeAUD ?? 0 : 0), 0);
  const refundsDueAUD = folios.reduce((sum, f) => sum + f.folio.refundDueAUD, 0);
  const selFolio = selectedRes ? computeFolio(state.reservations.find(r => r.id === selectedRes.id) ?? selectedRes) : null;

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            Payments, Reconciliation & Tax Invoices
          </h2>
          <p className="text-xs text-slate-500">
            Track folios, record guest payment settlements, and issue compliant Australian Tax Invoices (10% GST).
          </p>
        </div>
      </div>

      {/* Financial Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Total Deposits & Payments Collected</span>
          <span className="text-3xl font-bold font-display text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatAUD(totalCollectedAUD)}
          </span>
          {simulatedAUD > 0 && (
            <span className="text-[11px] text-amber-700 dark:text-amber-300 block" data-testid="sim-total">
              {t('folio.includesSimulated', { amount: formatAUD(simulatedAUD) })}
            </span>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Outstanding Unsettled Balances</span>
          <span className="text-3xl font-bold font-display text-amber-600 dark:text-amber-400 tabular-nums">
            {formatAUD(pendingBalanceAUD)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">{t('folio.cardTitle')}</span>
          <span className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">{formatAUD(cancellationFeesAUD)}</span>
          <span className="text-[11px] text-slate-500 block">{t('folio.cardRefunds', { amount: formatAUD(refundsDueAUD) })}</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Stripe Gateway Adapter Status</span>
          <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Prototype Mock Adapter Ready
          </span>
          <span className="text-[11px] text-slate-400 block">PCI-DSS boundary prepared for backend Stripe API</span>
        </div>
      </div>

      {canCloseDay && <DayEndPanel property={property} store={store} />}

      {/* Ledger Table */}
      {amountsOwed.length > 0 && (
        <section aria-labelledby="amounts-owed-title" data-testid="amounts-owed" className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 space-y-3">
          <div>
            <h3 id="amounts-owed-title" className="text-sm font-bold text-amber-900 dark:text-amber-200">
              {t('settlement.amountsOwedTitle', { count: amountsOwed.length, total: formatAUD(amountsOwed.reduce((a, x) => a + x.owing, 0)) })}
            </h3>
            <p className="text-xs text-amber-800 dark:text-amber-300">{t('settlement.amountsOwedHelp')}</p>
          </div>
          <ul className="space-y-2">
            {amountsOwed.map(({ res, owing }) => (
              <li key={res.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 rounded-xl p-3 border border-amber-100 dark:border-amber-900/50">
                <span><span className="font-semibold">#{res.referenceNumber}</span> · {res.guestName} · {formatAUD(owing)}</span>
                {canTakePayment && (
                  <button
                    onClick={async () => {
                      setSettleError(null);
                      const result = await settleBalance(res.id, 'manual');
                      if (!result.success) setSettleError(result.error ?? 'Payment could not be recorded.');
                    }}
                    className="px-2.5 py-1 bg-emerald-700 text-white font-medium text-[11px] rounded-lg"
                  >
                    Record balance payment
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          {settleError && (
            <p role="alert" className="px-4 py-2 text-xs text-red-700 bg-red-50">{settleError}</p>
          )}
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Ref #</th>
                <th className="py-3 px-4">Guest</th>
                <th className="py-3 px-4">Total AUD</th>
                <th className="py-3 px-4">Paid AUD</th>
                <th className="py-3 px-4">Pending AUD</th>
                <th className="py-3 px-4">Payment Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {propertyRes.map(res => {
                const pending = computeFolio(res).balanceAUD;

                return (
                  <tr key={res.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {res.referenceNumber}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      {res.guestName}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatAUD(res.totalPriceAUD)}
                    </td>
                    <td className="py-3 px-4 text-emerald-600 font-semibold tabular-nums">
                      {formatAUD(res.depositPaidAUD)}
                      {(res.payments ?? []).some(p => p.simulated && p.status === 'succeeded') && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-bold uppercase">{t('folio.simulatedTag')}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-amber-600 font-semibold tabular-nums">
                      {formatAUD(pending)}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                        res.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                        res.paymentStatus === 'deposit_paid' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
                        'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                      }`}>
                        {getLocalizedStatus(res.paymentStatus, t)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {pending > 0 && canTakePayment && (
                        <button
                          onClick={async () => {
                            // Records a payment row for the balance; the paid
                            // status follows the ledger (C4).
                            setSettleError(null);
                            const result = await settleBalance(res.id, 'manual');
                            if (!result.success) setSettleError(result.error ?? 'Payment could not be recorded.');
                          }}
                          className="px-2.5 py-1 bg-emerald-700 text-white font-medium text-[11px] rounded-lg"
                        >
                          Record balance payment
                        </button>
                      )}
                      <button
                        onClick={() => setSelectedRes(res)}
                        className="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium rounded-lg"
                      >
                        Tax Invoice
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Tax Invoice Modal */}
      {selectedRes && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider block">{endedWithFee(selectedRes.bookingStatus) ? t('folio.invoiceCancelled') : 'AUSTRALIAN TAX INVOICE'}</span>
                <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                  Ref #{selectedRes.referenceNumber}
                </h3>
              </div>
              <button onClick={() => setSelectedRes(null)} className="text-slate-400">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl">
                <div>
                  <span className="text-slate-400 block font-semibold">Billed To</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-sm">{selectedRes.guestName}</span>
                  <span className="text-slate-500 block">{selectedRes.guestEmail}</span>
                </div>
                <div>
                  <span className="text-slate-400 block font-semibold">Accommodation Business</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-sm">{property.legalName || property.name}</span>
                  {property.legalName && <span className="text-slate-500 block">{property.name}</span>}
                  {property.abn
                    ? <span className="text-slate-500 block">ABN: {property.abn}</span>
                    : <span className="text-amber-600 block" role="alert">{t('folio.abnMissing')}</span>}
                </div>
              </div>

              {endedWithFee(selectedRes.bookingStatus) && selFolio ? (
                <div className="space-y-2">
                  {selectedRes.cancelledAt && (
                    <p className="text-slate-500">{t('folio.cancelledOn', { date: new Intl.DateTimeFormat('en-AU', { timeZone: property.timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(selectedRes.cancelledAt)) })}</p>
                  )}
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 text-slate-400 line-through">
                    <span>{t('folio.originalTotal')}</span>
                    <span className="tabular-nums">{formatAUDExact(selectedRes.totalPriceAUD)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span>{selFolio.dueAUD > 0 ? t('folio.feeSaved') : t('folio.noFee')}</span>
                    <span className="font-semibold tabular-nums">{formatAUDExact(selFolio.dueAUD)}</span>
                  </div>
                  {selFolio.dueAUD > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 text-slate-500">
                      <span>{t('folio.gstIncluded')}</span>
                      <span className="tabular-nums font-medium">{formatAUDExact(gstIncluded(selFolio.dueAUD))}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 text-emerald-600">
                    <span>Total Settled to Date</span>
                    <span className="font-bold tabular-nums">{formatAUDExact(selFolio.paidAUD)}</span>
                  </div>
                  {selFolio.balanceAUD > 0 && (
                    <div className="flex justify-between py-1 font-bold text-amber-600"><span>{t('folio.feeOwing')}</span><span className="tabular-nums">{formatAUDExact(selFolio.balanceAUD)}</span></div>
                  )}
                  {selFolio.refundDueAUD > 0 && (
                    <div className="flex justify-between py-1 font-bold"><span>{t('folio.refundDue')}</span><span className="tabular-nums">{formatAUDExact(selFolio.refundDueAUD)}</span></div>
                  )}
                </div>
              ) : (
              <div className="space-y-2">
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Gross Total Charge</span>
                  <span className="font-semibold tabular-nums">{formatAUDExact(selectedRes.totalPriceAUD)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  <span>{t('folio.gstIncluded')}</span>
                  <span className="tabular-nums font-medium">{formatAUDExact(gstIncluded(selectedRes.totalPriceAUD))}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 text-emerald-600">
                  <span>Total Settled to Date</span>
                  <span className="font-bold tabular-nums">{formatAUDExact(selectedRes.depositPaidAUD)}</span>
                </div>
              </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white font-medium text-xs rounded-xl"
              >
                <Printer className="w-4 h-4" />
                <span>Print Official Tax Invoice</span>
              </button>
              <button
                onClick={() => setSelectedRes(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
