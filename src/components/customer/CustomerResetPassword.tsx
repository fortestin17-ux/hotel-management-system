import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase, isSupabaseConfigured } from '../../services/supabaseClient';
import { initialRedirect } from '../../services/authRedirect';
import { KeyRound, CheckCircle2, AlertTriangle } from 'lucide-react';

interface CustomerResetPasswordProps {
  onNavigate: (path: string) => void;
}

/**
 * Set a new password after following a recovery link.
 *
 * `requestPasswordReset` already sent guests to `/customer/reset-password`, but
 * no such route existed, so the link led to a blank page. Worse, without the
 * recovery classification in authRedirect the link would have been treated as
 * an ordinary sign-in and dropped the guest into the site with no password set
 * and a session about to expire.
 */
export const CustomerResetPassword: React.FC<CustomerResetPasswordProps> = ({ onNavigate }) => {
  const { t } = useTranslation();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // A recovery session is what makes updateUser possible here.
  const hasRecoverySession = initialRedirect.kind === 'recovery';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 10) {
      setError(t('auth.passwordRule'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordsDoNotMatch'));
      return;
    }
    if (!supabase) {
      setError(t('auth.backendNotConfigured'));
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-5">
        <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-950 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
          {t('auth.passwordUpdatedTitle')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('auth.passwordUpdatedBody')}</p>
        <button
          onClick={() => onNavigate('/customer/login')}
          className="px-6 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl uppercase tracking-wider"
        >
          {t('auth.submitSignIn')}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto py-10 space-y-6">
      <div className="bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-6">

        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-950 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
            {t('auth.setNewPasswordTitle')}
          </h1>
          <p className="text-xs text-slate-500">{t('auth.setNewPasswordBody')}</p>
        </div>

        {!isSupabaseConfigured && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs rounded-xl border border-amber-200 dark:border-amber-800 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{t('auth.backendNotConfigured')}</span>
          </div>
        )}

        {isSupabaseConfigured && !hasRecoverySession && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs rounded-xl border border-amber-200 dark:border-amber-800 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{t('auth.recoveryLinkRequired')}</span>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="space-y-1">
            <label htmlFor="new-password" className="font-semibold text-slate-700 dark:text-slate-300">
              {t('auth.newPasswordLabel')}
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-3 rounded-xl border border-slate-200 dark:border-slate-700"
            />
            <p className="text-[10px] text-slate-400">{t('auth.passwordRule')}</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="confirm-password" className="font-semibold text-slate-700 dark:text-slate-300">
              {t('auth.confirmPasswordLabel')}
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              required
              className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-3 rounded-xl border border-slate-200 dark:border-slate-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-xl shadow-md"
          >
            {submitting ? t('auth.savingPassword') : t('auth.savePassword')}
          </button>
        </form>
      </div>
    </div>
  );
};
