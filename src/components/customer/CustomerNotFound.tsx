import React from 'react';
import { useTranslation } from 'react-i18next';
import { Compass, ChevronRight } from 'lucide-react';

interface CustomerNotFoundProps {
  path: string;
  onNavigate: (path: string) => void;
}

/**
 * Customer-facing 404.
 *
 * Previously any unrecognised `/customer/*` path rendered nothing at all: the
 * header and footer appeared with a completely empty page between them. This
 * gives the visitor an explanation and a way back.
 */
export const CustomerNotFound: React.FC<CustomerNotFoundProps> = ({ path, onNavigate }) => {
  const { t } = useTranslation();

  const suggestions: { path: string; label: string }[] = [
    { path: '/customer/home', label: t('nav.home') },
    { path: '/customer/rooms', label: t('nav.rooms') },
    { path: '/customer/dining', label: t('nav.dining') },
    { path: '/customer/experiences', label: t('nav.experiences') },
    { path: '/customer/gallery', label: t('nav.gallery') },
    { path: '/customer/contact', label: t('footer.contact') },
    { path: '/customer/faq', label: t('footer.faq') }
  ];

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center text-center space-y-6 py-12">

      <div className="w-14 h-14 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-2xl flex items-center justify-center">
        <Compass className="w-7 h-7" />
      </div>

      <div className="space-y-2 max-w-lg">
        <h1 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white">
          {t('notFound.title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 font-light">
          {t('notFound.body')}
        </p>
        <p className="text-[11px] text-slate-400 font-mono break-all pt-1">{path}</p>
      </div>

      <div className="flex flex-wrap justify-center gap-2 max-w-xl">
        {suggestions.map(s => (
          <button
            key={s.path}
            onClick={() => onNavigate(s.path)}
            className="px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-600 text-slate-700 dark:text-slate-200 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
          >
            {s.label}
          </button>
        ))}
      </div>

      <button
        onClick={() => onNavigate('/customer/home')}
        className="flex items-center gap-2 px-7 py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-md transition-all uppercase tracking-wider cursor-pointer"
      >
        <span>{t('notFound.backHome')}</span>
        <ChevronRight className="w-4 h-4" />
      </button>

    </div>
  );
};
