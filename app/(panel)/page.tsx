"use client"

import Link from 'next/link'
import { AlertTriangle, ArrowRight, Boxes, CheckCircle2, Clock, HandCoins, Package, RefreshCw, Store, Truck, Users, Wallet } from 'lucide-react'
import { Btn, Card, PageHeader, Stat, Table, td, tsh, ago, useAdmin } from '@/components/kit'
import { stageBadge } from '@/components/order-stage'

type Overview = {
  revenue: { today: number; week: number; month: number }
  orders: { toConfirm: number; toShip: number; awaitingPayment: number; paidMonth: number }
  products: { total: number; outOfStock: number; lowStock: number; hidden: number }
  people: { customers: number; newCustomers: number; sellers: number; sellersToVerify: number }
  offersWaiting: number
  days: { date: string; revenue: number; orders: number }[]
  recent: { id: string; orderNumber: string; createdAt: string; total: number; paymentStatus: string; status: string; confirmed: boolean; customer: string }[]
}


export default function OverviewPage() {
  const { data, loading, error, reload } = useAdmin<Overview>('/api/overview')
  const max = Math.max(1, ...(data?.days.map((d) => d.revenue) || [0]))
  const todo = data ? [
    { n: data.orders.toConfirm, label: 'paid orders to confirm', href: '/orders?view=to_confirm', icon: CheckCircle2 },
    { n: data.orders.toShip, label: 'orders to ship / prepare', href: '/orders?view=to_ship', icon: Truck },
    { n: data.offersWaiting, label: 'price offers waiting', href: '/offers', icon: HandCoins },
    { n: data.products.outOfStock, label: 'products out of stock', href: '/products?stock=out', icon: AlertTriangle },
    { n: data.people.sellersToVerify, label: 'sellers to verify', href: '/sellers?filter=to_verify', icon: Store },
  ].filter((t) => t.n > 0) : []

  return (
    <>
      <PageHeader title="Overview" text="Your shop at a glance. Paid orders only count towards sales.">
        <Btn onClick={reload} busy={loading}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales today" value={data ? tsh(data.revenue.today) : '…'} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Last 7 days" value={data ? tsh(data.revenue.week) : '…'} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Last 30 days" value={data ? tsh(data.revenue.month) : '…'} hint={data ? `${data.orders.paidMonth} paid orders` : ''} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Awaiting payment" value={data?.orders.awaitingPayment ?? '…'} hint="expire after 15 min" icon={<Clock className="h-4 w-4" />} href="/orders?view=unpaid" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Sales, last 14 days">
          {data ? (
            <div className="flex h-48 items-end gap-1.5" role="img" aria-label="Daily paid sales for the last 14 days">
              {data.days.map((d) => (
                <div key={d.date} className="group relative flex h-full flex-1 flex-col justify-end">
                  <div className="rounded-t-md bg-orange-400/90 transition group-hover:bg-orange-500" style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%` }} />
                  <span className="mt-1 text-center text-[10px] text-slate-400">{new Date(d.date).getDate()}</span>
                  <span className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white group-hover:block">{tsh(d.revenue)} · {d.orders} orders</span>
                </div>
              ))}
            </div>
          ) : <div className="h-48 animate-pulse rounded-xl bg-slate-100" />}
        </Card>
        <Card title="Needs your attention">
          {!data ? <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> : todo.length === 0 ? (
            <p className="flex items-center gap-2 py-6 text-sm text-emerald-700"><CheckCircle2 className="h-5 w-5" /> All caught up.</p>
          ) : (
            <ul className="space-y-2">
              {todo.map(({ n, label, href, icon: Icon }) => (
                <li key={href}><Link href={href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50"><span className="grid h-9 w-9 place-items-center rounded-lg bg-orange-50 text-orange-600"><Icon className="h-4 w-4" /></span><span className="flex-1 text-sm"><b className="text-slate-900">{n}</b> {label}</span><ArrowRight className="h-4 w-4 text-slate-400" /></Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Products" value={data?.products.total ?? '…'} hint={data ? `${data.products.lowStock} low stock · ${data.products.hidden} hidden` : ''} icon={<Boxes className="h-4 w-4" />} href="/products" />
        <Stat label="Customers" value={data?.people.customers ?? '…'} hint={data ? `${data.people.newCustomers} new in 30 days` : ''} icon={<Users className="h-4 w-4" />} href="/customers" tone="sky" />
        <Stat label="Sellers" value={data?.people.sellers ?? '…'} icon={<Store className="h-4 w-4" />} href="/sellers" tone="sky" />
        <Stat label="Offers waiting" value={data?.offersWaiting ?? '…'} icon={<HandCoins className="h-4 w-4" />} href="/offers" tone="orange" />
      </div>

      <Card title="Latest orders" action={<Link href="/orders" className="text-sm font-semibold text-orange-600 hover:underline">All orders</Link>} className="mt-5" pad={false}>
        <Table head={['Order', 'Customer', 'Placed', 'Total', 'Status']} loading={!data && loading}>
          {data?.recent.map((o) => (
            <tr key={o.id} className="hover:bg-slate-50">
              <td className={td}><Link href={`/orders/${o.id}`} className="font-semibold text-slate-900 hover:text-orange-600"><Package className="mr-1.5 inline h-4 w-4 text-slate-400" />{o.orderNumber}</Link></td>
              <td className={td}>{o.customer || '—'}</td>
              <td className={`${td} text-slate-500`}>{ago(o.createdAt)}</td>
              <td className={`${td} font-semibold tabular-nums`}>{tsh(o.total)}</td>
              <td className={td}>{stageBadge(o)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}
