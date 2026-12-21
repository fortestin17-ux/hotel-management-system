import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { useAuth } from '../../services/authContext';
import { supabase, isSupabaseConfigured } from '../../services/supabaseClient';
import { TABLES } from '../../services/tables';
import { can } from '../../services/permissions';
import { APP_VERSION } from '../../config';
import { ManagerRefundLimitPanel } from './ManagerRefundLimitPanel';
import { OrganisationDetailsPanel } from './OrganisationDetailsPanel';
import {
  Sliders,
  Database,
  Globe,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plug,
  Loader2,
  Info,
  Building2,
  PanelLeft,
  Bell,
  Languages,
  Palette,
  Users,
  History,
  Video,
  Save,
  RotateCcw,
  Package
} from 'lucide-react';

interface AdminSettingsViewProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

type TestState = 'idle' | 'running' | 'ok' | 'fail';

/**
 * Settings are presented as one panel at a time, matching the tabbed layout
 * System A uses, rather than a single long scroll. Every section that existed
 * before is still here; only the navigation between them has changed.
 */
type SettingsTab =
  | 'brand'
  | 'sidebar'
  | 'notifications'
  | 'language'
  | 'display'
  | 'roles'
  | 'catalogue'
  | 'backend'
  | 'security'
  | 'domains'
  | 'property'
  | 'videoGuide'
  | 'history';

/** Tab order, each paired with the translation key for its label. */
const SETTINGS_TABS: [SettingsTab, string][] = [
  ['brand', 'settings.brandTitle'],
  ['sidebar', 'settings.sidebarTitle'],
  ['notifications', 'settings.notificationsTitle'],
  ['language', 'settings.languageTitle'],
  ['display', 'settings.displayTitle'],
  ['roles', 'settings.rolesTitle'],
  ['catalogue', 'settings.catalogueTitle'],
  ['backend', 'settings.backendTitle'],
  ['security', 'settings.securityTitle'],
  ['domains', 'settings.domainsTitle'],
  ['property', 'settings.propertyTitle'],
  ['videoGuide', 'settings.videoGuideTitle'],
  ['history', 'settings.changeHistoryTitle']
];

const SETTINGS_KEY = 'hotel_system_settings_v1';

interface EditableSettings {
  companyName: string;
  systemName: string;
  loginSubtitle: string;
  logoUrl: string;
  sidebarLabels: Record<string, string>;
  sidebarHidden: string[];
  notificationThreshold: number;
  notificationSound: boolean;
  defaultLanguage: string;
  languageOverrides: string;
  density: 'comfortable' | 'compact';
  defaultTheme: 'system' | 'light' | 'dark';
  videoGuideUrl: string;
  workerRoles: string;
}

const DEFAULT_EDITABLE_SETTINGS: EditableSettings = {
  companyName: 'Sample Hotel & Resorts',
  systemName: 'Sample PMS Enterprise',
  loginSubtitle: 'Hotel & Accommodation Management System',
  logoUrl: '',
  sidebarLabels: {},
  sidebarHidden: [],
  notificationThreshold: 70,
  notificationSound: true,
  defaultLanguage: 'vi',
  languageOverrides: '',
  density: 'comfortable',
  defaultTheme: 'system',
  videoGuideUrl: '',
  workerRoles: 'Owner\nManager\nReception\nHousekeeping\nMaintenance'
};

function readEditableSettings(): EditableSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_EDITABLE_SETTINGS, ...saved };
  } catch {
    return DEFAULT_EDITABLE_SETTINGS;
  }
}

/**
 * PMS settings.
 *
 * HONESTY NOTE: this panel previously rendered the fixed banners
 * "Row Level Security active on PostgreSQL engine" and
 * "Tenant Security Isolation Verified" while the application had no database
 * connection whatsoever and stored everything in localStorage. It now reports
 * the configuration it can actually observe, and offers a live connection test
 * rather than asserting a result.
 */
