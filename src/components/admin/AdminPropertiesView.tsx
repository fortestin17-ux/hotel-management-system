import React from 'react';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { Building2, MapPin, Clock, Phone, Mail, Star } from 'lucide-react';

interface AdminPropertiesViewProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const AdminPropertiesView: React.FC<AdminPropertiesViewProps> = ({ property, store }) => {
  const { state } = store;

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-600" />
            Property Locations &amp; Business Entities
          </h2>
          <p className="text-xs text-slate-500">
            Multi-property configuration and location parameters for the system.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {state.properties.map(p => (
          <div
            key={p.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs space-y-4 p-6"
          >
            <div className="relative aspect-16/9 rounded-xl overflow-hidden">
              <img src={p.heroImage} alt={p.name} className="w-full h-full object-cover" />
              <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-md text-white text-xs font-semibold px-2.5 py-1 rounded">
                {p.code}
              </div>
            </div>

            <div>
              <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">{p.name}</h3>
              <p className="text-xs text-slate-500 mt-1">{p.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 py-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Location</span>
                <span className="font-medium text-slate-900 dark:text-slate-200">{p.location}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Timezone</span>
                <span className="font-medium text-slate-900 dark:text-slate-200">{p.timeZone}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

    </div>
  );
};
