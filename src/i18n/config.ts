import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SupportedLanguage, SUPPORTED_LANGUAGES } from './types';

import en from './locales/en.json';
import zhCN from './locales/zh-CN.json';
import ar from './locales/ar.json';
import vi from './locales/vi.json';
import zhHK from './locales/zh-HK.json';
import pa from './locales/pa.json';
import el from './locales/el.json';
import it from './locales/it.json';
import hi from './locales/hi.json';
import tl from './locales/tl.json';
import ko from './locales/ko.json';

const STORAGE_LANG_KEY = 'sample_lang_v1';

/**
 * Reads the persisted language, falling back to English.
 *
 * Guarded because `localStorage` throws on access in some privacy modes, which
 * would otherwise abort module initialisation and leave the app unrendered.
 * An unrecognised stored value also falls back to English rather than leaving
 * i18next on a locale with no resource bundle.
 */
function readSavedLanguage(): SupportedLanguage {
  try {
    const stored = localStorage.getItem(STORAGE_LANG_KEY);
    if (stored && SUPPORTED_LANGUAGES.some(l => l.code === stored)) {
      return stored as SupportedLanguage;
    }
  } catch {
    /* storage unavailable - fall through to the default */
  }
  return 'en';
}

const savedLang: SupportedLanguage = readSavedLanguage();

const resources = {
  en: { translation: en },
  'zh-CN': { translation: zhCN },
  ar: { translation: ar },
  vi: { translation: vi },
  'zh-HK': { translation: zhHK },
  pa: { translation: pa },
  el: { translation: el },
  it: { translation: it },
  hi: { translation: hi },
  tl: { translation: tl },
  ko: { translation: ko }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: savedLang,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false
    },
    saveMissing: true,
    missingKeyHandler: (lngs, ns, key) => {
      // `process` does not exist in the browser under Vite, so the previous
      // `process.env.NODE_ENV` guard threw a ReferenceError from inside this
      // handler - turning any missing key into a runtime error.
      if (import.meta.env.DEV) {
        console.warn(`[i18n] Missing translation key: "${key}" for language(s): ${lngs.join(', ')}`);
      }
    }
  });

// Synchronize document dir attribute for RTL support (Arabic)
export function updateDocumentDirection(langCode: string) {
  const langInfo = SUPPORTED_LANGUAGES.find(l => l.code === langCode);
  const dir = langInfo?.dir || 'ltr';
  document.documentElement.setAttribute('dir', dir);
  document.documentElement.setAttribute('lang', langCode);
}

// Initial set
updateDocumentDirection(savedLang);

i18n.on('languageChanged', (lng) => {
  try {
    localStorage.setItem(STORAGE_LANG_KEY, lng);
  } catch {
    /* storage unavailable - the choice simply will not persist */
  }
  updateDocumentDirection(lng);
});

export default i18n;
