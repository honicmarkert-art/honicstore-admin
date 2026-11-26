import { withAdmin, adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/overview -> numbers for the dashboard home. */
export const GET = withAdmin(async ({ db }) => {
  const now = Date.now()
  const since = (days: number) => new Date(now - days * 86400_000).toISOString()
  const [orders, confirmed, products, profiles, offers] = await Promise.all([
    db.from('orders').select('id, order_number, created_at, total_amount, payment_status, status, delivery_option, shipping_address').gte('created_at', since(30)).order('created_at', { ascending: false }).limit(2000),
    db.from('confirmed_orders').select('order_id, status'),
    db.from('products').select('id, in_stock, stock_quantity, is_hidden'),
    db.from('profiles').select('id, is_supplier, is_verified, created_at'),
    db.from('price_offers').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ])
  const list = orders.data || []
  const confirmedIds = new Set((confirmed.data || []).map((c) => c.order_id))
  const paid = list.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled')
  const sum = (arr: typeof list) => arr.reduce((s, o) => s + (Number(o.total_amount) || 0), 0)
  const inDays = (o: { created_at: string }, d: number) => new Date(o.created_at).getTime() >= now - d * 86400_000

  // revenue per day, last 14 days
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * 86400_000)
    const key = d.toISOString().slice(0, 10)
    const dayPaid = paid.filter((o) => o.created_at.slice(0, 10) === key)
    return { date: key, revenue: sum(dayPaid), orders: dayPaid.length }
  })

  const prods = products.data || []
  const people = profiles.data || []
  return adminJson({
    revenue: { today: sum(paid.filter((o) => inDays(o, 1))), week: sum(paid.filter((o) => inDays(o, 7))), month: sum(paid) },
    orders: {
      toConfirm: paid.filter((o) => !confirmedIds.has(o.id)).length,
      toShip: (confirmed.data || []).filter((c) => c.status === 'confirmed').length,
      awaitingPayment: list.filter((o) => o.status === 'pending' && o.payment_status !== 'paid').length,
      paidMonth: paid.length,
    },
    products: { total: prods.length, outOfStock: prods.filter((p) => !p.in_stock || (p.stock_quantity ?? 1) <= 0).length, lowStock: prods.filter((p) => p.in_stock && (p.stock_quantity ?? 99) > 0 && (p.stock_quantity ?? 99) <= 3).length, hidden: prods.filter((p) => p.is_hidden).length },
    people: { customers: people.filter((p) => !p.is_supplier).length, newCustomers: people.filter((p) => !p.is_supplier && new Date(p.created_at).getTime() >= now - 30 * 86400_000).length, sellers: people.filter((p) => p.is_supplier).length, sellersToVerify: people.filter((p) => p.is_supplier && !p.is_verified).length },
    offersWaiting: offers.count || 0,
    days,
    recent: list.slice(0, 8).map((o) => ({ id: o.id, orderNumber: o.order_number, createdAt: o.created_at, total: Number(o.total_amount) || 0, paymentStatus: o.payment_status, status: o.status, confirmed: confirmedIds.has(o.id), customer: (o.shipping_address as { fullName?: string } | null)?.fullName || '' })),
  })
})
