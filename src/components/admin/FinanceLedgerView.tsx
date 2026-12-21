import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { financeLedgerRemote, LedgerRow } from '../../services/hotelRepository';
import { formatAUD, formatAUDExact, getTodayISO } from '../../utils/formatters';
import { toCsv } from '../../utils/csv';
import { getLocalizedStatus } from '../../utils/localization';
import { Landmark, Download } from 'lucide-react';

interface Props {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Money per booking reference, with no guest names or contacts. This is what the accounts role reads
 * (it cannot read bookings); the owner and managers see the same table under their reports.
 * With a database it comes from `finance_ledger`, which checks the role again on the server.
 */
export const FinanceLedgerView: React.FC<Props> = ({ property, store }) => {
  const { t } = useTranslation();
  const today = getTodayISO(property.timeZone);
  const [from, setFrom] = useState(addDays(today, -30));
  const [to, setTo] = useState(addDays(today, 60));
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Demo mode has no ledger function: build the same table from the bookings held in the browser.
  const localRows = useMemo<LedgerRow[]>(() => store.state.reservations
    .filter(r => r.propertyId === property.id && r.checkInDate >= from && r.checkInDate <= to)
    .sort((a, b) => a.checkInDate.localeCompare(b.checkInDate) || a.referenceNumber.localeCompare(b.referenceNumber))
    .map(r => {
      const ended = r.bookingStatus === 'cancelled' || r.bookingStatus === 'no_show';
      const fee = r.cancellationFeeAUD ?? 0;
      return {
        reference: r.referenceNumber, checkIn: r.checkInDate, checkOut: r.checkOutDate,
        bookingStatus: r.bookingStatus, paymentStatus: r.paymentStatus,
        totalAUD: r.totalPriceAUD, paidAUD: r.depositPaidAUD, feeAUD: fee,
        balanceAUD: ended ? fee - r.depositPaidAUD : r.totalPriceAUD - r.depositPaidAUD
      };
    }), [store.state.reservations, property.id, from, to]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let live = true;
    setRows(null);
    setError(null);
    financeLedgerRemote(property.id, from, to)
      .then(r => { if (live) setRows(r); })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [property.id, from, to]);

  const shown = isSupabaseConfigured ? rows : localRows;
  const sum = (pick: (r: LedgerRow) => number) => (shown ?? []).reduce((a, r) => a + pick(r), 0);

  const download = () => {
    if (!shown) return;
    const csv = toCsv(
      ['Reference', 'Check-in', 'Check-out', 'Booking status', 'Payment status', 'Total (AUD)', 'Paid (AUD)', 'Fee kept (AUD)', 'Balance (AUD)'],
      shown.map(r => [r.reference, r.checkIn, r.checkOut, r.bookingStatus, r.paymentStatus, r.totalAUD, r.paidAUD, r.feeAUD, r.balanceAUD])
    );
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledger-${property.name.replace(/\W+/g, '-').toLowerCase()}-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-4" aria-labelledby="ledger-title">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 id="ledger-title" className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <Landmark className="w-5 h-5 text-emerald-600" />
            {t('ops.ledgerTitle')}
          </h2>
          <p className="text-xs text-slate-500">{t('ops.ledgerSubtitle', { property: property.name })}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="block">
            <span className="text-slate-500">{t('ops.ledgerFrom')}</span>
            <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)}
              className="mt-1 block px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </label>
          <label className="block">
            <span className="text-slate-500">{t('ops.ledgerTo')}</span>
            <input type="date" value={to} min={from} onChange={e => setTo(e.target.value)}
              className="mt-1 block px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          </label>
          <button onClick={download} disabled={!shown || shown.length === 0}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1.5 disabled:opacity-50">
            <Download className="w-3.5 h-3.5" /> {t('ops.ledgerExport')}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
      {!error && shown === null && <p className="text-xs text-slate-500" role="status">{t('ops.loading')}</p>}

      {shown && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 min-w-[720px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">{t('ops.colReference')}</th>
                <th className="py-3 px-4">{t('ops.colStay')}</th>
                <th className="py-3 px-4">{t('ops.colStatus')}</th>
                <th className="py-3 px-4 text-end">{t('ops.colTotal')}</th>
                <th className="py-3 px-4 text-end">{t('ops.colPaid')}</th>
                <th className="py-3 px-4 text-end">{t('ops.colFee')}</th>
                <th className="py-3 px-4 text-end">{t('ops.colBalance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shown.length === 0 && (
                <tr><td colSpan={7} className="py-6 px-4 text-center text-slate-500">{t('ops.ledgerEmpty')}</td></tr>
              )}
              {shown.map(r => (
                <tr key={r.reference}>
                  <td className="py-2.5 px-4 font-mono">{r.reference}</td>
                  <td className="py-2.5 px-4 tabular-nums">{r.checkIn} → {r.checkOut}</td>
                  <td className="py-2.5 px-4">{getLocalizedStatus(r.bookingStatus, t)} · {getLocalizedStatus(r.paymentStatus, t)}</td>
                  <td className="py-2.5 px-4 text-end tabular-nums">{formatAUDExact(r.totalAUD)}</td>
                  <td className="py-2.5 px-4 text-end tabular-nums">{formatAUDExact(r.paidAUD)}</td>
                  <td className="py-2.5 px-4 text-end tabular-nums">{formatAUDExact(r.feeAUD)}</td>
                  <td className="py-2.5 px-4 text-end tabular-nums font-semibold">{formatAUDExact(r.balanceAUD)}</td>
                </tr>
              ))}
            </tbody>
            {shown.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-bold">
                  <td className="py-3 px-4" colSpan={3}>{t('ops.ledgerTotals')} ({shown.length})</td>
                  <td className="py-3 px-4 text-end tabular-nums">{formatAUD(sum(r => r.totalAUD))}</td>
                  <td className="py-3 px-4 text-end tabular-nums">{formatAUD(sum(r => r.paidAUD))}</td>
                  <td className="py-3 px-4 text-end tabular-nums">{formatAUD(sum(r => r.feeAUD))}</td>
                  <td className="py-3 px-4 text-end tabular-nums">{formatAUD(sum(r => r.balanceAUD))}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
};
