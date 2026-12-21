import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { signInWithGoogleOAuth, isSupabaseConfigured } from '../../services/supabaseClient';

interface GoogleSignInButtonProps {
  portal: 'customer' | 'admin';
  onSuccess: () => void;
  onError?: (err: string) => void;
  variant?: 'default' | 'auth';
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({ portal, onSuccess, onError, variant = 'default' }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  /**
   * Google sign-in is only ever a real OAuth redirect.
   *
   * SECURITY: this button previously "simulated" success when Supabase was
   * unconfigured by signing the visitor straight in as the General Manager -
   * i.e. one click granted full administrative access on any default
   * deployment. There is deliberately no offline substitute now: without a
   * configured provider the control is disabled and says so.
   */
  const handleGoogleSignIn = async () => {
    if (!isSupabaseConfigured) {
      if (onError) {
        onError(
          'Google sign-in is not available: the authentication provider is not configured for this deployment.'
        );
      }
      return;
    }

    setLoading(true);
    const res = await signInWithGoogleOAuth(portal);
    // On success the browser is redirected to Google, so this component unmounts.
    if (!res.success) {
      if (onError) onError(res.error || 'Google sign-in failed.');
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2 w-full">
      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading || !isSupabaseConfigured}
        title={
          isSupabaseConfigured
            ? undefined
            : 'Google sign-in requires the authentication provider to be configured.'
        }
        className={variant === 'auth' ? 'flex h-[46px] w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 text-[14.5px] font-semibold text-[#263247] transition-colors hover:bg-slate-50 focus:outline-none disabled:opacity-60' : 'w-full flex items-center justify-center gap-3 px-4 py-3 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs rounded-xl border border-slate-300 dark:border-slate-700 shadow-xs hover:shadow-sm transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-60'}
      >
        {/* Google G Logo SVG */}
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
          />
        </svg>

        <span>{loading ? t('auth.signingIn') : (variant === 'auth' ? t('auth.signInWithGoogle') : t('auth.continueWithGoogle'))}</span>
      </button>

      {!isSupabaseConfigured && (
        <span className="text-[10px] text-slate-400 block text-center">
          {t('auth.googleUnavailable')}
        </span>
      )}
    </div>
  );
};
