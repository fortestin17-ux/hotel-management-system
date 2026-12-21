import React from 'react';
import { endedWithFee } from '../../utils/folio';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { computePropertyMetrics } from '../../utils/bookingEngine';
import { formatAUD, getTodayISO } from '../../utils/formatters';
import { BarChart3, TrendingUp, PieChart, Layers, Calendar, DollarSign } from 'lucide-react';

interface AnalyticsReportsProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const AnalyticsReports: React.FC<AnalyticsReportsProps> = ({ property, store }) => {
  const { state } = store;
  const todayStr = getTodayISO(property.timeZone);

  const metrics = computePropertyMetrics(
    property.id,
    todayStr,
    state.roomUnits,
    state.reservations
  );

  const activeRes = state.reservations.filter(r => r.propertyId === property.id && !endedWithFee(r.bookingStatus));

  // Channel distribution calculation
  const sourcesMap: Record<string, number> = {};
  activeRes.forEach(r => {
    sourcesMap[r.bookingSource] = (sourcesMap[r.bookingSource] || 0) + 1;
  });

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-emerald-600" />
            Operational Analytics & Revenue Reports
          </h2>
          <p className="text-xs text-slate-500">
            Real-time hospitality analytics for {property.name} including ADR, RevPAR, and channel distribution.
          </p>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">Gross Revenue AUD</span>
          <span className="text-3xl font-bold font-display text-emerald-700 dark:text-emerald-400 tabular-nums mt-1 block">
            {formatAUD(metrics.totalRevenueAUD)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">Average Daily Rate (ADR)</span>
          <span className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums mt-1 block">
            {formatAUD(metrics.adrAUD)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">RevPAR</span>
          <span className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums mt-1 block">
            {formatAUD(metrics.revParAUD)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">Average Occupancy</span>
          <span className="text-3xl font-bold font-display text-emerald-600 tabular-nums mt-1 block">
            {metrics.occupancyRatePct}%
          </span>
        </div>
      </div>

      {/* Channel Distribution & Room Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Booking Channel Distribution */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="text-base font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <PieChart className="w-4 h-4 text-emerald-600" />
            Booking Source Channel Mix
          </h3>

          <div className="space-y-3 text-xs">
            {Object.entries(sourcesMap).map(([src, count]) => {
              const pct = Math.round((count / (activeRes.length || 1)) * 100);
              return (
                <div key={src} className="space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span className="text-slate-800 dark:text-slate-200">{src}</span>
                    <span className="text-emerald-700 dark:text-emerald-400">{count} bookings ({pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-600 h-full rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Room Type Performance */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="text-base font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-600" />
            Room Accommodation Performance
          </h3>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {state.roomTypes.filter(rt => rt.propertyId === property.id).map(rt => {
              const rtRes = activeRes.filter(r => r.roomTypeId === rt.id);
              const rtRev = rtRes.reduce((sum, r) => sum + r.totalPriceAUD, 0);

              return (
                <div key={rt.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block">{rt.name}</span>
                    <span className="text-slate-500">{rtRes.length} bookings completed</span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold font-display text-slate-900 dark:text-white tabular-nums block text-sm">
                      {formatAUD(rtRev)}
                    </span>
                    <span className="text-[10px] text-slate-400">Base: {formatAUD(rt.basePriceAUD)}/n</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>

    </div>
  );
};
