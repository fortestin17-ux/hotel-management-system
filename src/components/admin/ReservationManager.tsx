import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, Reservation } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD, formatDateAU } from '../../utils/formatters';
import { isRoomUnitAvailable } from '../../utils/bookingEngine';
import { 
  Search, 
  Filter, 
  Calendar, 
  CheckCircle2, 
  UserCheck, 
  XCircle, 
  Plus, 
  FileText,
  DollarSign
} from 'lucide-react';
import { useAuth } from '../../services/authContext';
import { can } from '../../services/permissions';
import { getLocalizedStatus } from '../../utils/localization';
import { computeFolio, endedWithFee } from '../../utils/folio';
import { noShowDueMs } from '../../utils/cancellationPolicy';
import { CancelBookingDialog } from './CancelBookingDialog';
import { WaiveFeePanel } from './WaiveFeePanel';
import { PaymentHistory } from './PaymentHistory';
import { useCheckOutFlow } from './CheckOutBalanceDialog';
import { RecordPaymentPanel } from './RecordPaymentPanel';
import { OlderBookingsPanel } from './OlderBookingsPanel';
import { ChangeRequestsPanel } from './ChangeRequestsPanel';

interface ReservationManagerProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const ReservationManager: React.FC<ReservationManagerProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { state, checkInGuest, checkOutGuest, cancelReservation, updateReservation, settleBalance, applyCancellation, markNoShow } = store;
  const { adminUser } = useAuth();
  const canTakePayment = can(adminUser?.role, 'payments', 'create');
  const canCancel = can(adminUser?.role, 'reservations', 'edit');
  // DEC-06 / DEC-11: fees, refunds and no-shows are a manager's or owner's call. The front desk can only
  // cancel a booking with no money taken, and must say why. (The database enforces the same rules.)
  const canDecideMoney = can(adminUser?.role, 'payments', 'edit');
  
  const checkout = useCheckOutFlow(store);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [selectedRes, setSelectedRes] = useState<Reservation | null>(null);
  const [cancelDialog, setCancelDialog] = useState<'cancel' | 'apply' | 'noShow' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** Room chosen at the desk for bookings that arrived without one (online orders). */
  const [pickedUnit, setPickedUnit] = useState<Record<string, string>>({});

  const propertyRes = state.reservations.filter(r => r.propertyId === property.id);

  // Morning list: not checked in by check-out time of the day after arrival, on the hotel's clock.
  const nowMs = Date.now();
  const noShowCandidates = canDecideMoney
    ? propertyRes.filter(r => r.bookingStatus === 'confirmed' && nowMs >= noShowDueMs(r.checkInDate, property))
    : [];

  const filteredRes = propertyRes.filter(r => {
    const matchesSearch = 
      r.guestName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.referenceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.guestEmail.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'all' || r.bookingStatus === statusFilter;
    const matchesSource = sourceFilter === 'all' || r.bookingSource === sourceFilter;

    return matchesSearch && matchesStatus && matchesSource;
  });

  return (
    <div className="space-y-6">
      {checkout.dialog}
      <ChangeRequestsPanel store={store} canDecide={canDecideMoney} />
      {store.isRemote && <OlderBookingsPanel />}
      {actionError && (
        <div role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200 text-xs border border-red-200 dark:border-red-900">
          {actionError}
        </div>
      )}
      
      {/* Header & Search Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
            Reservation Ledger & Management
          </h2>
          <p className="text-xs text-slate-500">
            Search, filter, check-in, check-out, and record folio payments for {property.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by guest, ref #, email..."
              className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 w-56"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="checked_in">Checked In</option>
            <option value="checked_out">Checked Out</option>
            <option value="cancelled">Cancelled</option>
            <option value="no_show">{t('statuses.noShow')}</option>
          </select>

          {/* Source Filter */}
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Sources</option>
            <option value="Direct Website">Direct Website</option>
            <option value="Booking.com">Booking.com</option>
            <option value="Expedia">Expedia</option>
            <option value="Airbnb">Airbnb</option>
            <option value="Phone/Walk-in">Phone/Walk-in</option>
          </select>
        </div>
      </div>

      {noShowCandidates.length > 0 && (
        <section aria-labelledby="no-show-title" data-testid="no-show-list" className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 space-y-3">
          <div>
            <h3 id="no-show-title" className="text-sm font-bold text-amber-900 dark:text-amber-200">{t('folio.noShowListTitle', { count: noShowCandidates.length })}</h3>
            <p className="text-xs text-amber-800 dark:text-amber-300">{t('folio.noShowListHelp')}</p>
          </div>
          <ul className="space-y-2">
            {noShowCandidates.map(r => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 rounded-xl p-3 border border-amber-100 dark:border-amber-900/50">
                <span>
                  <span className="font-semibold">#{r.referenceNumber}</span> · {r.guestName} · {formatDateAU(r.checkInDate)} – {formatDateAU(r.checkOutDate)} · {t('reservationDetails.paid')} {formatAUD(r.depositPaidAUD)}
                </span>
                <button
                  onClick={() => { setActionError(null); setSelectedRes(r); setCancelDialog('noShow'); }}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl"
                >
                  {t('folio.confirmNoShow')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Reservation Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Ref #</th>
                <th className="py-3 px-4">Guest Info</th>
                <th className="py-3 px-4">Assigned Room</th>
                <th className="py-3 px-4">Dates & Nights</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Booking Status</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRes.map(res => {
                const roomType = state.roomTypes.find(t => t.id === res.roomTypeId);
                const unit = state.roomUnits.find(u => u.id === res.roomUnitId);

                return (
                  <tr key={res.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {res.referenceNumber}
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 dark:text-white block text-sm">{res.guestName}</span>
                      <span className="text-[11px] text-slate-500">{res.guestEmail}</span>
                    </td>

                    <td className="py-3 px-4">
                      {!res.roomUnitId && res.bookingStatus === 'confirmed' ? (
                        <select
                          aria-label={`Assign a room to ${res.referenceNumber}`}
                          value={pickedUnit[res.id] ?? ''}
                          onChange={e => setPickedUnit(prev => ({ ...prev, [res.id]: e.target.value }))}
                          className="px-2 py-1 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 text-[11px] rounded-lg"
                        >
                          <option value="">Assign a room…</option>
                          {state.roomUnits
                            .filter(u =>
                              u.propertyId === res.propertyId &&
                              u.roomTypeId === res.roomTypeId &&
                              isRoomUnitAvailable(u.id, res.checkInDate, res.checkOutDate, state.reservations, res.id, state.roomUnits))
                            .map(u => (
                              <option key={u.id} value={u.id}>
                                Room {u.roomNumber}{u.status === 'dirty' ? ' (needs cleaning)' : ''}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span className="font-mono font-semibold text-slate-900 dark:text-white block">
                          Room {unit?.roomNumber || res.roomUnitId}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400 block">{roomType?.name}</span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-medium text-slate-900 dark:text-slate-200 block">
                        {formatDateAU(res.checkInDate)} – {formatDateAU(res.checkOutDate)}
                      </span>
                      <span className="text-[11px] text-slate-400">{res.totalNights} nights</span>
                    </td>

                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {res.bookingSource}
                    </td>

                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize ${
                        res.bookingStatus === 'confirmed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                        res.bookingStatus === 'checked_in' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                        res.bookingStatus === 'checked_out' ? 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300' :
                        'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                      }`}>
                        {getLocalizedStatus(res.bookingStatus, t)}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 dark:text-white block tabular-nums">
                        {formatAUD(res.totalPriceAUD)}
                      </span>
                      <span className={`text-[10px] font-medium capitalize ${
                        res.paymentStatus === 'paid' ? 'text-emerald-600' : 'text-amber-600'
                      }`}>
                        {getLocalizedStatus(res.paymentStatus, t)}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-right space-x-2">
                      {res.bookingStatus === 'confirmed' && (
                        <button
                          onClick={async () => {
                            setActionError(null);
                            const r = await checkInGuest(res.id, pickedUnit[res.id] || undefined);
                            if (!r.success) setActionError(r.error ?? 'Check-in failed.');
                          }}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-medium text-[11px] rounded-lg transition-colors"
                        >
                          Check In
                        </button>
                      )}

                      {res.bookingStatus === 'checked_in' && (
                        <button
                          onClick={() => checkout.start(res.id)}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white font-medium text-[11px] rounded-lg transition-colors"
                        >
                          Check Out
                        </button>
                      )}

                      <button
                        onClick={() => setSelectedRes(res)}
                        className="px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[11px] font-medium rounded-lg"
                      >
                        Details
                      </button>
                    </td>

                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>


      {/* B17: reservation details with cancellation and payment actions. The
          Details button previously set state that nothing rendered. */}
      {selectedRes && (() => {
        const live = state.reservations.find(r => r.id === selectedRes.id) ?? selectedRes;
        const folio = computeFolio(live);
        const balance = folio.balanceAUD;
        const isCancelled = endedWithFee(live.bookingStatus);
        // The front desk may cancel only a booking with no money taken (DEC-06); a manager or owner may always.
        const canCancelNow = canCancel && live.bookingStatus === 'confirmed' && (canDecideMoney || live.depositPaidAUD === 0);
        const unit = state.roomUnits.find(u => u.id === live.roomUnitId);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="res-details-title">
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider block">{t('reservationDetails.title')}</span>
                  <h3 id="res-details-title" className="text-xl font-bold font-display text-slate-900 dark:text-white">#{live.referenceNumber}</h3>
                </div>
                <button onClick={() => setSelectedRes(null)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg" aria-label={t('wizard.close')}>✕</button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">{t('reservationDetails.guest')}</span>
                  <span className="font-semibold text-sm text-slate-900 dark:text-white block">{live.guestName}</span>
                  <span className="text-slate-500 block">{live.guestEmail}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">{t('wizard.datesLabel')}</span>
                  <span className="font-semibold text-slate-900 dark:text-white block">{formatDateAU(live.checkInDate)} – {formatDateAU(live.checkOutDate)}</span>
                  <span className="text-slate-500 block">{unit ? `# ${unit.roomNumber}` : ""}</span>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 text-xs space-y-1.5">
                <div className={`flex justify-between ${isCancelled ? 'text-slate-400 line-through' : ''}`}><span>{t('reservationDetails.total')}</span><span className="font-semibold tabular-nums">{formatAUD(live.totalPriceAUD)}</span></div>
                {isCancelled && (
                  <div className="flex justify-between"><span>{t('folio.feeKept')}</span><span className="font-semibold tabular-nums">{formatAUD(folio.dueAUD)}</span></div>
                )}
                <div className="flex justify-between"><span>{t('reservationDetails.paid')}</span><span className="font-semibold tabular-nums">{formatAUD(live.depositPaidAUD)}</span></div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1.5 font-bold"><span>{t('reservationDetails.balanceDue')}</span><span className="tabular-nums">{formatAUD(balance)}</span></div>
                {folio.refundDueAUD > 0 && (
                  <div className="flex justify-between font-bold text-amber-700"><span>{t('folio.refundDue')}</span><span className="tabular-nums">{formatAUD(folio.refundDueAUD)}</span></div>
                )}
                <div className="flex justify-between text-slate-500"><span>{t('wizard.paymentStatusLabel')}</span><span>{getLocalizedStatus(live.paymentStatus, t)}</span></div>
              </div>

              <PaymentHistory payments={live.payments} />

              {isCancelled && (
                <p className="text-xs text-red-700 dark:text-red-300" role="status">{t('reservationDetails.alreadyCancelled')}</p>
              )}
              {live.cancelReason === 'expired_no_deposit' && (
                <p className="text-xs text-slate-600 dark:text-slate-300" role="status">{t('ops.expiredNote')}</p>
              )}
              {live.bookingStatus === 'confirmed' && (
                <p className="text-[11px] text-slate-500">{t('folio.staffCancelNote')}</p>
              )}

              {!isCancelled && (
                <RecordPaymentPanel
                  reservation={live}
                  canTakePayment={canTakePayment}
                  isOwner={adminUser?.role === 'owner'}
                  canRefundCredit={canDecideMoney}
                  onRecord={(amt, method, opts) => store.recordPayment(live.id, amt, method, opts)}
                  onRefundCredit={(amt, reason) => store.refundCredit(live.id, amt, reason)}
                />
              )}

              <div className="flex flex-wrap justify-end gap-2">
                {balance > 0 && canTakePayment && (
                  <button
                    onClick={async () => {
                      setActionError(null);
                      const r = await settleBalance(live.id, 'manual');
                      if (!r.success) setActionError(r.error ?? 'Payment could not be recorded.');
                    }}
                    className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl"
                  >
                    {t('reservationDetails.recordBalance')}
                  </button>
                )}
                {canCancelNow && (
                  <button
                    onClick={() => { setActionError(null); setCancelDialog('cancel'); }}
                    className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl"
                  >
                    {t('reservationDetails.cancelBooking')}
                  </button>
                )}
                {(isCancelled || live.bookingStatus === 'no_show') && canDecideMoney && (
                  <WaiveFeePanel reservation={live} onWaive={reason => store.waiveCancellationFee(live.id, reason)} />
                )}
                {isCancelled && canDecideMoney && folio.refundDueAUD > 0 && (
                  <button
                    onClick={() => { setActionError(null); setCancelDialog('apply'); }}
                    className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl"
                  >
                    {t('folio.applyFee')}
                  </button>
                )}
              </div>
            </div>
            {cancelDialog && (
              <CancelBookingDialog
                reservation={live}
                property={property}
                mode={cancelDialog}
                desk={cancelDialog === 'cancel' && !canDecideMoney}
                onSubmit={input => cancelDialog === 'cancel' ? cancelReservation(live.id, input)
                  : cancelDialog === 'noShow' ? markNoShow(live.id, input)
                  : applyCancellation(live.id, input)}
                onClose={() => setCancelDialog(null)}
              />
            )}
          </div>
        );
      })()}
    </div>
  );
};
