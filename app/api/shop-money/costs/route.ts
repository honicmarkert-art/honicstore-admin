import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { costList, saveBuyingPrice } from '@/lib/shop-money'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/** GET /api/shop-money/costs -> own products with buying price, transport, price and profit (owners only). */
export const GET = withAdmin(async ({ db }) => {
  try { return adminJson({ products: await costList(db) }) } catch { return adminError('Could not load the product costs', 500) }
})

/** PATCH /api/shop-money/costs { product_id, buying } -> save one buying price (owners only). */
export const PATCH = withAdmin(async ({ db, request, audit }) => {
  const [b, err] = await readBody(request, z.object({ product_id: z.number().int().positive(), buying: z.number().min(0).max(1_000_000_000).nullable() }))
  if (err) return err
  const { error } = await saveBuyingPrice(db, b!.product_id, b!.buying)
  if (error) return adminError('Could not save the buying price', 500)
  await audit('BUYING_PRICE_SAVED', { resourceType: 'product', resourceId: b!.product_id, buying: b!.buying })
  return adminJson({ ok: true })
})
