import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { useAuth, isStaffRole } from '../../services/authContext';
import { AdminLogin } from './AdminLogin';
import { LanguageSelector } from '../common/LanguageSelector';
import { OverviewKPIs } from './OverviewKPIs';
import { TapeChartCalendar } from './TapeChartCalendar';
import { ReservationManager } from './ReservationManager';
import { RoomManager } from './RoomManager';
import { PricingManager } from './PricingManager';
import { HousekeepingAdmin } from './HousekeepingAdmin';
import { PaymentsInvoices } from './PaymentsInvoices';
import { AnalyticsReports } from './AnalyticsReports';
import { FinanceLedgerView } from './FinanceLedgerView';
import { AdminGuestsView } from './AdminGuestsView';
import { AdminPropertiesView } from './AdminPropertiesView';
import { AdminStaffView } from './AdminStaffView';
import { AdminSettingsView } from './AdminSettingsView';
import { ReceptionPortal } from '../reception/ReceptionPortal';
import { HousekeepingPortal } from '../housekeeping/HousekeepingPortal';
import { AdminModule, canView, visibleModules } from '../../services/permissions';
import {
  AppNotification,
  listNotificationsRemote,
  markAllNotificationsReadRemote,
  markNotificationReadRemote,
  subscribeToNotifications
} from '../../services/hotelRepository';
import { 
  LayoutDashboard, 
  Calendar as CalendarIcon, 
  BookOpen, 
  BedDouble, 
  DollarSign, 
  Sparkles, 
  CreditCard, 
  BarChart3,
  Users,
  Building2,
  Sliders,
  ChevronLeft,
  ChevronRight,
  LogOut,
  ShieldCheck,
  ChevronDown,
  Sun,
  Moon,
  RotateCcw,
  UserCheck,
  Bell,
  CheckCheck
} from 'lucide-react';

/** Every path the admin console renders a panel for. */
const ADMIN_PATHS = new Set<string>([
  '/admin',
  '/admin/',
  '/admin/dashboard',
  '/admin/calendar',
  '/admin/reservations',
  '/admin/frontdesk',
  '/admin/rooms',
  '/admin/properties',
  '/admin/guests',
  '/admin/housekeeping',
  '/admin/pricing',
  '/admin/payments',
  '/admin/reports',
  '/admin/staff',
  '/admin/settings'
]);

