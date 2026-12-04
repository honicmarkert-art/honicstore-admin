/**
 * Shop money: online orders and shop counter sales together (never Honic Projects or company invoices). Server only.
 * Months are Tanzania time. Two views:
 *  Cash flow: money in  = customer payments for orders + shop counter sales + China shipping collected on arrival
 *             money out = refunds sent + payouts to sellers + every expense (stock buying included)
 *             (a cancelled order is not a sale: its money came in, and goes out again as a refund)
 *  Profit:    own products sold + delivery charged less discounts + commission on sellers' sales + China shipping collected
 *             - cost of the own products sold (buying price + transport) - running expenses (all but
 *             stock buying and its transport, which are counted when the goods are sold)
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { honicSellerIds } from '@/lib/honic'

export const EXPENSE_CATEGORIES = {
  stock: 'Stock bought', stock_transport: 'Transport of stock', china_freight: 'China freight & customs', delivery: 'Delivery & bodaboda', packaging: 'Packaging',
  ads: 'Ads & marketing', payment_fees: 'Mobile money & bank fees', salaries: 'Salaries & wages', rent: 'Rent',
  utilities: 'Electricity, water & internet', other: 'Other',
} as const
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES
export const PAID_VIA = { cash: 'Cash', mobile_money: 'Mobile money', bank: 'Bank', card: 'Card', other: 'Other' } as const

export type MoneyMonth = {
  month: string
  cashIn: number; cashOut: number; netCash: number
  /** shop counter money by payment (also inside cashIn), and how many counter sales */
  counterCash: number; counterMobile: number; counterBank: number; counterSales: number
  orders: number; ownSales: number; sellerSales: number; delivery: number; commission: number; freightCollected: number
  /** paid by customers for cancelled orders, not sent back yet (inside cashIn) */
  refundDue: number
  cogs: number; refunds: number; payouts: number; expenses: number; stockBought: number; runningExpenses: number
  grossProfit: number; netProfit: number
}
export type TopProduct = { productId: number; name: string; qty: number; sales: number; cost: number; profit: number; costKnown: boolean }

/** One thing that happened: money is + when it came in and - when it went out. */
export type LogRow = {
  at: string; kind: 'sold' | 'bought' | 'expense' | 'other' | 'stock'; what: string; ref: string | null; href: string | null
  productId: number | null; qty: number | null; money: number; profit: number | null
}

const TZ_MS = 3 * 3600_000
const PAGE = 1000
async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 50_000; from += PAGE) {
    const { data, error } = await q(from, from + PAGE - 1)
    if (error) throw new Error('Could not load shop money data')
    const rows = (data as T[]) || []
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}
/** rows of an answer; a failed query stops the calculation instead of counting as zero */
const must = <T,>(r: { data: T[] | null; error: unknown }): T[] => { if (r.error) throw new Error('Could not load shop money data'); return r.data || [] }
const inChunks = async <T>(ids: (string | number)[], size: number, f: (part: (string | number)[]) => Promise<T[]>) => {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += size) out.push(...(await f(ids.slice(i, i + size))))
  return out
}

