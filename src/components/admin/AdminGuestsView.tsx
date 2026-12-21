import React, { useState } from 'react';
import { Property, Reservation } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD, formatDateAU } from '../../utils/formatters';
import { Users, Search, Star, Mail, Phone, Calendar, Download } from 'lucide-react';
import { useAuth } from '../../services/authContext';
import * as repo from '../../services/hotelRepository';
import { toCsv } from '../../utils/csv';
import { EnquiriesPanel } from './EnquiriesPanel';

interface AdminGuestsViewProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const AdminGuestsView: React.FC<AdminGuestsViewProps> = ({ property, store }) => {
  const { state } = store;
  const [searchTerm, setSearchTerm] = useState<string>('');
  const { adminUser } = useAuth();
  const [exportMsg, setExportMsg] = useState('');
  // DEC-23: only an owner exports the guest list, and the server logs each export.
  const canExport = adminUser?.role === 'owner' && store.isRemote;
  const exportGuests = async () => {
    setExportMsg('');
    const res = await repo.exportGuestListRemote(property.id);
    if (!res.success || !res.rows) { setExportMsg(res.error ?? 'Export failed.'); return; }
    const csv = toCsv(['Name', 'Email', 'Phone', 'Bookings', 'First check-in', 'Last check-in', 'Paid (AUD)'],
      res.rows.map(r => [r.fullName, r.email, r.phone, r.bookings, r.firstCheckIn, r.lastCheckIn, r.totalPaidAUD.toFixed(2)]));
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `guests-${property.code || 'property'}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMsg(`Exported ${res.rows.length} guests. This export is recorded in the audit log.`);
  };

  const propertyRes = state.reservations.filter(r => r.propertyId === property.id);

  // Group reservations by guest email to build CRM profiles
  const guestProfilesMap: Record<string, {
    name: string;
    email: string;
    phone: string;
    reservationsCount: number;
    totalSpentAUD: number;
    lastStayDate: string;
  }> = {};

  propertyRes.forEach(r => {
    const key = r.guestEmail.toLowerCase();
    if (!guestProfilesMap[key]) {
      guestProfilesMap[key] = {
        name: r.guestName,
        email: r.guestEmail,
        phone: r.guestPhone,
        reservationsCount: 1,
        totalSpentAUD: r.totalPriceAUD,
        lastStayDate: r.checkInDate
      };
    } else {
      guestProfilesMap[key].reservationsCount += 1;
      guestProfilesMap[key].totalSpentAUD += r.totalPriceAUD;
      if (r.checkInDate > guestProfilesMap[key].lastStayDate) {
        guestProfilesMap[key].lastStayDate = r.checkInDate;
      }
    }
  });

  const guestsList = Object.values(guestProfilesMap).filter(
    g => g.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
         g.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {store.isRemote && <EnquiriesPanel propertyId={property.id} />}
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-600" />
            Guest Directory &amp; CRM Profiles
          </h2>
          <p className="text-xs text-slate-500">
            Guest stay history, cumulative revenue, and contact directory for {property.name}.
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search guest name or email..."
            className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none w-64"
          />
        </div>

        {canExport && (
          <button onClick={() => void exportGuests()} data-testid="export-guests"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        )}
      </div>
      {exportMsg && <p role="status" className="text-xs text-slate-600 dark:text-slate-400">{exportMsg}</p>}

      {/* Guests Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Guest Name</th>
                <th className="py-3 px-4">Contact Details</th>
                <th className="py-3 px-4">Total Stays</th>
                <th className="py-3 px-4">Last Visit</th>
                <th className="py-3 px-4 text-right">Lifetime Spent (AUD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {guestsList.map((g, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white text-sm">
                    {g.name}
                  </td>
                  <td className="py-3 px-4 text-slate-500">
                    <span className="block">{g.email}</span>
                    <span className="text-[11px] text-slate-400">{g.phone}</span>
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                    {g.reservationsCount} {g.reservationsCount === 1 ? 'Stay' : 'Stays'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    {formatDateAU(g.lastStayDate)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatAUD(g.totalSpentAUD)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
