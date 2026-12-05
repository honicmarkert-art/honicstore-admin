import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Body = z.object({
  index: z.number().int().min(0), // which request of the order (its place in the list)
  name: z.string().trim().min(2).max(200),
  price: z.number().int().min(1).max(100_000_000),
  quantity: z.number().int().min(1).max(50),
})

/**
 * POST /api/store-orders/[id]/item -> a customer in the shop asked for something the website does not list,
 * and the shop has it: it becomes a product (hidden from the website until someone completes it) with the
 * price typed at the counter, the pieces in hand are added to its stock, and the request leaves the order.
 * Returns the line for the counter's sale.
 */
export const POST = withAdmin<{ id: string }>(async ({ db, params, request, user, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return adminError('Order not found', 404)
  const { data: s } = await db.from('store_orders').select('no, requests, orders(payment_status)').eq('order_id', params.id).maybeSingle()
  if (!s) return adminError('Order not found', 404)
  if ((s.orders as unknown as { payment_status: string } | null)?.payment_status === 'paid') return adminError('This order is already paid.')
  const requests = (s.requests || []) as { text: string; quantity: number }[]
  if (!requests[b!.index]) return adminError('This item was already priced or removed. Refresh the page.', 409)

  const { data: p, error } = await db.from('products').insert({
    name: b!.name, price: b!.price, original_price: b!.price, is_hidden: true, stock_quantity: 0, in_stock: false, import_china: false,
    description: `Added at the shop counter for in-shop order C-${s.no}. Complete the details and show it on the website when ready.`,
  }).select('id, name').single()
  if (error || !p) { console.error('[store item]', error?.message); return adminError('Could not create the product. Try again.', 500) }
  // the pieces are in the shop: record where they came from, so the sale can take them
  const st = await db.rpc('shop_stock_change', { p_product: p.id, p_variant: null, p_change: b!.quantity, p_reason: 'adjustment', p_ref: `C-${s.no}`, p_note: 'Asked for in the shop; added at the counter', p_cost: null, p_by: user.id })
  if (st.error) console.error('[store item stock]', st.error.message)
  await db.from('store_orders').update({ requests: requests.filter((_, i) => i !== b!.index) }).eq('order_id', params.id)
  await audit('PRODUCT_CREATED', { resourceType: 'product', resourceId: String(p.id), from: `in-shop order C-${s.no}`, hidden: true })
  return adminJson({ line: { product_id: p.id, name: p.name, price: b!.price, quantity: b!.quantity, stock: st.error ? 0 : b!.quantity } })
})
