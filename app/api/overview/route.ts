import { withAdmin, adminJson } from '@/lib/route'
import { earnings, ledger } from '@/lib/payouts'
import { loadProjects } from '@/lib/projects-server'
import { OPEN_STAGES } from '@/lib/projects'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/overview -> numbers for the dashboard home. */
export const GET = withAdmin(async ({ db, profile }) => {
  const owner = profile.role === 'owner' // money owed out (payouts, refunds) is shown to owners only
  const now = Date.now()
  const since = (days: number) => new Date(now - days * 86400_000).toISOString()
  const [orders, confirmed, products, profiles, offers, refunds, docs, L, reviews, projects, freight, counter] = await Promise.all([
    db.from('orders').select('id, order_number, created_at, total_amount, payment_status, status, delivery_option, shipping_address').gte('created_at', since(30)).order('created_at', { ascending: false }).limit(2000),
    db.from('confirmed_orders').select('order_id, status'),
    db.from('products').select('id, in_stock, stock_quantity, is_hidden'),
    db.from('profiles').select('id, is_supplier, is_verified, created_at'),
    db.from('price_offers').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    owner ? db.from('orders').select('refund_amount, total_amount').eq('refund_status', 'due') : Promise.resolve({ data: [] as { refund_amount: number | null; total_amount: number | null }[] }),
    // invoices still owed money (not quotations, delivery notes, reports, hidden or void documents)
    db.from('invoices').select('grand_total, payments:payload->payments, scope:payload->>dashboardScope')
      .or('payload->>usageTrackingRecord.is.null,payload->>usageTrackingRecord.eq.false')
      .or('payload->>hiddenFromList.is.null,payload->>hiddenFromList.eq.false')
      .or('payload->>documentKind.is.null,payload->>documentKind.eq.invoice').limit(2000),
    owner ? ledger(db).catch(() => null) : Promise.resolve(null),
    db.from('product_reviews').select('id', { count: 'exact', head: true }).gte('created_at', since(7)),
    loadProjects(db).catch(() => []),
    db.from('orders').select('import_freight_status').in('import_freight_status', ['pending_quote', 'quoted']).eq('payment_status', 'paid').neq('status', 'cancelled'),
    db.from('shop_sales').select('total, created_at, order_id').is('voided_at', null).gte('created_at', since(30)).order('sale_no', { ascending: false }).limit(1000),
  ])
  const liveProjects = projects.filter((p) => p.stage !== 'cancelled')
  const refundRows = refunds.data || []
  const owedRows = (docs.data || []).map((d) => {
    const recs = (d.payments as { records?: { amount?: number }[] } | null)?.records
    const paidSum = Array.isArray(recs) ? recs.reduce((a, r) => a + Number(r?.amount || 0), 0) : 0
    return { due: Math.max(0, Number(d.grand_total || 0) - paidSum), project: d.scope === 'project' }
  }).filter((x) => x.due > 0)
  const owedSum = (project: boolean) => { const r = owedRows.filter((x) => x.project === project); return { count: r.length, amount: Math.round(r.reduce((a, x) => a + x.due, 0)) } }
  const payoutRows = L ? L.sellers.map((sl) => earnings(L, sl).due).filter((d) => d > 0) : []
  const list = orders.data || []
  const confirmedIds = new Set((confirmed.data || []).map((c) => c.order_id))
  const paid = list.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled')
  const sum = (arr: typeof list) => arr.reduce((s, o) => s + (Number(o.total_amount) || 0), 0)
  const inDays = (o: { created_at: string }, d: number) => new Date(o.created_at).getTime() >= now - d * 86400_000

  // sales = online orders + shop counter (an online order paid at the shop is a shop sale)
  const atDesk = new Set((counter.data || []).map((s) => s.order_id))
  const online = paid.filter((o) => !atDesk.has(o.id))
  const shop = (counter.data || []).map((s) => ({ created_at: s.created_at as string, total: Number(s.total) || 0 }))
  const shopSum = (arr: typeof shop) => arr.reduce((n, s) => n + s.total, 0)

  // revenue per day, last 14 days
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * 86400_000)
    const key = d.toISOString().slice(0, 10)
    const dayPaid = online.filter((o) => o.created_at.slice(0, 10) === key)
    const dayShop = shop.filter((s) => s.created_at.slice(0, 10) === key)
    return { date: key, revenue: sum(dayPaid) + shopSum(dayShop), orders: dayPaid.length + dayShop.length }
  })

  const prods = products.data || []
  const people = profiles.data || []
  // staff never see money history: sales figures, the daily chart and amounts owed / received
  if (!owner) {
    days.forEach((d) => { d.revenue = 0 })
    owedRows.length = 0
  }
  const projectMoney = (pick: (p: (typeof liveProjects)[number]) => number) => (owner ? liveProjects.reduce((a, p) => a + pick(p), 0) : 0)
  return adminJson({
    money: owner,
    revenue: !owner ? { today: 0, week: 0, month: 0 } : { today: sum(online.filter((o) => inDays(o, 1))) + shopSum(shop.filter((s) => inDays(s, 1))), week: sum(online.filter((o) => inDays(o, 7))) + shopSum(shop.filter((s) => inDays(s, 7))), month: sum(online) + shopSum(shop) },
    orders: {
      toConfirm: paid.filter((o) => !confirmedIds.has(o.id)).length,
      toShip: (confirmed.data || []).filter((c) => c.status === 'confirmed').length,
      awaitingPayment: list.filter((o) => o.status === 'pending' && o.payment_status !== 'paid').length,
      paidMonth: online.length + shop.length,
    },
    products: { total: prods.length, outOfStock: prods.filter((p) => !p.in_stock || (p.stock_quantity ?? 1) <= 0).length, lowStock: prods.filter((p) => p.in_stock && (p.stock_quantity ?? 99) > 0 && (p.stock_quantity ?? 99) <= 3).length, hidden: prods.filter((p) => p.is_hidden).length },
    people: { customers: people.filter((p) => !p.is_supplier).length, newCustomers: people.filter((p) => !p.is_supplier && new Date(p.created_at).getTime() >= now - 30 * 86400_000).length, sellers: people.filter((p) => p.is_supplier).length, sellersToVerify: people.filter((p) => p.is_supplier && !p.is_verified).length },
    offersWaiting: offers.count || 0,
    newReviews: reviews.count || 0,
    chinaFreight: { toPrice: (freight.data || []).filter((f) => f.import_freight_status === 'pending_quote').length, toCollect: (freight.data || []).filter((f) => f.import_freight_status === 'quoted').length },
    projects: {
      open: liveProjects.filter((p) => OPEN_STAGES.includes(p.stage)).length,
      overdue: liveProjects.filter((p) => p.overdue).length,
      overBudget: liveProjects.filter((p) => p.overBudget).length,
      invoiced: projectMoney((p) => p.money.invoiced),
      received: projectMoney((p) => p.money.received),
      owed: projectMoney((p) => p.money.owed),
      spent: projectMoney((p) => p.money.spentTotal),
      margin: projectMoney((p) => p.money.margin),
    },
    refundsDue: { count: refundRows.length, amount: refundRows.reduce((a, r) => a + Number(r.refund_amount ?? r.total_amount ?? 0), 0) },
    payoutsDue: { sellers: payoutRows.length, amount: Math.round(payoutRows.reduce((a, d) => a + d, 0)) },
    invoicesOwed: owedSum(false),
    projectInvoicesOwed: owedSum(true),
    days: owner ? days : [],
    recent: list.slice(0, 8).map((o) => ({ id: o.id, orderNumber: o.order_number, createdAt: o.created_at, total: owner ? Number(o.total_amount) || 0 : null, paymentStatus: o.payment_status, status: o.status, confirmed: confirmedIds.has(o.id), customer: (o.shipping_address as { fullName?: string } | null)?.fullName || '' })),
  })
})
