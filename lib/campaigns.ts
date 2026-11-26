/**
 * Marketing campaigns (email / WhatsApp) sent in small batches (server only).
 *
 * The message is saved once in marketing_campaigns. Each person gets a row in
 * marketing_campaign_recipients (primary key campaign + recipient). The row is written BEFORE sending:
 *   - a second runner (double click, two tabs) cannot claim the same person, so nobody gets it twice;
 *   - if a request stops half-way (time limit, closed tab), "continue" sends only to people without a
 *     row yet.
 * A person whose row says "sending" while the server stopped is treated as not delivered and is never
 * retried automatically (at most once).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@/lib/logger'

export type Channel = 'email' | 'whatsapp'
export type Recipient = { id: string; name?: string | null }
export type SendResult = { ok: boolean; skipped?: boolean; error?: string }
export type Campaign = { id: string; channel: Channel; payload: Record<string, unknown>; status: 'sending' | 'done'; total: number; sent: number; failed: number; skipped: number; created_at: string; finished_at: string | null }
export type Progress = { campaignId: string; done: boolean; total: number; sent: number; failed: number; skipped: number; remaining: number }

const BATCH_MS = 50_000 // keep each request short; the page calls "continue" until done
const PAUSE_MS = 120    // stay well under provider rate limits

export const newCampaignId = (channel: Channel) => `${channel === 'email' ? 'E' : 'W'}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`

export async function createCampaign(db: SupabaseClient, channel: Channel, payload: Record<string, unknown>, userId: string, total: number): Promise<string> {
  const id = newCampaignId(channel)
  const { error } = await db.from('marketing_campaigns').insert({ id, channel, payload, total, created_by: userId })
  if (error) throw new Error('Could not start the campaign')
  return id
}

export async function loadCampaign(db: SupabaseClient, id: string, channel: Channel): Promise<Campaign | null> {
  if (!/^[EW][A-Z0-9]{6,20}$/.test(id)) return null
  const { data } = await db.from('marketing_campaigns').select('*').eq('id', id).eq('channel', channel).maybeSingle()
  return (data as Campaign) || null
}

export async function recentCampaigns(db: SupabaseClient, channel: Channel, limit = 8): Promise<Campaign[]> {
  const { data } = await db.from('marketing_campaigns').select('id, channel, payload, status, total, sent, failed, skipped, created_at, finished_at').eq('channel', channel).order('created_at', { ascending: false }).limit(limit)
  return (data as Campaign[]) || []
}

/** Send to everyone in `audience` who has no row for this campaign yet, until the time budget ends. */
export async function runBatch(db: SupabaseClient, campaign: Campaign, audience: Recipient[], sendOne: (r: Recipient) => Promise<SendResult>): Promise<Progress> {
  const started = Date.now()
  const handled = new Set<string>()
  // everyone already claimed in earlier batches (paged: Supabase returns at most 1000 rows per call)
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('marketing_campaign_recipients').select('recipient').eq('campaign_id', campaign.id).range(from, from + 999)
    for (const r of data || []) handled.add(r.recipient)
    if (!data || data.length < 1000) break
  }
  const todo = audience.filter((r) => !handled.has(r.id))
  let sent = 0, failed = 0, skipped = 0, processed = 0

  for (const r of todo) {
    if (Date.now() - started > BATCH_MS) break
    // claim first; a conflict means another runner has this person
    const claim = await db.from('marketing_campaign_recipients').insert({ campaign_id: campaign.id, recipient: r.id, status: 'sending' })
    processed++
    if (claim.error) continue
    let res: SendResult
    try { res = await sendOne(r) } catch (e) { res = { ok: false, error: e instanceof Error ? e.message : 'send failed' } }
    const status = res.skipped ? 'skipped' : res.ok ? 'sent' : 'failed'
    if (status === 'sent') sent++; else if (status === 'skipped') skipped++; else failed++
    await db.from('marketing_campaign_recipients').update({ status, error: res.error ? String(res.error).slice(0, 300) : null }).eq('campaign_id', campaign.id).eq('recipient', r.id)
    await new Promise((z) => setTimeout(z, PAUSE_MS))
  }

  const remaining = Math.max(0, todo.length - processed)
  const totals = { sent: campaign.sent + sent, failed: campaign.failed + failed, skipped: campaign.skipped + skipped }
  const done = remaining === 0
  const total = handled.size + todo.length
  const { error } = await db.from('marketing_campaigns').update({ ...totals, total, ...(done ? { status: 'done', finished_at: new Date().toISOString() } : {}) }).eq('id', campaign.id)
  if (error) logger.error(`Campaign ${campaign.id} totals:`, error.message)
  return { campaignId: campaign.id, done, total, ...totals, remaining }
}
