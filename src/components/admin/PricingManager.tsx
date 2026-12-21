import React, { useState } from 'react';
import { Property, SeasonalRatePlan } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatDateAU } from '../../utils/formatters';
import { Calendar, Plus, DollarSign, Percent, Tag, ShieldAlert } from 'lucide-react';
import { WEEKEND_SURCHARGE_RATE } from '../../utils/bookingEngine';
import { ExtrasPriceList } from './ExtrasPriceList';
import { can } from '../../services/permissions';
import { useAuth } from '../../services/authContext';

interface PricingManagerProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const PricingManager: React.FC<PricingManagerProps> = ({ property, store }) => {
  const { state } = store;
  const { adminUser } = useAuth();

  const seasonalRates = state.seasonalRates.filter(s => s.propertyId === property.id);
  // B22: the summary cards show the rules the booking engine really applies,
  // not fixed text.
  const peakMinStay = seasonalRates.reduce((m, r) => Math.max(m, r.minStayNights), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
            Yield & Revenue Pricing Management
          </h2>
          <p className="text-xs text-slate-500">
            Configure seasonal rate multipliers, weekend surcharges, and minimum stay rules.
          </p>
        </div>

        <button
          disabled
          title="Editing rate plans is not available yet"
          className="opacity-50 cursor-not-allowed flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-xl shadow-xs transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>+ Create Rate Plan</span>
        </button>
      </div>

      {/* Rules Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        
        {/* Weekend Surcharge */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Weekend Night Surcharge</span>
            <Percent className="w-4 h-4 text-emerald-600" />
          </div>
          <div>
            <span className="text-2xl font-bold font-display text-slate-900 dark:text-white">+{Math.round(WEEKEND_SURCHARGE_RATE * 100)}%</span>
            <p className="text-xs text-slate-500 mt-1">Automatically applied to Friday and Saturday stay nights.</p>
          </div>
        </div>

        {/* Minimum Stay Rule */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Peak Minimum Stay</span>
            <Calendar className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <span className="text-2xl font-bold font-display text-slate-900 dark:text-white">{peakMinStay > 0 ? `${peakMinStay} Nights` : 'None'}</span>
            <p className="text-xs text-slate-500 mt-1">Longest minimum stay across the active seasonal plans below.</p>
          </div>
        </div>

        {/* Promo Discount Code */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Deposit Required</span>
            <Tag className="w-4 h-4 text-amber-500" />
          </div>
          <div>
            <span className="text-2xl font-bold font-display text-emerald-700 dark:text-emerald-400">First night</span>
            <p className="text-xs text-slate-500 mt-1">The first night is the deposit shown to guests as the amount due today (DEC-04). The balance is settled at the property.</p>
          </div>
        </div>

      </div>

      {/* Active Seasonal Rate Plans */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
        <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
          Active Seasonal Rate Multipliers
        </h3>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {seasonalRates.map(plan => {
            const rt = state.roomTypes.find(t => t.id === plan.roomTypeId);
            return (
              <div key={plan.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white text-sm block">{plan.name}</span>
                  <span className="text-slate-500">
                    Applies to {rt?.name || 'All Rooms'} • {formatDateAU(plan.startDate)} to {formatDateAU(plan.endDate)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-bold font-mono text-emerald-600 text-base">
                    +{Math.round((plan.multiplier - 1) * 100)}% Surcharge
                  </span>
                  <span className="text-slate-400 block text-[10px]">Min Stay: {plan.minStayNights} nights</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {store.isRemote && property.organisationId && (
        <ExtrasPriceList organisationId={property.organisationId} canEdit={can(adminUser?.role, 'pricing', 'edit')} />
      )}
    </div>
  );
};
