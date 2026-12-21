import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, HousekeepingStatus } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { Sparkles, CheckCircle2, Clock, AlertTriangle, Filter, Check } from 'lucide-react';
import { getLocalizedStatus } from '../../utils/localization';
import { getTodayISO } from '../../utils/formatters';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { housekeepingBoardRemote, BoardRow } from '../../services/hotelRepository';

interface HousekeepingPortalProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const HousekeepingPortal: React.FC<HousekeepingPortalProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { state, updateRoomUnitStatus } = store;
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [noteModalUnitId, setNoteModalUnitId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState<string>('');

  const propertyUnits = state.roomUnits.filter(u => u.propertyId === property.id);

  // DEC-19: today's arrivals, stays and departures per room, with a head count and no guest names.
  // With a database it comes from `housekeeping_board` (this role cannot read bookings); in demo mode
  // the same facts are worked out from the bookings in the browser.
  const today = getTodayISO(property.timeZone);
  const [remoteBoard, setRemoteBoard] = useState<BoardRow[]>([]);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let live = true;
    housekeepingBoardRemote(property.id, today).then(r => { if (live) setRemoteBoard(r); }).catch(() => { if (live) setRemoteBoard([]); });
    return () => { live = false; };
  }, [property.id, today]);
  const board = useMemo(() => {
    const m = new Map<string, BoardRow>();
    if (isSupabaseConfigured) {
      remoteBoard.forEach(r => m.set(r.roomUnitId, r));
    } else {
      state.reservations.filter(r => r.propertyId === property.id && r.roomUnitId).forEach(r => {
        const open = r.bookingStatus === 'confirmed' || r.bookingStatus === 'checked_in';
        if (!open || r.checkInDate > today || r.checkOutDate < today) return;
        m.set(r.roomUnitId, {
          roomUnitId: r.roomUnitId,
          arriving: r.checkInDate === today && r.bookingStatus !== 'checked_in',
          staying: r.bookingStatus === 'checked_in' && r.checkInDate <= today && r.checkOutDate > today,
          leaving: r.bookingStatus === 'checked_in' && r.checkOutDate === today,
          guests: r.guestCount.adults + r.guestCount.children
        });
      });
    }
    return m;
  }, [remoteBoard, state.reservations, property.id, today]);

  const filteredUnits = filterStatus === 'all'
    ? propertyUnits
    : propertyUnits.filter(u => u.status === filterStatus);

  const dirtyCount = propertyUnits.filter(u => u.status === 'dirty').length;
  const cleaningCount = propertyUnits.filter(u => u.status === 'in_cleaning').length;
  const cleanCount = propertyUnits.filter(u => u.status === 'clean' || u.status === 'inspected').length;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      
      {/* Mobile-optimized Header */}
      <div className="bg-slate-900 text-white p-5 rounded-3xl shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-400" />
            <h2 className="text-xl font-bold font-display">Housekeeping Staff App</h2>
          </div>
          <span className="text-xs bg-slate-800 text-emerald-400 font-mono font-semibold px-2.5 py-1 rounded-lg">
            {property.name}
          </span>
        </div>

        {/* Quick Operational Bar */}
        <div className="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t border-slate-800">
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <span className="text-amber-400 font-bold text-base block">{dirtyCount}</span>
            <span className="text-slate-400 text-[10px] uppercase font-semibold">Dirty</span>
          </div>
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <span className="text-blue-400 font-bold text-base block">{cleaningCount}</span>
            <span className="text-slate-400 text-[10px] uppercase font-semibold">In Cleaning</span>
          </div>
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <span className="text-emerald-400 font-bold text-base block">{cleanCount}</span>
            <span className="text-slate-400 text-[10px] uppercase font-semibold">Ready</span>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto text-xs">
        {['all', 'dirty', 'in_cleaning', 'clean', 'inspected', 'out_of_service'].map(st => (
          <button
            key={st}
            onClick={() => setFilterStatus(st)}
            className={`px-3 py-1.5 font-semibold rounded-lg transition-colors capitalize whitespace-nowrap ${
              filterStatus === st
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {st === 'all' ? 'All Rooms' : getLocalizedStatus(st, t)}
          </button>
        ))}
      </div>

      {/* Room Task Cards List */}
      <div className="space-y-3">
        {filteredUnits.map(unit => {
          const rt = state.roomTypes.find(t => t.id === unit.roomTypeId);

          return (
            <div
              key={unit.id}
              className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xl font-bold text-slate-900 dark:text-white">
                    Room {unit.roomNumber}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                    unit.status === 'clean' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                    unit.status === 'dirty' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
                    unit.status === 'in_cleaning' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                    unit.status === 'inspected' ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300' :
                    'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                  }`}>
                    {getLocalizedStatus(unit.status, t)}
                  </span>
                </div>

                <span className="text-xs text-slate-500 font-medium block">
                  {rt?.name} • {unit.floor}
                </span>

                {(() => {
                  const b = board.get(unit.id);
                  if (!b || !(b.arriving || b.staying || b.leaving)) return null;
                  return (
                    <span className="flex flex-wrap gap-1.5 text-[11px] font-semibold" data-testid={`board-${unit.roomNumber}`}>
                      {b.leaving && <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300">{t('ops.boardLeaving')}</span>}
                      {b.arriving && <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300">{t('ops.boardArriving')}</span>}
                      {b.staying && !b.leaving && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">{t('ops.boardStaying')}</span>}
                      {b.guests > 0 && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">{t('ops.boardGuests', { count: b.guests })}</span>}
                    </span>
                  );
                })()}

                {unit.notes && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 italic bg-amber-50 dark:bg-amber-950/40 p-2 rounded-lg">
                    Note: {unit.notes}
                  </p>
                )}
              </div>

              {/* Action Buttons for Cleaning Staff */}
              <div className="flex items-center gap-2 shrink-0">
                {unit.status === 'dirty' && (
                  <button
                    onClick={() => updateRoomUnitStatus(unit.id, 'in_cleaning')}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors"
                  >
                    Start Cleaning
                  </button>
                )}

                {unit.status === 'in_cleaning' && (
                  <button
                    onClick={() => updateRoomUnitStatus(unit.id, 'clean')}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors"
                  >
                    Mark Cleaned
                  </button>
                )}

                {unit.status === 'clean' && (
                  <button
                    onClick={() => updateRoomUnitStatus(unit.id, 'inspected')}
                    className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors"
                  >
                    Mark Inspected
                  </button>
                )}

                <button
                  onClick={() => {
                    setNoteModalUnitId(unit.id);
                    setNoteText(unit.notes || '');
                  }}
                  className="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-medium text-xs rounded-xl"
                >
                  Add Note
                </button>
              </div>

            </div>
          );
        })}
      </div>

      {/* Note Modal */}
      {noteModalUnitId && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
              Housekeeping Note / Maintenance Issue
            </h3>

            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={3}
              placeholder="e.g. Extra towel set supplied, lightbulb replaced, stain reported..."
              className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs p-3 rounded-xl border border-slate-200 dark:border-slate-700"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setNoteModalUnitId(null)}
                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const targetUnit = state.roomUnits.find(u => u.id === noteModalUnitId);
                  if (targetUnit) {
                    updateRoomUnitStatus(targetUnit.id, targetUnit.status, noteText);
                  }
                  setNoteModalUnitId(null);
                }}
                className="px-4 py-1.5 bg-emerald-700 text-white font-semibold text-xs rounded-xl"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
