/**
 * Sending a designed offer email to confirmed subscribers in batches (lib/campaigns.ts).
 * Used by /api/marketing/offer and, for "continue" from the campaign history, by /api/marketing/send.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { runBatch, type Campaign, type Recipient } from '@/lib/campaigns'
import { OfferFields, loadOfferProducts, renderOffer } from '@/lib/offer-email'
import { sendOfferEmail } from '@/lib/user-email-service'

/** Confirmed newsletter subscribers (the only people who get offers by email). */
export async function emailAudience(db: SupabaseClient): Promise<Recipient[]> {
  const out: Recipient[] = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await db.from('newsletter_subscriptions').select('email').eq('status', 'active').not('confirmed_at', 'is', null).order('email').range(from, from + 999)
    if (error) throw new Error('Could not load subscribers')
    out.push(...(data || []).map((s) => ({ id: String(s.email).toLowerCase() })))
    if (!data || data.length < 1000) break
  }
  return out
}

export async function runOfferBatch(db: SupabaseClient, campaign: Campaign) {
  const offer = OfferFields.parse(campaign.payload)
  const products = await loadOfferProducts(db, offer.productIds) // prices as they are now, once per batch
  return runBatch(db, campaign, await emailAudience(db), async (r) => {
    const res = await sendOfferEmail(r.id, (foot) => renderOffer(offer, products, foot))
    return { ok: !!res.success, skipped: !!res.skipped, error: res.error ? String(res.error) : undefined }
  })
}
