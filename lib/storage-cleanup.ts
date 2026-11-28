/**
 * Free storage when an admin removes a picture from a product. A file is deleted only when:
 *  - it is in one of the shop's own picture buckets (never an outside link), and
 *  - no product, product option or other product still uses the same link (duplicated products share
 *    their pictures, so a shared file stays).
 * Failures are ignored: a leftover file only costs storage, a wrong delete would break a product.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@/lib/logger'

const BUCKETS = ['product-images', 'variant-images', 'specification-images']

/** bucket + path of a public Supabase storage link of this project, or null */
function storageObject(url: string): { bucket: string; path: string } | null {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')
  if (!base || !url.startsWith(`${base}/storage/v1/object/public/`)) return null
  const rest = url.slice(`${base}/storage/v1/object/public/`.length).split('?')[0]
  const slash = rest.indexOf('/')
  const bucket = rest.slice(0, slash)
  const path = decodeURIComponent(rest.slice(slash + 1))
  return BUCKETS.includes(bucket) && path && !path.includes('..') ? { bucket, path } : null
}

async function stillUsed(db: SupabaseClient, url: string): Promise<boolean> {
  // fetch one matching row (count-only requests come back empty for JSON columns)
  const checks = await Promise.all([
    db.from('products').select('id').eq('image', url).limit(1),
    db.from('products').select('id').contains('gallery', [url]).limit(1),
    db.from('products').select('id').filter('specification_images', 'cs', JSON.stringify([url])).limit(1),
    db.from('products').select('id').filter('variant_images', 'cs', JSON.stringify([{ imageUrl: url }])).limit(1),
    db.from('product_variants').select('id').eq('image', url).limit(1),
  ])
  // if a check fails, treat the picture as used (keep it)
  return checks.some((c) => c.error || !Array.isArray(c.data) || c.data.length > 0)
}

/** Call AFTER the product was saved, with every picture link it had before and has now. */
export async function deleteUnusedPictures(db: SupabaseClient, before: string[], after: string[]): Promise<number> {
  const keep = new Set(after)
  const removed = [...new Set(before)].filter((u) => u && !keep.has(u)).slice(0, 40)
  let deleted = 0
  for (const url of removed) {
    const obj = storageObject(url)
    if (!obj) continue
    try {
      if (await stillUsed(db, url)) continue
      const { error } = await db.storage.from(obj.bucket).remove([obj.path])
      if (!error) deleted++
    } catch (error) {
      logger.error('Picture cleanup failed', error)
    }
  }
  return deleted
}

/** Every picture link stored on a product row. */
export function productPictures(row: { image?: string | null; gallery?: string[] | null; specification_images?: unknown; variant_images?: unknown } | null | undefined): string[] {
  if (!row) return []
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => (typeof x === 'string' ? x : (x as { imageUrl?: string })?.imageUrl || '')).filter(Boolean)
  return [row.image || '', ...(row.gallery || []), ...list(row.specification_images), ...list(row.variant_images)].filter(Boolean)
}
