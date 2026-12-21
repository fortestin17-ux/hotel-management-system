import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { useAuth } from '../../services/authContext';
import {
  StaffMember, staffDirectoryRemote, setStaffDutiesRemote, setStaffPropertiesRemote,
  retireAdminRemote, transferMasterOwnerRemote
} from '../../services/hotelRepository';
import { Users } from 'lucide-react';

interface Props {
  store: ReturnType<typeof useHotelStore>;
  property: Property;
}

const MAIN_ROLES = ['manager', 'reception', 'accounts', 'housekeeping'] as const;
const DUTY_ROLES = ['reception', 'accounts', 'housekeeping'] as const;

/**
 * The owner's people screen: who works here, their role, a second duty, the properties they cover,
 * retiring the old admin role, and moving the master-owner seat. The database re-checks every step
 * (`set_staff_*`, `retire_admin`, `transfer_master_owner`); this screen only offers them.
 */
export const StaffDirectory: React.FC<Props> = ({ store }) => {
  const { t } = useTranslation();
  const { adminUser } = useAuth();
  const [members, setMembers] = useState<StaffMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [seatTarget, setSeatTarget] = useState<string | null>(null);
  const properties = store.state.properties;

  const load = useCallback(() => {
    staffDirectoryRemote().then(setMembers).catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);

  const iAmMaster = members?.some(m => m.userId === adminUser?.id && m.isMasterOwner) ?? false;

  const run = async (p: Promise<{ success: boolean; error?: string }>) => {
    setError(null);
    setNotice(null);
    const r = await p;
    if (r.success) { setNotice(t('ops.staffSaved')); load(); } else setError(r.error ?? t('ops.staffFailed'));
  };

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800" aria-labelledby="staff-dir-title">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <h3 id="staff-dir-title" className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <Users className="w-4 h-4 text-emerald-600" /> {t('ops.staffDirTitle')}
        </h3>
        <p className="text-[11px] text-slate-500">{t('ops.staffDirNote')}</p>
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-xs text-red-700 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="px-4 pt-3 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {!members && !error && <p className="px-4 py-3 text-xs text-slate-500" role="status">{t('ops.loading')}</p>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {members?.map(m => (
          <StaffRow key={m.membershipId + m.role + (m.extraRole ?? '') + m.propertyIds.join()} m={m} properties={properties}
            iAmMaster={iAmMaster} seatTarget={seatTarget} setSeatTarget={setSeatTarget} run={run} t={t} />
        ))}
      </ul>
    </section>
  );
};

const StaffRow: React.FC<{
  m: StaffMember; properties: Property[]; iAmMaster: boolean;
  seatTarget: string | null; setSeatTarget: (id: string | null) => void;
  run: (p: Promise<{ success: boolean; error?: string }>) => Promise<void>;
  t: (k: string, o?: Record<string, unknown>) => string;
}> = ({ m, properties, iAmMaster, seatTarget, setSeatTarget, run, t }) => {
  const [role, setRole] = useState(m.role);
  const [extra, setExtra] = useState(m.extraRole ?? '');
  const [props, setProps] = useState<string[]>(m.propertyIds);
  const editable = m.role !== 'owner' && m.role !== 'admin';
  const canHaveExtra = (DUTY_ROLES as readonly string[]).includes(role);
  const sel = 'px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900';
  const toggle = (id: string) => setProps(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  return (
    <li className="px-4 py-3 text-xs space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-900 dark:text-white">{m.fullName || m.email}</span>
        {m.fullName && <span className="text-slate-500">{m.email}</span>}
        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">{t(`roles.${m.role}`)}</span>
        {m.extraRole && <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">+ {t(`roles.${m.extraRole}`)}</span>}
        {m.isMasterOwner && <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold">{t('ops.staffMaster')}</span>}
        {!m.isActive && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">{t('ops.staffLocked')}</span>}
      </div>

      {m.role === 'admin' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500">{t('ops.staffAdminRetired')}</span>
          <button className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold" onClick={() => run(retireAdminRemote(m.membershipId, 'manager'))}>{t('ops.staffMakeManager')}</button>
          {iAmMaster && <button className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold" onClick={() => run(retireAdminRemote(m.membershipId, 'owner'))}>{t('ops.staffMakeOwner')}</button>}
        </div>
      )}

      {m.role === 'owner' && iAmMaster && !m.isMasterOwner && m.isActive && (
        seatTarget === m.membershipId ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-amber-700 dark:text-amber-400">{t('ops.staffSeatConfirm')}</span>
            <button className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold" onClick={() => { setSeatTarget(null); run(transferMasterOwnerRemote(m.userId)); }}>{t('ops.staffSeatYes')}</button>
            <button className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700" onClick={() => setSeatTarget(null)}>{t('ops.cancel')}</button>
          </div>
        ) : (
          <button className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold" onClick={() => setSeatTarget(m.membershipId)}>{t('ops.staffMakeMaster')}</button>
        )
      )}

      {editable && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="text-slate-500 block">{t('ops.staffRole')}</span>
              <select className={sel} value={role} onChange={e => { setRole(e.target.value); if (!(DUTY_ROLES as readonly string[]).includes(e.target.value) || e.target.value === extra) setExtra(''); }}>
                {MAIN_ROLES.map(r => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-slate-500 block">{t('ops.staffSecondDuty')}</span>
              <select className={sel} value={extra} disabled={!canHaveExtra} onChange={e => setExtra(e.target.value)}>
                <option value="">{t('ops.staffNone')}</option>
                {DUTY_ROLES.filter(r => r !== role).map(r => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
              </select>
            </label>
            <button className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
              disabled={role === m.role && (extra || null) === m.extraRole}
              onClick={() => run(setStaffDutiesRemote(m.membershipId, role, extra || null))}>
              {t('ops.staffSaveDuties')}
            </button>
          </div>
          <fieldset className="border-0 p-0">
            <legend className="text-slate-500 mb-1">{t('ops.staffProps')} <span className="text-slate-400">({t('ops.staffPropsAll')})</span></legend>
            <div className="flex flex-wrap items-center gap-3">
              {properties.map(p => (
                <label key={p.id} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={props.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}
                </label>
              ))}
              <button className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                onClick={() => run(setStaffPropertiesRemote(m.membershipId, props))}>
                {t('ops.staffSaveProps')}
              </button>
            </div>
          </fieldset>
        </div>
      )}
    </li>
  );
};
