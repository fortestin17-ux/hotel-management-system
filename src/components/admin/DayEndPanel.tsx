import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { formatAUDExact } from '../../utils/formatters';
import { useHotelStore } from '../../services/store';

type Store = ReturnType<typeof useHotelStore>;

/** The hotel's "today" as YYYY-MM-DD in its own time zone. */
const hotelToday = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

/**
 * Day-end cash: a manager or owner counts the drawer and closes the day, once per day. The expected
 * amount is cash taken that day less cash refunded; a difference needs a note.
 */
export const DayEndPanel: React.FC<{ property: Property; store: Store }> = ({ property, store }) => {
  const { t } = useTranslation();
  const [date, setDate] = useState(() => hotelToday(property.timeZone));
  const [expected, setExpected] = useState<number | null>(null);
  const [closed, setClosed] = useState<Awaited<ReturnType<Store['getDayClose']>>>(null);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      const [exp, cl] = await Promise.all([store.getDayCashExpected(property.id, date), store.getDayClose(property.id, date)]);
      if (!live) return;
      setExpected(exp.success ? exp.expectedAUD ?? 0 : null);
      if (!exp.success) setError(exp.error ?? null);
      setClosed(cl);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property.id, date, version, store.state.reservations]);

  const typed = parseFloat(counted);
  const diff = expected !== null && Number.isFinite(typed) ? Math.round((typed - expected) * 100) / 100 : null;

  const close = async () => {
    setBusy(true); setError(null);
    const r = await store.closeDay(property.id, date, typed, note.trim() || undefined);
    setBusy(false);
    if (!r.success) { setError(r.error ?? t('folio.failed')); return; }
    setCounted(''); setNote(''); setVersion(v => v + 1);
  };

  return (
    <section aria-labelledby="day-end-title" data-testid="day-end" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
      <div>
        <h3 id="day-end-title" className="text-sm font-bold text-slate-900 dark:text-white">{t('dayEnd.title')}</h3>
        <p className="text-slate-500">{t('dayEnd.help')}</p>
      </div>

      <label className="block space-y-1 max-w-[200px]">
        <span className="text-slate-500">{t('dayEnd.dateLabel')}</span>
        <input type="date" value={date} max={hotelToday(property.timeZone)} onChange={e => e.target.value && setDate(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
      </label>

      <p className="font-semibold text-slate-800 dark:text-slate-200" data-testid="day-expected">
        {t('dayEnd.expectedLabel')}: {expected === null ? '…' : formatAUDExact(expected)}
      </p>

      {closed ? (
        <p className="rounded-xl p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200" data-testid="day-closed" role="status">
          {t('dayEnd.closedLine', {
            expected: formatAUDExact(closed.expectedAUD), counted: formatAUDExact(closed.countedAUD), difference: formatAUDExact(closed.differenceAUD)
          })}{closed.note ? ` · ${closed.note}` : ''}
        </p>
      ) : (
        <div className="space-y-2">
          <label className="block space-y-1 max-w-[200px]">
            <span className="text-slate-500">{t('dayEnd.countedLabel')}</span>
            <input type="number" min={0} step="0.01" value={counted} onChange={e => setCounted(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          </label>
          {diff !== null && diff !== 0 && (
            <label className="block space-y-1">
              <span className="text-amber-800 dark:text-amber-300">{t('dayEnd.noteLabel', { difference: formatAUDExact(diff) })}</span>
              <input value={note} onChange={e => setNote(e.target.value)} maxLength={200}
                className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950" />
            </label>
          )}
          <button onClick={close} disabled={busy || !Number.isFinite(typed) || typed < 0 || expected === null}
            className="px-3 py-2 bg-slate-900 dark:bg-slate-700 text-white font-semibold rounded-xl disabled:opacity-50">
            {t('dayEnd.closeBtn')}
          </button>
        </div>
      )}
      {error && <p className="text-red-600" role="alert">{error}</p>}
    </section>
  );
};
