/**
 * Hotel Management System - Hotel & Accommodation Management SaaS
 * Dual Portal Architecture (Customer Website | Admin Dashboard)
 *
 * The two portals are resolved by hostname in production (admin.* => admin) and
 * by path prefix in development. See router/useRouter.ts.
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHotelStore } from './services/store';
import { useAuth } from './services/authContext';
import { ErrorToaster } from './components/common/ErrorToaster';
import { useAppRouter } from './router/useRouter';
import { ManageBookingView } from './components/customer/ManageBookingView';
import { organisationStatusRemote } from './services/hotelRepository';
import { AdminLogin } from './components/admin/AdminLogin';
import { CustomerNavbar } from './components/customer/CustomerNavbar';
import { CustomerHomepage } from './components/customer/CustomerHomepage';
import { HomepageSearch } from './components/customer/HomepageSearch';
import { BookingWizardModal } from './components/customer/BookingWizardModal';
import { GuestAccountView } from './components/customer/GuestAccountView';
import { CustomerLogin } from './components/customer/CustomerLogin';
import { CustomerRegister } from './components/customer/CustomerRegister';
import { CustomerDiningView } from './components/customer/CustomerDiningView';
import { CustomerExperiencesView } from './components/customer/CustomerExperiencesView';
import { CustomerGalleryView } from './components/customer/CustomerGalleryView';
import { CustomerAboutView } from './components/customer/CustomerAboutView';
import { CustomerFaqView } from './components/customer/CustomerFaqView';
import { CustomerContactView } from './components/customer/CustomerContactView';
import { CustomerPropertiesView } from './components/customer/CustomerPropertiesView';
import { CustomerResetPassword } from './components/customer/CustomerResetPassword';
import { CustomerNotFound } from './components/customer/CustomerNotFound';
import { CustomerFooter } from './components/customer/CustomerFooter';
import { AdminLayout } from './components/admin/AdminLayout';
import { RoomType } from './types/hotel';

/** Customer paths that require a signed-in guest. */
const CUSTOMER_PRIVATE_PATHS = new Set<string>(['/customer/my-bookings']);
const CUSTOMER_AUTH_PATHS = new Set<string>(['/customer/login', '/customer/register']);

