/**
 * Monthly money summary (Tanzania time, UTC+3) and CSV helpers. Server only.
 *   Shop sales      paid online orders and shop counter sales, by the day they were paid
 *   Refunds sent    refunds recorded as sent, by the day they were sent
 *   Commission      Honic's share of sellers' completed sales (rate stored on each sale), by completion
 *   Payouts sent    money sent to sellers, by the day it was sent
 *   Invoiced        invoices (not void or hidden), by issue date
 *   Received        payments recorded on invoices, by payment date
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { honicSellerIds } from '@/lib/honic'

const TZ_MS = 3 * 3600_000
export const monthOf = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + TZ_MS).toISOString().slice(0, 7) : null)

export type MonthRow = { month: string; sales: number; orders: number; refunds: number; net: number; commission: number; payouts: number; invoiced: number; received: number }

async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await fetchPage(from, from + 999)
    out.push(...(data || []))
    if (!data || data.length < 1000) return out
  }
}

export async function monthlySummary(db: SupabaseClient, months = 12): Promise<MonthRow[]> {
  const now = new Date(Date.now() + TZ_MS)
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1))
    return d.toISOString().slice(0, 7)
  })
  const since = new Date(Date.UTC(Number(keys[0].slice(0, 4)), Number(keys[0].slice(5, 7)) - 1, 1) - TZ_MS).toISOString()
  const row = new Map<string, MonthRow>(keys.map((k) => [k, { month: k, sales: 0, orders: 0, refunds: 0, net: 0, commission: 0, payouts: 0, invoiced: 0, received: 0 }]))
  const add = (k: string | null, f: keyof Omit<MonthRow, 'month'>, n: number) => { const r = k && row.get(k); if (r) r[f] += n }

  const [orders, refunds, done, payouts, docs, pays, counter] = await Promise.all([
    all<{ id: string; total_amount: number; payment_timestamp: string | null; created_at: string }>((a, b) => db.from('orders').select('id, total_amount, payment_timestamp, created_at').eq('payment_status', 'paid').gte('created_at', new Date(new Date(since).getTime() - 30 * 864e5).toISOString()).range(a, b)),
    all<{ refund_amount: number | null; total_amount: number; refunded_at: string }>((a, b) => db.from('orders').select('refund_amount, total_amount, refunded_at').eq('refund_status', 'paid').gte('refunded_at', since).range(a, b)),
    all<{ id: string; updated_at: string }>((a, b) => db.from('confirmed_orders').select('id, updated_at').in('status', ['delivered', 'picked_up']).gte('updated_at', since).range(a, b)),
    all<{ amount: number; paid_at: string }>((a, b) => db.from('supplier_payouts').select('amount, paid_at').gte('paid_at', since).range(a, b)),
    all<{ grand_total: number; issue_date: string | null; created_at: string }>((a, b) => db.from('invoices').select('grand_total, issue_date, created_at').eq('document_kind', 'invoice').eq('is_void', false).eq('is_hidden', false).eq('is_usage_record', false).range(a, b)),
    all<{ amount: number; paid_on: string }>((a, b) => db.from('document_payments').select('amount, paid_on').gte('paid_on', since.slice(0, 10)).range(a, b)),
    all<{ total: number; created_at: string; order_id: string | null }>((a, b) => db.from('shop_sales').select('total, created_at, order_id').is('voided_at', null).gte('created_at', since).order('sale_no').range(a, b)),
  ])

  const atDesk = new Set(counter.map((s) => s.order_id)) // online orders paid at the shop: counted once, as shop sales
  for (const o of orders) if (!atDesk.has(o.id)) { const k = monthOf(o.payment_timestamp || o.created_at); add(k, 'sales', Number(o.total_amount) || 0); add(k, 'orders', 1) }
  for (const s of counter) { const k = monthOf(s.created_at); add(k, 'sales', Number(s.total) || 0); add(k, 'orders', 1) }
  for (const r of refunds) add(monthOf(r.refunded_at), 'refunds', Number(r.refund_amount ?? r.total_amount) || 0)
  for (const p of payouts) add(monthOf(p.paid_at), 'payouts', Number(p.amount) || 0)
  for (const d of docs) add(monthOf(d.issue_date ? `${String(d.issue_date).slice(0, 10)}T12:00:00Z` : d.created_at), 'invoiced', Number(d.grand_total) || 0)
  for (const p of pays) add(String(p.paid_on).slice(0, 7), 'received', Number(p.amount) || 0)

  // commission on sellers' completed sales (Honic's own products are sales, not commission)
  const own = new Set(honicSellerIds())
  const when = new Map(done.map((o) => [o.id, monthOf(o.updated_at)]))
  const ids = [...when.keys()]
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from('confirmed_order_items').select('confirmed_order_id, total_price, status, seller_id, commission_rate').in('confirmed_order_id', ids.slice(i, i + 200))
    for (const it of data || []) {
      if (it.status === 'cancelled' || !it.seller_id || own.has(it.seller_id as string)) continue
      add(when.get(it.confirmed_order_id as string) || null, 'commission', (Number(it.total_price) || 0) * (Number(it.commission_rate) || 0) / 100)
    }
  }

  return keys.map((k) => {
    const r = row.get(k)!
    const round = (n: number) => Math.round(n)
    return { ...r, sales: round(r.sales), refunds: round(r.refunds), net: round(r.sales - r.refunds), commission: round(r.commission), payouts: round(r.payouts), invoiced: round(r.invoiced), received: round(r.received) }
  })
}

/** CSV that opens cleanly in Excel (UTF-8 BOM) and never lets a cell run as a formula. */
export function toCsv(head: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}` // formula injection guard
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
