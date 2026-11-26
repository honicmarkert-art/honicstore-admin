# Honic Admin

The admin dashboard for Honic Company Store, a separate Next.js app that shares the shop's Supabase
database. The shop is in `../honicstore`.

```
npm install
npm run dev        # http://localhost:3010
npm run typecheck
npm run lint
npm run build
```

## Sign-in and security

- Admins are users with `profiles.is_admin = true`. They sign in with a password, then a 6-digit code
  from an authenticator app (set up with a QR code at first sign-in). Adding an authenticator sends a
  security email.
- The session lasts at most 8 hours from the two-step check. It ends after 30 minutes without
  activity. Both limits are enforced on the server. Its own cookie is httpOnly and SameSite=Strict.
- Every API route goes through `lib/route.ts` (`withAdmin`), which does the following in order:
  1. Rate limit (Upstash, `ratelimit:admin:*` keys).
  2. Same-site check on changes.
  3. Optional IP allowlist.
  4. Admin + two-step session check.
  5. Audit log entry in `security_events` (`ADMIN_*`).
- Database admin powers in RLS (`public.is_admin()`) also need a two-step (aal2) session. The app
  works server-side with the service role, so browser code never gets admin data access.
- Every response sets strict CSP, no framing, no-store and noindex headers (see `proxy.ts`).

## Working with the shop

- **Same data:** both apps use the same Supabase project (URL, anon key, service role key).
- **Refreshing shop pages:** after changes shoppers see, the admin calls the shop's
  `POST /api/internal/revalidate` with `SHOP_REVALIDATE_SECRET` (`lib/shop.ts`). The secret is only in
  this app. The shop stores just its SHA-256 fingerprint as `SHOP_REVALIDATE_SECRET_SHA256`. To change
  the secret: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`, put it
  here, then put `sha256(secret)` in the shop.
- **Customer messages:** order status messages (WhatsApp / SMS / email) are sent by the shop. A
  database trigger calls the shop when the admin changes an order's status.
- **Shared code:** these files are copies of the shop's and must be updated in both apps when they
  change:
  - `lib/client-ip.ts`, `lib/logger.ts`, `lib/supabase-server.ts`, `lib/zod.ts`
  - `lib/email-*.ts`, `lib/user-email-service.ts`, `lib/policies.ts`, `lib/image-optimize.ts`
  - `lib/whatsapp.ts`, `lib/sms.ts`, `lib/offers.ts`, `lib/paid-order.ts`

## Environment

See `.env.example` for every setting.

## Documents and Honic Projects

Moved from the old admin with their logic unchanged (they hold real saved documents, all in the
`invoices` table; `payload.documentKind` tells invoice, quotation, delivery note and technical report apart):

- `/invoices` (invoices and quotations, list, packages), `/delivery-notes`, `/technical-reports`
- `/projects`: Honic Projects overview, categories, usage tracking, project invoices and delivery notes
- API: `/api/invoices/*`, behind the same `withAdmin` checks as every other route. Picture uploads
  (`/api/invoices/assets`) accept only real PNG, JPEG, WebP and GIF files up to 5 MB. The AI draft
  (`/api/invoices/assist`) needs `GEMINI_API_KEY` and is limited to 15 requests a minute.
- Their style lint rules are relaxed in `eslint.config.mjs`; rewrite a page fully before tightening them.

`/plans` edits seller plans (price, commission, product limit, features). `/payouts` shows sellers'
payout accounts decrypted with `PAYOUT_ENCRYPTION_KEY` (the same key as the shop).
