/**
 * The emails the system sends (flows F2, F3, F12). Factual and short: what happened, the dates,
 * the money, what to do next. No marketing. One function per kind of email, plain text and HTML.
 */
export interface EmailData {
  reference?: string;
  status?: string;
  check_in?: string;
  check_out?: string;
  total_cents?: number;
  paid_cents?: number;
  fee_cents?: number;
  deposit_cents?: number;
  guest_name?: string;
  property_name?: string;
  room_type_name?: string;
  time_zone?: string;
  check_in_time?: string;
  hotel_email?: string | null;
  hotel_phone?: string | null;
  cancel_deadline?: string;
  manage_token?: string;
  decision?: 'accepted' | 'declined';
  reason?: string | null;
}

export interface RenderedEmail { subject: string; text: string; html: string }

export const aud = (cents: number | undefined): string =>
  new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format((cents ?? 0) / 100);

const dateAU = (d: string | undefined): string => {
  if (!d) return '';
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, day)));
};

const when = (iso: string | undefined, zone: string | undefined): string => {
  if (!iso) return '';
  const t = new Date(iso);
  const tz = zone || 'Australia/Sydney';
  const date = new Intl.DateTimeFormat('en-AU', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t);
  const name = new Intl.DateTimeFormat('en-AU', { timeZone: tz, timeZoneName: 'short' }).formatToParts(t).find(p => p.type === 'timeZoneName')?.value ?? tz;
  return `${date} ${name}`;
};

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function manageUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/customer/manage/${encodeURIComponent(token)}`;
}

function wrap(lines: string[], linkLine?: { label: string; url: string }): { text: string; html: string } {
  const text = lines.join('\n') + (linkLine ? `\n\n${linkLine.label}\n${linkLine.url}` : '');
  const html = `<div style="font-family:system-ui,Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f172a">` +
    lines.map(l => (l ? `<p style="margin:0 0 8px">${esc(l)}</p>` : '')).join('') +
    (linkLine ? `<p style="margin:16px 0 4px">${esc(linkLine.label)}</p><p style="margin:0"><a href="${esc(linkLine.url)}">${esc(linkLine.url)}</a></p>` : '') +
    `</div>`;
  return { text, html };
}

function contact(d: EmailData): string {
  const bits = [d.hotel_email, d.hotel_phone].filter(Boolean);
  return bits.length ? `Questions: ${bits.join(' or ')}.` : '';
}

export function renderEmail(kind: string, d: EmailData, siteUrl: string): RenderedEmail {
  const stay = `${dateAU(d.check_in)} to ${dateAU(d.check_out)}`;
  const header = `Booking ${d.reference} at ${d.property_name}`;

  if (kind === 'booking_received') {
    const lines = [
      `Hello ${d.guest_name ?? ''},`.trim(),
      `We have received your booking ${d.reference} at ${d.property_name}.`,
      `${d.room_type_name}, ${stay}.`,
      `Total: ${aud(d.total_cents)} (GST included).`,
      `To secure the booking, pay the deposit of ${aud(d.deposit_cents)} (the first night) by bank transfer or at the hotel, and quote ${d.reference}. Your booking is confirmed when the hotel records it.`,
      d.cancel_deadline ? `Free cancellation until ${when(d.cancel_deadline, d.time_zone)}. After that, one night is charged.` : '',
      contact(d)
    ].filter(l => l !== '');
    const link = d.manage_token ? { label: 'View, change or cancel this booking (you will be asked for your last name and the check-in date):', url: manageUrl(siteUrl, d.manage_token) } : undefined;
    const { text, html } = wrap(lines, link);
    return { subject: header, text, html };
  }

  if (kind === 'booking_cancelled') {
    const fee = d.fee_cents ?? 0;
    const refund = Math.max(0, (d.paid_cents ?? 0) - fee);
    const lines = [
      `Hello ${d.guest_name ?? ''},`.trim(),
      `Booking ${d.reference} at ${d.property_name} (${stay}) is cancelled.`,
      fee > 0 ? `A cancellation fee of ${aud(fee)} (one night) applies.` : 'No cancellation fee applies.',
      refund > 0 ? `${aud(refund)} will be refunded. Refunds take 5 to 10 working days to reach your account; some banks take longer.` : '',
      contact(d)
    ].filter(l => l !== '');
    const { text, html } = wrap(lines);
    return { subject: `Cancelled: ${header}`, text, html };
  }

  if (kind === 'change_decided') {
    const accepted = d.decision === 'accepted';
    const lines = [
      `Hello ${d.guest_name ?? ''},`.trim(),
      accepted
        ? `Your change to booking ${d.reference} is accepted. The booking is now ${stay}, ${d.room_type_name}. New total: ${aud(d.total_cents)}.`
        : `Your change to booking ${d.reference} could not be made. Your booking stays as it was (${stay}).`,
      !accepted && d.reason ? `Reason: ${d.reason}` : '',
      accepted ? 'The hotel will choose your room before you arrive.' : '',
      contact(d)
    ].filter(l => l !== '');
    const { text, html } = wrap(lines);
    return { subject: `${accepted ? 'Change accepted' : 'Change declined'}: ${header}`, text, html };
  }

  throw new Error(`unknown_email_kind:${kind}`);
}
