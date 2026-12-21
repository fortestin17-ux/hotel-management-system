# Setup

## 1. Demo mode (no database)
```bash
npm install
npm run dev
```
Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` unset. Sample data is held in the browser. Demo accounts are listed in the README. In a production build the demo accounts stay off unless `VITE_ENABLE_DEMO_AUTH=true`.

## 2. Connect Supabase
1. Create a Supabase project.
2. Run the files in `supabase/migrations/` in numeric order (SQL editor, or `supabase db push` after `supabase link`). They enable the `btree_gist` and `pgcrypto` extensions.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. In Authentication settings add your site URL and redirect URLs; enable Google if you want Google sign-in.
5. Create the first organisation, property and owner. After the owner signs in once, run in the SQL editor:
   ```sql
   insert into public.organisations (name) values ('Your Hotel') returning id;
   insert into public.staff_memberships (user_id, organisation_id, role, is_active)
   values ('<auth.users id>', '<organisation id>', 'owner', true);
   ```
   Then add properties, room types and rooms in the admin console.

Keep the service-role key out of the browser and out of any `VITE_` variable.

## 3. Edge Functions (optional)
| Function | Purpose | Secrets |
|---|---|---|
| `send-emails` | Sends queued booking emails; run every minute with an `x-cron-secret` header | `CRON_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `SITE_URL` |
| `hub-webhook` | Signed endpoint to create, suspend and reactivate a hotel account; deploy with `--no-verify-jwt` | `HUB_WEBHOOK_SECRET` |

```bash
supabase functions deploy send-emails
```

## 4. Deploy
`npm run build` produces static files in `dist/`. `public/_redirects` (single-page routing) and `public/_headers` (security headers) are Cloudflare Pages formats; other hosts need an equivalent rewrite of every path to `index.html`. The admin console is reached at `/admin`, or from a hostname beginning `admin.` pointing at the same build.
