import { withAdmin, adminJson } from '@/lib/route'
import { getRateLimitBackendStatus } from '@/lib/enhanced-rate-limit'
import { whatsappEnabled } from '@/lib/whatsapp'
import { smsEnabled } from '@/lib/sms'
import { mfaRequired } from '@/lib/session'
import { SHOP_URL } from '@/lib/shop'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Check = { key: string; label: string; ok: boolean; hint?: string; optional?: boolean; app: 'admin' | 'shop' }

/**
 * GET /api/system -> which services are set up, for this admin app AND the shop (names only, never
 * values). The shop reports its own settings through its private status endpoint (same shared secret
 * as page refreshes).
 */
export const GET = withAdmin(async () => {
  const has = (...k: string[]) => k.every((x) => !!process.env[x])
  const rl = await getRateLimitBackendStatus().catch(() => ({ healthy: false, backend: 'unknown', configured: false }))
  const admin: Check[] = [
    { app: 'admin', key: 'mfa', label: 'Two-step sign-in required', ok: mfaRequired(), hint: 'Remove ADMIN_REQUIRE_MFA=false' },
    { app: 'admin', key: 'ratelimit', label: 'Shared rate limits (Upstash)', ok: rl.backend === 'upstash' && rl.healthy, hint: 'Add UPSTASH_REDIS_REST_URL / _TOKEN' },
    { app: 'admin', key: 'email', label: 'Email sending (campaigns, cancellations)', ok: has('RESEND_API_KEY') || has('SMTP_HOST', 'SMTP_PASSWORD') },
    { app: 'admin', key: 'whatsapp', label: 'WhatsApp Business API', ok: whatsappEnabled(), hint: 'Add WHATSAPP_* keys (same as the shop)' },
    { app: 'admin', key: 'sms', label: 'SMS (Beem)', ok: smsEnabled(), optional: true, hint: 'Add BEEM_* keys' },
    { app: 'admin', key: 'shoplink', label: 'Link to the shop (page refresh)', ok: has('SHOP_REVALIDATE_SECRET'), hint: 'Set SHOP_REVALIDATE_SECRET here and its SHA-256 (SHOP_REVALIDATE_SECRET_SHA256) in the shop' },
    { app: 'admin', key: 'ipallow', label: 'IP allowlist', ok: !!process.env.ADMIN_ALLOWED_IPS, optional: true, hint: 'Set ADMIN_ALLOWED_IPS to your office IPs' },
  ]

  let shop: Check[] = []
  let shopReachable = false
  const secret = process.env.SHOP_REVALIDATE_SECRET
  if (secret) {
    try {
      const res = await fetch(`${SHOP_URL}/api/internal/status`, { headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store', signal: AbortSignal.timeout(6000) })
      if (res.ok) {
        const d = (await res.json()) as { checks: Omit<Check, 'app'>[] }
        shop = (d.checks || []).map((c) => ({ ...c, app: 'shop' as const }))
        shopReachable = true
      }
    } catch { /* shown as unreachable */ }
  }
  return adminJson({
    checks: [...admin, ...shop],
    shop: { url: SHOP_URL, reachable: shopReachable },
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
  })
})