/** The last n months, or exactly these periods: all months (2026-12) or all days (2026-12-05). Also a log of everything it counted. */
export async function shopMoney(db: SupabaseClient, periods: number | string[] = 12) {
  const now = new Date(Date.now() + TZ_MS)
  const keys = typeof periods !== 'number' ? periods : Array.from({ length: periods }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (periods - 1 - i), 1)).toISOString().slice(0, 7))
  const since = new Date(Date.UTC(Number(keys[0].slice(0, 4)), Number(keys[0].slice(5, 7)) - 1, Number(keys[0].slice(8, 10)) || 1) - TZ_MS).toISOString()
  const tz = (iso: string) => new Date(new Date(iso).getTime() + TZ_MS).toISOString()
  const periodOf = (iso: string) => tz(iso).slice(0, keys[0].length)
  const blank = (month: string): MoneyMonth => ({ month, cashIn: 0, cashOut: 0, netCash: 0, counterCash: 0, counterMobile: 0, counterBank: 0, counterSales: 0, orders: 0, ownSales: 0, sellerSales: 0, delivery: 0, commission: 0, freightCollected: 0, refundDue: 0, cogs: 0, refunds: 0, payouts: 0, expenses: 0, stockBought: 0, runningExpenses: 0, grossProfit: 0, netProfit: 0 })
  const rows = new Map(keys.map((k) => [k, blank(k)]))
  const add = (k: string | null, f: keyof Omit<MoneyMonth, 'month'>, n: number) => { const r = k && rows.get(k); if (r) r[f] += n }
  const log: LogRow[] = []
  const note = (k: string | null, r: Partial<LogRow> & Pick<LogRow, 'at' | 'kind' | 'what' | 'money'>) => { if (k && rows.has(k) && (r.money || r.qty)) log.push({ ref: null, href: null, productId: null, qty: null, profit: null, ...r }) }

  type Order = { id: string; order_number: string; status: string; refund_status: string | null; total_amount: number; payment_timestamp: string | null; created_at: string }
  type CounterSale = { id: string; sale_no: number; total: number; paid_via: 'cash' | 'mobile_money' | 'bank' | 'phone'; created_at: string; order_id: string | null; orders: { status: string; refund_status: string | null } | null; shop_sale_items: { product_id: number | null; variant_id: number | null; product_name: string; quantity: number; price: number; unit_cost: number | null }[] }
  const [orders, refunds, freight, payouts, expenses, counter] = await Promise.all([
    all<Order>((a, b) => db.from('orders').select('id, order_number, status, refund_status, total_amount, payment_timestamp, created_at').in('payment_status', ['paid', 'success']).gte('created_at', new Date(new Date(since).getTime() - 30 * 864e5).toISOString()).order('id').range(a, b)),
    all<{ id: string; order_number: string; refund_amount: number | null; total_amount: number; refunded_at: string }>((a, b) => db.from('orders').select('id, order_number, refund_amount, total_amount, refunded_at').eq('refund_status', 'paid').gte('refunded_at', since).order('id').range(a, b)),
    all<{ id: string; order_number: string; import_freight_quote_tzs: number | null; import_freight_updated_at: string }>((a, b) => db.from('orders').select('id, order_number, import_freight_quote_tzs, import_freight_updated_at').eq('import_freight_status', 'paid').gte('import_freight_updated_at', since).order('id').range(a, b)),
    all<{ amount: number; paid_at: string }>((a, b) => db.from('supplier_payouts').select('amount, paid_at').gte('paid_at', since).order('id').range(a, b)),
    all<{ amount: number; spent_on: string; created_at: string; category: ExpenseCategory; supplier: string | null; note: string | null; product_id: number | null; quantity: number | null }>((a, b) => db.from('shop_expenses').select('amount, spent_on, created_at, category, supplier, note, product_id, quantity').is('voided_at', null).gte('spent_on', since.slice(0, 10)).order('id').range(a, b)),
    all<CounterSale>((a, b) => db.from('shop_sales').select('id, sale_no, total, paid_via, created_at, order_id, orders(status, refund_status), shop_sale_items(product_id, variant_id, product_name, quantity, price, unit_cost)').is('voided_at', null).gte('created_at', since).order('sale_no').range(a, b)),
  ])
  const paidMonth = new Map<string, string | null>()
  const atDesk = new Set(counter.map((s) => s.order_id)) // online orders paid at the shop: counted with the shop sales
  const online = orders.filter((o) => !atDesk.has(o.id))
  const sold = online.filter((o) => o.status !== 'cancelled')
  const source = new Map<string, { at: string; ref: string; href: string }>() // the order or shop sale of each line
  for (const o of online) {
    const from = { at: o.payment_timestamp || o.created_at, ref: o.order_number, href: `/orders/${o.id}` }
    source.set(o.id, from)
    const k = periodOf(o.payment_timestamp || o.created_at)
    add(k, 'cashIn', Number(o.total_amount) || 0)
    if (o.status === 'cancelled') { note(k, { ...from, kind: 'other', what: 'Paid by the customer, then cancelled', money: Number(o.total_amount) || 0 }); if (o.refund_status !== 'paid') add(k, 'refundDue', Number(o.total_amount) || 0); continue }
    paidMonth.set(o.id, k); add(k, 'orders', 1)
  }
  for (const r of refunds) { const k = periodOf(r.refunded_at); const n = Number(r.refund_amount ?? r.total_amount) || 0; note(k, { at: r.refunded_at, kind: 'other', what: 'Refund sent', ref: r.order_number, href: `/orders/${r.id}`, money: -n }); add(k, 'refunds', n); add(k, 'cashOut', n); add(k, 'delivery', Math.max(0, (Number(r.total_amount) || 0) - n)) } // part of a cancelled order that was kept
  for (const f of freight) { const k = periodOf(f.import_freight_updated_at); const n = Number(f.import_freight_quote_tzs) || 0; note(k, { at: f.import_freight_updated_at, kind: 'other', what: 'China shipping paid by the customer', ref: f.order_number, href: `/orders/${f.id}`, money: n }); add(k, 'freightCollected', n); add(k, 'cashIn', n) }
  for (const p of payouts) { const k = periodOf(p.paid_at); const n = Number(p.amount) || 0; note(k, { at: p.paid_at, kind: 'other', what: 'Paid to a seller', money: -n }); add(k, 'payouts', n); add(k, 'cashOut', n) }
  const byCategory: Record<string, number> = {}
  const bought = new Map((await inChunks<{ id: number; name: string }>([...new Set(expenses.flatMap((e) => e.product_id || []))], 300, async (part) => must(await db.from('products').select('id, name').in('id', part)))).map((p) => [Number(p.id), p.name]))
  for (const e of expenses) {
    const day = String(e.spent_on).slice(0, 10); const k = day.slice(0, keys[0].length); const n = Number(e.amount) || 0
    note(k, {
      at: tz(e.created_at).slice(0, 10) === day ? e.created_at : `${day}T09:00:00.000Z`, // written down on another day: its time is not known
      kind: e.category === 'stock' ? 'bought' : 'expense', what: bought.get(Number(e.product_id)) || [EXPENSE_CATEGORIES[e.category] || e.category, e.note].filter(Boolean).join(': '),
      ref: e.supplier, productId: e.product_id, qty: e.quantity, money: -n,
    })
    add(k, 'expenses', n); add(k, 'cashOut', n)
    add(k, e.category === 'stock' || e.category === 'stock_transport' ? 'stockBought' : 'runningExpenses', n)
    if (rows.has(k)) byCategory[e.category] = (byCategory[e.category] || 0) + n
  }

  // order lines: own products (Honic) vs sellers' products, with the buying cost at the time of sale
  const ids = sold.filter((o) => rows.has(paidMonth.get(o.id) || '')).map((o) => o.id)
  type Item = { id?: string; order_id: string; product_id: number | null; variant_id: number | null; product_name: string | null; quantity: number; price: number; total_price: number | null; unit_cost?: number | null }
  const items = await inChunks<Item>(ids, 150, async (part) => must(await db.from('order_items').select('id, order_id, product_id, variant_id, product_name, quantity, price, total_price').in('order_id', part)))
  const soldCost = new Map((await inChunks<{ order_item_id: string; unit_cost: number }>(items.map((i) => i.id!), 150, async (part) => must(await db.from('order_item_costs').select('order_item_id, unit_cost').in('order_item_id', part)))).map((c) => [c.order_item_id, Number(c.unit_cost)]))
  for (const i of items) i.unit_cost = soldCost.get(i.id!) ?? null
  // shop counter sales: same lines, same profit
  for (const s of counter) {
    const k = periodOf(s.created_at); const n = Number(s.total) || 0
    if (!rows.has(k)) continue // after the last period asked for
    const from = { at: s.created_at, ref: `S-${s.sale_no}`, href: `/counter/sales?day=${tz(s.created_at).slice(0, 10)}` }
    source.set(s.id, from)
    add(k, 'cashIn', n)
    add(k, s.paid_via === 'cash' ? 'counterCash' : s.paid_via === 'bank' ? 'counterBank' : 'counterMobile', n)
    if (s.orders?.status === 'cancelled') { note(k, { ...from, kind: 'other', what: 'Paid by the customer, then cancelled', money: n }); if (s.orders.refund_status !== 'paid') add(k, 'refundDue', n); continue }
    paidMonth.set(s.id, k); add(k, 'counterSales', 1)
    if (s.order_id) paidMonth.set(s.order_id, k)
    for (const i of s.shop_sale_items) items.push({ ...i, order_id: s.id, total_price: i.quantity * Number(i.price) })
  }
  const productIds = [...new Set(items.map((i) => i.product_id).filter((x): x is number => !!x))]
  const prods = await inChunks<{ id: number; name: string; supplier_id: string | null }>(productIds, 300, async (part) => must(await db.from('products').select('id, name, supplier_id').in('id', part)))
  const costs = await productCosts(db)
  const prod = new Map(prods.map((p) => [Number(p.id), p]))
  const own = new Set(honicSellerIds())
  const isOwn = (pid: number | null) => { const s = pid ? prod.get(pid)?.supplier_id : null; return !s || own.has(s) }

  // commission on sellers' lines (rate stored on the confirmed order line)
  const confirmed = await inChunks<{ id: string; order_id: string }>([...ids, ...counter.flatMap((s) => (s.order_id ? [s.order_id] : []))], 150, async (part) => must(await db.from('confirmed_orders').select('id, order_id').in('order_id', part)))
  const confOrder = new Map(confirmed.map((c) => [c.id, c.order_id]))
  const confItems = await inChunks<{ confirmed_order_id: string; total_price: number; status: string; seller_id: string | null; commission_rate: number | null }>([...confOrder.keys()], 150, async (part) => must(await db.from('confirmed_order_items').select('confirmed_order_id, total_price, status, seller_id, commission_rate').in('confirmed_order_id', part)))
  for (const it of confItems) {
    if (it.status === 'cancelled' || !it.seller_id || own.has(it.seller_id)) continue
    add(paidMonth.get(confOrder.get(it.confirmed_order_id) || '') || null, 'commission', (Number(it.total_price) || 0) * (Number(it.commission_rate) || 0) / 100)
  }

  const itemsTotal = new Map<string, number>()
  const top = new Map<number, TopProduct>()
  let linesWithoutCost = 0
  for (const it of items) {
    const k = paidMonth.get(it.order_id) || null
    const line = Number(it.total_price ?? (Number(it.price) || 0) * (Number(it.quantity) || 0)) || 0
    itemsTotal.set(it.order_id, (itemsTotal.get(it.order_id) || 0) + line)
    const sale = { ...source.get(it.order_id)!, kind: 'sold' as const, productId: it.product_id, qty: Number(it.quantity) || 0, money: line }
    const name = it.product_name || prod.get(it.product_id || 0)?.name || 'Product'
    if (!isOwn(it.product_id)) { add(k, 'sellerSales', line); note(k, { ...sale, what: `${name} (another seller)` }); continue }
    add(k, 'ownSales', line)
    const unit = it.unit_cost != null ? Number(it.unit_cost) : costs.get(it.product_id || 0)?.total ?? null // not known when sold: today's cost
    const cost = unit != null ? unit * (Number(it.quantity) || 0) : 0
    if (unit == null) linesWithoutCost++
    add(k, 'cogs', cost)
    note(k, { ...sale, what: name, profit: unit == null ? null : line - cost })
    if (it.product_id) {
      const t = top.get(it.product_id) || { productId: it.product_id, name: prod.get(it.product_id)?.name || it.product_name || `#${it.product_id}`, qty: 0, sales: 0, cost: 0, profit: 0, costKnown: true }
      t.qty += Number(it.quantity) || 0; t.sales += line; t.cost += cost; t.profit = t.sales - t.cost; if (unit == null) t.costKnown = false
      top.set(it.product_id, t)
    }
  }
  // what the customer paid beyond the products = delivery / China shipping at checkout / mobile money minimum,
  // less any coupon discount (so it can be below zero)
  for (const o of [...sold.map((x) => ({ id: x.id, total: x.total_amount })), ...counter]) {
    const k = paidMonth.get(o.id) || null
    const extra = (Number(o.total) || 0) - (itemsTotal.get(o.id) || 0)
    add(k, 'delivery', extra)
    if (Math.abs(extra) >= 1 && source.has(o.id)) note(k, { ...source.get(o.id)!, kind: 'sold', what: extra > 0 ? 'Delivery and other charges' : 'Discount', money: extra, profit: extra })
  }

  const r0 = (n: number) => Math.round(n)
  const list = keys.map((k) => {
    const m = rows.get(k)!
    m.netCash = m.cashIn - m.cashOut
    m.grossProfit = m.ownSales + m.delivery + m.commission + m.freightCollected - m.cogs
    m.netProfit = m.grossProfit - m.runningExpenses
    for (const f of Object.keys(m) as (keyof MoneyMonth)[]) if (f !== 'month' && f !== 'orders') (m[f] as number) = r0(m[f] as number)
    return m
  })
  const sum = (f: keyof Omit<MoneyMonth, 'month'>) => list.reduce((n, m) => n + (m[f] as number), 0)
  const totals = Object.fromEntries((Object.keys(blank('')) as (keyof MoneyMonth)[]).filter((f) => f !== 'month').map((f) => [f, sum(f as keyof Omit<MoneyMonth, 'month'>)])) as Omit<MoneyMonth, 'month'>
  return {
    months: list, totals,
    expensesByCategory: Object.entries(byCategory).map(([category, amount]) => ({ category, label: EXPENSE_CATEGORIES[category as ExpenseCategory] || category, amount: r0(amount) })).sort((a, b) => b.amount - a.amount),
    /** every own product sold, best profit first */
    products: [...top.values()].sort((a, b) => b.profit - a.profit).map((t) => ({ ...t, sales: r0(t.sales), cost: r0(t.cost), profit: r0(t.profit) })),
    linesWithoutCost, log,
  }
}

