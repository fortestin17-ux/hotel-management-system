import React from 'react';
import { UserRole } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { 
  Building2, 
  Calendar, 
  UserCheck, 
  Sparkles, 
  Sun, 
  Moon, 
  RotateCcw, 
  ShieldCheck,
  ChevronDown
} from 'lucide-react';

interface NavbarProps {
  store: ReturnType<typeof useHotelStore>;
  onOpenArchDocs: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ store, onOpenArchDocs }) => {
  const { state, activeProperty, setActivePropertyId, setActiveRole, toggleDarkMode, resetToDefaultData } = store;

  const roles: { key: UserRole; label: string; icon: React.ReactNode }[] = [
    { key: 'customer', label: 'Guest Booking Portal', icon: <Calendar className="w-4 h-4" /> },
    { key: 'admin', label: 'Hotel Owner / PMS Dashboard', icon: <Building2 className="w-4 h-4" /> },
    { key: 'reception', label: 'Front Desk Reception', icon: <UserCheck className="w-4 h-4" /> },
    { key: 'housekeeping', label: 'Housekeeping Portal', icon: <Sparkles className="w-4 h-4" /> },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 dark:bg-emerald-600 flex items-center justify-center text-white font-bold font-display shadow-sm">
              V
            </div>
            <span className="text-xl font-bold font-display tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              SAMPLE <span className="text-emerald-700 dark:text-emerald-400 font-normal">Hotels</span>
            </span>
          </div>

          {/* Property Selector */}
          <div className="relative group hidden sm:block">
            <select
              value={state.activePropertyId}
              onChange={(e) => setActivePropertyId(e.target.value)}
              className="appearance-none bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium py-1.5 pl-3 pr-8 rounded-lg border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
            >
              {state.properties.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.state})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Zone 2: Navigation / Role Switcher Segmented Control */}
        <div className="hidden lg:flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-700/80">
          {roles.map(r => {
            const isActive = state.activeRole === r.key;
            return (
              <button
                key={r.key}
                onClick={() => setActiveRole(r.key)}
                className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {r.icon}
                <span>{r.label}</span>
              </button>
            );
          })}
        </div>

        {/* Zone 3: Actions & Settings */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Mobile Role Selector */}
          <div className="lg:hidden relative">
            <select
              value={state.activeRole}
              onChange={(e) => setActiveRole(e.target.value as UserRole)}
              className="appearance-none bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold py-1.5 pl-2.5 pr-7 rounded-lg border border-emerald-200 dark:border-emerald-800 focus:outline-none"
            >
              <option value="customer">Guest Booking</option>
              <option value="admin">Owner Admin</option>
              <option value="reception">Reception Desk</option>
              <option value="housekeeping">Housekeeping</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Architecture & Supabase Docs Button */}
          <button
            onClick={onOpenArchDocs}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            title="View Enterprise SaaS & Supabase Architecture Spec"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">Arch Spec</span>
          </button>

          {/* Theme Toggle */}
          <button
            onClick={toggleDarkMode}
            className="p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            title={state.darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            aria-label="Toggle Theme"
          >
            {state.darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Reset Demo Data Button. Offline dataset only: with a database there is nothing to restore (B35). */}
          {!store.isRemote && (
          <button
            onClick={() => {
              if (window.confirm('Reset prototype data to original seeded state?')) {
                resetToDefaultData();
              }
            }}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            title="Reset Seeded Demo Data"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          )}
        </div>

      </div>
    </header>
  );
};
