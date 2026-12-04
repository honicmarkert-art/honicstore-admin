/**
 * Shop money: online orders and shop counter sales together (never Honic Projects or company invoices). Server only.
 * Months are Tanzania time. Two views:
 *  Cash flow: money in  = customer payments for orders + shop counter sales + China shipping collected on arrival
 *             money out = refunds sent + payouts to sellers + every expense (stock buying included)
 *  Profit:    own products sold + delivery charged + commission on sellers' sales + China shipping collected
 *             - buying cost of the own products sold - refunds - running expenses (all but stock buying,
 *             which is counted when the goods are sold, as their buying cost)
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { honicSellerIds } from '@/lib/honic'
import { monthOf } from '@/lib/reports'

export const EXPENSE_CATEGORIES = {
  stock: 'Stock bought', china_freight: 'China freight & customs', delivery: 'Delivery & bodaboda', packaging: 'Packaging',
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
  cogs: number; refunds: number; payouts: number; expenses: number; stockBought: number; runningExpenses: number
  grossProfit: number; netProfit: number
}
export type TopProduct = { productId: number; name: string; qty: number; sales: number; cost: number; profit: number; costKnown: boolean }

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
const inChunks = async <T>(ids: (string | number)[], size: number, f: (part: (string | number)[]) => Promise<T[]>) => {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += size) out.push(...(await f(ids.slice(i, i + size))))
  return out
}

export async function shopMoney(db: SupabaseClient, months = 12) {
  const now = new Date(Date.now() + TZ_MS)
  const keys = Array.from({ length: months }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1)).toISOString().slice(0, 7))
  const since = new Date(Date.UTC(Number(keys[0].slice(0, 4)), Number(keys[0].slice(5, 7)) - 1, 1) - TZ_MS).toISOString()
  const blank = (month: string): MoneyMonth => ({ month, cashIn: 0, cashOut: 0, netCash: 0, counterCash: 0, counterMobile: 0, counterBank: 0, counterSales: 0, orders: 0, ownSales: 0, sellerSales: 0, delivery: 0, commission: 0, freightCollected: 0, cogs: 0, refunds: 0, payouts: 0, expenses: 0, stockBought: 0, runningExpenses: 0, grossProfit: 0, netProfit: 0 })
  const rows = new Map(keys.map((k) => [k, blank(k)]))
  const add = (k: string | null, f: keyof Omit<MoneyMonth, 'month'>, n: number) => { const r = k && rows.get(k); if (r) r[f] += n }

  type Order = { id: string; total_amount: number; payment_timestamp: string | null; created_at: string }
  type CounterSale = { id: string; total: number; paid_via: 'cash' | 'mobile_money' | 'bank'; created_at: string; shop_sale_items: { product_id: number | null; variant_id: number | null; product_name: string; quantity: number; price: number; unit_cost: number | null }[] }
  const [orders, refunds, freight, payouts, expenses, counter] = await Promise.all([
    all<Order>((a, b) => db.from('orders').select('id, total_amount, payment_timestamp, created_at').in('payment_status', ['paid', 'success']).gte('created_at', new Date(new Date(since).getTime() - 30 * 864e5).toISOString()).range(a, b)),
    all<{ refund_amount: number | null; total_amount: number; refunded_at: string }>((a, b) => db.from('orders').select('refund_amount, total_amount, refunded_at').eq('refund_status', 'paid').gte('refunded_at', since).range(a, b)),
    all<{ import_freight_quote_tzs: number | null; import_freight_updated_at: string }>((a, b) => db.from('orders').select('import_freight_quote_tzs, import_freight_updated_at').eq('import_freight_status', 'paid').gte('import_freight_updated_at', since).range(a, b)),
    all<{ amount: number; paid_at: string }>((a, b) => db.from('supplier_payouts').select('amount, paid_at').gte('paid_at', since).range(a, b)),
    all<{ amount: number; spent_on: string; category: ExpenseCategory }>((a, b) => db.from('shop_expenses').select('amount, spent_on, category').is('voided_at', null).gte('spent_on', since.slice(0, 10)).range(a, b)),
    all<CounterSale>((a, b) => db.from('shop_sales').select('id, total, paid_via, created_at, shop_sale_items(product_id, variant_id, product_name, quantity, price, unit_cost)').is('voided_at', null).gte('created_at', since).order('sale_no').range(a, b)),
  ])
  const paidMonth = new Map<string, string | null>()
  for (const o of orders) {
    const k = monthOf(o.payment_timestamp || o.created_at)
    paidMonth.set(o.id, k)
    add(k, 'cashIn', Number(o.total_amount) || 0); add(k, 'orders', 1)
  }
  for (const r of refunds) { const k = monthOf(r.refunded_at); const n = Number(r.refund_amount ?? r.total_amount) || 0; add(k, 'refunds', n); add(k, 'cashOut', n) }
  for (const f of freight) { const k = monthOf(f.import_freight_updated_at); const n = Number(f.import_freight_quote_tzs) || 0; add(k, 'freightCollected', n); add(k, 'cashIn', n) }
  for (const p of payouts) { const k = monthOf(p.paid_at); const n = Number(p.amount) || 0; add(k, 'payouts', n); add(k, 'cashOut', n) }
  const byCategory: Record<string, number> = {}
  for (const e of expenses) {
    const k = String(e.spent_on).slice(0, 7); const n = Number(e.amount) || 0
    add(k, 'expenses', n); add(k, 'cashOut', n)
    add(k, e.category === 'stock' ? 'stockBought' : 'runningExpenses', n)
    if (rows.has(k)) byCategory[e.category] = (byCategory[e.category] || 0) + n
  }

  // order lines: own products (Honic) vs sellers' products, with the buying cost at the time of sale
  const ids = orders.filter((o) => rows.has(paidMonth.get(o.id) || '')).map((o) => o.id)
  type Item = { order_id: string; product_id: number | null; variant_id: number | null; product_name: string | null; quantity: number; price: number; total_price: number | null; unit_cost: number | null }
  const items = await inChunks<Item>(ids, 150, async (part) => (await db.from('order_items').select('order_id, product_id, variant_id, product_name, quantity, price, total_price, unit_cost').in('order_id', part)).data as Item[] || [])
  // shop counter sales: same lines, same profit
  for (const s of counter) {
    const k = monthOf(s.created_at); const n = Number(s.total) || 0
    paidMonth.set(s.id, k)
    add(k, 'cashIn', n); add(k, 'counterSales', 1)
    add(k, s.paid_via === 'cash' ? 'counterCash' : s.paid_via === 'bank' ? 'counterBank' : 'counterMobile', n)
    for (const i of s.shop_sale_items) items.push({ ...i, order_id: s.id, total_price: i.quantity * Number(i.price) })
  }
  const productIds = [...new Set(items.map((i) => i.product_id).filter((x): x is number => !!x))]
  const prods = await inChunks<{ id: number; name: string; supplier_id: string | null; cost_price: number | null }>(productIds, 300, async (part) => (await db.from('products').select('id, name, supplier_id, cost_price').in('id', part)).data || [])
  const prod = new Map(prods.map((p) => [Number(p.id), p]))
  const own = new Set(honicSellerIds())
  const isOwn = (pid: number | null) => { const s = pid ? prod.get(pid)?.supplier_id : null; return !s || own.has(s) }

  // commission on sellers' lines (rate stored on the confirmed order line)
  const confirmed = await inChunks<{ id: string; order_id: string }>(ids, 150, async (part) => (await db.from('confirmed_orders').select('id, order_id').in('order_id', part)).data || [])
  const confOrder = new Map(confirmed.map((c) => [c.id, c.order_id]))
  const confItems = await inChunks<{ confirmed_order_id: string; total_price: number; status: string; seller_id: string | null; commission_rate: number | null }>([...confOrder.keys()], 150, async (part) => (await db.from('confirmed_order_items').select('confirmed_order_id, total_price, status, seller_id, commission_rate').in('confirmed_order_id', part)).data || [])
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
    if (!isOwn(it.product_id)) { add(k, 'sellerSales', line); continue }
    add(k, 'ownSales', line)
    const unit = it.unit_cost != null ? Number(it.unit_cost) : prod.get(it.product_id || 0)?.cost_price != null ? Number(prod.get(it.product_id || 0)!.cost_price) : null
    const cost = unit != null ? unit * (Number(it.quantity) || 0) : 0
    if (unit == null) linesWithoutCost++
    add(k, 'cogs', cost)
    if (it.product_id) {
      const t = top.get(it.product_id) || { productId: it.product_id, name: prod.get(it.product_id)?.name || it.product_name || `#${it.product_id}`, qty: 0, sales: 0, cost: 0, profit: 0, costKnown: true }
      t.qty += Number(it.quantity) || 0; t.sales += line; t.cost += cost; t.profit = t.sales - t.cost; if (unit == null) t.costKnown = false
      top.set(it.product_id, t)
    }
  }
  // what the customer paid beyond the products = delivery / China shipping at checkout / mobile money minimum
  for (const o of orders) {
    const k = paidMonth.get(o.id) || null
    const extra = (Number(o.total_amount) || 0) - (itemsTotal.get(o.id) || 0)
    if (extra > 0) add(k, 'delivery', extra)
  }

  const r0 = (n: number) => Math.round(n)
  const list = keys.map((k) => {
    const m = rows.get(k)!
    m.netCash = m.cashIn - m.cashOut
    m.grossProfit = m.ownSales + m.delivery + m.commission + m.freightCollected - m.cogs - m.refunds
    m.netProfit = m.grossProfit - m.runningExpenses
    for (const f of Object.keys(m) as (keyof MoneyMonth)[]) if (f !== 'month' && f !== 'orders') (m[f] as number) = r0(m[f] as number)
    return m
  })
  const sum = (f: keyof Omit<MoneyMonth, 'month'>) => list.reduce((n, m) => n + (m[f] as number), 0)
  const totals = Object.fromEntries((Object.keys(blank('')) as (keyof MoneyMonth)[]).filter((f) => f !== 'month').map((f) => [f, sum(f as keyof Omit<MoneyMonth, 'month'>)])) as Omit<MoneyMonth, 'month'>
  return {
    months: list, totals,
    expensesByCategory: Object.entries(byCategory).map(([category, amount]) => ({ category, label: EXPENSE_CATEGORIES[category as ExpenseCategory] || category, amount: r0(amount) })).sort((a, b) => b.amount - a.amount),
    topProducts: [...top.values()].sort((a, b) => b.profit - a.profit).slice(0, 10).map((t) => ({ ...t, sales: r0(t.sales), cost: r0(t.cost), profit: r0(t.profit) })),
    linesWithoutCost,
  }
}

/** Own (Honic) products: stock value at buying price, low stock, missing buying prices, recent stock history. */
export async function shopStock(db: SupabaseClient) {
  const own = honicSellerIds()
  type P = { id: number; name: string; stock_quantity: number | null; cost_price: number | null; cost_estimated: boolean | null; price: number; supplier_id: string | null; import_china: boolean | null; is_hidden: boolean | null }
  const products = (await all<P>((a, b) => db.from('products').select('id, name, stock_quantity, cost_price, cost_estimated, price, supplier_id, import_china, is_hidden').range(a, b)))
    .filter((p) => !p.is_hidden && (!p.supplier_id || own.includes(p.supplier_id)))
  const variants = await inChunks<{ id: number; product_id: number; variant_name: string | null; stock_quantity: number | null; cost_price: number | null }>(products.map((p) => p.id), 300, async (part) => (await db.from('product_variants').select('id, product_id, variant_name, stock_quantity, cost_price').in('product_id', part)).data || [])
  const vByP = new Map<number, typeof variants>()
  for (const v of variants) { const l = vByP.get(v.product_id) || []; l.push(v); vByP.set(v.product_id, l) }

  let units = 0, value = 0, saleValue = 0, missingCost = 0, estimated = 0, out = 0
  const low: { id: number; name: string; stock: number }[] = []
  for (const p of products) {
    if (p.import_china) continue // ordered from China on demand: no shelf stock
    const vs = vByP.get(p.id)
    const qty = vs?.length ? vs.reduce((n, v) => n + (Number(v.stock_quantity) || 0), 0) : Number(p.stock_quantity) || 0
    units += qty
    saleValue += qty * (Number(p.price) || 0)
    if (vs?.length) for (const v of vs) value += (Number(v.stock_quantity) || 0) * (Number(v.cost_price ?? p.cost_price) || 0)
    else value += qty * (Number(p.cost_price) || 0)
    if (p.cost_price == null) missingCost++
    if (p.cost_estimated) estimated++
    if (qty <= 0) out++
    else if (qty <= 5) low.push({ id: p.id, name: p.name, stock: qty })
  }
  const { data: moves } = await db.from('stock_movements').select('id, product_id, variant_id, change, stock_after, reason, ref, note, created_at').order('id', { ascending: false }).limit(80)
  const names = new Map(products.map((p) => [p.id, p.name]))
  const withVariants = new Set([...vByP.keys()])
  return {
    products: products.filter((p) => !p.import_china).length,
    chinaProducts: products.filter((p) => p.import_china).length,
    units, stockValue: Math.round(value), saleValue: Math.round(saleValue), missingCost, estimated, outOfStock: out,
    lowStock: low.sort((a, b) => a.stock - b.stock).slice(0, 30),
    // a product with options logs each option and the total: show the option lines only
    movements: (moves || []).filter((m) => m.variant_id || !withVariants.has(Number(m.product_id))).slice(0, 50).map((m) => ({ ...m, name: names.get(Number(m.product_id)) || `#${m.product_id}` })),
  }
}