/** Private costs per piece; total (buying + transport) is null while the buying price is unknown. */
export async function productCosts(db: SupabaseClient) {
  const rows = await all<{ product_id: number; buying: number | null; transport: number; estimated: boolean }>((a, b) => db.from('product_costs').select('product_id, buying, transport, estimated').order('product_id').range(a, b))
  return new Map(rows.map((r) => {
    const buying = r.buying == null ? null : Number(r.buying), transport = Number(r.transport) || 0
    return [Number(r.product_id), { buying, transport, estimated: r.estimated, total: buying == null ? null : buying + transport }]
  }))
}
/** Save a buying price typed in by an owner (no longer an estimate). */
export const saveBuyingPrice = (db: SupabaseClient, productId: number, buying: number | null) =>
  db.from('product_costs').upsert({ product_id: productId, buying, estimated: false, updated_at: new Date().toISOString() })

/** Categories by id, and the ids of DIY Electronic Components and everything under it. */
async function categoriesWithDiy(db: SupabaseClient) {
  const cats = await all<{ id: string; name: string; slug: string; parent_id: string | null }>((a, b) => db.from('categories').select('id, name, slug, parent_id').order('id').range(a, b))
  const root = cats.find((c) => c.slug === 'diy-electronic-components')?.id
  return { cat: new Map(cats.map((c) => [c.id, c])), diy: new Set(cats.filter((c) => root && (c.id === root || c.parent_id === root)).map((c) => c.id)) }
}

