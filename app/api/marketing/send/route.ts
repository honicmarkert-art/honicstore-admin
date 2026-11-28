import { withAdmin, adminJson, adminError } from '@/lib/route'
import { esc, paragraph } from '@/lib/email-layout'
import { sendMarketingEmail } from '@/lib/user-email-service'
import { createCampaign, loadCampaign, runBatch, type Recipient } from '@/lib/campaigns'
import { z } from '@/lib/zod'
import { runOfferBatch } from '@/lib/offer-campaign'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/**
 * POST /api/marketing/send - an offer / ad / news email to confirmed subscribers.
 *   { mode: 'count' | 'test' | 'send', subject, preheader, title, message, ctaLabel?, ctaUrl?, testEmail? }
 *   { mode: 'continue', campaignId }
 *   count    -> how many confirmed subscribers would get it (nothing sent)
 *   test     -> sends only to testEmail (a Honic company address that is a confirmed subscriber)
 *   send     -> saves the campaign and sends the first batch; returns progress
 *   continue -> sends the next batch of a saved campaign (the page repeats this until done)
 * Only confirmed subscribers (status active + confirmed_at); every email has one-click unsubscribe.
 * The message is plain text (paragraphs separated by blank lines), escaped, never raw HTML.
 */
const Message = z.object({
  subject: z.string().trim().min(3).max(120),
  preheader: z.string().trim().max(160).default(''),
  title: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(5000),
  ctaLabel: z.string().trim().max(40).optional(),
  ctaUrl: z.string().trim().url().refine((u) => u.startsWith('https://'), 'Link must start with https://').optional(),
})
const Body = z.discriminatedUnion('mode', [
  Message.extend({ mode: z.literal('count') }),
  Message.extend({ mode: z.literal('test'), testEmail: z.string().trim().email() }),
  Message.extend({ mode: z.literal('send') }),
  z.object({ mode: z.literal('continue'), campaignId: z.string().min(6).max(40) }),
])
type Msg = z.infer<typeof Message>
const COMPANY_DOMAIN = /@honiccompanystore\.com$/i

const build = (m: Msg) => ({
  subject: m.subject, preheader: m.preheader || m.title, title: m.title, text: m.message, ctaLabel: m.ctaLabel, ctaUrl: m.ctaUrl,
  bodyHtml: m.message.split(/\n\s*\n/).map((p) => paragraph(esc(p).replace(/\n/g, '<br>'))).join(''),
})

export const POST = withAdmin(async ({ request, db, user, audit }) => {
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return adminError(parsed.error.issues[0]?.message || 'Check the fields')
  const b = parsed.data

  const audience = async (): Promise<Recipient[]> => {
    const out: Recipient[] = []
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await db.from('newsletter_subscriptions').select('email').eq('status', 'active').not('confirmed_at', 'is', null).order('email').range(from, from + 999)
      if (error) throw new Error('Could not load subscribers')
      out.push(...(data || []).map((s) => ({ id: String(s.email).toLowerCase() })))
      if (!data || data.length < 1000) break
    }
    return out
  }

  if (b.mode === 'count') return adminJson({ recipients: (await audience()).length })

  if (b.mode === 'test') {
    if (!COMPANY_DOMAIN.test(b.testEmail)) return adminError('Test emails go to a @honiccompanystore.com address only')
    // a test still respects consent: the test address must be a confirmed subscriber to receive it
    const r = await sendMarketingEmail(b.testEmail, build(b))
    return adminJson({ sent: r.success && !r.skipped ? 1 : 0, skipped: !!r.skipped, note: r.skipped ? 'The test address is not a confirmed subscriber. Subscribe it in the shop footer and confirm first.' : undefined, error: r.error })
  }

  let campaign
  if (b.mode === 'send') {
    const people = await audience()
    if (!people.length) return adminError('There are no confirmed subscribers yet.')
    const { mode: _mode, ...message } = b
    void _mode
    const id = await createCampaign(db, 'email', message, user.id, people.length)
    await audit('EMAIL_CAMPAIGN_STARTED', { resourceType: 'campaign', resourceId: id, subject: b.subject, recipients: people.length })
    campaign = await loadCampaign(db, id, 'email')
  } else {
    campaign = await loadCampaign(db, b.campaignId, 'email')
    if (!campaign) return adminError('Campaign not found', 404)
    if (campaign.status === 'done') return adminJson({ campaignId: campaign.id, done: true, total: campaign.total, sent: campaign.sent, failed: campaign.failed, skipped: campaign.skipped, remaining: 0 })
  }
  if (!campaign) return adminError('Could not start the campaign', 500)
  if (campaign.payload.design === 'offer') { // designed offer email (started from /api/marketing/offer)
    const p = await runOfferBatch(db, campaign)
    if (p.done) await audit('EMAIL_CAMPAIGN_DONE', { resourceType: 'campaign', resourceId: campaign.id, sent: p.sent, failed: p.failed, skipped: p.skipped })
    return adminJson(p)
  }

  const email = build(Message.parse(campaign.payload))
  const progress = await runBatch(db, campaign, await audience(), async (r) => {
    const res = await sendMarketingEmail(r.id, email)
    return { ok: !!res.success, skipped: !!res.skipped, error: res.error ? String(res.error) : undefined }
  })
  if (progress.done) await audit('EMAIL_CAMPAIGN_DONE', { resourceType: 'campaign', resourceId: campaign.id, sent: progress.sent, failed: progress.failed, skipped: progress.skipped })
  return adminJson(progress)
})
