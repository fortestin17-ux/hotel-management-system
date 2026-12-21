export type SupportedLanguage = 
  | 'en' 
  | 'zh-CN' 
  | 'ar' 
  | 'vi' 
  | 'zh-HK' 
  | 'pa' 
  | 'el' 
  | 'it' 
  | 'hi' 
  | 'tl' 
  | 'ko';

export interface LanguageInfo {
  code: SupportedLanguage;
  name: string;
  nativeName: string;
  flagCode: string; // ISO 3166-1 alpha-2 country code for flag-icons
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: LanguageInfo[] = [
  { code: 'en', name: 'English', nativeName: 'English', flagCode: 'us', dir: 'ltr' },
  { code: 'zh-CN', name: 'Simplified Chinese', nativeName: '简体中文', flagCode: 'cn', dir: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', flagCode: 'ps', dir: 'rtl' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', flagCode: 'vn', dir: 'ltr' },
  { code: 'zh-HK', name: 'Traditional Chinese', nativeName: '繁體中文 (香港)', flagCode: 'hk', dir: 'ltr' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', flagCode: 'in', dir: 'ltr' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', flagCode: 'gr', dir: 'ltr' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', flagCode: 'it', dir: 'ltr' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flagCode: 'in', dir: 'ltr' },
  { code: 'tl', name: 'Tagalog', nativeName: 'Tagalog', flagCode: 'ph', dir: 'ltr' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', flagCode: 'kr', dir: 'ltr' },
];
