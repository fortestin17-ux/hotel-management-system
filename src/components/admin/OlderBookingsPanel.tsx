import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Reservation } from '../../types/hotel';
import { searchOlderReservationsRemote, OLDER_SEARCH_LIMIT } from '../../services/hotelRepository';
import { formatAUD } from '../../utils/formatters';

/**
 * Bookings that ended more than 548 days ago are not loaded with the console (B34). This lets
 * staff find one by reference or check-out date. Read-only.
 */
export const OlderBookingsPanel: React.FC = () => {
  const { t } = useTranslation();
  const [reference, setReference] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<Reservation[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    setBusy(true); setError(null);
    try {
      const r = await searchOlderReservationsRemote({ reference, from: from || undefined, to: to || undefined });
      setRows(r.rows); setMore(r.more);
    } catch (e) {
      setRows(null); setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

  const field = 'px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs';
  return (
    <details className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs" data-testid="older-bookings">
      <summary className="cursor-pointer text-sm font-bold text-slate-900 dark:text-white">{t('older.title')}</summary>
      <p className="text-xs text-slate-500 mt-2">{t('older.help')}</p>
      <div className="flex flex-wrap items-end gap-3 mt-3 text-xs">
        <label className="space-y-1"><span className="block text-slate-600 dark:text-slate-300">{t('older.reference')}</span>
          <input className={field} value={reference} onChange={e => setReference(e.target.value)} placeholder="VEL-" /></label>
        <label className="space-y-1"><span className="block text-slate-600 dark:text-slate-300">{t('older.from')}</span>
          <input type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label className="space-y-1"><span className="block text-slate-600 dark:text-slate-300">{t('older.to')}</span>
          <input type="date" className={field} value={to} onChange={e => setTo(e.target.value)} /></label>
        <button type="button" disabled={busy} onClick={search} className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg disabled:opacity-50">{t('older.search')}</button>
      </div>
      {error && <p role="alert" className="text-red-600 text-xs font-semibold mt-3">{error}</p>}
      {rows && rows.length === 0 && <p className="text-xs text-slate-500 mt-3">{t('older.none')}</p>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs text-left">
            <thead><tr className="text-slate-500 uppercase tracking-wider">
              <th className="py-2 pr-3">{t('older.colReference')}</th><th className="pr-3">{t('older.colGuest')}</th>
              <th className="pr-3">{t('older.colStay')}</th><th className="pr-3">{t('older.colStatus')}</th><th className="text-right">{t('older.colTotal')}</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map(r => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 font-mono">{r.referenceNumber}</td>
                  <td className="pr-3">{r.guestName}</td>
                  <td className="pr-3">{r.checkInDate} – {r.checkOutDate}</td>
                  <td className="pr-3">{r.bookingStatus}</td>
                  <td className="text-right">{formatAUD(r.totalPriceAUD)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {more && <p className="text-xs text-amber-700 mt-2">{t('older.more', { count: OLDER_SEARCH_LIMIT })}</p>}
        </div>
      )}
    </details>
  );
};
