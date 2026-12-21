import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserSession, Property } from '../../types/hotel';
import { LanguageSelector } from '../common/LanguageSelector';
import { 
  User, 
  LogOut, 
  Menu, 
  X, 
  ChevronDown, 
  Sun, 
  Moon
} from 'lucide-react';

interface CustomerNavbarProps {
  activeProperty: Property;
  properties: Property[];
  onSelectProperty: (id: string) => void;
  customerUser: UserSession | null;
  onLogout: () => void;
  onNavigate: (path: string) => void;
  currentPath: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const CustomerNavbar: React.FC<CustomerNavbarProps> = ({
  customerUser,
  onLogout,
  onNavigate,
  currentPath,
  darkMode,
  onToggleDarkMode
}) => {
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);

  // ONLY 3 primary navigation items in desktop header
  const primaryNavLinks = [
    { path: '/customer/rooms', label: t('nav.rooms') },
    { path: '/customer/experiences', label: t('nav.experiences') },
    { path: '/customer/my-bookings', label: t('nav.myBookings') },
  ];

  // Additional links for mobile drawer menu
  const mobileExtraLinks = [
    { path: '/customer/dining', label: t('nav.dining') },
    { path: '/customer/gallery', label: t('nav.gallery') },
    { path: '/customer/about', label: t('nav.about') },
    { path: '/customer/faq', label: t('nav.faq') },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 2xl:px-12 h-20 flex items-center justify-between gap-4">
        
        {/* Brand Zone (Left) */}
        <div className="flex items-center gap-4 shrink-0">
          <a
            href="/customer/home"
            onClick={(e) => { e.preventDefault(); onNavigate('/customer/home'); }}
            className="flex items-center gap-2.5 text-slate-900 dark:text-white group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-800 dark:bg-emerald-600 flex items-center justify-center text-white font-bold font-display shadow-md tracking-wider text-base">
              V
            </div>
            <div className="flex flex-col">
              <span className="text-base sm:text-lg font-bold font-display tracking-widest leading-tight">
                SAMPLE
              </span>
              <span className="text-[10px] sm:text-xs tracking-[0.2em] font-medium text-emerald-800 dark:text-emerald-400 uppercase">
                HOTEL &amp; RESORTS
              </span>
            </div>
          </a>
        </div>

        {/* Primary Navigation (Center - Desktop only) */}
        <nav className="hidden md:flex items-center gap-8 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
          {primaryNavLinks.map(link => {
            const isActive = currentPath === link.path;
            return (
              <a
                key={link.path}
                href={link.path}
                onClick={(e) => { e.preventDefault(); onNavigate(link.path); }}
                className={`transition-colors whitespace-nowrap py-1 ${
                  isActive
                    ? 'text-emerald-800 dark:text-emerald-400 font-bold border-b-2 border-emerald-700'
                    : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Right Actions (Right) */}
        <div className="flex items-center gap-3 shrink-0">
          
          {/* Language Selector */}
          <div className="scale-95 sm:scale-100">
            <LanguageSelector />
          </div>

          {/* Theme Toggle */}
          <button
            onClick={onToggleDarkMode}
            className="p-2 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer hidden sm:block"
            title="Toggle Theme"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Sign In or Account */}
          {customerUser ? (
            <div className="relative">
              <button
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <User className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span className="max-w-[90px] truncate hidden sm:inline">{customerUser.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {userDropdownOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl p-2 text-xs space-y-1 z-50">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-bold block text-slate-900 dark:text-white">{customerUser.name}</span>
                    <span className="text-slate-400 text-[10px] block truncate">{customerUser.email}</span>
                  </div>
                  <button
                    onClick={() => { setUserDropdownOpen(false); onNavigate('/customer/my-bookings'); }}
                    className="w-full text-left px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    {t('nav.myBookings')}
                  </button>
                  <button
                    onClick={() => { setUserDropdownOpen(false); onLogout(); }}
                    className="w-full text-left px-3 py-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('nav.signOut')}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => onNavigate('/customer/login')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {t('nav.signIn')}
            </button>
          )}

          {/* Book Now Primary CTA */}
          <button
            onClick={() => onNavigate('/customer/rooms')}
            className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-md transition-all whitespace-nowrap cursor-pointer tracking-wide"
          >
            {t('rooms.bookNow')}
          </button>

          {/* Mobile Menu Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

        </div>

      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs font-medium animate-in slide-in-from-top duration-200">
          <div className="space-y-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Explore Sanctuary</span>
            {primaryNavLinks.map(link => (
              <a
                key={link.path}
                href={link.path}
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  onNavigate(link.path);
                }}
                className="block py-2 text-sm text-slate-900 dark:text-white font-semibold hover:text-emerald-700"
              >
                {link.label}
              </a>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">More Information</span>
            {mobileExtraLinks.map(link => (
              <a
                key={link.path}
                href={link.path}
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  onNavigate(link.path);
                }}
                className="block py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </div>
        </div>
      )}
    </header>
  );
};