export default function App() {
  const { t } = useTranslation();
  const store = useHotelStore();
  const {
    state,
    activeProperty,
    setActivePropertyId,
    toggleDarkMode,
    resetToDefaultData,
    loading: dataLoading,
    loadError,
    refresh
  } = store;
  const { route, navigate, switchPortal } = useAppRouter();
  const { customerUser, adminUser, logoutCustomer, logoutAdmin, loading: authLoading } = useAuth();

  // Reload data when the signed-in identity changes (RLS returns different
  // rows per user) and keep it fresh while the tab is visible.
  const sessionKey = `${customerUser?.email ?? ''}|${adminUser?.email ?? ''}|${adminUser?.organizationId ?? ''}`;
  useEffect(() => {
    if (!store.isRemote || authLoading) return;
    void refresh();
  }, [sessionKey, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!store.isRemote) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [store.isRemote, refresh]);

  // The Sample hub can suspend a hotel (V1 §10): its staff then see "service ended" instead of the console.
  const [orgSuspended, setOrgSuspended] = useState(false);
  useEffect(() => {
    if (!store.isRemote || !adminUser?.organizationId) { setOrgSuspended(false); return; }
    let live = true;
    void organisationStatusRemote(adminUser.organizationId).then(s => { if (live) setOrgSuspended(s === 'suspended'); });
    return () => { live = false; };
  }, [store.isRemote, adminUser?.organizationId, sessionKey]);

  // Booking Wizard State
  const [wizardRoom, setWizardRoom] = useState<{
    roomType: RoomType;
    checkIn: string;
    checkOut: string;
    adults: number;
    children: number;
  } | null>(null);

  const handleOpenBookingWizard = (
    roomType: RoomType,
    checkIn: string,
    checkOut: string,
    adults: number,
    children: number
  ) => {
    setWizardRoom({ roomType, checkIn, checkOut, adults, children });
  };

  const path = route.path;
  const isHome = path === '/customer/home' || path === '/customer' || path === '/customer/' || path === '/';

  /**
   * Resolves the customer page for the current path.
   *
   * Written as an explicit, exhaustive resolver so that an unmatched path can
   * never fall through to an empty <main> - previously any unknown
   * `/customer/*` URL rendered a blank page between the header and footer.
   */
  const renderCustomerRoute = (): React.ReactNode => {
    // Private routes: require a session before rendering guest data.
    if (CUSTOMER_PRIVATE_PATHS.has(path) && !customerUser) {
      if (authLoading) {
        return (
          <div className="min-h-[40vh] flex items-center justify-center" role="status" aria-live="polite">
            <span className="text-xs font-semibold text-slate-500">{t('auth.restoringSession')}</span>
          </div>
        );
      }
      return (
        <CustomerLogin
          onLoginSuccess={() => navigate('/customer/my-bookings')}
          onNavigate={navigate}
        />
      );
    }

    if (isHome) {
      return (
        <CustomerHomepage
          property={activeProperty}
          properties={state.properties}
          store={store}
          onSelectRoomForBooking={handleOpenBookingWizard}
          onNavigate={navigate}
        />
      );
    }

    // DEC-02: a guest without an account manages a booking from the emailed / shown link.
    if (path.startsWith('/customer/manage/')) {
      return (
        <ManageBookingView
          token={decodeURIComponent(path.slice('/customer/manage/'.length).split(/[?#]/)[0])}
          property={activeProperty}
          store={store}
          onNavigate={navigate}
        />
      );
    }

    switch (path) {
      case '/customer/rooms':
        return (
          <HomepageSearch
            property={activeProperty}
            store={store}
            onSelectRoomForBooking={handleOpenBookingWizard}
          />
        );

      case '/customer/properties':
        return (
          <CustomerPropertiesView
            activeProperty={activeProperty}
            properties={state.properties}
            store={store}
            onSelectProperty={setActivePropertyId}
            onNavigate={navigate}
          />
        );

      case '/customer/dining':
        return <CustomerDiningView property={activeProperty} onNavigate={navigate} />;

      case '/customer/experiences':
        return <CustomerExperiencesView property={activeProperty} onNavigate={navigate} />;

      case '/customer/gallery':
        return <CustomerGalleryView property={activeProperty} />;

      case '/customer/about':
        return <CustomerAboutView property={activeProperty} onNavigate={navigate} />;

      case '/customer/faq':
        return <CustomerFaqView property={activeProperty} onNavigate={navigate} />;

      case '/customer/contact':
        return (
          <CustomerContactView
            property={activeProperty}
            properties={state.properties}
            onNavigate={navigate}
          />
        );

      case '/customer/my-bookings':
        return <GuestAccountView property={activeProperty} store={store} />;

      case '/customer/login':
        return (
          <CustomerLogin
            onLoginSuccess={() => navigate('/customer/my-bookings')}
            onNavigate={navigate}
          />
        );

      case '/customer/register':
        return (
          <CustomerRegister
            onRegisterSuccess={() => navigate('/customer/my-bookings')}
            onNavigate={navigate}
          />
        );

      // Target of the Supabase recovery email. Previously this address was
      // sent to guests but had no route, so the link led to a blank page.
      case '/customer/reset-password':
        return <CustomerResetPassword onNavigate={navigate} />;

      default:
        return <CustomerNotFound path={path} onNavigate={navigate} />;
    }
  };

  /**
   * With a database configured, the first render has no properties yet.
   * Every portal component takes a non-optional `property`, so rendering
   * before the load completes would dereference `undefined`. Hold here
   * instead, and give the operator a way out if the load failed.
   */
  // B26: with no properties (empty database, or RLS hides them until sign-in) the
  // admin portal must still show the login form and, once signed in, an
  // explanation, instead of being stuck behind the loading / empty screen.
  if (route.portal === 'admin' && adminUser && orgSuspended) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-md" data-testid="service-ended">
          <h1 className="text-xl font-bold font-display">{t('data.serviceEndedTitle')}</h1>
          <p className="text-xs text-slate-500">{t('data.serviceEndedBody')}</p>
          <button onClick={() => void logoutAdmin()} className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 font-semibold text-xs rounded-xl">{t('nav.signOut')}</button>
        </div>
      </div>
    );
  }

  if (!activeProperty && route.portal === 'admin' && !dataLoading && !authLoading) {
    if (!adminUser) {
      return (
        <AdminLogin
          onLoginSuccess={() => void refresh()}
          onSwitchToCustomerPreview={() => switchPortal('customer')}
        />
      );
    }
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-md">
          <h1 className="text-xl font-bold font-display">{loadError ? t('data.loadFailedTitle') : t('data.emptyTitle')}</h1>
          <p className="text-xs text-slate-500">{loadError ? t('data.loadFailedBody') : t('data.emptyBody')}</p>
          {loadError && <p className="text-[11px] font-mono text-red-600 break-words">{loadError}</p>}
          <div className="flex justify-center gap-2">
            <button onClick={() => void refresh()} className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-xl">{t('data.retry')}</button>
            <button onClick={() => void logoutAdmin()} className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 font-semibold text-xs rounded-xl">{t('nav.signOut')}</button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeProperty) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-md">
          {dataLoading ? (
            <p role="status" aria-live="polite" className="text-sm font-semibold text-slate-500">
              {t('data.loading')}
            </p>
          ) : (
            <>
              <h1 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                {loadError ? t('data.loadFailedTitle') : t('data.emptyTitle')}
              </h1>
              <p className="text-xs text-slate-500">
                {loadError ? t('data.loadFailedBody') : t('data.emptyBody')}
              </p>
              {loadError && (
                <p className="text-[11px] font-mono text-red-600 break-words">{loadError}</p>
              )}
              <button
                onClick={() => void refresh()}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-xl"
              >
                {t('data.retry')}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans antialiased transition-colors">
      <ErrorToaster />

      {/* ---------------- CUSTOMER PORTAL ---------------- */}
      {route.portal === 'customer' && (
        <>
          {!CUSTOMER_AUTH_PATHS.has(path) && <CustomerNavbar
            activeProperty={activeProperty}
            properties={state.properties}
            onSelectProperty={setActivePropertyId}
            customerUser={customerUser}
            onLogout={logoutCustomer}
            onNavigate={navigate}
            currentPath={path}
            darkMode={state.darkMode}
            onToggleDarkMode={toggleDarkMode}
          />}

          <main className={CUSTOMER_AUTH_PATHS.has(path) ? 'flex-1 w-full' : 'flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-10 2xl:px-12 py-8 space-y-8'}>
            {renderCustomerRoute()}
          </main>

          {/* Booking Wizard Modal */}
          {wizardRoom && (
            <BookingWizardModal
              property={activeProperty}
              initialRoomType={wizardRoom.roomType}
              initialCheckIn={wizardRoom.checkIn}
              initialCheckOut={wizardRoom.checkOut}
              initialAdults={wizardRoom.adults}
              initialChildren={wizardRoom.children}
              store={store}
              onClose={() => setWizardRoom(null)}
            />
          )}

          {/* Exactly one shared CustomerFooter per page */}
          {!CUSTOMER_AUTH_PATHS.has(path) && <CustomerFooter onNavigate={navigate} />}
        </>
      )}

      {/* ---------------- ADMIN PORTAL ---------------- */}
      {route.portal === 'admin' && (
        <div className="max-w-[1800px] w-full mx-auto px-4 sm:px-6 lg:px-8 2xl:px-10 py-6">
          <AdminLayout
            property={activeProperty}
            properties={state.properties}
            onSelectProperty={setActivePropertyId}
            store={store}
            currentPath={path}
            onNavigate={navigate}
            darkMode={state.darkMode}
            onToggleDarkMode={toggleDarkMode}
            onResetData={() => {
              if (window.confirm(t('admin.resetConfirm'))) {
                resetToDefaultData();
              }
            }}
            onSwitchToCustomerPreview={() => switchPortal('customer')}
          />
        </div>
      )}

    </div>
  );
}
