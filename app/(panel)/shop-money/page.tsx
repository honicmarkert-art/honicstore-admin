"use client"

/**
 * Shop money (owners): cash flow and profit by month, online orders and shop counter together. Shop only: Honic Projects and
 * company invoices are not in here. Numbers come from paid orders, refunds, seller payouts and expenses.
 */
import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Download, PiggyBank, Wallet } from 'lucide-react'
import { Card, Empty, Notice, PageHeader, Stat, tsh, useAdmin } from '@/components/kit'
import { CounterTabs } from '@/components/counter-tabs'

type Month = {
  month: string; cashIn: number; cashOut: number; netCash: number; orders: number; ownSales: number; sellerSales: number; delivery: number
  commission: number; freightCollected: number; cogs: number; refunds: number; payouts: number; expenses: number; stockBought: number
  runningExpenses: number; grossProfit: number; netProfit: number
  refundDue: number; counterCash: number; counterMobile: number; counterBank: number; counterSales: number
}
type Sold = { productId: number; name: string; qty: number; sales: number; cost: number; profit: number; costKnown: boolean }
type Res = {
  months: Month[]; totals: Omit<Month, 'month'>; linesWithoutCost: number
  expensesByCategory: { category: string; label: string; amount: number }[]
  topProducts: Sold[]; losingProducts: Sold[]
}
const IN = '#0d9488', OUT = '#ea580c' // checked for colour-blind separation on white
const monthName = (k: string) => new Date(`${k}-15T12:00:00Z`).toLocaleString('en-GB', { month: 'short', year: '2-digit' })
const short = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)))

function CashChart({ months }: { months: Month[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...months.flatMap((m) => [m.cashIn, m.cashOut]))
  const ticks = [0, 0.5, 1].map((f) => Math.round(max * f))
  const h = hover != null ? months[hover] : null
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: IN }} />Money in</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: OUT }} />Money out</span>
        <span className="ml-auto min-h-[1rem] font-medium text-slate-800">{h ? `${monthName(h.month)}: in ${tsh(h.cashIn)} · out ${tsh(h.cashOut)} · net ${tsh(h.netCash)}` : 'Point at a month for its figures'}</span>
      </div>
      <div className="relative flex h-48 gap-1 border-b border-slate-300 pl-10" role="img" aria-label="Money in and money out by month (figures in the table below)">
        {ticks.map((t, i) => (
          <div key={i} className="pointer-events-none absolute inset-x-0 flex items-center" style={{ bottom: `${(t / max) * 100}%` }}>
            <span className="w-9 pr-1 text-right text-[10px] tabular-nums text-slate-400">{short(t)}</span>
            {i > 0 && <span className="h-px flex-1 bg-slate-100" />}
          </div>
        ))}
        {months.map((m, i) => (
          <button key={m.month} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={`relative z-10 flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-md px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${hover === i ? 'bg-slate-100/70' : ''}`}
            aria-label={`${monthName(m.month)}: money in ${tsh(m.cashIn)}, money out ${tsh(m.cashOut)}`}>
            <span className="w-full max-w-[14px] rounded-t" style={{ height: `${(m.cashIn / max) * 100}%`, minHeight: m.cashIn ? 2 : 0, background: IN }} />
            <span className="w-full max-w-[14px] rounded-t" style={{ height: `${(m.cashOut / max) * 100}%`, minHeight: m.cashOut ? 2 : 0, background: OUT }} />
          </button>
        ))}
      </div>
      <div className="flex gap-1 pl-10">{months.map((m) => <span key={m.month} className="flex-1 truncate pt-1 text-center text-[10px] text-slate-500">{monthName(m.month)}</span>)}</div>
    </div>
  )
}

