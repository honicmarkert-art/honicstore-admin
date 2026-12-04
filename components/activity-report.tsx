"use client"

/** Reports > Buying and selling: everything bought, sold and spent in one day, week, month or year; or the history of one product. */
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react'
import { Badge, Btn, Card, Empty, Notice, Pager, Stat, Tabs, input, tsh, useAdmin } from '@/components/kit'
import { tzDay } from '@/lib/shop-counter'
import type { Span } from '@/lib/activity'
import type { LogRow, MoneyMonth } from '@/lib/shop-money'

type Sum = { pieces: number; money: number; profit: number | null }
type Res = {
  from: string; to: string; rows: MoneyMonth[]; totals: Omit<MoneyMonth, 'month'>; linesWithoutCost: number; sold: Sum; bought: Sum; spent: Sum; log: LogRow[]; more: boolean
  product: { id: number; name: string; stock: number; buying: number | null; estimated: boolean } | null
}
const KIND = { sold: ['Sold', 'green'], bought: ['Bought', 'blue'], expense: ['Expense', 'orange'], other: ['Other', 'slate'], stock: ['Stock corrected', 'slate'] } as const
const PAGE = 50
const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o })
const move = (by: Span, date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(by === 'year' ? Date.UTC(y + n, 0, 1) : by === 'month' ? Date.UTC(y, m - 1 + n, 1) : Date.UTC(y, m - 1, d + n * (by === 'week' ? 7 : 1))).toISOString().slice(0, 10)
}
const pcs = (n: number) => `${n.toLocaleString('en-US')} piece${n === 1 ? '' : 's'}`