/** Own (Honic) products, not hidden, with their costs, stock and what they sold in the last 12 months. */
export async function costList(db: SupabaseClient) {
  const own = honicSellerIds()
  type P = { id: number; name: string; sku: string | null; image: string | null; price: number; stock_quantity: number | null; category_id: string | null; supplier_id: string | null; import_china: boolean | null; is_hidden: boolean | null }
  const [products, costs, money, { cat, diy }] = await Promise.all([
    all<P>((a, b) => db.from('products').select('id, name, sku, image, price, stock_quantity, category_id, supplier_id, import_china, is_hidden').order('name').order('id').range(a, b)),
    productCosts(db), shopMoney(db, 12),
    categoriesWithDiy(db),
  ])
  const sold = new Map(money.products.map((p) => [p.productId, p]))
  return products.filter((p) => !p.is_hidden && (!p.supplier_id || own.includes(p.supplier_id))).map((p) => {
    const c = costs.get(p.id), s = sold.get(p.id), k = cat.get(p.category_id || '')
    return {
      id: p.id, name: p.name, sku: p.sku, image: p.image, price: Number(p.price) || 0, stock: Math.max(0, Number(p.stock_quantity) || 0), china: !!p.import_china,
      category: k?.name || '', diy: diy.has(p.category_id || ''),
      buying: c?.buying ?? null, estimated: !!c?.estimated, transport: c?.transport || 0, sold: s?.qty || 0, sales: s?.sales || 0, profit: s?.costKnown ? s.profit : null,
    }
  })
}
export type CostRow = Awaited<ReturnType<typeof costList>>[number]

