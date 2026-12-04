/** Reports > Buying and selling: what happened in one day, week, month or year (Tanzania time). Server only. */
import type { SupabaseClient } from '@supabase/supabase-js'
import { shopMoney, type LogRow } from '@/lib/shop-money'

export type Span = 'day' | 'week' | 'month' | 'year'
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** The days (or, for a year, the months) of the period this date is in. Weeks start on Monday. */
export function periodKeys(by: Span, date: string) {
  const [y, m, d] = date.split('-').map(Number)
  if (by === 'year') return Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`)
  if (by === 'day') return [date]
  const start = by === 'month' ? 1 : d - ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7)
  const days = by === 'month' ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 7
  return Array.from({ length: days }, (_, i) => iso(new Date(Date.UTC(y, m - 1, start + i))))
}

export async function activity(db: SupabaseClient, by: Span, date: string, productId: number | null) {
  const keys = periodKeys(by, date)
  const last = keys[keys.length - 1]
  const from = new Date(`${by === 'year' ? `${keys[0]}-01` : keys[0]}T00:00:00+03:00`)
  const to = by === 'year' ? new Date(`${Number(last.slice(0, 4)) + 1}-01-01T00:00:00+03:00`) : new Date(new Date(`${last}T00:00:00+03:00`).getTime() + 864e5)

  // stock put right by hand. Sales and purchases are already in the money log (their changes carry a reference).
  let q = db.from('stock_movements').select('product_id, variant_id, change, stock_after, reason, note, created_at').in('reason', ['adjustment', 'return']).is('ref', null)
    .gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('id', { ascending: false }).limit(1000)
  if (productId) q = q.eq('product_id', productId)
  const [money, moves] = await Promise.all([shopMoney(db, keys), q])
  if (moves.error) throw new Error('Could not load the stock changes')
  // changing an option also changes the product's total: show it once
  const ofOption = new Set(moves.data.filter((m) => m.variant_id).map((m) => `${m.product_id} ${m.created_at}`))
  const changes = moves.data.filter((m) => m.variant_id || !ofOption.has(`${m.product_id} ${m.created_at}`))
  const ids = [...new Set(changes.map((m) => m.product_id))]
  const names = new Map<number, string>()
  for (let i = 0; i < ids.length; i += 300) for (const p of (await db.from('products').select('id, name').in('id', ids.slice(i, i + 300))).data || []) names.set(p.id, p.name)

  const log: LogRow[] = [
    ...money.log.filter((r) => !productId || r.productId === productId),
    ...changes.map((m) => ({
      at: m.created_at, kind: 'stock' as const, what: names.get(m.product_id) || `#${m.product_id}`, ref: `${m.note || 'Stock corrected'} (${m.stock_after} left)`,
      href: null, productId: m.product_id, qty: m.change, money: 0, profit: null,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  const sum = (kind: LogRow['kind']) => {
    const rows = log.filter((r) => r.kind === kind)
    return { pieces: rows.reduce((n, r) => n + (r.qty || 0), 0), money: Math.abs(rows.reduce((n, r) => n + r.money, 0)), profit: rows.some((r) => r.profit == null) ? null : rows.reduce((n, r) => n + (r.profit || 0), 0) }
  }
  return { from: keys[0], to: last, rows: money.months, totals: money.totals, linesWithoutCost: money.linesWithoutCost, sold: sum('sold'), bought: sum('bought'), spent: sum('expense'), log }
}
