import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import * as repo from '../../services/hotelRepository';
import { ManagedBooking, ManageProof } from '../../services/hotelRepository';
import { formatAUD, formatDateAU } from '../../utils/formatters';
import { formatInZone } from '../../utils/cancellationPolicy';
import { addDays } from '../../utils/bookingEngine';

/**
 * DEC-02 / DEC-07 / F3: a guest without an account manages a booking from the
 * link on the confirmation screen. The link alone is not enough: the guest also
 * gives the lead guest's last name and the check-in date. Everything the guest
 * can change goes through server functions that check this proof again.
 */
interface Props {
  token: string;
  property: Property;
  store: ReturnType<typeof useHotelStore>;
  onNavigate: (path: string) => void;
}

const inputCls = 'w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900';
const btnCls = 'px-4 py-2 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50';

export const ManageBookingView: React.FC<Props> = ({ token, property, store, onNavigate }) => {
  const { t, i18n } = useTranslation();
  const [lastName, setLastName] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [proof, setProof] = useState<ManageProof | null>(null);
  const [booking, setBooking] = useState<ManagedBooking | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'view' | 'edit' | 'cancel' | 'change'>('view');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [requests, setRequests] = useState('');
  const [newIn, setNewIn] = useState('');
  const [newOut, setNewOut] = useState('');
  const [newType, setNewType] = useState('');
  const [quote, setQuote] = useState<number | null>(null);

  const run = async (p: Promise<repo.ManageResult>, done?: (r: Extract<repo.ManageResult, { ok: true }>) => void) => {
    setBusy(true); setError(''); setNote('');
    try {
      const r = await p;
      if (!r.ok) { setError(r.error); return; }
      setBooking(r.booking);
      done?.(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('manage.failed'));
    } finally { setBusy(false); }
  };

  const open = (e: React.FormEvent) => {
    e.preventDefault();
    const p = { token, lastName: lastName.trim(), checkIn };
    void run(repo.manageGetRemote(p), r => {
      setProof(p);
      setPhone(r.booking.guestPhone); setEmail(r.booking.guestEmail); setRequests(r.booking.specialRequests ?? '');
      setNewIn(r.booking.checkIn); setNewOut(r.booking.checkOut); setNewType(r.booking.roomTypeId);
    });
  };

  const roomTypes = store.state.roomTypes.filter(rt => rt.propertyId === (booking?.propertyId ?? property.id));
  const lang = i18n.language;

  // Show the server's price for the new stay before the guest asks (DEC-05).
  const refreshQuote = async (a: string, b: string, type: string) => {
    setQuote(null);
    if (!booking || !a || !b || b <= a) return;
    const q = await repo.quoteStayRemote(booking.propertyId, type, a, b);
    setQuote(q ? q.totalAUD : null);
  };

  if (!proof || !booking) {
    return (
      <div className="max-w-md mx-auto py-10 space-y-5">
        <h1 className="text-2xl font-bold font-display">{t('manage.title')}</h1>
        <p className="text-xs text-slate-500">{t('manage.intro')}</p>
        <form onSubmit={open} className="space-y-3">
          <label className="block text-xs font-semibold">{t('manage.lastName')}
            <input required value={lastName} onChange={e => setLastName(e.target.value)} className={inputCls + ' mt-1'} autoComplete="family-name" />
          </label>
          <label className="block text-xs font-semibold">{t('manage.checkInDate')}
            <input required type="date" value={checkIn} onChange={e => setCheckIn(e.target.value)} className={inputCls + ' mt-1'} />
          </label>
          {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
          <button disabled={busy} className={btnCls + ' bg-emerald-700 text-white'}>{t('manage.open')}</button>
        </form>
      </div>
    );
  }

  const b = booking;
  const deadline = formatInZone(Date.parse(b.cancelDeadline), b.timeZone, lang);
  const cancelled = b.status === 'cancelled' || b.status === 'no_show';

  return (
    <div className="max-w-2xl mx-auto py-8 space-y-5" data-testid="manage-booking">
      <div>
        <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider">{t('manage.title')}</span>
        <h1 className="text-2xl font-bold font-display">#{b.reference}</h1>
        <p className="text-xs text-slate-500">{b.propertyName} · {b.roomTypeName}</p>
      </div>

      {error && <p role="alert" className="text-xs rounded-lg bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200 p-3">{error}</p>}
      {note && <p role="status" className="text-xs rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 p-3">{note}</p>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-xs grid grid-cols-2 gap-3">
        <div><span className="text-slate-400 block">{t('wizard.datesLabel')}</span><b>{formatDateAU(b.checkIn)} – {formatDateAU(b.checkOut)}</b> ({t('wizard.nightCount', { count: b.nights })})</div>
        <div><span className="text-slate-400 block">{t('manage.status')}</span><b className="capitalize">{b.status.replace('_', ' ')}</b></div>
        <div><span className="text-slate-400 block">{t('manage.total')}</span><b className="tabular-nums">{formatAUD(b.totalAUD)}</b></div>
        <div><span className="text-slate-400 block">{t('reservationDetails.paid')}</span><b className="tabular-nums">{formatAUD(b.paidAUD)}</b></div>
        {b.cancellationFeeAUD > 0 && <div className="col-span-2"><span className="text-slate-400 block">{t('manage.feeKept')}</span><b className="tabular-nums">{formatAUD(b.cancellationFeeAUD)}</b></div>}
      </div>

      {b.lastChange && !b.pendingChange && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {b.lastChange.status === 'accepted' ? t('manage.changeAccepted') : t('manage.changeDeclined', { reason: b.lastChange.reason ?? '' })}
        </p>
      )}

      {b.pendingChange && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs space-y-2" data-testid="pending-change">
          <p className="font-semibold">{t('manage.changePending')}</p>
          <p>{formatDateAU(b.pendingChange.newCheckIn)} – {formatDateAU(b.pendingChange.newCheckOut)} · {formatAUD(b.pendingChange.newTotalAUD)}</p>
          <button disabled={busy} className={btnCls + ' border border-amber-600 text-amber-800 dark:text-amber-200'}
            onClick={() => proof && void run(repo.manageWithdrawChangeRemote(proof), () => setNote(t('manage.changeWithdrawn')))}>
            {t('manage.withdraw')}
          </button>
        </div>
      )}

      {mode === 'view' && !cancelled && (
        <div className="flex flex-wrap gap-2">
          {(b.status === 'confirmed' || b.status === 'checked_in') && (
            <button className={btnCls + ' border border-slate-300 dark:border-slate-700'} onClick={() => setMode('edit')}>{t('manage.editContact')}</button>
          )}
          {b.canChange && <button className={btnCls + ' border border-slate-300 dark:border-slate-700'} onClick={() => setMode('change')}>{t('manage.requestChange')}</button>}
          {b.canCancel && <button className={btnCls + ' border border-red-300 text-red-700 dark:text-red-300'} onClick={() => setMode('cancel')}>{t('manage.cancel')}</button>}
        </div>
      )}
      {mode === 'view' && !cancelled && !b.canChange && b.canCancel && !b.pendingChange && (
        <p className="text-[11px] text-slate-500">{t('manage.changeNotOffered')}</p>
      )}

      {mode === 'edit' && (
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (proof) void run(repo.manageUpdateRemote(proof, { phone, email, specialRequests: requests }), () => { setMode('view'); setNote(t('manage.saved')); }); }}>
          <p className="text-[11px] text-slate-500">{t('manage.editHelp')}</p>
          <label className="block text-xs font-semibold">{t('manage.phone')}<input value={phone} onChange={e => setPhone(e.target.value)} className={inputCls + ' mt-1'} /></label>
          <label className="block text-xs font-semibold">{t('manage.email')}<input type="email" value={email} onChange={e => setEmail(e.target.value)} className={inputCls + ' mt-1'} /></label>
          <label className="block text-xs font-semibold">{t('manage.requests')}<textarea value={requests} onChange={e => setRequests(e.target.value)} className={inputCls + ' mt-1'} rows={3} /></label>
          <div className="flex gap-2">
            <button disabled={busy} className={btnCls + ' bg-emerald-700 text-white'}>{t('manage.save')}</button>
            <button type="button" className={btnCls} onClick={() => setMode('view')}>{t('manage.back')}</button>
          </div>
        </form>
      )}

      {mode === 'cancel' && (
        <div className="space-y-3 rounded-xl border border-red-200 dark:border-red-900 p-4 text-xs" data-testid="cancel-box">
          <p>{t('manage.cancelDeadline', { when: deadline })}</p>
          {b.late
            ? <p className="font-semibold">{t('manage.cancelLate', { fee: formatAUD(b.feeIfCancelledAUD), refund: formatAUD(Math.max(0, b.paidAUD - b.feeIfCancelledAUD)) })}</p>
            : <p className="font-semibold">{t('manage.cancelFree', { refund: formatAUD(b.paidAUD) })}</p>}
          <p className="text-slate-500">{t('manage.refundWait')}</p>
          <div className="flex gap-2">
            <button disabled={busy} className={btnCls + ' bg-red-700 text-white'}
              onClick={() => proof && void run(repo.manageCancelRemote(proof), () => { setMode('view'); setNote(t('manage.cancelled')); })}>
              {t('manage.confirmCancel')}
            </button>
            <button className={btnCls} onClick={() => setMode('view')}>{t('manage.back')}</button>
          </div>
        </div>
      )}

      {mode === 'change' && (
        <form className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4"
          onSubmit={e => { e.preventDefault(); if (proof) void run(repo.manageRequestChangeRemote(proof, { checkIn: newIn, checkOut: newOut, roomTypeId: newType, adults: b.adults, children: b.children }),
            () => { setMode('view'); setNote(t('manage.changeSent')); }); }}>
          <p className="text-[11px] text-slate-500">{t('manage.changeHelp')}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold">{t('search.checkIn')}<input type="date" required value={newIn} min={addDays(b.checkIn, -365)}
              onChange={e => { setNewIn(e.target.value); void refreshQuote(e.target.value, newOut, newType); }} className={inputCls + ' mt-1'} /></label>
            <label className="block text-xs font-semibold">{t('search.checkOut')}<input type="date" required value={newOut}
              onChange={e => { setNewOut(e.target.value); void refreshQuote(newIn, e.target.value, newType); }} className={inputCls + ' mt-1'} /></label>
          </div>
          <label className="block text-xs font-semibold">{t('manage.roomType')}
            <select value={newType} onChange={e => { setNewType(e.target.value); void refreshQuote(newIn, newOut, e.target.value); }} className={inputCls + ' mt-1'}>
              {roomTypes.map(rt => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
              {!roomTypes.some(rt => rt.id === b.roomTypeId) && <option value={b.roomTypeId}>{b.roomTypeName}</option>}
            </select>
          </label>
          {quote !== null && <p className="text-xs" data-testid="change-quote">{t('manage.newTotal', { old: formatAUD(b.totalAUD), new: formatAUD(quote) })}</p>}
          <div className="flex gap-2">
            <button disabled={busy} className={btnCls + ' bg-emerald-700 text-white'}>{t('manage.sendRequest')}</button>
            <button type="button" className={btnCls} onClick={() => setMode('view')}>{t('manage.back')}</button>
          </div>
        </form>
      )}

      <button className="text-[11px] underline text-slate-500" onClick={() => onNavigate('/customer/home')}>{t('manage.home')}</button>
    </div>
  );
};