function SoldTable({ title, rows, empty }: { title: string; rows: Sold[]; empty: string }) {
  return (
    <Card title={title} pad={false}>
            {!rows.length ? <Empty>{empty}</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-2">Product</th><th className="px-3 py-2 text-right">Sold</th><th className="px-3 py-2 text-right">Sales</th><th className="px-3 py-2 text-right">Cost</th><th className="px-5 py-2 text-right">Profit</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((p) => (
                      <tr key={p.productId}>
                        <td className="max-w-[16rem] truncate px-5 py-2"><Link href={`/products/${p.productId}`} className="hover:text-orange-600">{p.name}</Link>{!p.costKnown && <span className="ml-1.5 rounded bg-amber-50 px-1.5 text-[11px] text-amber-700">no buying price</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{p.qty}</td><td className="px-3 py-2 text-right tabular-nums">{tsh(p.sales)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{tsh(p.cost)}</td><td className={`px-5 py-2 text-right font-semibold tabular-nums ${p.profit < 0 ? 'text-red-600' : ''}`}>{tsh(p.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
  )
}

/** Growth or loss: the last full month against the one before it (this month is not finished), and profit by month. */
function Growth({ months }: { months: Month[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const last = months[months.length - 2], prev = months[months.length - 3]
  const sales = (m: Month) => m.ownSales + m.sellerSales
  const rows: [string, number, number, boolean][] = [['Sales', sales(last), sales(prev), true], ['Running expenses', last.runningExpenses, prev.runningExpenses, false], ['Net profit', last.netProfit, prev.netProfit, true]]
  const top = Math.max(0, ...months.map((m) => m.netProfit)), low = Math.min(0, ...months.map((m) => m.netProfit))
  const span = top - low || 1
  const zero = (-low / span) * 100 // height of the zero line
  const h = months[hover ?? months.length - 1]
  return (
    <Card title={`Growth: ${monthName(last.month)} against ${monthName(prev.month)}`}>
      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
        <ul className="divide-y divide-slate-100">
          {rows.map(([label, now, before, upIsGood]) => {
            const d = now - before
            return (
              <li key={label} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="text-sm text-slate-700">{label}</span>
                <span className="text-right"><b className="tabular-nums">{tsh(now)}</b>
                  <span className={`block text-xs font-semibold ${!d ? 'text-slate-500' : d > 0 === upIsGood ? 'text-emerald-700' : 'text-red-600'}`}>
                    {!d ? 'No change' : `${d > 0 ? '▲ up' : '▼ down'} ${tsh(Math.abs(d))}${before > 0 ? ` (${Math.round((Math.abs(d) / before) * 100)}%)` : ''}`}</span></span>
              </li>
            )
          })}
        </ul>
        <div>
          <p className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-slate-600"><span>Net profit by month</span>
            <span className="font-medium text-slate-800">{monthName(h.month)}{h === months[months.length - 1] ? ' so far' : ''}: {h.netProfit < 0 ? `loss ${tsh(-h.netProfit)}` : tsh(h.netProfit)}</span></p>
          <div className="relative flex h-36 gap-1">
            <span className="pointer-events-none absolute inset-x-0 h-px bg-slate-300" style={{ bottom: `${zero}%` }} />
            {months.map((m, i) => (
              <button key={m.month} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)} onMouseLeave={() => setHover(null)} onBlur={() => setHover(null)}
                aria-label={`${monthName(m.month)}: ${m.netProfit < 0 ? 'loss' : 'profit'} ${tsh(Math.abs(m.netProfit))}`} className={`relative h-full min-w-0 flex-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${hover === i ? 'bg-slate-100/70' : ''}`}>
                <span className={`absolute left-1/2 w-full max-w-[22px] -translate-x-1/2 ${m.netProfit < 0 ? 'rounded-b' : 'rounded-t'}`}
                  style={{ height: `${(Math.abs(m.netProfit) / span) * 100}%`, ...(m.netProfit < 0 ? { top: `${100 - zero}%`, background: OUT } : { bottom: `${zero}%`, background: IN }) }} />
              </button>
            ))}
          </div>
          <div className="flex gap-1">{months.map((m) => <span key={m.month} className="flex-1 truncate pt-1 text-center text-[10px] text-slate-500">{monthName(m.month)}</span>)}</div>
        </div>
      </div>
    </Card>
  )
}

export default function ShopMoneyPage() {
  const [months, setMonths] = useState(6)
  const { data, error, loading } = useAdmin<Res>(`/api/shop-money?months=${months}`)
  const t = data?.totals
  const counter = t ? t.counterCash + t.counterMobile + t.counterBank : 0

  const line = (label: string, n: number, sign: '+' | '−' | '=', hint?: string) => (
    <div className={`flex items-baseline justify-between gap-3 py-2 ${sign === '=' ? 'border-t border-slate-200 font-bold' : ''}`}>
      <span className="text-sm text-slate-700">{sign !== '=' && <span className="mr-1.5 inline-block w-3 text-slate-400">{sign}</span>}{label}{hint && <span className="ml-1 text-xs text-slate-400">{hint}</span>}</span>
      <span className={`tabular-nums ${sign === '=' ? (n < 0 ? 'text-red-600' : 'text-slate-900') : 'text-slate-800'}`}>{tsh(n)}</span>
    </div>
  )

  return (
    <>
      <PageHeader title="Growth & profit" text="Online and shop counter together: sales, refunds, seller payouts, expenses and profit. Honic Projects and company invoices are not counted here.">
        <select value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Period" className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold">
          <option value={1}>This month</option><option value={3}>Last 3 months</option><option value={6}>Last 6 months</option><option value={12}>Last 12 months</option>
        </select>
        <a href={`/api/shop-money?months=${months}&csv=1`} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:text-orange-600"><Download className="h-4 w-4" /> Excel / CSV</a>
      </PageHeader>
      <CounterTabs />
      {error && <Notice tone="error">{error}</Notice>}
      {loading && !data ? <div className="h-96 animate-pulse rounded-2xl bg-white" /> : !data || !t ? null : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Money in" icon={<ArrowDownLeft className="h-5 w-5" />} value={tsh(t.cashIn)} hint={`${t.orders} online order${t.orders === 1 ? '' : 's'}, ${t.counterSales} shop sale${t.counterSales === 1 ? '' : 's'}${t.refundDue ? `. ${tsh(t.refundDue)} of it must be refunded` : ''}`} />
            <Stat label="Money out" icon={<ArrowUpRight className="h-5 w-5" />} value={tsh(t.cashOut)} hint="Refunds, payouts, expenses" />
            <Stat label="Net cash" tone={t.netCash < 0 ? 'red' : 'emerald'} icon={<Wallet className="h-5 w-5" />} value={tsh(t.netCash)} hint="In minus out" />
            <Stat label="Net profit" tone={t.netProfit < 0 ? 'red' : 'emerald'} icon={<PiggyBank className="h-5 w-5" />} value={tsh(t.netProfit)} hint={`Gross ${tsh(t.grossProfit)}`} />
          </div>

          {data.linesWithoutCost > 0 && (
            <Notice tone="info"><AlertTriangle className="mr-1 inline h-4 w-4" />{data.linesWithoutCost} sold line{data.linesWithoutCost === 1 ? ' has' : 's have'} no buying price, so profit shows higher than it is. <Link href="/shop-money/costs" className="font-semibold underline">Add buying prices</Link></Notice>
          )}

          {data.months.length > 2 && <Growth months={data.months} />}

          <Card title="Where the money came in">
            {line('Online', t.cashIn - counter, '+')}
            {line('Shop: cash', t.counterCash, '+')}
            {line('Shop: mobile money', t.counterMobile, '+')}
            {line('Shop: bank', t.counterBank, '+')}
            {line('Money in', t.cashIn, '=')}
          </Card>

          <Card title="Money in and out by month"><CashChart months={data.months} /></Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Profit">
              {line('Own products sold', t.ownSales, '+')}
              {line('Delivery & checkout charges, less discounts', t.delivery, '+')}
              {line('Commission on sellers’ sales', t.commission, '+', `of ${tsh(t.sellerSales)} sold`)}
              {line('China shipping collected', t.freightCollected, '+')}
              {line('Cost of goods sold', -t.cogs, '−', 'buying price + transport')}
              {line('Gross profit', t.grossProfit, '=')}
              {line('Running expenses', -t.runningExpenses, '−', 'all but stock and its transport')}
              {line('Net profit', t.netProfit, '=')}
              <p className="mt-2 text-xs text-slate-500">Stock bought and its transport ({tsh(t.stockBought)}) is money out, but it becomes cost only when the goods are sold. Seller payouts ({tsh(t.payouts)}) are sellers’ money passing through.</p>
            </Card>

            <Card title="Expenses by type" action={<Link href="/shop-money/expenses" className="text-sm font-semibold text-orange-600 hover:underline">Add expense →</Link>}>
              {!data.expensesByCategory.length ? <Empty>No expenses recorded in this period.</Empty> : (
                <ul className="space-y-2.5">
                  {data.expensesByCategory.map((e) => {
                    const top = data.expensesByCategory[0].amount || 1
                    return (
                      <li key={e.category}>
                        <div className="flex justify-between text-sm"><span>{e.label}</span><span className="tabular-nums font-semibold">{tsh(e.amount)}</span></div>
                        <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${Math.max(2, (e.amount / top) * 100)}%`, background: OUT }} /></div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>

          <SoldTable title="Most profitable products" rows={data.topProducts} empty="No own products sold at a profit in this period." />
          {!!data.losingProducts.length && <SoldTable title="Products sold at a loss" rows={data.losingProducts} empty="" />}

          <Card title="Month by month" pad={false}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-2">Month</th><th className="px-3 py-2 text-right">Sales</th><th className="px-3 py-2 text-right">Money in</th><th className="px-3 py-2 text-right">Money out</th><th className="px-3 py-2 text-right">Net cash</th><th className="px-3 py-2 text-right">Gross profit</th><th className="px-3 py-2 text-right">Expenses</th><th className="px-5 py-2 text-right">Net profit</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {[...data.months].reverse().map((m) => (
                    <tr key={m.month}>
                      <td className="px-5 py-2 font-medium">{monthName(m.month)}</td><td className="px-3 py-2 text-right tabular-nums">{m.orders + m.counterSales}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{tsh(m.cashIn)}</td><td className="px-3 py-2 text-right tabular-nums">{tsh(m.cashOut)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${m.netCash < 0 ? 'text-red-600' : ''}`}>{tsh(m.netCash)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{tsh(m.grossProfit)}</td><td className="px-3 py-2 text-right tabular-nums">{tsh(m.runningExpenses)}</td>
                      <td className={`px-5 py-2 text-right font-semibold tabular-nums ${m.netProfit < 0 ? 'text-red-600' : ''}`}>{tsh(m.netProfit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  )
}
