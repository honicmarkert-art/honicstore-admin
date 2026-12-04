import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { PAID_VIA, productCosts } from '@/lib/shop-money'
import { splitTransport } from '@/lib/transport-split'
import { tzDay } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Body = z.object({
  id: z.string().uuid(), // made by the page: sending the same payment again never saves it twice
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date'),
  amount: z.number().int().positive('Enter the amount').max(10_000_000_000),
  paid_via: z.enum(Object.keys(PAID_VIA) as [string, ...string[]]),
  supplier: z.string().trim().max(120).optional(),
  same_delivery: z.boolean(),
  split: z.enum(['value', 'pieces']),
  items: z.array(z.object({ product_id: z.number().int().positive(), quantity: z.number().int().positive('Enter the pieces').max(1_000_000) })).min(1, 'Choose the products').max(1000),
})

/** POST /api/shop-money/costs/transport -> one transport payment shared over the products it brought (owners only). */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  if (b!.spent_on > tzDay()) return adminError('The date cannot be in the future.')
  const costs = await productCosts(db)
  const lines = b!.items.map((i) => ({ ...i, buying: costs.get(i.product_id)?.buying ?? null }))
  if (b!.split === 'value' && lines.some((l) => !l.buying)) return adminError('Some products have no buying price. Share by pieces, or fill in their buying prices first.')
  const shares = splitTransport(b!.amount, lines, b!.split)
  const { error } = await db.rpc('shop_transport_add', {
    p_id: b!.id, p_spent_on: b!.spent_on, p_amount: b!.amount, p_paid_via: b!.paid_via, p_supplier: b!.supplier || null,
    p_note: `For ${lines.length} product${lines.length === 1 ? '' : 's'}`, p_adds: b!.same_delivery,
    p_items: lines.map((l, i) => ({ product_id: l.product_id, quantity: l.quantity, amount: shares[i] })), p_by: user.id,
  })
  if (error) { console.error('[stock transport]', error.message); return adminError('Could not save the transport. Nothing was changed; try again.', 500) }
  await audit('STOCK_TRANSPORT_ADDED', { resourceType: 'shop_expense', resourceId: b!.id, amount: b!.amount, products: lines.length })
  return adminJson({ ok: true })
})
