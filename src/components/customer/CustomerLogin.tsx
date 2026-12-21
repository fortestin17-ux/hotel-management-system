import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../services/authContext';
import { GoogleSignInButton } from '../common/GoogleSignInButton';
import { LanguageSelector } from '../common/LanguageSelector';
import { AlertTriangle, MailCheck } from 'lucide-react';

interface CustomerLoginProps {
  onLoginSuccess: () => void;
  onNavigate: (path: string) => void;
}

/**
 * Guest sign-in.
 *
 * SECURITY: the form no longer ships pre-filled credentials, and the underlying
 * `loginCustomer` now actually verifies the password - it previously accepted
 * any email address with no password check and created a session for it.
 */
export const CustomerLogin: React.FC<CustomerLoginProps> = ({ onLoginSuccess, onNavigate }) => {
  const { t } = useTranslation();
  const { loginCustomer, requestPasswordReset, authUnavailable } = useAuth();

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const res = await loginCustomer(email, password);
      if (res.success) {
        onLoginSuccess();
      } else {
        setError(res.error || t('auth.customerLoginFailed'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    const res = await requestPasswordReset(email);
    if (res.success) {
      setNotice(t('auth.resetEmailSent'));
    } else {
      setError(res.error || t('auth.resetUnavailable'));
    }
  };

  return (
    <div className="min-h-screen bg-[#101d3a] flex items-center justify-center p-6">
      <div className="w-full max-w-[440px] rounded-[18px] bg-white px-10 py-11 text-slate-900 shadow-2xl">

        <div className="mb-1.5 flex flex-col items-center gap-3.5 text-center">
          <div className="w-[72px] h-[72px] bg-[#0d1b3d] text-white rounded-full flex items-center justify-center mx-auto border-4 border-slate-300 shadow-inner font-bold text-2xl">
            V
          </div>
          <h1 className="text-[23px] font-bold leading-[1.3] text-slate-900">{t('auth.brandName')}</h1>
        </div>
        <p className="mb-[26px] text-center text-[13.5px] leading-5 text-slate-500">{t('auth.hotelManagementSystem')}</p>

        <div className="mb-[18px] grid grid-cols-2 border-b border-slate-200">
          <button className="border-b-2 border-[#17233c] px-1 py-[11px] text-[14.5px] font-semibold text-[#17233c]">{t('auth.signInTab')}</button>
          <button onClick={() => onNavigate('/customer/register')} className="border-b-2 border-transparent px-1 py-[11px] text-[14.5px] font-semibold text-slate-400">{t('auth.createAccountTab')}</button>
        </div>

        {authUnavailable && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs rounded-xl border border-amber-200 dark:border-amber-800 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{t('auth.backendNotConfigured')}</span>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
            {error}
          </div>
        )}

        {notice && (
          <div role="status" className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded-xl border border-emerald-200 flex gap-2">
            <MailCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-[13px]">
          <div className="space-y-1">
            <label htmlFor="customer-email" className="sr-only">
              {t('auth.emailLabel')}
            </label>
            <input
              id="customer-email"
              name="email"
              type="text"
              inputMode="email"
              autoComplete="username"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full h-[46px] bg-white text-slate-900 px-4 rounded-lg border border-slate-300 text-[14.5px]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="customer-password" className="sr-only">
              {t('auth.passwordLabel')}
            </label>
            <input
              id="customer-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder={t('auth.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full h-[46px] bg-white text-slate-900 px-4 rounded-lg border border-slate-300 text-[14.5px]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-[46px] bg-[#27963c] hover:bg-[#218235] disabled:opacity-60 text-white font-semibold rounded-lg transition-colors flex items-center justify-center"
          >
            <span>{submitting ? t('auth.signingIn') : t('auth.submitSignIn')}</span>
          </button>
          <div className="pt-1 text-center">
            <button type="button" onClick={handleForgotPassword} className="text-sm font-medium text-blue-700 hover:underline">
              {t('auth.forgotPassword')}
            </button>
          </div>
        </form>

        <div className="mt-[13px]"><GoogleSignInButton variant="auth" portal="customer" onSuccess={onLoginSuccess} onError={(err) => setError(err)} /></div>
        <div className="mt-[18px] flex justify-center"><LanguageSelector variant="auth" /></div>

      </div>
    </div>
  );
};
