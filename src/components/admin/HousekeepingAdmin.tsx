import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getTodayISO } from '../../utils/formatters';
import { buildHousekeepingBoard } from '../../utils/housekeepingBoard';
import { Property, HousekeepingStatus } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { Sparkles, CheckCircle2, AlertCircle, Wrench, Clock, User } from 'lucide-react';

interface HousekeepingAdminProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const HousekeepingAdmin: React.FC<HousekeepingAdminProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { state, updateRoomUnitStatus } = store;
  const today = getTodayISO(property.timeZone);
  const board = useMemo(() => buildHousekeepingBoard(state.reservations, property.id, today), [state.reservations, property.id, today]);

  const propertyUnits = state.roomUnits.filter(u => u.propertyId === property.id);

  const columns: { status: HousekeepingStatus; title: string; color: string }[] = [
    { status: 'dirty', title: 'Dirty / Needs Cleaning', color: 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/20' },
    { status: 'in_cleaning', title: 'Cleaning in Progress', color: 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20' },
    { status: 'clean', title: 'Cleaned', color: 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20' },
    { status: 'inspected', title: 'Inspected & Ready', color: 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/20' },
    { status: 'out_of_service', title: 'Out of Service / Maintenance', color: 'border-red-500 bg-red-50/40 dark:bg-red-950/20' },
  ];

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            Housekeeping Operational Board
          </h2>
          <p className="text-xs text-slate-500">
            Kanban room status board for {property.name}. Drag or select status to update real-time room readiness.
          </p>
        </div>
      </div>

      {/* Kanban Board Columns Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {columns.map(col => {
          const colUnits = propertyUnits.filter(u => u.status === col.status);

          return (
            <div
              key={col.status}
              className={`rounded-2xl border p-4 space-y-4 ${col.color}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold font-display uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  {col.title}
                </h3>
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[10px] font-bold flex items-center justify-center">
                  {colUnits.length}
                </span>
              </div>

              <div className="space-y-3">
                {colUnits.map(unit => {
                  const rt = state.roomTypes.find(t => t.id === unit.roomTypeId);

                  return (
                    <div
                      key={unit.id}
                      className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                          Room {unit.roomNumber}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {unit.floor}
                        </span>
                      </div>

                      <span className="text-slate-500 block text-[11px] font-medium truncate">
                        {rt?.name}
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
                        <p className="text-[10px] text-amber-600 dark:text-amber-400 italic bg-amber-50 dark:bg-amber-950/40 p-1.5 rounded">
                          {unit.notes}
                        </p>
                      )}

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Move to:</span>
                        <select
                          value={unit.status}
                          onChange={(e) => updateRoomUnitStatus(unit.id, e.target.value as HousekeepingStatus)}
                          className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[10px] font-semibold py-1 px-1.5 rounded-md border border-slate-200 dark:border-slate-700"
                        >
                          <option value="dirty">Dirty</option>
                          <option value="in_cleaning">In Cleaning</option>
                          <option value="clean">Clean</option>
                          <option value="inspected">Inspected</option>
                          <option value="out_of_service">Out of Service</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          );
        })}
      </div>

    </div>
  );
};
