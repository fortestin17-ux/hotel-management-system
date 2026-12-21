import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { OverviewKPIs } from './OverviewKPIs';
import { TapeChartCalendar } from './TapeChartCalendar';
import { ReservationManager } from './ReservationManager';
import { RoomManager } from './RoomManager';
import { PricingManager } from './PricingManager';
import { HousekeepingAdmin } from './HousekeepingAdmin';
import { PaymentsInvoices } from './PaymentsInvoices';
import { AnalyticsReports } from './AnalyticsReports';
import { 
  LayoutDashboard, 
  Calendar as CalendarIcon, 
  BookOpen, 
  BedDouble, 
  DollarSign, 
  Sparkles, 
  CreditCard, 
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Building2
} from 'lucide-react';

interface AdminDashboardProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<string>('calendar');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);

  const navItems = [
    { id: 'calendar', label: t('admin.calendar'), icon: <CalendarIcon className="w-4 h-4" /> },
    { id: 'overview', label: t('admin.dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'reservations', label: t('admin.reservations'), icon: <BookOpen className="w-4 h-4" /> },
    { id: 'rooms', label: t('admin.rooms'), icon: <BedDouble className="w-4 h-4" /> },
    { id: 'pricing', label: t('admin.settings'), icon: <DollarSign className="w-4 h-4" /> },
    { id: 'housekeeping', label: t('admin.housekeeping'), icon: <Sparkles className="w-4 h-4" /> },
    { id: 'payments', label: t('admin.payments'), icon: <CreditCard className="w-4 h-4" /> },
    { id: 'reports', label: t('admin.reports'), icon: <BarChart3 className="w-4 h-4" /> },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-6 min-h-[80vh]">
      
      {/* Sidebar Navigation */}
      <aside 
        className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs transition-all shrink-0 ${
          isSidebarCollapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        <div className="flex items-center justify-between px-3 py-2 mb-2 border-b border-slate-100 dark:border-slate-800">
          {!isSidebarCollapsed && (
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">PMS Console</span>
            </div>
          )}
          <button
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg mx-auto lg:mx-0 cursor-pointer"
            title={isSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {isSidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="space-y-1">
          {navItems.map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                  isActive
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title={item.label}
              >
                <span className="shrink-0">{item.icon}</span>
                {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0">
        {activeTab === 'overview' && (
          <OverviewKPIs
            property={property}
            store={store}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'calendar' && (
          <TapeChartCalendar
            property={property}
            store={store}
          />
        )}

        {activeTab === 'reservations' && (
          <ReservationManager
            property={property}
            store={store}
          />
        )}

        {activeTab === 'rooms' && (
          <RoomManager
            property={property}
            store={store}
          />
        )}

        {activeTab === 'pricing' && (
          <PricingManager
            property={property}
            store={store}
          />
        )}

        {activeTab === 'housekeeping' && (
          <HousekeepingAdmin
            property={property}
            store={store}
          />
        )}

        {activeTab === 'payments' && (
          <PaymentsInvoices
            property={property}
            store={store}
          />
        )}

        {activeTab === 'reports' && (
          <AnalyticsReports
            property={property}
            store={store}
          />
        )}
      </main>

    </div>
  );
};
