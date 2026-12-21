// Sends the emails queued in email_outbox. Deploy with:  supabase functions deploy send-emails --no-verify-jwt
// Run it every minute (Supabase scheduled function, pg_cron + pg_net, or Cloudflare Cron Trigger) with the header
//   x-cron-secret: <CRON_SECRET>
// Secrets: CRON_SECRET · RESEND_API_KEY · MAIL_FROM (e.g. "Seaside Hotel <bookings@seaside.example>") · SITE_URL
// The sending domain must be verified with the provider BEFORE go-live (V1 §8), or mail goes to spam or is refused.
//
// Not yet run against a real provider: no account, key or verified domain exists for this project.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { renderEmail } from '../_shared/emailTemplates.ts';
import { safeEqual } from '../_shared/hubSignature.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  const given = req.headers.get('x-cron-secret') ?? '';
  if (!secret || !safeEqual(secret, given)) return new Response('forbidden', { status: 403 });

  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('MAIL_FROM');
  const site = Deno.env.get('SITE_URL');
  if (!key || !from || !site) return new Response('not_configured', { status: 503 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: batch, error } = await db.rpc('claim_emails', { p_limit: 20 });
  if (error) return new Response('claim_failed', { status: 500 });

  let sent = 0, failed = 0;
  for (const m of batch ?? []) {
    try {
      const mail = renderEmail(m.kind, m.data, site);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [m.to_email], subject: mail.subject, text: mail.text, html: mail.html })
      });
      if (!res.ok) throw new Error(`provider ${res.status}`);
      await db.rpc('finish_email', { p_id: m.id, p_ok: true });
      sent++;
    } catch (err) {
      await db.rpc('finish_email', { p_id: m.id, p_ok: false, p_error: err instanceof Error ? err.message : String(err) });
      failed++;
    }
  }
  return new Response(JSON.stringify({ sent, failed }), { headers: { 'Content-Type': 'application/json' } });
});
