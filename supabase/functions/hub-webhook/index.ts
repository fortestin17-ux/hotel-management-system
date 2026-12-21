// Provisioning webhook (optional). Deploy with:  supabase functions deploy hub-webhook --no-verify-jwt
// Secrets:  HUB_WEBHOOK_SECRET (shared with the calling system)  ·  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (set by Supabase)
//
// Lets an external control plane create, suspend and reactivate a hotel account through signed requests.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkHubRequest } from '../_shared/hubSignature.ts';

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const rawBody = await req.text();
  const check = await checkHubRequest({
    rawBody,
    signature: req.headers.get('x-hub-signature'),
    timestamp: req.headers.get('x-hub-timestamp'),
    secret: Deno.env.get('HUB_WEBHOOK_SECRET') ?? ''
  });
  if (!check.ok) return json(check.status, { error: check.reason });   // 4xx: the hub must not retry

  let e: Record<string, string>;
  try { e = JSON.parse(rawBody); } catch { return json(400, { error: 'bad_json' }); }
  const eventId = e.event_id || req.headers.get('x-hub-event-id') || '';

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data, error } = await db.rpc('hub_apply_event', {
    p_event_id: eventId, p_type: e.type, p_occurred_at: e.occurred_at ?? new Date().toISOString(),
    p_hub_org_id: e.hub_org_id, p_org_name: e.org_name ?? null, p_slug: e.slug ?? null,
    p_owner_email: e.owner_email ?? null, p_owner_name: e.owner_name ?? null
  });
  if (error) {
    // A bad event (invalid data, reserved slug) is the hub's to fix: 4xx. Anything else is ours: 5xx, so the hub retries.
    const bad = /invalid_event|unknown_event_type|slug|check constraint/i.test(error.message);
    return json(bad ? 422 : 500, { error: bad ? 'rejected' : 'temporary_failure' });
  }

  // The owner has no account yet: invite them by email, then attach the account as master owner.
  if (data?.need_owner_account) {
    const invited = await db.auth.admin.inviteUserByEmail(data.owner_email, { data: { full_name: e.owner_name ?? '' } });
    const userId = invited.data?.user?.id;
    if (invited.error || !userId) return json(500, { error: 'owner_invite_failed' });   // 5xx: the hub retries; a resent event reports need_owner_account again until the owner is attached
    const attach = await db.rpc('hub_attach_owner', { p_hub_org_id: e.hub_org_id, p_user_id: userId });
    if (attach.error) return json(500, { error: 'owner_attach_failed' });
  }
  return json(200, { result: data?.result ?? 'ok' });
});
