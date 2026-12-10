import { withAdmin, adminJson } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { tzDay } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/orders?view=to_confirm|to_ship|on_the_way|done|unpaid|cancelled|all&q=&page=
 * Shop counter sales are in the same list. "stage" combines payment, confirmation and delivery into one simple word for the team.
 */
const PAGE = 30

export const GET = withAdmin(async ({ db, request, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  const sp = request.nextUrl.searchParams
  const view = sp.get('view') || 'all'
  const q = (sp.get('q') || '').trim()
  const page = Math.max(1, Number(sp.get('page')) || 1)

  // every order is read, so the numbers on the tabs stay right whichever tab is open
  const find = (from: number) => {
    const query = db.from('orders').select('id, order_number, created_at, total_amount, payment_status, status, delivery_option, shipping_address, refund_status').order('created_at', { ascending: false }).order('id')
    const s = q.replace(/[%,()]/g, '').replace(/^(\+?255|0)(?=\d{3})/, '') // 0627… also finds +255627…
    return (q ? query.or(`order_number.ilike.%${s}%,shipping_address->>phone.ilike.%${s}%,shipping_address->>fullName.ilike.%${s}%`) : query).range(from, from + 999)
  }
  const data: NonNullable<Awaited<ReturnType<typeof find>>['data']> = []
  for (let more = true; more;) {
    const r = await find(data.length)
    if (r.error) return adminJson({ error: 'Could not load orders' }, 500)
    data.push(...r.data); more = r.data.length === 1000
  }
  const parts = Array.from({ length: Math.ceil(data.length / 150) }, (_, i) => data.slice(i * 150, (i + 1) * 150).map((o) => o.id))
  const conf = await Promise.all(parts.map((ids) => db.from('confirmed_orders').select('order_id, status').in('order_id', ids)))
  if (conf.some((c) => c.error)) return adminJson({ error: 'Could not load orders' }, 500)
  const confBy = new Map(conf.flatMap((c) => c.data || []).map((c) => [c.order_id, c.status as string]))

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
  let salesQuery = db.from('shop_sales').select('id, sale_no, total, created_at, voided_at, order_id').order('sale_no', { ascending: false })
  const saleNo = /^s-?(\d{1,9})$/i.exec(q)?.[1]
  if (saleNo) salesQuery = salesQuery.eq('sale_no', Number(saleNo))
  const { data: sales, error: salesError } = q && !saleNo ? { data: [], error: null } : await salesQuery.limit(1000)
  if (salesError) return adminJson({ error: 'Could not load the shop sales' }, 500)
  const atDesk = new Map((sales || []).filter((s) => s.order_id && !s.voided_at).map((s) => [s.order_id as string, s.sale_no as number]))
  const shopRows = (sales || []).filter((s) => !s.order_id).map((s) => ({
    id: s.id as string, saleDay: tzDay(s.created_at as string) as string | null, deskSale: null as number | null, orderNumber: `S-${s.sale_no}`, createdAt: s.created_at, total: Number(s.total) || 0,
    paymentStatus: 'paid', status: s.voided_at ? 'cancelled' : 'picked_up', stage: s.voided_at ? 'cancelled' : 'done', delivery: 'shop',
    customer: '', phone: '', city: '', refund: null as string | null,
  }))
  const rows = data.map((o) => ({
    saleDay: null as string | null, deskSale: atDesk.get(o.id) ?? null,
    id: o.id, orderNumber: o.order_number, createdAt: o.created_at, total: Number(o.total_amount) || 0,
    paymentStatus: o.payment_status, status: confBy.get(o.id) || o.status, stage: stage(o), delivery: o.delivery_option,
    customer: (o.shipping_address as { fullName?: string } | null)?.fullName || '', phone: (o.shipping_address as { phone?: string } | null)?.phone || '',
    city: (o.shipping_address as { city?: string; region?: string } | null)?.city || (o.shipping_address as { region?: string } | null)?.region || '',
    refund: (o.refund_status as string | null) || null,
  })).concat(shopRows).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const filtered = view === 'all' ? rows : rows.filter((r) => (view === 'refunds' ? r.refund === 'due' : r.stage === view))
  const counts = rows.reduce<Record<string, number>>((acc, r) => { acc[r.stage] = (acc[r.stage] || 0) + 1; return acc }, {})
  // refunds due are counted on their own (those orders are also in "cancelled")
  counts.refunds = rows.filter((r) => r.refund === 'due').length
  // what was bought, for the orders on this page
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE)
  const idsOf = (shop: boolean) => shown.filter((r) => !!r.saleDay === shop).map((r) => r.id)
  const [a, b] = await Promise.all([
    db.from('order_items').select('order_id, product_name, quantity').in('order_id', idsOf(false)),
    db.from('shop_sale_items').select('sale_id, product_name, quantity').in('sale_id', idsOf(true)),
  ])
  const items = new Map<string, { name: string; quantity: number }[]>()
  for (const i of [...(a.data || []).map((x) => ({ id: x.order_id, ...x })), ...(b.data || []).map((x) => ({ id: x.sale_id, ...x }))]) items.set(i.id, [...(items.get(i.id) || []), { name: i.product_name || 'Product', quantity: i.quantity }])
  const list = shown.map((r) => ({ ...r, items: items.get(r.id) || [] }))
  return adminJson({ orders: staff ? blankMoney(list) : list, total: filtered.length, page, pageSize: PAGE, counts })
})
