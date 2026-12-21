import React from 'react';
import { endedWithFee } from '../../utils/folio';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { computeDailyPerformance, computePropertyMetrics } from '../../utils/bookingEngine';
import { formatAUD, formatDateAU, getTodayISO } from '../../utils/formatters';
import { useHotelStore } from '../../services/store';
import { getLocalizedStatus } from '../../utils/localization';
import { 
  TrendingUp, 
  DollarSign, 
  Sparkles, 
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BedDouble,
  CheckCircle2,
  Clock
} from 'lucide-react';

interface OverviewKPIsProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
  onNavigateTab: (tab: string) => void;
}

/**
 * Renders a period-over-period movement. A null change means the comparison
 * period held no activity, in which case nothing is shown rather than a
 * fabricated figure.
 */
const Delta: React.FC<{ value: number | null; suffix?: string }> = ({ value, suffix = '%' }) => {
  if (value === null || value === 0) return null;
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`font-semibold flex items-center ${up ? 'text-emerald-600' : 'text-rose-600'}`}>
      <Icon className="w-3.5 h-3.5" />
      {up ? '+' : ''}{value}{suffix}
    </span>
  );
};

export const OverviewKPIs: React.FC<OverviewKPIsProps> = ({ property, store, onNavigateTab }) => {
  const { t, i18n } = useTranslation();
  const { state } = store;
  const todayStr = getTodayISO(property.timeZone);

  const metrics = computePropertyMetrics(
    property.id,
    todayStr,
    state.roomUnits,
    state.reservations
  );

  const activeRes = state.reservations.filter(r => r.propertyId === property.id && !endedWithFee(r.bookingStatus));

  // "Recent" has to mean recent: the list previously took the first five rows
  // in store order, which is not booking order.
  const recentRes = [...activeRes]
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .slice(0, 5);

  const TREND_DAYS = 7;
  const trend = computeDailyPerformance(
    property.id,
    todayStr,
    TREND_DAYS,
    state.roomUnits,
    state.reservations
  );
  const peakRevenue = Math.max(...trend.map(p => p.revenueAUD), 0);
  const hasTrendData = peakRevenue > 0 || trend.some(p => p.occupancyPct > 0);
  // Weekday names come from Intl so they follow the selected language without
  // needing a translation key per day.
  const weekdayLabel = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: 'UTC' });

  return (
    <div className="space-y-8">
      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Occupancy Rate */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">{t('admin.occupancyRate')}</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
              {metrics.occupancyRatePct}%
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1 flex-wrap">
              <Delta value={metrics.occupancyChangePct} suffix={t('admin.percentagePoints')} />
              <span>{t('admin.roomsOccupiedOf', { occupied: metrics.occupiedRoomsToday, total: metrics.totalRooms })}</span>
            </div>
          </div>
        </div>

        {/* Total Revenue AUD */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">{t('admin.revenueMtd')}</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
              {formatAUD(metrics.mtdRevenueAUD)}
            </div>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1 flex-wrap">
              <Delta value={metrics.revenueChangePct} />
              <span>{metrics.revenueChangePct === null ? t('admin.monthToDate') : t('admin.vsLastMonth')}</span>
            </div>
          </div>
        </div>

        {/* ADR */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">{t('admin.averageDailyRate')}</span>
            <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <BedDouble className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
              {formatAUD(metrics.adrAUD)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              RevPAR: <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{formatAUD(metrics.revParAUD)}</span>
            </div>
          </div>
        </div>

        {/* Operations */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">{t('admin.todayOperations')}</span>
            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('admin.arrivals')}</span>
              <span className="text-lg font-bold font-display text-slate-900 dark:text-white tabular-nums">{metrics.todayArrivalsCount}</span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('admin.departures')}</span>
              <span className="text-lg font-bold font-display text-slate-900 dark:text-white tabular-nums">{metrics.todayDeparturesCount}</span>
            </div>
          </div>
        </div>

      </div>

      {/* Revenue & Occupancy Trend Visual Chart */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
              {t('admin.performanceTrends')}
            </h3>
            <p className="text-xs text-slate-500">{t('admin.performanceSubtitle', { days: TREND_DAYS })}</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-600" />
              <span className="text-slate-600 dark:text-slate-400 font-medium">{t('admin.revenueAud')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-blue-500" />
              <span className="text-slate-600 dark:text-slate-400 font-medium">{t('admin.occupancyRate')} %</span>
            </div>
          </div>
        </div>

        {/* Bar chart drawn from the property's own nightly figures. */}
        <div className="h-56 w-full pt-4">
          {!hasTrendData ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              {t('admin.noTrendData')}
            </div>
          ) : (
            <svg className="w-full h-full" viewBox="0 0 600 180" role="img" aria-label={t('admin.performanceTrends')}>
              <line x1="0" y1="30" x2="600" y2="30" stroke="currentColor" strokeDasharray="3 3" className="text-slate-200 dark:text-slate-800" />
              <line x1="0" y1="80" x2="600" y2="80" stroke="currentColor" strokeDasharray="3 3" className="text-slate-200 dark:text-slate-800" />
              <line x1="0" y1="130" x2="600" y2="130" stroke="currentColor" strokeDasharray="3 3" className="text-slate-200 dark:text-slate-800" />

              {trend.map((point, idx) => {
                const x = idx * 85 + 35;
                const MAX_H = 120;
                // Revenue scales against the period's own peak; occupancy is
                // already a percentage, so it scales against a fixed 100%.
                const revH = peakRevenue > 0 ? (point.revenueAUD / peakRevenue) * MAX_H : 0;
                const occH = (point.occupancyPct / 100) * MAX_H;
                const label = weekdayLabel.format(new Date(`${point.date}T00:00:00Z`));

                return (
                  <g key={point.date}>
                    <title>
                      {`${point.date} · ${formatAUD(point.revenueAUD)} · ${point.occupancyPct}%`}
                    </title>
                    <rect
                      x={x}
                      y={150 - revH}
                      width="22"
                      height={revH}
                      rx="4"
                      className="fill-emerald-600 dark:fill-emerald-500 hover:opacity-80 transition-opacity"
                    />
                    <rect
                      x={x + 26}
                      y={150 - occH}
                      width="12"
                      height={occH}
                      rx="3"
                      className="fill-blue-500/80 dark:fill-blue-400/80"
                    />
                    <text x={x + 16} y="170" textAnchor="middle" className="text-[11px] fill-slate-500 font-sans">
                      {label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Operational Alerts & Recent Bookings Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Operational Alerts */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-500" />
            {t('admin.operationalAlerts')}
          </h3>

          <div className="space-y-3 text-xs">
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">{t('admin.dirtyRoomsFlagged', { count: metrics.dirtyCount })}</span>
                <span className="text-amber-700 dark:text-amber-300">{t('admin.housekeepingAttention')}</span>
              </div>
            </div>

            <div className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">{t('admin.pendingFolioPayments', { count: metrics.pendingPaymentCount })}</span>
                <span className="text-blue-700 dark:text-blue-300">{t('admin.balanceDueCheckIn')}</span>
              </div>
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('calendar')}
            className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
          >
            {t('admin.openRoomCalendar')} →
          </button>
        </div>

        {/* Recent Bookings Table */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
              {t('admin.recentReservations')}
            </h3>
            <button
              onClick={() => onNavigateTab('reservations')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              {t('admin.viewAllReservations')} →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 font-medium">{t('admin.reference')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('admin.guestName')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('admin.dates')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('admin.status')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t('admin.amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentRes.map(res => (
                  <tr key={res.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {res.referenceNumber}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                      {res.guestName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {formatDateAU(res.checkInDate)} – {formatDateAU(res.checkOutDate)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize ${
                        res.bookingStatus === 'confirmed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                        res.bookingStatus === 'checked_in' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                        'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}>
                        {getLocalizedStatus(res.bookingStatus, t)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-bold text-right tabular-nums text-slate-900 dark:text-white">
                      {formatAUD(res.totalPriceAUD)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
};