export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({ property, store }) => {
  const { t, i18n } = useTranslation();
  const { adminUser, usingLocalFallback } = useAuth();

  const [testState, setTestState] = useState<TestState>('idle');
  const [testDetail, setTestDetail] = useState<string>('');
  const [editable, setEditable] = useState<EditableSettings>(readEditableSettings);
  const [settingsNotice, setSettingsNotice] = useState('');
  const [activeTab, setActiveTab] = useState<SettingsTab>('brand');

  /**
   * Shared panel shell. Inactive panels are hidden rather than unmounted, so
   * an operator can fill in one tab, move to another and come back without
   * losing unsaved input.
   */
  const panelClass = (tab: SettingsTab) =>
    `bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 min-h-[420px] ${
      activeTab === tab ? '' : 'hidden'
    }`;

  const canEdit = can(adminUser?.role, 'settings', 'edit');

  const customerUrl = import.meta.env.VITE_CUSTOMER_URL || '';
  const adminUrl = import.meta.env.VITE_ADMIN_URL || '';

  const updateEditable = <K extends keyof EditableSettings>(key: K, value: EditableSettings[K]) => {
    setEditable(current => ({ ...current, [key]: value }));
    setSettingsNotice('');
  };

  const saveEditableSettings = () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(editable));
    localStorage.setItem('i18nextLng', editable.defaultLanguage);
    void i18n.changeLanguage(editable.defaultLanguage);
    window.dispatchEvent(new CustomEvent('sample:settings-changed', { detail: editable }));
    setSettingsNotice(t('settings.saved'));
  };

  const resetEditableSettings = () => {
    setEditable(DEFAULT_EDITABLE_SETTINGS);
    localStorage.removeItem(SETTINGS_KEY);
    setSettingsNotice(t('settings.resetDone'));
  };

  const fieldClass = 'w-full mt-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white';
  const modules = ['dashboard', 'calendar', 'reservations', 'frontDesk', 'rooms', 'properties', 'guests', 'housekeeping', 'pricing', 'payments', 'reports', 'staff', 'settings'];

  /**
   * Live reachability check against the schema.
   *
   * A successful SELECT proves the project is reachable, the schema is exposed
   * and the anon key is accepted. A permission error still proves reachability,
   * which is itself a useful result, so it is reported distinctly.
   */
  const runConnectionTest = async () => {
    if (!supabase) {
      setTestState('fail');
      setTestDetail(t('settings.testNoClient'));
      return;
    }

    setTestState('running');
    setTestDetail('');

    try {
      const { error } = await supabase.from(TABLES.staffMemberships).select('user_id').limit(1);

      if (!error) {
        setTestState('ok');
        setTestDetail(t('settings.testReachable', { schema: TABLES.staffMemberships }));
        return;
      }

      // 42P01 = undefined_table: reachable, but migrations have not been applied.
      if (error.code === '42P01') {
        setTestState('fail');
        setTestDetail(t('settings.testSchemaMissing', { schema: TABLES.staffMemberships }));
        return;
      }

      setTestState('fail');
      setTestDetail(`${error.code || 'error'}: ${error.message}`);
    } catch (err: any) {
      setTestState('fail');
      setTestDetail(err?.message || t('settings.testFailed'));
    }
  };

  const StatusPill: React.FC<{ ok: boolean; okLabel: string; failLabel: string }> = ({
    ok,
    okLabel,
    failLabel
  }) => (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
        ok
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
          : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
      }`}
    >
      {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
      {ok ? okLabel : failLabel}
    </span>
  );

  return (
    <div className="space-y-6">

      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
          <Sliders className="w-5 h-5 text-emerald-600" />
          {t('settings.title')}
        </h2>
        <p className="text-xs text-slate-500">{t('settings.subtitle')}</p>
      </div>

      {/* Data residency: where records actually live right now. */}
      <div
        className={`rounded-2xl border p-4 flex gap-3 ${
          isSupabaseConfigured
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900'
            : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900'
        }`}
      >
        <Info
          className={`w-4 h-4 shrink-0 mt-0.5 ${
            isSupabaseConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
          }`}
        />
        <div className="text-xs space-y-1">
          <p className="font-semibold text-slate-900 dark:text-white">
            {isSupabaseConfigured ? t('settings.storageRemote') : t('settings.storageLocal')}
          </p>
          <p className="text-slate-600 dark:text-slate-300">
            {isSupabaseConfigured ? t('settings.storageRemoteNote') : t('settings.storageLocalNote')}
          </p>
        </div>
      </div>

      {/* One panel at a time, as System A presents its settings. */}
      <div
        role="tablist"
        aria-label={t('settings.title')}
        className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5"
      >
        {SETTINGS_TABS.map(([tab, labelKey]) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={`rounded-xl px-3 py-2 text-[11px] font-semibold transition-colors ${
              activeTab === tab
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      {/* Full settings: brand, sidebar, alerts,
          language overrides, display, roles, catalogue, audit and video guide.
          Every panel stays mounted so edits survive switching tabs. */}
      <div className="text-xs">
        <section className={panelClass('brand')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Building2 className="w-4 h-4 text-emerald-600" />{t('settings.brandTitle')}</h3>
          <label className="block">{t('settings.companyName')}<input className={fieldClass} value={editable.companyName} onChange={e => updateEditable('companyName', e.target.value)} /></label>
          <label className="block">{t('settings.systemName')}<input className={fieldClass} value={editable.systemName} onChange={e => updateEditable('systemName', e.target.value)} /></label>
          <label className="block">{t('settings.loginSubtitle')}<input className={fieldClass} value={editable.loginSubtitle} onChange={e => updateEditable('loginSubtitle', e.target.value)} /></label>
          <label className="block">{t('settings.logoUrl')}<input className={fieldClass} value={editable.logoUrl} onChange={e => updateEditable('logoUrl', e.target.value)} placeholder="https://…" /></label>
        </section>

        <section className={panelClass('sidebar')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><PanelLeft className="w-4 h-4 text-emerald-600" />{t('settings.sidebarTitle')}</h3>
          <p className="text-slate-500">{t('settings.sidebarHint')}</p>
          <div className="grid sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {modules.map(key => (
              <label key={key} className="flex items-center gap-2 p-2.5 bg-slate-50 dark:bg-slate-800 rounded-xl">
                <input type="checkbox" checked={!editable.sidebarHidden.includes(key)} onChange={e => updateEditable('sidebarHidden', e.target.checked ? editable.sidebarHidden.filter(x => x !== key) : [...editable.sidebarHidden, key])} disabled={key === 'settings'} />
                <span>{t(`admin.${key}`)}</span>
              </label>
            ))}
          </div>
        </section>

        <section className={panelClass('notifications')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Bell className="w-4 h-4 text-emerald-600" />{t('settings.notificationsTitle')}</h3>
          <label className="block">{t('settings.notificationThreshold', { value: editable.notificationThreshold })}<input className="w-full mt-3 accent-emerald-600" type="range" min="1" max="100" value={editable.notificationThreshold} onChange={e => updateEditable('notificationThreshold', Number(e.target.value))} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={editable.notificationSound} onChange={e => updateEditable('notificationSound', e.target.checked)} />{t('settings.notificationSound')}</label>
        </section>

        <section className={panelClass('language')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Languages className="w-4 h-4 text-emerald-600" />{t('settings.languageTitle')}</h3>
          <label className="block">{t('settings.defaultLanguage')}<select className={fieldClass} value={editable.defaultLanguage} onChange={e => updateEditable('defaultLanguage', e.target.value)}><option value="vi">Tiếng Việt</option><option value="en">English</option><option value="ko">한국어</option><option value="zh-CN">简体中文</option></select></label>
          <label className="block">{t('settings.languageOverrides')}<textarea className={fieldClass} rows={4} value={editable.languageOverrides} onChange={e => updateEditable('languageOverrides', e.target.value)} placeholder="key = custom text" /></label>
        </section>

        <section className={panelClass('display')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Palette className="w-4 h-4 text-emerald-600" />{t('settings.displayTitle')}</h3>
          <label className="block">{t('settings.defaultTheme')}<select className={fieldClass} value={editable.defaultTheme} onChange={e => updateEditable('defaultTheme', e.target.value as EditableSettings['defaultTheme'])}><option value="system">{t('settings.themeSystem')}</option><option value="light">{t('settings.themeLight')}</option><option value="dark">{t('settings.themeDark')}</option></select></label>
          <label className="block">{t('settings.density')}<select className={fieldClass} value={editable.density} onChange={e => updateEditable('density', e.target.value as EditableSettings['density'])}><option value="comfortable">{t('settings.comfortable')}</option><option value="compact">{t('settings.compact')}</option></select></label>
        </section>

        <section className={panelClass('roles')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Users className="w-4 h-4 text-emerald-600" />{t('settings.rolesTitle')}</h3>
          <p className="text-slate-500">{t('settings.rolesHint')}</p>
          <div className="grid grid-cols-2 gap-2">{['owner', 'manager', 'reception', 'housekeeping', 'admin'].map(role => <div key={role} className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl font-semibold capitalize">{role}</div>)}</div>
          <label className="block">{t('settings.workerRoles')}<textarea className={fieldClass} rows={5} value={editable.workerRoles} onChange={e => updateEditable('workerRoles', e.target.value)} /></label>
        </section>

        <section className={panelClass('catalogue')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Package className="w-4 h-4 text-emerald-600" />{t('settings.catalogueTitle')}</h3>
          <p className="text-slate-500">{t('settings.catalogueHint')}</p>
          <dl className="grid grid-cols-2 gap-3"><div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl"><dt>{t('settings.roomTypes')}</dt><dd className="text-xl font-bold">{store.state.roomTypes.filter(x => x.propertyId === property.id).length}</dd></div><div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl"><dt>{t('settings.roomUnits')}</dt><dd className="text-xl font-bold">{store.state.roomUnits.filter(x => x.propertyId === property.id).length}</dd></div></dl>
        </section>

        <section className={panelClass('videoGuide')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><Video className="w-4 h-4 text-emerald-600" />{t('settings.videoGuideTitle')}</h3>
          <p className="text-slate-500">{t('settings.videoGuideHint')}</p>
          <input className={fieldClass} value={editable.videoGuideUrl} onChange={e => updateEditable('videoGuideUrl', e.target.value)} placeholder="YouTube, Vimeo, Loom…" />
          {editable.videoGuideUrl && <a className="text-emerald-700 font-semibold" href={editable.videoGuideUrl} target="_blank" rel="noreferrer">{t('settings.openVideoGuide')} →</a>}
        </section>

        <section className={panelClass('history')}>
          <h3 className="font-bold text-sm flex items-center gap-2"><History className="w-4 h-4 text-emerald-600" />{t('settings.changeHistoryTitle')}</h3>
          <p className="text-slate-500">{t('settings.changeHistoryHint')}</p>
        </section>
      </div>

      <div className="text-xs">

        {/* ---- Backend / integration ---- */}
        <section className={panelClass('backend')}>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Plug className="w-4 h-4 text-emerald-600" />
            {t('settings.backendTitle')}
          </h3>

          <dl className="space-y-2.5">
            <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.projectUrl')}</dt>
              <dd>
                <StatusPill
                  ok={Boolean(import.meta.env.VITE_SUPABASE_URL)}
                  okLabel={t('settings.configured')}
                  failLabel={t('settings.notConfigured')}
                />
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.anonKey')}</dt>
              <dd>
                <StatusPill
                  ok={Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY)}
                  okLabel={t('settings.configured')}
                  failLabel={t('settings.notConfigured')}
                />
              </dd>
            </div>
          </dl>

          {/* Secret values are never rendered - only whether they are present. */}
          <p className="text-[10px] text-slate-400">{t('settings.secretsNeverShown')}</p>

          <div className="space-y-2">
            <button
              onClick={runConnectionTest}
              disabled={!isSupabaseConfigured || testState === 'running'}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 dark:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors"
            >
              {testState === 'running' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plug className="w-4 h-4" />
              )}
              <span>{t('settings.runConnectionTest')}</span>
            </button>

            {!isSupabaseConfigured && (
              <p className="text-[11px] text-slate-500">{t('settings.testNeedsConfig')}</p>
            )}

            {testState === 'ok' && (
              <p role="status" className="flex items-start gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{testDetail}</span>
              </p>
            )}
            {testState === 'fail' && (
              <p role="alert" className="flex items-start gap-1.5 text-[11px] text-red-700 dark:text-red-400">
                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{testDetail}</span>
              </p>
            )}
          </div>
        </section>

        {/* ---- Security posture (observed, not asserted) ---- */}
        <section className={panelClass('security')}>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-600" />
            {t('settings.securityTitle')}
          </h3>

          <ul className="space-y-2.5">
            <li className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-slate-600 dark:text-slate-300">{t('settings.authBackend')}</span>
              <StatusPill
                ok={isSupabaseConfigured}
                okLabel={t('settings.supabaseAuth')}
                failLabel={usingLocalFallback ? t('settings.localFallback') : t('settings.none')}
              />
            </li>

            <li className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-slate-600 dark:text-slate-300">{t('settings.roleSource')}</span>
              <span className="font-semibold text-slate-900 dark:text-white text-right">
                {isSupabaseConfigured ? t('settings.roleFromDb') : t('settings.roleFromLocalTable')}
              </span>
            </li>

            <li className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-slate-600 dark:text-slate-300">{t('settings.rlsStatus')}</span>
              <StatusPill
                ok={false}
                okLabel={t('settings.verified')}
                failLabel={t('settings.rlsUnverified')}
              />
            </li>
          </ul>

          <p className="text-[11px] text-slate-500 leading-relaxed">{t('settings.rlsExplain')}</p>
        </section>

        {/* ---- Domains ---- */}
        <section className={panelClass('domains')}>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-600" />
            {t('settings.domainsTitle')}
          </h3>

          <dl className="space-y-2 font-mono">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex flex-wrap justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.customerDomain')}</dt>
              <dd className={customerUrl ? 'font-bold text-emerald-700 dark:text-emerald-400 break-all' : 'text-slate-400'}>
                {customerUrl || t('settings.notSet')}
              </dd>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex flex-wrap justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.adminDomain')}</dt>
              <dd className={adminUrl ? 'font-bold text-emerald-700 dark:text-emerald-400 break-all' : 'text-slate-400'}>
                {adminUrl || t('settings.notSet')}
              </dd>
            </div>
          </dl>

          <p className="text-[11px] text-slate-500">{t('settings.domainsNote')}</p>
        </section>

        {/* ---- Property + build ---- */}
        <section className={panelClass('property')}>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">{t('settings.propertyTitle')}</h3>

          <dl className="space-y-2">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.activeProperty')}</dt>
              <dd className="font-bold text-slate-900 dark:text-white text-right">{property.name}</dd>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.timeZone')}</dt>
              <dd className="font-mono text-slate-900 dark:text-white">{property.timeZone}</dd>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.currency')}</dt>
              <dd className="font-mono text-slate-900 dark:text-white">{property.currency}</dd>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.appVersion')}</dt>
              <dd className="font-mono text-slate-900 dark:text-white">{APP_VERSION}</dd>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-300">{t('settings.roomsTracked')}</dt>
              <dd className="font-bold text-slate-900 dark:text-white">
                {store.state.roomUnits.filter(u => u.propertyId === property.id).length}
              </dd>
            </div>
          </dl>

          {store.isRemote && adminUser?.role === 'owner' && property.organisationId && (<OrganisationDetailsPanel organisationId={property.organisationId} onSaved={async () => { await store.refresh(); }} />)}

          {store.isRemote && adminUser?.role === 'owner' && property.organisationId && (<ManagerRefundLimitPanel organisationId={property.organisationId} />)}

          {!canEdit && <p className="text-[11px] text-slate-500">{t('settings.readOnlyNotice')}</p>}
        </section>

      </div>

      {/* The action bar sits outside the panels so any tab can be saved
          without first navigating to another one. */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap gap-3 text-xs">
        <button disabled={!canEdit} onClick={saveEditableSettings} className="px-4 py-2.5 bg-emerald-700 text-white font-semibold rounded-xl disabled:opacity-50 flex items-center gap-2"><Save className="w-4 h-4" />{t('settings.saveAll')}</button>
        <button disabled={!canEdit} onClick={resetEditableSettings} className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 font-semibold rounded-xl disabled:opacity-50 flex items-center gap-2"><RotateCcw className="w-4 h-4" />{t('settings.restoreDefaults')}</button>
        {settingsNotice && <span role="status" className="self-center text-emerald-700 font-semibold">{settingsNotice}</span>}
        {!canEdit && <span className="self-center text-slate-500">{t('settings.readOnlyNotice')}</span>}
      </div>
    </div>
  );
};
