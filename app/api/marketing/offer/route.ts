import { withAdmin, adminJson, adminError } from '@/lib/route'
import { createCampaign, loadCampaign } from '@/lib/campaigns'
import { OfferFields, loadOfferProducts, renderOffer } from '@/lib/offer-email'
import { emailAudience, runOfferBatch } from '@/lib/offer-campaign'
import { sendOfferEmail } from '@/lib/user-email-service'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/**
 * POST /api/marketing/offer - designed offer / ad email (owner only, see lib/roles.ts).
 *   preview  -> the HTML, nothing sent
 *   count    -> how many confirmed subscribers would get it
 *   test     -> one copy marked [Test] to the signed-in admin, another admin, or a confirmed subscriber
 *   send     -> starts the campaign to confirmed subscribers (batches, nobody gets it twice)
 *   continue -> next batch of a started campaign
 */
const Body = z.discriminatedUnion('mode', [
  OfferFields.extend({ mode: z.literal('preview') }),
  OfferFields.extend({ mode: z.literal('count') }),
  OfferFields.extend({ mode: z.literal('test'), testEmail: z.string().trim().toLowerCase().email() }),
  OfferFields.extend({ mode: z.literal('send') }),
  z.object({ mode: z.literal('continue'), campaignId: z.string().min(6).max(40) }),
])

export const POST = withAdmin(async ({ request, db, user, audit }) => {
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const i = parsed.error.issues[0]
    return adminError(i ? `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}` : 'Check the fields')
  }
  const b = parsed.data

  if (b.mode === 'preview') {
    const products = await loadOfferProducts(db, b.productIds)
    const { html } = renderOffer(b, products, { html: 'Subscribers see an <u>Unsubscribe</u> link here.', text: '' })
    return adminJson({ html, products: products.length })
  }
  if (b.mode === 'count') return adminJson({ recipients: (await emailAudience(db)).length })

  if (b.mode === 'test') {
    // only to people who are allowed to get it: the team, or someone who confirmed offers by email
    const own = String(user.email || '').toLowerCase()
    const [{ data: admin }, { data: sub }] = await Promise.all([
      db.from('profiles').select('id').eq('is_admin', true).ilike('email', b.testEmail).limit(1).maybeSingle(),
      db.from('newsletter_subscriptions').select('email').eq('status', 'active').not('confirmed_at', 'is', null).ilike('email', b.testEmail).limit(1).maybeSingle(),
    ])
    if (b.testEmail !== own && !admin && !sub) return adminError('Tests go to your own email, another admin, or a confirmed subscriber. Subscribe this address in the shop footer and confirm it first.')
    const products = await loadOfferProducts(db, b.productIds)
    const r = await sendOfferEmail(b.testEmail, (foot) => renderOffer(b, products, foot), { preview: true })
    await audit('EMAIL_OFFER_TEST', { resourceType: 'campaign', subject: b.subject, to: b.testEmail })
    return adminJson({ sent: r.success ? 1 : 0, error: r.error })
  }

  let campaign
  if (b.mode === 'send') {
    const people = await emailAudience(db)
    if (!people.length) return adminError('There are no confirmed subscribers yet.')
    const { mode: _mode, ...offer } = b
    void _mode
    const id = await createCampaign(db, 'email', offer, user.id, people.length)
    await audit('EMAIL_CAMPAIGN_STARTED', { resourceType: 'campaign', resourceId: id, subject: b.subject, recipients: people.length, design: 'offer' })
    campaign = await loadCampaign(db, id, 'email')
  } else {
    campaign = await loadCampaign(db, b.campaignId, 'email')
    if (!campaign) return adminError('Campaign not found', 404)
    if (campaign.status === 'done') return adminJson({ campaignId: campaign.id, done: true, total: campaign.total, sent: campaign.sent, failed: campaign.failed, skipped: campaign.skipped, remaining: 0 })
  }
  if (!campaign) return adminError('Could not start the campaign', 500)
  const progress = await runOfferBatch(db, campaign)
  if (progress.done) await audit('EMAIL_CAMPAIGN_DONE', { resourceType: 'campaign', resourceId: campaign.id, sent: progress.sent, failed: progress.failed, skipped: progress.skipped })
  return adminJson(progress)
})
