import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { shopStock } from '@/lib/shop-money'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/shop-money/stock -> stock value, low stock, recent stock history (owners only). */
export const GET = withAdmin(async ({ db }) => {
  try { return adminJson(await shopStock(db)) } catch { return adminError('Could not load stock', 500) }
})

/** POST /api/shop-money/stock { product_id, variant_id?, change, reason, note } -> count / return correction (owners only). */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, z.object({
    product_id: z.number().int().positive(), variant_id: z.number().int().positive().optional().nullable(),
    change: z.number().int().refine((n) => n !== 0, 'Enter how many pieces to add or remove').refine((n) => Math.abs(n) <= 100000, 'Too many'),
    reason: z.enum(['adjustment', 'return']), note: z.string().trim().min(3, 'Say why (e.g. counted, damaged)').max(300),
  }))
  if (err) return err
  const r = await db.rpc('shop_stock_change', { p_product: b!.product_id, p_variant: b!.variant_id || null, p_change: b!.change, p_reason: b!.reason, p_ref: null, p_note: b!.note, p_cost: null, p_by: user.id })
  if (r.error) return adminError('Could not change the stock', 500)
  await audit('STOCK_ADJUSTED', { resourceType: 'product', resourceId: b!.product_id, change: b!.change, reason: b!.reason })
  return adminJson({ stockAfter: r.data })
})