export function ActivityReport({ product }: { product: string | null }) {
  const [by, setBy] = useState<Span>(product ? 'year' : 'day')
  const [date, setDate] = useState(() => tzDay())
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const url = `/api/reports/activity?by=${by}&date=${date}${product ? `&product=${product}` : ''}`
  const { data, error, loading } = useAdmin<Res>(url)
  const today = tzDay()
  const go = (b: Span, d: string) => { setBy(b); setDate(d > today ? today : d); setPage(1) }
  const title = by === 'year' ? date.slice(0, 4) : by === 'month' ? fmt(date, { month: 'long', year: 'numeric' })
    : by === 'day' ? (date === today ? 'Today' : fmt(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))
    : data && data.from.length === 10 ? `${fmt(data.from, { day: 'numeric', month: 'short' })} – ${fmt(data.to, { day: 'numeric', month: 'short', year: 'numeric' })}` : '…'
  const term = q.trim().toLowerCase()
  const list = (data?.log || []).filter((r) => (!kind || r.kind === kind) && (!term || `${r.what} ${r.ref || ''}`.toLowerCase().includes(term)))
  const days = (data?.rows || []).filter((m) => m.cashIn || m.cashOut || m.ownSales || m.sellerSales).reverse()
  const p = data?.product, t = data?.totals

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={by} onChange={(v) => go(v, date)} items={[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' }]} />
        <span className="flex items-center gap-1">
          <Btn small aria-label="Earlier" onClick={() => go(by, move(by, date, -1))}><ChevronLeft className="h-4 w-4" /></Btn>
          <b className="min-w-[9.5rem] text-center text-sm">{title}</b>
          <Btn small aria-label="Later" disabled={!data || data.to >= today.slice(0, data.to.length)} onClick={() => go(by, move(by, date, 1))}><ChevronRight className="h-4 w-4" /></Btn>
        </span>
        <input type="date" aria-label="Go to a date" max={today} value={date} onChange={(e) => e.target.value && go(by, e.target.value)} className={`${input} !w-auto py-2`} />
        <a href={`${url}&csv=1`} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:text-orange-600 sm:ml-auto"><Download className="h-4 w-4" /> Download</a>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {loading && !data ? <div className="h-96 animate-pulse rounded-2xl bg-white" /> : !data || !t ? null : (
        <>
          {p && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-white px-5 py-3 ring-1 ring-slate-200">
              <b className="w-full text-sm sm:w-auto sm:min-w-0 sm:flex-1">{p.name}</b>
              <Link href={`/shop-money/expenses?buy=${p.id}`} className="text-sm font-semibold text-orange-600 hover:underline">Add stock</Link>
              <Link href="/reports" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-orange-600"><X className="h-4 w-4" /> Show everything</Link>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Sold" tone="emerald" value={tsh(data.sold.money)} hint={pcs(data.sold.pieces)} />
            <Stat label="Stock bought" tone="sky" value={tsh(data.bought.money)} hint={pcs(data.bought.pieces)} />
            {p ? <Stat label="In stock now" value={p.stock} hint={p.buying == null ? 'No buying price' : `${tsh(p.buying)} each${p.estimated ? ' (estimate)' : ' on average'}`} />
              : <Stat label="Other expenses" tone="orange" value={tsh(data.spent.money)} hint="Transport, rent, salaries…" />}
            {p ? <Stat label="Profit" tone="emerald" value={data.sold.profit == null ? '—' : tsh(data.sold.profit)} hint={data.sold.profit == null ? 'Needs a buying price' : 'On the pieces sold'} />
              : <Stat label={t.netProfit < 0 ? 'Loss' : 'Profit'} tone={t.netProfit < 0 ? 'red' : 'emerald'} value={tsh(Math.abs(t.netProfit))} hint={data.linesWithoutCost ? `${data.linesWithoutCost} sold with no buying price: not exact` : 'Stock bought counts when it is sold'} />}
          </div>

          {!p && by !== 'day' && (
            <Card title={by === 'year' ? 'Month by month' : 'Day by day'} pad={false}>
              {!days.length ? <Empty>Nothing was bought or sold.</Empty> : (
                <ul className="divide-y divide-slate-100">
                  {days.map((m) => (
                    <li key={m.month}>
                      <button type="button" onClick={() => go(by === 'year' ? 'month' : 'day', by === 'year' ? `${m.month}-01` : m.month)} className="grid w-full grid-cols-2 gap-x-4 gap-y-1 px-5 py-3 text-left text-sm hover:bg-slate-50 md:grid-cols-5">
                        <b className="col-span-2 md:col-span-1">{by === 'year' ? fmt(`${m.month}-15`, { month: 'long' }) : fmt(m.month, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                        {([['Sold', tsh(m.ownSales + m.sellerSales + m.delivery)], ['Money in', tsh(m.cashIn)], ['Money out', tsh(m.cashOut)],
                          ['Profit', <b key="p" className={m.netProfit < 0 ? 'text-red-600' : 'text-emerald-700'}>{m.netProfit < 0 ? `Loss ${tsh(-m.netProfit)}` : tsh(m.netProfit)}</b>]] as const)
                          .map(([label, v]) => <span key={label} className="tabular-nums"><span className="block text-xs text-slate-500">{label}</span>{v}</span>)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <Card title="What happened" pad={false}>
            <div className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
              <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} placeholder="Search product or number" aria-label="Search" className={`${input} sm:!w-64`} />
              <select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1) }} aria-label="Show" className={`${input} !w-auto`}>
                <option value="">Everything</option>
                {Object.entries(KIND).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </div>
            {data.more && <p className="px-5 pt-3 text-xs text-slate-500">Showing the latest 3,000. Download has all of them.</p>}
            {!list.length ? <Empty>Nothing recorded here.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {list.slice((page - 1) * PAGE, page * PAGE).map((r, i) => (
                  <li key={i} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-5 py-3 text-sm sm:flex-nowrap">
                    <span className="w-full text-xs text-slate-500 sm:w-28 sm:shrink-0 sm:pt-0.5">{new Date(r.at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="min-w-0 flex-1">
                      <Badge tone={KIND[r.kind][1]}>{KIND[r.kind][0]}</Badge>{' '}
                      {r.qty != null && <b className="tabular-nums">{r.kind === 'stock' ? (r.qty > 0 ? `+${r.qty} ` : `${r.qty} `) : `${r.qty} × `}</b>}
                      {r.productId && !p ? <Link href={`/reports?product=${r.productId}`} className="hover:text-orange-600">{r.what}</Link> : r.what}
                      {r.ref && <span className="block text-xs text-slate-500">{r.href ? <Link href={r.href} className="hover:text-orange-600">{r.ref}</Link> : r.ref}</span>}
                    </span>
                    {!!r.money && (
                      <span className="shrink-0 text-right tabular-nums"><b className={r.money > 0 ? 'text-emerald-700' : 'text-red-600'}>{r.money > 0 ? '+' : '−'}{tsh(Math.abs(r.money))}</b>
                        {r.kind === 'sold' && r.productId && r.profit != null && <span className="block text-xs text-slate-500">{r.profit < 0 ? 'loss' : 'profit'} {tsh(Math.abs(r.profit))}</span>}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Pager page={page} total={list.length} pageSize={PAGE} onPage={setPage} />
          </Card>
        </>
      )}
    </div>
  )
}
