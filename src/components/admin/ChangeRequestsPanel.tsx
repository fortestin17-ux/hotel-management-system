import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHotelStore } from '../../services/store';
import * as repo from '../../services/hotelRepository';
import { ChangeRequest } from '../../services/hotelRepository';
import { formatAUD, formatDateAU } from '../../utils/formatters';

/**
 * DEC-07 / F3: a guest asked to change dates, room type or guests. A manager or
 * owner accepts (the server re-checks availability and re-prices) or declines
 * with a reason. Front desk sees the queue but cannot decide: it moves money.
 */
export const ChangeRequestsPanel: React.FC<{ store: ReturnType<typeof useHotelStore>; canDecide: boolean }> = ({ store, canDecide }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<ChangeRequest[]>([]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!store.isRemote) return;
    try { setItems(await repo.listChangeRequestsRemote('pending')); } catch { /* table not there yet: show nothing */ }
  }, [store.isRemote]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (id: string, accept: boolean) => {
    setBusy(id); setError('');
    const r = await repo.decideChangeRemote(id, accept, reason[id]);
    setBusy(null);
    if (!r.success) { setError(r.error ?? t('manage.failed')); return; }
    await load();
    await store.refresh();
  };

  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/20 p-4 space-y-3" data-testid="change-requests">
      <h3 className="text-sm font-bold">{t('changeRequests.title', { count: items.length })}</h3>
      {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
      <ul className="space-y-2">
        {items.map(c => {
          const res = store.state.reservations.find(r => r.id === c.reservationId);
          const type = store.state.roomTypes.find(rt => rt.id === c.newRoomTypeId);
          return (
            <li key={c.id} className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
              <div>
                <b>#{res?.referenceNumber ?? c.reservationId.slice(0, 8)}</b> {res?.guestName && `· ${res.guestName}`}
                {res && <span className="text-slate-500"> · {formatDateAU(res.checkInDate)} – {formatDateAU(res.checkOutDate)}</span>}
              </div>
              <div>→ {formatDateAU(c.newCheckIn)} – {formatDateAU(c.newCheckOut)} · {type?.name} · {c.newAdults}+{c.newChildren}
                {' · '}{formatAUD(c.oldTotalAUD)} → <b>{formatAUD(c.newTotalAUD)}</b></div>
              {c.note && <div className="text-slate-500">“{c.note}”</div>}
              {canDecide ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label={t('changeRequests.reason')} placeholder={t('changeRequests.reason')} value={reason[c.id] ?? ''}
                    onChange={e => setReason(p => ({ ...p, [c.id]: e.target.value }))}
                    className="flex-1 min-w-[10rem] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                  <button disabled={busy === c.id} onClick={() => void decide(c.id, true)} className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-semibold">{t('changeRequests.accept')}</button>
                  <button disabled={busy === c.id || !(reason[c.id] ?? '').trim()} onClick={() => void decide(c.id, false)} className="px-3 py-1.5 rounded-xl border border-red-300 text-red-700 dark:text-red-300 font-semibold">{t('changeRequests.decline')}</button>
                </div>
              ) : <p className="text-slate-500">{t('changeRequests.managerOnly')}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
