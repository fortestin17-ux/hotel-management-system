import React from 'react';
import { useTranslation } from 'react-i18next';
import { Property, UserRole } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { useAuth, STAFF_ROLES } from '../../services/authContext';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { AdminModule, ModuleAction, can } from '../../services/permissions';
import { UserCheck, Check, X, Info } from 'lucide-react';
import { StaffDirectory } from './StaffDirectory';

interface AdminStaffViewProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

const MATRIX_MODULES: AdminModule[] = [
  'dashboard',
  'calendar',
  'reservations',
  'frontdesk',
  'rooms',
  'guests',
  'housekeeping',
  'pricing',
  'payments',
  'reports',
  'staff',
  'settings'
];

const MATRIX_ACTIONS: ModuleAction[] = ['view', 'create', 'edit', 'delete'];

/**
 * Staff & role privilege matrix.
 *
 * This view previously listed the hardcoded demo account table (leaking staff
 * email addresses into the UI) and its "Invite Staff" control was an
 * `alert()` stub. It now renders the real (role, module, action) matrix that
 * governs the console, and states plainly that directory management requires
 * the backend rather than pretending to dispatch invitations.
 */
export const AdminStaffView: React.FC<AdminStaffViewProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { adminUser } = useAuth();

  const canManageStaff = can(adminUser?.role, 'staff', 'edit');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-emerald-600" />
            {t('admin.staffMatrixTitle')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('admin.staffMatrixSubtitle', { property: property.name })}
          </p>
        </div>
      </div>

      {/* The owner's people screen needs the database and the owner's role (the server checks both). */}
      {isSupabaseConfigured && adminUser?.role === 'owner' ? (
        <StaffDirectory store={store} property={property} />
      ) : (
      /* Honest capability statement: nobody to manage without the backend, or without the owner role. */
      <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 flex gap-3">
        <Info className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <p className="font-semibold">
            {isSupabaseConfigured
              ? t('admin.staffDirectoryPending')
              : t('admin.staffDirectoryNoBackend')}
          </p>
          <p>{t('admin.staffDirectoryExplain')}</p>
        </div>
      </div>
      )}

      {/* (role x module x action) privilege matrix */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">{t('admin.permissionMatrix')}</h3>
          <p className="text-[11px] text-slate-500">{t('admin.permissionMatrixNote')}</p>
        </div>

        {/* Horizontally scrollable on narrow viewports rather than overflowing. */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 sticky left-0 bg-slate-50 dark:bg-slate-800/60">
                  {t('admin.moduleColumn')}
                </th>
                {STAFF_ROLES.filter(r => r !== 'admin').map(role => (
                  <th key={role} className="py-3 px-4 text-center">{t(`roles.${role}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {MATRIX_MODULES.map(module => (
                <tr key={module} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white sticky left-0 bg-white dark:bg-slate-900">
                    {t(`admin.mod.${module}`)}
                  </td>
                  {STAFF_ROLES.filter(r => r !== 'admin').map(role => (
                    <td key={role} className="py-2.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {MATRIX_ACTIONS.map(action => {
                          const allowed = can(role as UserRole, module, action);
                          return (
                            <span
                              key={action}
                              title={`${t(`admin.perm.${action}`)}: ${allowed ? t('admin.allowed') : t('admin.denied')}`}
                              className={`inline-flex w-4 h-4 items-center justify-center rounded ${
                                allowed
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                                  : 'bg-slate-100 text-slate-300 dark:bg-slate-800 dark:text-slate-600'
                              }`}
                            >
                              {allowed ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3 text-[11px] text-slate-500">
          {MATRIX_ACTIONS.map(action => (
            <span key={action} className="font-mono">{t(`admin.perm.${action}`)}</span>
          ))}
          <span className="ml-auto">{t('admin.matrixLegendOrder')}</span>
        </div>
      </div>

      {!canManageStaff && (
        <p className="text-[11px] text-slate-500">{t('admin.staffReadOnlyNotice')}</p>
      )}
    </div>
  );
};
