import { withAdmin, adminJson } from '@/lib/route'
import { tzDay } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/orders?view=to_confirm|to_ship|on_the_way|done|unpaid|cancelled|all&q=&page=
 * Shop counter sales are in the same list. "stage" combines payment, confirmation and delivery into one simple word for the team.
 */
const PAGE = 30

export const GET = withAdmin(async ({ db, request }) => {
  const sp = request.nextUrl.searchParams
  const view = sp.get('view') || 'all'
  const q = (sp.get('q') || '').trim()
  const page = Math.max(1, Number(sp.get('page')) || 1)

  let query = db.from('orders').select('id, order_number, reference_id, created_at, total_amount, payment_status, status, delivery_option, shipping_address, refund_status, order_items(count)', { count: 'exact' }).order('created_at', { ascending: false })
  if (q) query = query.or(`order_number.ilike.%${q.replace(/[%,()]/g, '')}%,shipping_address->>phone.ilike.%${q.replace(/[%,()]/g, '')}%,shipping_address->>fullName.ilike.%${q.replace(/[%,()]/g, '')}%`)
  if (view === 'unpaid') query = query.neq('payment_status', 'paid').neq('status', 'cancelled')
  if (view === 'cancelled') query = query.eq('status', 'cancelled')
  if (view === 'refunds') query = query.eq('refund_status', 'due')
  if (['to_confirm', 'to_ship', 'on_the_way', 'done'].includes(view)) query = query.eq('payment_status', 'paid').neq('status', 'cancelled')

  const { data, error, count } = await query.range(0, 999)
  if (error) return adminJson({ error: 'Could not load orders' }, 500)
  const ids = (data || []).map((o) => o.id)
  const { data: conf } = ids.length ? await db.from('confirmed_orders').select('order_id, status').in('order_id', ids) : { data: [] }
  const confBy = new Map((conf || []).map((c) => [c.order_id, c.status as string]))

  const stage = (o: { id: string; payment_status: string; status: string }) => {
    if (o.status === 'cancelled') return 'cancelled'
    if (o.payment_status !== 'paid') return 'unpaid'
    const c = confBy.get(o.id)
    if (!c) return 'to_confirm'
    if (c === 'confirmed') return 'to_ship'
    if (c === 'shipped' || c === 'ready_for_pickup') return 'on_the_way'
    return 'done'
  }
  // shop counter sales (an online order paid at the desk is already in the list as that order)
  let salesQuery = db.from('shop_sales').select('id, sale_no, total, created_at, voided_at, order_id, shop_sale_items(count)').order('sale_no', { ascending: false })
  const saleNo = /^s-?(\d{1,9})$/i.exec(q)?.[1]
  if (saleNo) salesQuery = salesQuery.eq('sale_no', Number(saleNo))
  const { data: sales, error: salesError } = q && !saleNo ? { data: [], error: null } : await salesQuery.limit(1000)
  if (salesError) return adminJson({ error: 'Could not load the shop sales' }, 500)
  const atDesk = new Map((sales || []).filter((s) => s.order_id && !s.voided_at).map((s) => [s.order_id as string, s.sale_no as number]))
  const shopRows = (sales || []).filter((s) => !s.order_id).map((s) => ({
    id: s.id as string, saleDay: tzDay(s.created_at as string) as string | null, deskSale: null as number | null, orderNumber: `S-${s.sale_no}`, createdAt: s.created_at, total: Number(s.total) || 0,
    paymentStatus: 'paid', status: s.voided_at ? 'cancelled' : 'picked_up', stage: s.voided_at ? 'cancelled' : 'done', delivery: 'shop',
    customer: '', phone: '', city: '', refund: null as string | null, items: (s.shop_sale_items as unknown as { count: number }[])?.[0]?.count || 0,
  }))
  const rows = (data || []).map((o) => ({
    saleDay: null as string | null, deskSale: atDesk.get(o.id) ?? null,
    id: o.id, orderNumber: o.order_number, createdAt: o.created_at, total: Number(o.total_amount) || 0,
    paymentStatus: o.payment_status, status: confBy.get(o.id) || o.status, stage: stage(o), delivery: o.delivery_option,
    customer: (o.shipping_address as { fullName?: string } | null)?.fullName || '', phone: (o.shipping_address as { phone?: string } | null)?.phone || '',
    city: (o.shipping_address as { city?: string; region?: string } | null)?.city || (o.shipping_address as { region?: string } | null)?.region || '',
    refund: (o.refund_status as string | null) || null,
    items: (o.order_items as unknown as { count: number }[])?.[0]?.count || 0,
  })).concat(view === 'refunds' ? [] : shopRows).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const filtered = view === 'all' || view === 'refunds' ? rows : rows.filter((r) => r.stage === view)
  const counts = rows.reduce<Record<string, number>>((acc, r) => { acc[r.stage] = (acc[r.stage] || 0) + 1; return acc }, {})
  // refunds due are counted on their own (those orders are also in "cancelled")
  const { count: refunds } = await db.from('orders').select('id', { count: 'exact', head: true }).eq('refund_status', 'due')
  counts.refunds = refunds || 0
  return adminJson({ orders: filtered.slice((page - 1) * PAGE, page * PAGE), total: filtered.length, page, pageSize: PAGE, counts, scanned: count })
})
