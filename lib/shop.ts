/**
 * Talking to the shop app (server only).
 *
 * The admin app and the shop share one database, but each app caches its own pages. After a change
 * that shoppers see (products, categories, banners, reviews) the admin asks the shop to refresh those
 * pages through a private endpoint protected by a shared secret (SHOP_REVALIDATE_SECRET, the same
 * value in both apps). It runs after the admin response is sent (next/server `after`), so it never
 * slows or blocks the admin action; if the shop can't be reached, pages refresh on their normal timer.
 */
import { after } from 'next/server'
import { logger } from '@/lib/logger'

export const SHOP_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')

async function send(paths: string[]) {
  const secret = process.env.SHOP_REVALIDATE_SECRET
  if (!secret) return
  try {
    const res = await fetch(`${SHOP_URL}/api/internal/revalidate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) logger.warn(`Shop refresh failed: ${res.status}`)
  } catch (e) {
    logger.warn('Shop refresh unreachable:', e instanceof Error ? e.message : e)
  }
}

/** Ask the shop to refresh one page, e.g. revalidateShop('/products'). Call inside a route handler. */
export function revalidateShop(path: string) {
  if (!/^\/[A-Za-z0-9/_\-.%]*$/.test(path)) return
  after(() => send([path]))
}
