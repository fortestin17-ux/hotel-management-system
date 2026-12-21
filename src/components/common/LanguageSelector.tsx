import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, SupportedLanguage } from '../../i18n/types';
import { ChevronDown, Check } from 'lucide-react';
import { FlagIcon } from './FlagIcon';

interface LanguageSelectorProps { variant?: 'default' | 'auth'; }

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({ variant = 'default' }) => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentLangCode = (i18n.language as SupportedLanguage) || 'en';
  const currentLang = SUPPORTED_LANGUAGES.find(l => l.code === currentLangCode) || SUPPORTED_LANGUAGES[0];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectLanguage = (code: SupportedLanguage) => {
    i18n.changeLanguage(code);
    setIsOpen(false);
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      
      {/* Trigger Button showing real SVG flag icon to the left of language name */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label="Select Language"
        className={variant === 'auth' ? 'flex h-6 items-center gap-2 bg-transparent px-1 text-xs font-semibold text-slate-700 transition-colors hover:text-slate-950 focus:outline-none' : 'flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600'}
      >
        <FlagIcon countryCode={currentLang.flagCode} />
        <span className="truncate max-w-[110px] sm:max-w-none">{currentLang.nativeName}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Clean Dropdown Menu listing all 11 languages with SVG flags */}
      {isOpen && (
        <div className={`absolute z-50 w-56 border border-slate-200 bg-white p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-150 ${variant === 'auth' ? 'bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-lg' : 'right-0 mt-2 rounded-2xl dark:border-slate-800 dark:bg-slate-900'}`}>
          <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
            Select Language / 選擇語言
          </div>

          <div className="max-h-72 overflow-y-auto custom-scrollbar py-1 space-y-0.5">
            {SUPPORTED_LANGUAGES.map(lang => {
              const isSelected = lang.code === currentLangCode;

              return (
                <button
                  key={lang.code}
                  onClick={() => handleSelectLanguage(lang.code)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-xl transition-colors text-left cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <FlagIcon countryCode={lang.flagCode} />
                    <span className="truncate">{lang.nativeName}</span>
                  </div>

                  {isSelected && (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
};
