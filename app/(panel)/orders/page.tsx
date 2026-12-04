"use client"

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { RefreshCw, Search, Store, Truck } from 'lucide-react'
import { Badge, Btn, Card, Empty, PageHeader, Pager, Table, Tabs, input, td, tsh, ago, useAdmin } from '@/components/kit'

type Row = { id: string; saleDay: string | null; deskSale: number | null; orderNumber: string; createdAt: string; total: number; paymentStatus: string; status: string; stage: string; delivery: string; customer: string; phone: string; city: string; items: number; refund: 'due' | 'paid' | null }
type Res = { orders: Row[]; total: number; page: number; pageSize: number; counts: Record<string, number> }
type View = 'all' | 'to_confirm' | 'to_ship' | 'on_the_way' | 'done' | 'unpaid' | 'cancelled' | 'refunds'

const hrefOf = (o: Row) => (o.saleDay ? `/counter/sales?day=${o.saleDay}` : `/orders/${o.id}`)
const STAGE: Record<string, { label: string; tone: 'orange' | 'violet' | 'blue' | 'green' | 'slate' | 'red' }> = {
  to_confirm: { label: 'To confirm', tone: 'orange' }, to_ship: { label: 'To ship', tone: 'violet' }, on_the_way: { label: 'On the way', tone: 'blue' },
  done: { label: 'Done', tone: 'green' }, unpaid: { label: 'Not paid', tone: 'slate' }, cancelled: { label: 'Cancelled', tone: 'red' },
}

function OrdersInner() {
  const router = useRouter()
  const sp = useSearchParams()
  const [view, setView] = useState<View>((sp.get('view') as View) || 'all')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 300); return () => clearTimeout(t) }, [q])
  const { data, loading, error, reload } = useAdmin<Res>(`/api/orders?view=${view}&page=${page}&q=${encodeURIComponent(term)}`)
  const c = data?.counts || {}
  const all = Object.entries(c).filter(([k]) => k !== 'refunds').reduce((s, [, n]) => s + n, 0)
  const badge = (o: Row) => (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={STAGE[o.stage]?.tone || 'slate'}>{STAGE[o.stage]?.label || o.stage}</Badge>
      {o.refund === 'due' && <Badge tone="orange">Refund due</Badge>}
      {o.deskSale && <Badge>Paid at the shop</Badge>}
    </span>
  )

  return (
    <>
      <PageHeader title="Orders" text="Online orders and shop sales. Confirm paid orders, then mark them shipped or ready for pickup. Customers get the update automatically.">
        <Btn onClick={reload} busy={loading}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      <Card pad={false}>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <Tabs<View> value={view} onChange={(v) => { setView(v); setPage(1); router.replace(`/orders?view=${v}`) }} items={[
            { id: 'all', label: 'All', count: all }, { id: 'to_confirm', label: 'To confirm', count: c.to_confirm || 0 }, { id: 'to_ship', label: 'To ship', count: c.to_ship || 0 },
            { id: 'on_the_way', label: 'On the way', count: c.on_the_way || 0 }, { id: 'done', label: 'Done', count: c.done || 0 }, { id: 'unpaid', label: 'Not paid', count: c.unpaid || 0 }, { id: 'cancelled', label: 'Cancelled', count: c.cancelled || 0 },
            ...(c.refunds ? [{ id: 'refunds' as const, label: 'Refunds due', count: c.refunds }] : []),
          ]} />
          <label className="relative block max-w-md"><span className="sr-only">Search orders</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order or sale number, name or phone" className={`${input} pl-10`} /></label>
        </div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}
        {/* phones: one card per order */}
        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && data.orders.length === 0 && <li><Empty>No orders here.</Empty></li>}
          {data?.orders.map((o) => (
            <li key={o.id}>
              <Link href={hrefOf(o)} className="block px-4 py-3 active:bg-slate-50">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><span className="block font-semibold">{o.orderNumber}</span><span className="block truncate text-sm text-slate-600">{o.customer || (o.saleDay ? 'Shop counter' : '—')}{o.phone ? ` · ${o.phone}` : ''}</span></span>
                  <span className="shrink-0 text-right font-semibold tabular-nums">{tsh(o.total)}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  {badge(o)}
                  <span className="inline-flex items-center gap-1">{o.delivery !== 'shipping' ? <><Store className="h-3.5 w-3.5" /> {o.saleDay ? 'Shop' : 'Pickup'}</> : <><Truck className="h-3.5 w-3.5" /> {o.city || 'Delivery'}</>} · {ago(o.createdAt)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
        <Table head={['Order', 'Customer', 'Delivery', 'Placed', 'Total', 'Status']} loading={loading && !data} empty={data && data.orders.length === 0 ? <Empty>No orders here.</Empty> : null}>
          {data?.orders.map((o) => (
            <tr key={o.id} onClick={() => router.push(hrefOf(o))} className="cursor-pointer hover:bg-slate-50">
              <td className={td}><Link href={hrefOf(o)} onClick={(e) => e.stopPropagation()} className="font-semibold text-slate-900 hover:text-orange-600">{o.orderNumber}</Link><span className="block text-xs text-slate-500">{o.items} item{o.items === 1 ? '' : 's'}</span></td>
              <td className={td}><span className="block font-medium">{o.customer || (o.saleDay ? 'Shop counter' : '—')}</span><span className="block text-xs text-slate-500">{o.phone}</span></td>
              <td className={`${td} text-slate-600`}>{o.delivery !== 'shipping' ? <span className="inline-flex items-center gap-1"><Store className="h-3.5 w-3.5" /> {o.saleDay ? 'Shop' : 'Pickup'}</span> : <span className="inline-flex items-center gap-1"><Truck className="h-3.5 w-3.5" /> {o.city || 'Delivery'}</span>}</td>
              <td className={`${td} whitespace-nowrap text-slate-500`}>{ago(o.createdAt)}</td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{tsh(o.total)}</td>
              <td className={td}>{badge(o)}</td>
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