/** Own (Honic) DIY components on the shelf: stock value, low stock, missing buying prices; and the stock history of all products. */
export async function shopStock(db: SupabaseClient) {
  const own = honicSellerIds()
  type P = { id: number; name: string; category_id: string | null; stock_quantity: number | null; price: number; supplier_id: string | null; import_china: boolean | null; is_hidden: boolean | null }
  const products = (await all<P>((a, b) => db.from('products').select('id, name, category_id, stock_quantity, price, supplier_id, import_china, is_hidden').order('id').range(a, b)))
    .filter((p) => !p.is_hidden && (!p.supplier_id || own.includes(p.supplier_id)))
  const [costs, { diy }] = await Promise.all([productCosts(db), categoriesWithDiy(db)])
  const shelf = products.filter((p) => !p.import_china && diy.has(p.category_id || '')) // China items are ordered on demand: no shelf stock
  const variants = await inChunks<{ id: number; product_id: number; price: number | null; stock_quantity: number | null }>(products.map((p) => p.id), 300, async (part) => must(await db.from('product_variants').select('id, product_id, price, stock_quantity').in('product_id', part)))
  const vByP = new Map<number, typeof variants>()
  for (const v of variants) { const l = vByP.get(v.product_id) || []; l.push(v); vByP.set(v.product_id, l) }

  let units = 0, value = 0, saleValue = 0, profit = 0, missingCost = 0, estimated = 0, out = 0
  const low: { id: number; name: string; stock: number; options: boolean }[] = []
  for (const p of shelf) {
    const vs = vByP.get(p.id)
    const qty = vs?.length ? vs.reduce((n, v) => n + (Number(v.stock_quantity) || 0), 0) : Number(p.stock_quantity) || 0
    units += qty
    // each option at its own price
    const sale = vs?.length ? vs.reduce((n, v) => n + (Number(v.stock_quantity) || 0) * (Number(v.price ?? p.price) || 0), 0) : qty * (Number(p.price) || 0)
    saleValue += sale
    const c = costs.get(p.id)
    if (c?.total != null) { value += qty * c.total; profit += sale - qty * c.total }
    if (c?.buying == null) missingCost++
    else if (c.estimated) estimated++
    if (qty <= 0) out++
    else if (qty <= 5) low.push({ id: p.id, name: p.name, stock: qty, options: !!vs?.length })
  }
  const { data: moves } = await db.from('stock_movements').select('id, product_id, variant_id, change, stock_after, reason, ref, note, created_at').order('id', { ascending: false }).limit(80)
  const names = new Map(products.map((p) => [p.id, p.name]))
  const withVariants = new Set([...vByP.keys()])
  return {
    products: shelf.length,
    units, stockValue: Math.round(value), saleValue: Math.round(saleValue), profit: Math.round(profit), missingCost, estimated, outOfStock: out,
    lowCount: low.length, lowStock: low.sort((a, b) => a.stock - b.stock).slice(0, 30),
    // a product with options logs each option and the total: show the option lines only
    movements: (moves || []).filter((m) => m.variant_id || !withVariants.has(Number(m.product_id))).slice(0, 50).map((m) => ({ ...m, name: names.get(Number(m.product_id)) || `#${m.product_id}` })),
  }
}
