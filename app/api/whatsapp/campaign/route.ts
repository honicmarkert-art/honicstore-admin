import { withAdmin, adminJson, adminError } from '@/lib/route'
import { listTemplates, placeholderCount, sendTemplate, waPhone, whatsappEnabled } from '@/lib/whatsapp'
import { createCampaign, loadCampaign, runBatch, type Recipient } from '@/lib/campaigns'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/**
 * POST /api/whatsapp/campaign - an offer / ad / news message with an APPROVED MARKETING template, only
 * to customers who opted in to WhatsApp offers (STOP removes them automatically).
 *   { mode: 'count' | 'test' | 'send', template, body: string[], header?: url, button?: string, testPhone? }
 *   { mode: 'continue', campaignId }
 * "{name}" in any value becomes the customer's first name. Sent in batches (see lib/campaigns.ts):
 * nobody gets the same campaign twice, and a stopped send can be continued.
 */
const Message = z.object({
  template: z.string().min(1).max(512),
  body: z.array(z.string().max(1000)).max(20).default([]),
  header: z.string().url().refine((u) => u.startsWith('https://'), 'Use an https link').optional().or(z.literal('')),
  button: z.string().max(500).optional().default(''),
})
const Body = z.discriminatedUnion('mode', [
  Message.extend({ mode: z.literal('count') }),
  Message.extend({ mode: z.literal('test'), testPhone: z.string().max(20) }),
  Message.extend({ mode: z.literal('send') }),
  z.object({ mode: z.literal('continue'), campaignId: z.string().min(6).max(40) }),
])
type Msg = z.infer<typeof Message>

/** Checks the template with Meta and returns a builder for each person's message. */
async function prepare(m: Msg): Promise<{ error: string } | { name: string; build: (first: string) => Record<string, unknown>[] }> {
  const { templates, error } = await listTemplates()
  const t = templates.find((x) => x.name === m.template)
  if (!t) return { error: error || 'Template not found in WhatsApp Manager' }
  if (t.category !== 'MARKETING') return { error: 'Campaigns must use a MARKETING template.' }
  if (t.status !== 'APPROVED') return { error: `Template is ${t.status}, not approved yet.` }
  const need = placeholderCount(t.components.find((c) => c.type === 'BODY')?.text)
  if (m.body.filter((x) => x.trim()).length < need) return { error: `Fill all ${need} text fields.` }
  const header = t.components.find((c) => c.type === 'HEADER')
  const media = header?.format && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(header.format) ? header.format.toLowerCase() : null
  if (media && !m.header) return { error: `This template needs a ${media} link.` }
  const urlButton = t.components.find((c) => c.type === 'BUTTONS')?.buttons?.findIndex((x) => x.type === 'URL' && /\{\{1\}\}/.test(x.url || ''))
  return {
    name: t.name,
    build: (first: string) => {
      const fill = (v: string) => v.replace(/\{name\}/gi, first || 'Mteja')
      const c: Record<string, unknown>[] = []
      if (media) c.push({ type: 'header', parameters: [{ type: media, [media]: { link: m.header } }] })
      if (need) c.push({ type: 'body', parameters: m.body.slice(0, need).map((v) => ({ type: 'text', text: fill(v) })) })
      if (urlButton != null && urlButton >= 0) c.push({ type: 'button', sub_type: 'url', index: String(urlButton), parameters: [{ type: 'text', text: fill(m.button || '') }] })
      return c
    },
  }
}

export const POST = withAdmin(async ({ request, db, user, audit }) => {
  if (!whatsappEnabled()) return adminError('WhatsApp is not set up yet (add the API keys).')
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return adminError(parsed.error.issues[0]?.message || 'Check the fields')
  const b = parsed.data

  const audience = async (): Promise<Recipient[]> => {
    const out: Recipient[] = []
    for (let from = 0; from < 20000; from += 1000) {
      const { data } = await db.from('whatsapp_contacts').select('phone, name').eq('marketing_opt_in', true).order('phone').range(from, from + 999)
      out.push(...(data || []).map((c) => ({ id: String(c.phone), name: c.name as string | null })))
      if (!data || data.length < 1000) break
    }
    return out
  }

  if (b.mode === 'count') return adminJson({ recipients: (await audience()).length })

  let campaign
  let message: Msg
  if (b.mode === 'continue') {
    campaign = await loadCampaign(db, b.campaignId, 'whatsapp')
    if (!campaign) return adminError('Campaign not found', 404)
    if (campaign.status === 'done') return adminJson({ campaignId: campaign.id, done: true, total: campaign.total, sent: campaign.sent, failed: campaign.failed, skipped: campaign.skipped, remaining: 0 })
    message = Message.parse(campaign.payload)
  } else {
    const { mode: _m, ...rest } = b
    void _m
    message = Message.parse(rest)
  }
  const prep = await prepare(message)
  if ('error' in prep) return adminError(prep.error)

  if (b.mode === 'test') {
    const phone = waPhone(b.testPhone)
    if (!phone) return adminError('Enter a valid test phone number')
    const r = await sendTemplate(phone, prep.name, prep.build('Test'), { kind: 'campaign_test', ref: 'test' })
    return adminJson({ sent: r.ok ? 1 : 0, error: r.error })
  }

  if (b.mode === 'send') {
    const people = await audience()
    if (!people.length) return adminError('Nobody has opted in to WhatsApp offers yet.')
    const id = await createCampaign(db, 'whatsapp', message, user.id, people.length)
    await audit('WHATSAPP_CAMPAIGN_STARTED', { resourceType: 'campaign', resourceId: id, template: prep.name, recipients: people.length })
    campaign = await loadCampaign(db, id, 'whatsapp')
  }
  if (!campaign) return adminError('Could not start the campaign', 500)

  const progress = await runBatch(db, campaign, await audience(), async (r) => {
    const res = await sendTemplate(r.id, prep.name, prep.build(String(r.name || '').split(/\s+/)[0]), { kind: 'campaign', ref: campaign!.id })
    return { ok: res.ok, error: res.error }
  })
  if (progress.done) await audit('WHATSAPP_CAMPAIGN_DONE', { resourceType: 'campaign', resourceId: campaign.id, sent: progress.sent, failed: progress.failed })
  return adminJson(progress)
})
