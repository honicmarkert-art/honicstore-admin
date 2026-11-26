import { withAdmin, adminJson } from '@/lib/route'
import { recentCampaigns } from '@/lib/campaigns'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/email -> newsletter audience (counted in the database), recent campaigns, latest sent emails. */
export const GET = withAdmin(async ({ db }) => {
  const count = (f: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => f(base()).then((r) => r.count || 0)
  const base = () => db.from('newsletter_subscriptions').select('email', { count: 'exact', head: true })
  const [confirmed, pending, activeUnconfirmed, unsubscribed, logs, campaigns] = await Promise.all([
    count((q) => q.eq('status', 'active').not('confirmed_at', 'is', null)),
    count((q) => q.eq('status', 'pending')),
    count((q) => q.eq('status', 'active').is('confirmed_at', null)),
    count((q) => q.eq('status', 'unsubscribed')),
    db.from('email_logs').select('email_type, subject, status, created_at').order('created_at', { ascending: false }).limit(25),
    recentCampaigns(db, 'email'),
  ])
  return adminJson({
    audience: { confirmed, waiting: pending + activeUnconfirmed, unsubscribed },
    recent: logs.data || [],
    campaigns: campaigns.map((c) => ({ id: c.id, title: String(c.payload.subject || ''), status: c.status, total: c.total, sent: c.sent, failed: c.failed, skipped: c.skipped, createdAt: c.created_at })),
  })
})
