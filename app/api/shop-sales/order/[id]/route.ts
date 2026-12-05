import { withAdmin, adminJson, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/shop-sales/order/[id] -> an unpaid online order, ready for the shop counter. */
export const GET = withAdmin<{ id: string }>(async ({ db, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return adminError('Order not found', 404)
  const { data: o } = await db.from('orders').select('id, order_number, payment_status, total_amount, delivery_option, shipping_address').eq('id', params.id).maybeSingle()
  if (!o) return adminError('Order not found', 404)
  if (o.payment_status === 'paid') return adminError('This order is already paid.', 409)
  const { data: items, error } = await db.from('order_items').select('product_id, variant_id, product_name, variant_name, quantity, price').eq('order_id', o.id)
  const { data: shop } = await db.from('store_orders').select('no, requests').eq('order_id', o.id).maybeSingle() // made on the customer's phone in the shop
  const requests = ((shop?.requests || []) as { text: string; quantity: number }[])
  if (error || (!items?.length && !requests.length)) return adminError('Could not load the order', 500)
  const { data: products } = items?.length ? await db.from('products').select('id, name, price, stock_quantity, import_china, product_variants(id, variant_name, price, stock_quantity)').in('id', items.map((i) => i.product_id)) : { data: [] }
  const lines = (items || []).flatMap((i) => {
    const p = (products || []).find((x) => x.id === i.product_id)
    if (!p) return []
    const v = p.product_variants.find((x) => x.id === i.variant_id) || p.product_variants.find((x) => x.variant_name === i.variant_name)
    return [{ key: `${p.id}-${v?.id ?? 0}`, product_id: p.id, variant_id: v?.id ?? null, name: p.name, variant: v?.variant_name ?? null, listPrice: Math.round(Number(v?.price ?? p.price) || 0), price: Math.round(Number(i.price)), quantity: i.quantity, stock: p.import_china ? i.quantity : Math.max(0, Number(v?.stock_quantity ?? p.stock_quantity) || 0) }]
  })
  const a = (o.shipping_address || {}) as { fullName?: string; phone?: string }
  return adminJson({
    id: o.id, number: o.order_number, store: shop ? `C-${shop.no}` : null, requests, customer: a.fullName || '', phone: a.phone || '',
    extra: Math.round(Number(o.total_amount) - (items || []).reduce((n, i) => n + i.quantity * Number(i.price), 0)), // delivery fee, or a coupon when below zero
    takeNow: o.delivery_option === 'pickup' && !(products || []).some((p) => p.import_china), lines,
  })
})
