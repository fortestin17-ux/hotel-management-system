import { Property, Reservation } from '../types/hotel';

/**
 * Cancellation policy, DEC-06 (decided 2026-12-14): free until 48 hours before
 * the hotel's check-in time on the arrival date (hotel time zone); after that the
 * fee is one night. The cancel dialog pre-fills from this; staff can still change it.
 * Open (OQ1): a fee for cancelling straight after booking inside the 48 h window.
 * No-show: see noShowDueMs below (a manager confirms it; the fee is one night).
 */
export const FREE_CANCELLATION_HOURS = 48;

type Zone = Pick<Property, 'timeZone' | 'checkInTime'>;

/** Milliseconds the zone is ahead of UTC at the given instant. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** The instant at which `dateISO` + `HH:MM` occurs on the wall clock of `timeZone`. */
export function zonedTimeToUtcMs(dateISO: string, time: string, timeZone: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
  let guess = wall - zoneOffsetMs(wall, timeZone);
  guess = wall - zoneOffsetMs(guess, timeZone); // second pass settles daylight-saving edges
  return guess;
}

/** The last instant a cancellation is free: check-in time on arrival day minus 48 h, in the hotel's zone. */
export function freeCancellationDeadlineMs(checkInDate: string, zone: Zone): number {
  return zonedTimeToUtcMs(checkInDate, zone.checkInTime || '15:00', zone.timeZone) - FREE_CANCELLATION_HOURS * 3600_000;
}

export interface CancellationSuggestion {
  deadlineMs: number;
  /** True when the cancellation is after the free deadline. */
  late: boolean;
  /** Suggested fee in AUD (GST included): one night when late, otherwise 0. Never above the booking total. */
  feeAUD: number;
}

export function suggestCancellationFee(
  res: Pick<Reservation, 'checkInDate' | 'baseRatePerNightAUD' | 'totalPriceAUD'>,
  zone: Zone,
  atMs: number
): CancellationSuggestion {
  const deadlineMs = freeCancellationDeadlineMs(res.checkInDate, zone);
  const late = atMs > deadlineMs;
  const oneNight = Math.round(Math.min(res.baseRatePerNightAUD, res.totalPriceAUD) * 100) / 100;
  return { deadlineMs, late, feeAUD: late ? oneNight : 0 };
}

type ZoneOut = Pick<Property, 'timeZone'> & Partial<Pick<Property, 'checkOutTime'>>;

/** The first instant a booking can be confirmed as a no-show: the check-out time of the day AFTER arrival, on the hotel's clock. */
export function noShowDueMs(checkInDate: string, zone: ZoneOut): number {
  const [y, m, d] = checkInDate.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return zonedTimeToUtcMs(next, zone.checkOutTime || '10:00', zone.timeZone);
}

/** The one-night fee a no-show suggests, never above the booking total. */
export function suggestNoShowFee(res: Pick<Reservation, 'baseRatePerNightAUD' | 'totalPriceAUD'>): number {
  return Math.round(Math.min(res.baseRatePerNightAUD, res.totalPriceAUD) * 100) / 100;
}

/**
 * e.g. "8 Mar 2027, 3:00 pm AEDT" on the hotel's own clock, in the given UI language
 * (Latin digits, so it matches the dollar amounts). The zone is always the short English
 * name (AEDT, AWST), because other languages only give a bare offset such as "GMT+11".
 * Wrapped in Unicode isolates so it keeps its own order inside right-to-left sentences.
 */
export function formatInZone(ms: number, timeZone: string, language = 'en-AU'): string {
  let locale = language === 'en' ? 'en-AU' : language;
  try { new Intl.DateTimeFormat(locale); } catch { locale = 'en-AU'; }
  const when = new Date(ms);
  const date = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
    timeZone, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
  }).format(when);
  const zone = new Intl.DateTimeFormat('en-AU', { timeZone, timeZoneName: 'short' })
    .formatToParts(when).find(p => p.type === 'timeZoneName')?.value ?? timeZone;
  return `\u2068${date} ${zone}\u2069`;
}
