/**
 * Formatting utilities for Australian currency, dates, and badges.
 */

/** True while the page is laid out right to left (Arabic). */
function pageIsRtl(): boolean {
  return typeof document !== 'undefined' && document.documentElement?.getAttribute('dir') === 'rtl';
}

/**
 * In a right-to-left page a bare "$1,200" is reordered to "1,200$". Every money figure is therefore
 * isolated left to right there, not only the ones in the cancel dialog. Left-to-right pages are unchanged.
 */
export function formatAUD(amount: number): string {
  const text = new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    maximumFractionDigits: 0
  }).format(amount);
  return pageIsRtl() ? isolateLtr(text) : text;
}

export function formatAUDExact(amount: number): string {
  const text = new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
  return pageIsRtl() ? isolateLtr(text) : text;
}

export function formatDateAU(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

export function formatDateShortAU(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    weekday: 'short'
  }).format(date);
}

/**
 * Today's calendar date ('YYYY-MM-DD') in the given IANA time zone.
 *
 * B11: `toISOString()` is UTC, so in Australia the morning is still "yesterday".
 * The default is the hotel's home zone; pass `property.timeZone` where known.
 */
export const DEFAULT_TIME_ZONE = 'Australia/Sydney';

export function getTodayISO(timeZone: string = DEFAULT_TIME_ZONE, now: Date = new Date()): string {
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
  } catch {
    return now.toISOString().split('T')[0];
  }
}

export function generateRefNumber(): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `VEL-${num}`;
}

/**
 * Keeps a figure such as "$0" in its own left-to-right order when it is placed inside a
 * right-to-left sentence (Arabic), where it would otherwise render as "0$".
 */
export function isolateLtr(text: string): string {
  return `\u2066${text}\u2069`;
}
