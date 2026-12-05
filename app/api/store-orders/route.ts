import { withAdmin, adminJson, adminError } from '@/lib/route'
import { tzDay } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type StoreOrder = { // same shape in components/store-queue.tsx
  id: string; code: string; name: string; at: string; total: number
  state: 'unpaid' | 'paid' // paid = by phone, goods not handed over yet
  items: { name: string; option: string | null; quantity: number }[]
  asked: number // items asked for that the counter must price or remove
}

/**
 * GET /api/store-orders -> today's orders made by customers on their phone inside the shop (QR code, /store),
 * that still need the counter: not paid yet, or paid by phone and not handed over. Done ones drop off.
 */
export const GET = withAdmin(async ({ db }) => {
  const { data, error } = await db.from('store_orders')
    .select('order_id, no, name, created_at, handed_at, requests, orders(total_amount, payment_status, payment_method, order_items(product_name, variant_name, quantity))')
    .eq('day', tzDay()).is('removed_at', null).is('handed_at', null).order('no')
  if (error) return adminError('Could not load the orders from the shop floor', 500)
  type Row = { order_id: string; no: number; name: string; created_at: string; requests: unknown[] | null; orders: { total_amount: number; payment_status: string; payment_method: string | null; order_items: { product_name: string; variant_name: string | null; quantity: number }[] } | null }
  const orders: StoreOrder[] = (data as unknown as Row[]).flatMap((r) => {
    const o = r.orders
    if (!o) return []
    const paid = o.payment_status === 'paid'
    if (paid && String(o.payment_method || '').startsWith('shop_')) return [] // sold at the counter: done
    return [{
      id: r.order_id, code: `C-${r.no}`, name: r.name, at: r.created_at, total: Math.round(Number(o.total_amount)), state: paid ? 'paid' : 'unpaid',
      items: o.order_items.map((i) => ({ name: i.product_name, option: i.variant_name, quantity: i.quantity })),
      asked: paid ? 0 : (r.requests || []).length,
    }]
  })
  return adminJson({ orders })
})
