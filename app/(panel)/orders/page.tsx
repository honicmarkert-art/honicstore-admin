"use client"

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useIsOwner } from '@/components/role'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChevronRight, RefreshCw, Search, Store, Truck } from 'lucide-react'
import { payBadge, stageBadge } from '@/components/order-stage'
import { Badge, Btn, Card, Empty, Notice, PageHeader, Pager, Table, Tabs, input, send, td, tsh, ago, useAdmin } from '@/components/kit'

type Row = { id: string; saleDay: string | null; deskSale: number | null; orderNumber: string; createdAt: string; total: number; paymentStatus: string; status: string; stage: string; delivery: string; customer: string; phone: string; city: string; items: { name: string; quantity: number }[]; refund: 'due' | 'paid' | null }
type Res = { orders: Row[]; total: number; page: number; pageSize: number; counts: Record<string, number> }
type View = 'all' | 'to_confirm' | 'to_ship' | 'on_the_way' | 'done' | 'unpaid' | 'cancelled' | 'refunds'

// a shop sale opens its sales day (owners only: staff never see the sales history)
const hrefOf = (o: Row, owner = true) => (o.saleDay ? (owner ? `/counter/sales?day=${o.saleDay}` : '/counter') : `/orders/${o.id}`)

/** The one thing to do next with an order: done from the list, or a page to do it on. */
function nextStep(o: Row): { label: string; href?: string; body?: object; ask?: string } | null {
  if (o.saleDay) return null
  const who = o.customer || 'The customer'
  if (o.refund === 'due') return { label: 'Refund', href: `/orders/${o.id}` }
  if (o.paymentStatus !== 'paid') return { label: 'Pay at counter', href: `/counter?order=${o.id}` }
  if (o.stage === 'to_confirm') return { label: 'Confirm', body: { action: 'confirm' }, ask: `Is everything in stock? Confirm ${o.orderNumber}.` }
  if (o.stage === 'to_ship') return o.delivery === 'pickup' ? { label: 'Ready for pickup', body: { action: 'status', status: 'ready_for_pickup' }, ask: `${who} will be told that ${o.orderNumber} is ready for pickup.` } : { label: 'Ship', href: `/orders/${o.id}` }
  if (o.stage === 'on_the_way') return o.delivery === 'pickup' ? { label: 'Hand over', href: `/orders/${o.id}` } : { label: 'Delivered', body: { action: 'status', status: 'delivered' }, ask: `Does ${who} have ${o.orderNumber}? They will be asked to confirm.` }
  return null
}