interface AdminLayoutProps {
  property: Property;
  properties: Property[];
  onSelectProperty: (id: string) => void;
  store: ReturnType<typeof useHotelStore>;
  currentPath: string;
  onNavigate: (path: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onResetData: () => void;
  onSwitchToCustomerPreview: () => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  property,
  properties,
  onSelectProperty,
  store,
  currentPath,
  onNavigate,
  darkMode,
  onToggleDarkMode,
  onResetData,
  onSwitchToCustomerPreview
}) => {
  const { t } = useTranslation();
  const { adminUser, logoutAdmin, loading, staffOrganisations, switchOrganisation } = useAuth();
  // B31: a person who is staff in several organisations sees only the chosen one's properties.
  const orgId = adminUser?.organizationId;
  const orgProperties = orgId ? properties.filter(p => !p.organisationId || p.organisationId === orgId) : properties;
  useEffect(() => {
    if (orgProperties.length > 0 && !orgProperties.some(p => p.id === property.id)) onSelectProperty(orgProperties[0].id);
  }, [orgId, property.id, orgProperties.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [systemSettings, setSystemSettings] = useState<any>(() => {
    try { return JSON.parse(localStorage.getItem('hotel_system_settings_v1') || '{}'); } catch { return {}; }
  });

  useEffect(() => {
    const refresh = () => {
      try { setSystemSettings(JSON.parse(localStorage.getItem('hotel_system_settings_v1') || '{}')); } catch { setSystemSettings({}); }
    };
    window.addEventListener('sample:settings-changed', refresh);
    return () => window.removeEventListener('sample:settings-changed', refresh);
  }, []);

  useEffect(() => {
    if (!adminUser) return;
    let active = true;
    const refresh = async () => {
      try {
        const rows = await listNotificationsRemote();
        if (active) setNotifications(rows);
      } catch {
        // The dashboard remains usable if notifications are temporarily offline.
      }
    };
    void refresh();
    const stopRealtime = subscribeToNotifications(() => void refresh());
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => {
      active = false;
      stopRealtime();
      window.clearInterval(timer);
    };
  }, [adminUser?.id]);

  // Dismiss the panel on an outside click or Escape, so it does not sit open
  // over the console after the operator has moved on.
  const notificationsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notificationsOpen) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notificationsOpen]);

  // B21: a role that cannot open the dashboard (e.g. housekeeping) must land on
  // its first permitted module, not on an "Access denied" panel.
  useEffect(() => {
    if (!adminUser || !isStaffRole(adminUser.role)) return;
    const onDashboard = currentPath === '/admin' || currentPath === '/admin/' || currentPath === '/admin/dashboard';
    if (onDashboard && !canView(adminUser.role, 'dashboard')) {
      const mods = visibleModules(adminUser.role);
      const first = adminUser.role === 'housekeeping' && mods.includes('housekeeping') ? 'housekeeping' : mods[0];
      if (first) onNavigate(`/admin/${first}`);
    }
  }, [adminUser?.role, currentPath]);

  const unreadCount = notifications.filter(item => !item.readAt).length;

  const openNotification = async (item: AppNotification) => {
    if (!item.readAt) {
      try {
        await markNotificationReadRemote(item.id);
        setNotifications(current => current.map(row =>
          row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row
        ));
      } catch { /* keep navigation available even if marking fails */ }
    }
    setNotificationsOpen(false);
    if (item.propertyId) onSelectProperty(item.propertyId);
    if (item.reservationId) onNavigate('/admin/reservations');
  };

  const markAllRead = async () => {
    try {
      await markAllNotificationsReadRemote();
      const now = new Date().toISOString();
      setNotifications(current => current.map(item => ({ ...item, readAt: item.readAt ?? now })));
    } catch { /* a later refresh will retry the visible state */ }
  };

  // Wait for session restoration before deciding, so a signed-in operator is
  // not bounced to the login screen on a hard refresh.
  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-live="polite">
        <span className="text-xs font-semibold text-slate-500">{t('admin.restoringSession')}</span>
      </div>
    );
  }

  // AUTHORIZATION GATE.
  // `adminUser` is only ever populated by authContext after a verified
  // credential AND a staff-membership check. `isStaffRole` is re-asserted here
  // as defence in depth so that no future change to the context can expose the
  // console to a non-staff identity.
  if (!adminUser || !isStaffRole(adminUser.role)) {
    return (
      <AdminLogin
        onLoginSuccess={() => onNavigate('/admin/dashboard')}
        onSwitchToCustomerPreview={onSwitchToCustomerPreview}
      />
    );
  }

  // Each entry declares the module it belongs to, so the menu is filtered by
  // the signed-in role rather than showing every operator everything.
  const allNavItems: { path: string; label: string; icon: React.ReactNode; module: AdminModule }[] = [
    { path: '/admin/dashboard', label: t('admin.dashboard'), icon: <LayoutDashboard className="w-4 h-4" />, module: 'dashboard' },
    { path: '/admin/calendar', label: t('admin.calendar'), icon: <CalendarIcon className="w-4 h-4" />, module: 'calendar' },
    { path: '/admin/reservations', label: t('admin.reservations'), icon: <BookOpen className="w-4 h-4" />, module: 'reservations' },
    { path: '/admin/frontdesk', label: t('admin.frontDesk'), icon: <UserCheck className="w-4 h-4" />, module: 'frontdesk' },
    { path: '/admin/rooms', label: t('admin.rooms'), icon: <BedDouble className="w-4 h-4" />, module: 'rooms' },
    { path: '/admin/properties', label: t('admin.properties'), icon: <Building2 className="w-4 h-4" />, module: 'properties' },
    { path: '/admin/guests', label: t('admin.guests'), icon: <Users className="w-4 h-4" />, module: 'guests' },
    { path: '/admin/housekeeping', label: t('admin.housekeeping'), icon: <Sparkles className="w-4 h-4" />, module: 'housekeeping' },
    { path: '/admin/pricing', label: t('admin.pricing'), icon: <DollarSign className="w-4 h-4" />, module: 'pricing' },
    { path: '/admin/payments', label: t('admin.payments'), icon: <CreditCard className="w-4 h-4" />, module: 'payments' },
    { path: '/admin/reports', label: t('admin.reports'), icon: <BarChart3 className="w-4 h-4" />, module: 'reports' },
    { path: '/admin/staff', label: t('admin.staff'), icon: <ShieldCheck className="w-4 h-4" />, module: 'staff' },
    { path: '/admin/settings', label: t('admin.settings'), icon: <Sliders className="w-4 h-4" />, module: 'settings' },
  ];

  const hiddenModules: string[] = Array.isArray(systemSettings.sidebarHidden) ? systemSettings.sidebarHidden : [];
  const navItems = allNavItems.filter(item => canView(adminUser.role, item.module) && (item.module === 'settings' || !hiddenModules.includes(item.module)));

  /** Renders a consistent refusal instead of a blank panel. */
  const renderDenied = () => (
    <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-2">
      <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
      <h3 className="font-bold text-sm text-slate-900 dark:text-white">{t('admin.accessDeniedTitle')}</h3>
      <p className="text-xs text-slate-500">{t('admin.accessDeniedBody')}</p>
    </div>
  );

  /** Guards a module panel behind the role matrix. */
  const guarded = (module: AdminModule, node: React.ReactNode) =>
    canView(adminUser.role, module) ? node : renderDenied();

  return (
    <div className="space-y-6">
      
      {/* Top Banner: Preview Switcher */}
      <div className="bg-emerald-950 text-emerald-200 px-4 py-1.5 text-xs flex items-center justify-between border-b border-emerald-900 rounded-2xl">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-semibold text-white">{t('admin.consoleLabel')}</span>
          {import.meta.env.VITE_ADMIN_URL && (
            <>
              <span className="text-emerald-300 font-mono">{import.meta.env.VITE_ADMIN_URL}</span>
              <span>•</span>
            </>
          )}
          <span className="text-emerald-300">{t('admin.signedInAs')} <strong className="text-white">{adminUser.name}</strong> ({adminUser.role})</span>
        </div>
        <button
          onClick={onSwitchToCustomerPreview}
          className="text-[11px] font-medium text-amber-300 hover:text-amber-200 underline"
        >
          {t('nav.switchToCustomer')}
        </button>
      </div>

      {/* Admin Top Header */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-4">
        
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white font-bold font-display flex items-center justify-center">
            V
          </div>
          <div>
            <span className="text-base font-bold font-display text-slate-900 dark:text-white block">
              {systemSettings.systemName || 'Sample PMS Enterprise'}
            </span>
            <span className="text-xs text-slate-500">{t('admin.activeProperty')}: {property.name}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative" ref={notificationsRef}>
            <button
              type="button"
              onClick={() => setNotificationsOpen(open => !open)}
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label={t('admin.notifications')}
              aria-expanded={notificationsOpen}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{t('admin.notifications')}</p>
                    <p className="text-[11px] text-slate-500">{t('admin.unreadNotifications', { count: unreadCount })}</p>
                  </div>
                  {unreadCount > 0 && (
                    <button type="button" onClick={() => void markAllRead()} className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
                      <CheckCheck className="h-3.5 w-3.5" /> {t('admin.markAllRead')}
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto p-2">
                  {notifications.length === 0 ? (
                    <p className="px-3 py-8 text-center text-xs text-slate-500">{t('admin.noNotifications')}</p>
                  ) : notifications.map(item => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => void openNotification(item)}
                      className={`mb-1 w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${item.readAt ? '' : 'bg-emerald-50 dark:bg-emerald-950/30'}`}
                    >
                      <div className="flex items-start gap-2">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.readAt ? 'bg-slate-300' : 'bg-emerald-600'}`} />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">{item.title}</span>
                          <span className="mt-0.5 block text-[11px] leading-4 text-slate-600 dark:text-slate-300">{item.body}</span>
                          <span className="mt-1 block text-[10px] text-slate-400">{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</span>
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          
          {/* Language Selector (11 Languages) */}
          <LanguageSelector />

          {staffOrganisations.length > 1 && (
            <select
              aria-label={t('admin.organisation')}
              value={orgId ?? ''}
              onChange={(e) => void switchOrganisation(e.target.value)}
              className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold py-1.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700"
              data-testid="org-picker"
            >
              {staffOrganisations.map(o => <option key={o.id} value={o.id}>{o.name} ({o.role})</option>)}
            </select>
          )}

          {/* Property Switcher */}
          <div className="relative">
            <select
              value={property.id}
              onChange={(e) => onSelectProperty(e.target.value)}
              className="appearance-none bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold py-1.5 pl-3 pr-8 rounded-xl border border-slate-200 dark:border-slate-700"
            >
              {orgProperties.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <button
            onClick={onToggleDarkMode}
            className="p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Destructive: restoring seed data discards every local change, so it
              is limited to roles that may administer settings. */}
          {/* B35: also hidden while connected to the database, where seed data
              cannot be restored (the button used to do nothing visible). */}
          {!store.isRemote && canView(adminUser.role, 'settings') && (
            <button
              onClick={onResetData}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              title={t('admin.resetSeedData')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={logoutAdmin}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 font-semibold text-xs rounded-xl transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('nav.signOut')}</span>
          </button>
        </div>

      </div>

      {/* Main Admin Split: Sidebar + Content */}
      <div className="flex flex-col lg:flex-row gap-6 min-h-[75vh]">
        
        {/* Sidebar */}
        <aside 
          className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-xs transition-all shrink-0 ${
            isSidebarCollapsed ? 'lg:w-16' : 'lg:w-60'
          }`}
        >
          <div className="flex items-center justify-between px-3 py-2 mb-2 border-b border-slate-100 dark:border-slate-800">
            {!isSidebarCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{t('admin.navigation')}</span>
            )}
            <button
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className="p-1 text-slate-400 hover:text-slate-600 rounded-lg mx-auto lg:mx-0"
            >
              {isSidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map(item => {
              const isActive = currentPath === item.path || (currentPath === '/admin' && item.path === '/admin/dashboard');
              return (
                <button
                  key={item.path}
                  onClick={() => onNavigate(item.path)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-xl transition-all ${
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

        {/* Dynamic Admin View */}
        <main className="flex-1 min-w-0">
          {(currentPath === '/admin/dashboard' || currentPath === '/admin' || currentPath === '/admin/') &&
            guarded('dashboard', (
              <OverviewKPIs property={property} store={store} onNavigateTab={(tab) => onNavigate(`/admin/${tab}`)} />
            ))}

          {currentPath === '/admin/calendar' &&
            guarded('calendar', <TapeChartCalendar property={property} store={store} />)}

          {currentPath === '/admin/reservations' &&
            guarded('reservations', <ReservationManager property={property} store={store} />)}

          {/* Front desk: arrivals, departures, in-house, walk-ins, check-in/check-out.
              This module was already implemented but had no route, so it was
              unreachable in the running application. */}
          {currentPath === '/admin/frontdesk' &&
            guarded('frontdesk', <ReceptionPortal property={property} store={store} />)}

          {currentPath === '/admin/rooms' &&
            guarded('rooms', <RoomManager property={property} store={store} />)}

          {currentPath === '/admin/properties' &&
            guarded('properties', <AdminPropertiesView property={property} store={store} />)}

          {currentPath === '/admin/guests' &&
            guarded('guests', <AdminGuestsView property={property} store={store} />)}

          {/* Housekeeping supervisors get the management table; the room-attendant
              roles get the task-oriented portal, which was also unrouted. */}
          {currentPath === '/admin/housekeeping' &&
            guarded('housekeeping', adminUser.role === 'housekeeping'
              ? <HousekeepingPortal property={property} store={store} />
              : <HousekeepingAdmin property={property} store={store} />)}

          {currentPath === '/admin/pricing' &&
            guarded('pricing', <PricingManager property={property} store={store} />)}

          {currentPath === '/admin/payments' &&
            guarded('payments', <PaymentsInvoices property={property} store={store} />)}

          {currentPath === '/admin/reports' &&
            guarded('reports', adminUser.role === 'accounts'
              // The accounts role cannot read bookings, so it gets the money-only ledger instead of the booking reports.
              ? <FinanceLedgerView property={property} store={store} />
              : (
                <div className="space-y-8">
                  <AnalyticsReports property={property} store={store} />
                  <FinanceLedgerView property={property} store={store} />
                </div>
              ))}

          {currentPath === '/admin/staff' &&
            guarded('staff', <AdminStaffView property={property} store={store} />)}

          {currentPath === '/admin/settings' &&
            guarded('settings', <AdminSettingsView property={property} store={store} />)}

          {/* Unknown admin path: show a recoverable message instead of an empty page. */}
          {!ADMIN_PATHS.has(currentPath) && (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">{t('admin.notFoundTitle')}</h3>
              <p className="text-xs text-slate-500">{t('admin.notFoundBody')}</p>
              <button
                onClick={() => onNavigate(navItems[0]?.path || '/admin/dashboard')}
                className="px-3 py-2 bg-emerald-700 text-white font-semibold text-xs rounded-xl"
              >
                {t('admin.backToDashboard')}
              </button>
            </div>
          )}
        </main>

      </div>

    </div>
  );
};
