"use client"

/** Reports > Buying and selling: everything bought, sold and spent in one day, week, month or year; or the history of one product. */
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Download, Package, Receipt, Search, ShoppingCart, TrendingDown, TrendingUp, X } from 'lucide-react'
import { Badge, Btn, Card, Empty, Notice, Pager, Stat, Table, Tabs, card, input, td, tsh, useAdmin } from '@/components/kit'
import { tzDay } from '@/lib/shop-counter'
import type { Span } from '@/lib/activity'
import type { LogRow, MoneyMonth } from '@/lib/shop-money'

type Sum = { pieces: number; money: number; profit: number | null }
type Res = {
  from: string; to: string; rows: MoneyMonth[]; totals: Omit<MoneyMonth, 'month'>; linesWithoutCost: number; sold: Sum; bought: Sum; spent: Sum; log: LogRow[]; more: boolean
  product: { id: number; name: string; stock: number; buying: number | null; estimated: boolean } | null
}
const KIND = { sold: ['Sold', 'green'], bought: ['Bought', 'blue'], expense: ['Expense', 'orange'], other: ['Other', 'slate'], stock: ['Stock corrected', 'slate'] } as const
const PAGE = 15, DAYS = 7
const SPANS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']] as const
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
  const [dayPage, setDayPage] = useState(1)
  const url = `/api/reports/activity?by=${by}&date=${date}${product ? `&product=${product}` : ''}`
  const { data, error, loading } = useAdmin<Res>(url)
  const today = tzDay()
  const go = (b: Span, d: string) => { setBy(b); setDate(d > today ? today : d); setPage(1); setDayPage(1); setKind('') }
  const title = by === 'year' ? date.slice(0, 4) : by === 'month' ? fmt(date, { month: 'long', year: 'numeric' })
    : by === 'day' ? (date === today ? 'Today' : fmt(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))
    : data && data.from.length === 10 ? `${fmt(data.from, { day: 'numeric', month: 'short' })} – ${fmt(data.to, { day: 'numeric', month: 'short', year: 'numeric' })}` : '…'
  const term = q.trim().toLowerCase()
  const found = (data?.log || []).filter((r) => !term || `${r.what} ${r.ref || ''}`.toLowerCase().includes(term))
  const list = found.filter((r) => !kind || r.kind === kind)
  const shown = list.slice((page - 1) * PAGE, page * PAGE)
  const kinds = [{ id: '', label: 'All', count: found.length }, ...Object.entries(KIND).map(([id, [label]]) => ({ id, label, count: found.filter((r) => r.kind === id).length })).filter((k) => k.count || k.id === kind)]
  const days = (data?.rows || []).filter((m) => m.cashIn || m.cashOut || m.ownSales || m.sellerSales).reverse()
  const p = data?.product, t = data?.totals
  const dayName = (k: string) => (by === 'year' ? fmt(`${k}-15`, { month: 'long' }) : fmt(k, { weekday: 'short', day: 'numeric', month: 'short' }))
  const openDay = (k: string) => go(by === 'year' ? 'month' : 'day', by === 'year' ? `${k}-01` : k)
  const time = (at: string) => new Date(at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', ...(by === 'day' ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' })
  const profit = (n: number) => <b className={n < 0 ? 'text-red-600' : 'text-emerald-700'}>{n < 0 ? `Loss ${tsh(-n)}` : tsh(n)}</b>
  const pieces = (r: LogRow) => (r.qty == null ? '' : r.kind === 'stock' ? (r.qty > 0 ? `+${r.qty}` : `−${-r.qty}`) : r.qty)
  const what = (r: LogRow) => (
    <>
      {r.productId && !p ? <Link href={`/reports?product=${r.productId}`} className="font-medium text-slate-900 hover:text-orange-600">{r.what}</Link> : <span className="font-medium text-slate-900">{r.what}</span>}
      {r.ref && <span className="block text-xs text-slate-500">{r.href ? <Link href={r.href} className="hover:text-orange-600">{r.ref}</Link> : r.ref}</span>}
    </>
  )
  const money = (r: LogRow) => !!r.money && (
    <>
      <b className={`whitespace-nowrap ${r.money > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{r.money > 0 ? '+' : '−'}{tsh(Math.abs(r.money))}</b>
      {r.kind === 'sold' && r.productId && r.profit != null && <span className="block whitespace-nowrap text-xs text-slate-500">{r.profit < 0 ? 'loss' : 'profit'} {tsh(Math.abs(r.profit))}</span>}
    </>
  )

  return (
    <div className="space-y-5">
      <div className={`${card} flex flex-wrap items-center gap-3 p-3`}>
        <div className="grid w-full grid-cols-4 rounded-xl bg-slate-100 p-1 sm:w-auto">
          {SPANS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => go(id, date)} aria-pressed={by === id} className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition sm:px-4 ${by === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>{label}</button>
          ))}
        </div>
        <div className="flex w-full items-center justify-between gap-1 sm:ml-auto sm:w-auto xl:ml-0">
          <Btn small aria-label="Earlier" onClick={() => go(by, move(by, date, -1))}><ChevronLeft className="h-4 w-4" /></Btn>
          <b className="min-w-[10.5rem] text-center text-sm">{title}</b>
          <Btn small aria-label="Later" disabled={!data || data.to >= today.slice(0, data.to.length)} onClick={() => go(by, move(by, date, 1))}><ChevronRight className="h-4 w-4" /></Btn>
        </div>
        <div className="flex w-full items-center justify-between gap-2 xl:ml-auto xl:w-auto">
          <input type="date" aria-label="Go to a date" max={today} value={date} onChange={(e) => e.target.value && go(by, e.target.value)} className={`${input} min-w-0 flex-1 py-2 sm:!w-auto sm:flex-none`} />
          <a href={`${url}&csv=1`} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:text-orange-600"><Download className="h-4 w-4" /> Download</a>
        </div>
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
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Sold" icon={<ShoppingCart className="h-4 w-4" />} tone="emerald" value={tsh(data.sold.money)} hint={pcs(data.sold.pieces)} />
            <Stat label="Stock bought" icon={<Package className="h-4 w-4" />} tone="sky" value={tsh(data.bought.money)} hint={pcs(data.bought.pieces)} />
            {p ? <Stat label="In stock now" icon={<Package className="h-4 w-4" />} value={p.stock} hint={p.buying == null ? 'No buying price' : `${tsh(p.buying)} each${p.estimated ? ' (estimate)' : ' on average'}`} />
              : <Stat label="Other expenses" icon={<Receipt className="h-4 w-4" />} tone="orange" value={tsh(data.spent.money)} hint="Transport, rent, salaries…" />}
            {p ? <Stat label="Profit" icon={<TrendingUp className="h-4 w-4" />} tone="emerald" value={data.sold.profit == null ? '—' : tsh(data.sold.profit)} hint={data.sold.profit == null ? 'Needs a buying price' : 'On the pieces sold'} />
              : <Stat label={t.netProfit < 0 ? 'Loss' : 'Profit'} icon={t.netProfit < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />} tone={t.netProfit < 0 ? 'red' : 'emerald'} value={tsh(Math.abs(t.netProfit))} hint={data.linesWithoutCost ? `${data.linesWithoutCost} sold with no buying price: not exact` : 'Stock bought counts when it is sold'} />}
          </div>

          {!p && by !== 'day' && !!days.length && (
            <Card title={by === 'year' ? 'Month by month' : 'Day by day'} pad={false}>
              <ul className="divide-y divide-slate-100 md:hidden">
                {days.slice((dayPage - 1) * DAYS, dayPage * DAYS).map((m) => (
                  <li key={m.month}>
                    <button type="button" onClick={() => openDay(m.month)} className="w-full px-5 py-3 text-left text-sm">
                      <span className="flex justify-between gap-3"><b>{dayName(m.month)}</b><span className="tabular-nums">{profit(m.netProfit)}</span></span>
                      <span className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-slate-500"><span>In {tsh(m.cashIn)}</span><span>Out {tsh(m.cashOut)}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <Table head={[by === 'year' ? 'Month' : 'Day', 'Sold', 'Money in', 'Money out', 'Profit']}>
                  {days.slice((dayPage - 1) * DAYS, dayPage * DAYS).map((m) => (
                    <tr key={m.month} className="tabular-nums hover:bg-slate-50">
                      <td className={td}><button type="button" onClick={() => openDay(m.month)} className="font-semibold hover:text-orange-600">{dayName(m.month)}</button></td>
                      <td className={td}>{tsh(m.ownSales + m.sellerSales + m.delivery)}</td><td className={td}>{tsh(m.cashIn)}</td><td className={td}>{tsh(m.cashOut)}</td><td className={td}>{profit(m.netProfit)}</td>
                    </tr>
                  ))}
                </Table>
              </div>
              <Pager page={dayPage} total={days.length} pageSize={DAYS} onPage={setDayPage} />
            </Card>
          )}

          <Card title="What happened" pad={false}>
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3 xl:flex-row xl:items-center xl:justify-between">
              <Tabs value={kind} onChange={(v) => { setKind(v); setPage(1) }} items={kinds} />
              <label className="relative block xl:w-64 xl:shrink-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} placeholder="Product or number" aria-label="Search" className={`${input} py-2 !pl-9`} />
              </label>
            </div>
            {data.more && <p className="px-5 pt-3 text-xs text-slate-500">Showing the latest 3,000. Download has all of them.</p>}
            {!list.length ? <Empty>{term ? 'Nothing matches your search.' : 'Nothing recorded here.'}</Empty> : (
              <>
                <ul className="divide-y divide-slate-100 md:hidden">
                  {shown.map((r, i) => (
                    <li key={i} className="px-5 py-3 text-sm">
                      <span className="mb-1.5 flex items-center justify-between gap-3"><Badge tone={KIND[r.kind][1]}>{KIND[r.kind][0]}</Badge><span className="text-xs tabular-nums text-slate-500">{time(r.at)}</span></span>
                      {what(r)}
                      <span className="mt-1.5 flex items-end justify-between gap-3 tabular-nums"><span className="text-xs text-slate-500">{r.qty != null && `${pieces(r)} ${Math.abs(r.qty) === 1 ? 'piece' : 'pieces'}`}</span><span className="text-right">{money(r)}</span></span>
                    </li>
                  ))}
                </ul>
                <div className="hidden md:block">
                  <Table head={['Time', 'Type', 'Details', <span key="p" className="block text-right">Pieces</span>, <span key="m" className="block text-right">Money</span>]}>
                    {shown.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className={`${td} whitespace-nowrap tabular-nums text-slate-500`}>{time(r.at)}</td>
                        <td className={`${td} whitespace-nowrap`}><Badge tone={KIND[r.kind][1]}>{KIND[r.kind][0]}</Badge></td>
                        <td className={`${td} w-full`}>{what(r)}</td>
                        <td className={`${td} text-right font-semibold tabular-nums`}>{pieces(r)}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(r)}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </>
            )}
            <Pager page={page} total={list.length} pageSize={PAGE} onPage={setPage} always />
          </Card>
        </>
      )}
    </div>
  )
}
