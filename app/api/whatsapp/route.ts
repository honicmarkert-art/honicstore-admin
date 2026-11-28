import { NextResponse } from 'next/server'
import { withAdmin } from '@/lib/route'
import { WA_TEMPLATES, listTemplates, whatsappEnabled } from '@/lib/whatsapp'
import { recentCampaigns } from '@/lib/campaigns'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/whatsapp (admins): set-up status, templates (with Meta approval), audience, recent messages. */
export const GET = withAdmin(async ({ db }) => {
  const supabase = db
  const [templates, updates, marketing, recent, campaigns, unread, conversations] = await Promise.all([
    listTemplates(),
    supabase.from('whatsapp_contacts').select('phone', { count: 'exact', head: true }).eq('updates_opt_in', true),
    supabase.from('whatsapp_contacts').select('phone', { count: 'exact', head: true }).eq('marketing_opt_in', true),
    supabase.from('whatsapp_messages').select('phone, kind, template, ref, status, error, created_at, direction, body, media_type').order('created_at', { ascending: false }).limit(40),
    recentCampaigns(db, 'whatsapp'),
    supabase.from('whatsapp_contacts').select('unread').gt('unread', 0).limit(1000),
    supabase.from('whatsapp_contacts').select('phone', { count: 'exact', head: true }).not('last_message_at', 'is', null),
  ])
  const required = Object.values(WA_TEMPLATES).map((name) => {
    const t = templates.templates.find((x) => x.name === name)
    return { name, status: t?.status || 'MISSING' }
  })
  return NextResponse.json({
    configured: whatsappEnabled(),
    webhook: { verifyToken: !!process.env.WHATSAPP_VERIFY_TOKEN, appSecret: !!process.env.WHATSAPP_APP_SECRET },
    templatesError: templates.error || null,
    required,
    marketingTemplates: templates.templates.filter((t) => t.category === 'MARKETING'),
    audience: { orderUpdates: updates.count || 0, offers: marketing.count || 0 },
    recent: recent.data || [], // owners only (lib/roles.ts); numbers link to the inbox
    allTemplates: templates.templates.map((t) => ({ name: t.name, status: t.status, category: t.category, language: t.language })),
    inbox: { unread: (unread.data || []).reduce((n, r) => n + (Number(r.unread) || 0), 0), conversations: conversations.count || 0 },
    campaigns: campaigns.map((c) => ({ id: c.id, title: String(c.payload.template || ''), status: c.status, total: c.total, sent: c.sent, failed: c.failed, skipped: c.skipped, createdAt: c.created_at })),
  }, { headers: { 'Cache-Control': 'no-store' } })
})