function OrdersInner() {
  const router = useRouter()
  const owner = useIsOwner()
  const sp = useSearchParams()
  const [view, setView] = useState<View>((sp.get('view') as View) || 'all')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 300); return () => clearTimeout(t) }, [q])
  const { data, loading, error, reload } = useAdmin<Res>(`/api/orders?view=${view}&page=${page}&q=${encodeURIComponent(term)}`)
  const c = data?.counts || {}
  const all = Object.entries(c).filter(([k]) => k !== 'refunds').reduce((s, [, n]) => s + n, 0)
  const [busy, setBusy] = useState<string | null>(null)
  const [fail, setFail] = useState<string | null>(null)
  const run = async (o: Row, s: NonNullable<ReturnType<typeof nextStep>>) => {
    if (!window.confirm(s.ask)) return
    setBusy(o.id); setFail(null)
    try { await send(`/api/orders/${o.id}`, 'POST', s.body) } catch (e) { setFail(`${o.orderNumber}: ${e instanceof Error ? e.message : 'Could not save. Try again.'}`) }
    await reload(); setBusy(null)
  }
  const step = (o: Row) => {
    const s = nextStep(o)
    if (!s) return null
    const look = o.paymentStatus !== 'paid' ? 'secondary' : 'primary'
    return s.href ? <Link href={s.href}><Btn small variant={look} className="whitespace-nowrap">{s.label}</Btn></Link>
      : <Btn small variant={look} busy={busy === o.id} disabled={!!busy} onClick={() => run(o, s)} className="whitespace-nowrap">{s.label}</Btn>
  }
  const stage = (o: Row) => (o.stage === 'unpaid' ? <span className="text-sm text-slate-500">Waiting for payment</span> : o.saleDay && o.stage === 'done' ? <Badge tone="green">Done</Badge> : stageBadge({ ...o, confirmed: o.stage !== 'to_confirm' }))
  const name = (o: Row) => o.customer || (o.saleDay ? 'Shop counter' : '—')
  const bought = (o: Row) => (o.items[0] ? `${o.items[0].quantity} × ${o.items[0].name}` : '—')
  const rest = (o: Row) => (o.items.length > 1 ? ` + ${o.items.length - 1} more` : '')
  const where = (o: Row) => <span className="inline-flex items-center gap-1 text-xs text-slate-500">{o.delivery !== 'shipping' ? <><Store className="h-3.5 w-3.5" /> {o.saleDay || o.deskSale ? 'Shop' : 'Pickup'}</> : <><Truck className="h-3.5 w-3.5" /> {o.city || 'Delivery'}</>}</span>

  return (
    <>
      <PageHeader title="Orders" text="Online orders and shop sales. The button on each order is its next step.">
        <Btn onClick={reload} busy={loading}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      <Card pad={false}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <Tabs<View> value={view} onChange={(v) => { setView(v); setPage(1); router.replace(`/orders?view=${v}`) }} items={[
            { id: 'all', label: 'All', count: all }, { id: 'to_confirm', label: 'To confirm', count: c.to_confirm || 0 }, { id: 'to_ship', label: 'To prepare', count: c.to_ship || 0 },
            { id: 'on_the_way', label: 'On the way', count: c.on_the_way || 0 }, { id: 'done', label: 'Done', count: c.done || 0 }, { id: 'unpaid', label: 'Not paid', count: c.unpaid || 0 }, { id: 'cancelled', label: 'Cancelled', count: c.cancelled || 0 },
            ...(c.refunds ? [{ id: 'refunds' as const, label: 'Refunds due', count: c.refunds }] : []),
          ]} />
          <label className="relative block w-full max-w-md 2xl:max-w-xs"><span className="sr-only">Search orders</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order or sale number, name or phone" className={`${input} pl-10`} /></label>
        </div>
        {fail && <div className="p-4 pb-0"><Notice tone="error">{fail}</Notice></div>}
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}
        {/* phones and tablets: one card per order */}
        <ul className="divide-y divide-slate-100 xl:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && data.orders.length === 0 && <li><Empty>No orders here.</Empty></li>}
          {data?.orders.map((o) => (
            <li key={o.id} className="px-4 py-3.5">
              <Link href={hrefOf(o, owner)} className="block">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><b className="block truncate">{name(o)}</b><span className="block text-xs text-slate-500">{o.orderNumber} · {ago(o.createdAt)}</span></span>
                  <span className="shrink-0 text-right"><b className="block tabular-nums">{tsh(o.total)}</b></span>
                </span>
                <span className="mt-1.5 block truncate text-sm text-slate-600">{bought(o)}{rest(o)}</span>
              </Link>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2"><span className="flex flex-wrap items-center gap-1.5">{payBadge(o)}{o.stage !== 'unpaid' && stage(o)}{where(o)}</span><span className="ml-auto">{step(o)}</span></div>
            </li>
          ))}
        </ul>
        <div className="hidden xl:block">
        <Table head={['Order', 'Customer', 'Items', 'Total', 'Payment', 'Status', '']} loading={loading && !data} empty={data && data.orders.length === 0 ? <Empty>No orders here.</Empty> : null}>
          {data?.orders.map((o) => (
            <tr key={o.id} onClick={() => router.push(hrefOf(o, owner))} className="cursor-pointer hover:bg-slate-50">
              <td className={`${td} whitespace-nowrap`}><Link href={hrefOf(o, owner)} onClick={(e) => e.stopPropagation()} className="font-semibold text-slate-900 hover:text-orange-600">{o.orderNumber}</Link><span className="block text-xs text-slate-500">{ago(o.createdAt)}</span></td>
              <td className={td}><span className="block max-w-[10rem] truncate font-medium" title={name(o)}>{name(o)}</span><span className="block text-xs text-slate-500">{o.phone}</span></td>
              <td className={`${td} w-full max-w-0`}><span className="block truncate" title={bought(o)}>{bought(o)}</span><span className="flex gap-2 text-xs text-slate-500">{where(o)}{rest(o)}</span></td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{tsh(o.total)}</td>
              <td className={`${td} whitespace-nowrap`}>{payBadge(o)}</td>
              <td className={`${td} whitespace-nowrap`}>{stage(o)}</td>
              <td className={`${td} text-right`} onClick={(e) => { if (nextStep(o)) e.stopPropagation() }}>{step(o) || <ChevronRight className="ml-auto h-4 w-4 text-slate-300" />}</td>
            </tr>
          ))}
        </Table>
        </div>
        {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </Card>
    </>
  )
}

export default function OrdersPage() {
  return <Suspense fallback={null}><OrdersInner /></Suspense>
}
