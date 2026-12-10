"use client"

import { Suspense } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, Boxes, CheckCircle2, Clock, FileText, FolderKanban, HandCoins, MessagesSquare, Plane, Package, PackageMinus, RefreshCw, RotateCcw, Store, Truck, Users, Wallet } from 'lucide-react'
import { Btn, Card, PageHeader, Stat, Table, td, tsh, ago, useAdmin } from '@/components/kit'
import { stageBadge } from '@/components/order-stage'
import { useSearchParams } from 'next/navigation'
import { Notice } from '@/components/kit'

type Overview = {
  /** false for staff: no sales figures or money owed / received */
  money: boolean
  revenue: { today: number; week: number; month: number }
  orders: { toConfirm: number; toShip: number; awaitingPayment: number; paidMonth: number }
  products: { total: number; outOfStock: number; lowStock: number; hidden: number }
  people: { customers: number; newCustomers: number; sellers: number; sellersToVerify: number }
  offersWaiting: number
  newReviews: number
  chinaFreight: { toPrice: number; toCollect: number }
  projects: { open: number; overdue: number; overBudget: number; invoiced: number; received: number; owed: number; spent: number; margin: number }
  refundsDue: { count: number; amount: number }
  payoutsDue: { sellers: number; amount: number }
  invoicesOwed: { count: number; amount: number }
  projectInvoicesOwed: { count: number; amount: number }
  days: { date: string; revenue: number; orders: number }[]
  recent: { id: string; orderNumber: string; createdAt: string; total: number | null; paymentStatus: string; status: string; confirmed: boolean; customer: string }[]
}


function OverviewInner() {
  const { data, loading, error, reload } = useAdmin<Overview>('/api/overview')
  const deniedFor = useSearchParams().get('denied')
  const denied = deniedFor === 'owner'
  const money = data ? data.money : true
  const max = Math.max(1, ...(data?.days.map((d) => d.revenue) || [0]))
  // most urgent first: money customers paid, then money Honic owes, then stock and follow-ups
  const todo: { n: number; label: string; extra?: string; href: string; icon: React.ElementType; urgent?: boolean }[] = data ? [
    { n: data.orders.toConfirm, label: 'paid orders to confirm', href: '/orders?view=to_confirm', icon: CheckCircle2, urgent: true },
    { n: data.orders.toShip, label: 'orders to ship / prepare', href: '/orders?view=to_ship', icon: Truck, urgent: true },
    { n: data.chinaFreight.toPrice, label: 'China orders to weigh and price shipping', href: '/orders?view=to_ship', icon: Plane, urgent: true },
    { n: data.chinaFreight.toCollect, label: 'China shipping prices to collect', href: '/orders?view=all', icon: Plane },
    { n: data.refundsDue.count, label: 'refunds to send', extra: tsh(data.refundsDue.amount), href: '/orders?view=refunds', icon: RotateCcw, urgent: true },
    { n: data.payoutsDue.sellers, label: `seller${data.payoutsDue.sellers === 1 ? '' : 's'} to pay`, extra: tsh(data.payoutsDue.amount), href: '/payouts', icon: Wallet },
    { n: data.offersWaiting, label: 'price offers waiting', href: '/offers', icon: HandCoins },
    { n: data.products.outOfStock, label: 'products out of stock', href: '/products?stock=out', icon: AlertTriangle },
    { n: data.products.lowStock, label: 'products with 3 or fewer left', href: '/products?stock=low', icon: PackageMinus },
    { n: data.people.sellersToVerify, label: 'sellers to verify', href: '/sellers?filter=to_verify', icon: Store },
    { n: data.newReviews, label: 'new reviews this week', href: '/reviews', icon: MessagesSquare },
    { n: money ? data.invoicesOwed.count : 0, label: 'invoices not fully paid', extra: tsh(data.invoicesOwed.amount), href: '/documents?scope=main&kind=invoice&status=owed', icon: FileText },
    { n: data.projects.overdue, label: 'projects past their due date', href: '/projects/list?stage=open', icon: FolderKanban, urgent: true },
    { n: data.projects.overBudget, label: 'projects spending more than invoiced', href: '/projects', icon: FolderKanban },
    { n: money ? data.projectInvoicesOwed.count : 0, label: 'project invoices not fully paid', extra: tsh(data.projectInvoicesOwed.amount), href: '/projects/documents?kind=invoice&status=owed&year=all', icon: FolderKanban },
  ].filter((t) => t.n > 0) : []
  const todoCard = (
    <Card title="To do today" className="mb-5">
      {!data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : todo.length === 0 ? (
        <p className="flex items-center gap-2 py-3 text-sm text-emerald-700"><CheckCircle2 className="h-5 w-5" /> All caught up.</p>
      ) : (
        <ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
          {todo.map(({ n, label, extra, href, icon: Icon, urgent }) => (
            <li key={href}><Link href={href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${urgent ? 'bg-orange-500 text-white' : 'bg-orange-50 text-orange-600'}`}><Icon className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1 text-sm"><b className="text-slate-900">{n}</b> {label}{extra && <span className="block text-xs text-slate-500 tabular-nums">{extra}</span>}</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
            </Link></li>
          ))}
        </ul>
      )}
    </Card>
  )

  return (
    <>
      <PageHeader title="Overview" text={money ? 'Your shop at a glance. Paid orders only count towards sales.' : 'Your work for today at a glance.'}>
        <Btn onClick={reload} busy={loading}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {denied && <div className="mb-4"><Notice tone="info">That page is for owners only. Ask an owner if you need something there.</Notice></div>}
      {deniedFor === 'documents' && <div className="mb-4"><Notice tone="info">Documents are not switched on for your account. Ask an owner to allow them on the Admin team page.</Notice></div>}
      {todoCard}

      {money && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales today" value={data ? tsh(data.revenue.today) : '…'} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Last 7 days" value={data ? tsh(data.revenue.week) : '…'} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Last 30 days" value={data ? tsh(data.revenue.month) : '…'} hint={data ? `${data.orders.paidMonth} paid sales` : ''} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Awaiting payment" value={data?.orders.awaitingPayment ?? '…'} hint="expire after 15 min" icon={<Clock className="h-4 w-4" />} href="/orders?view=unpaid" />
      </div>

      <div className="mt-5">
        <Card title="Sales, last 14 days">
          {data ? (
            <div className="flex h-48 items-end gap-1.5" role="img" aria-label="Daily paid sales for the last 14 days">
              {data.days.map((d) => (
                <div key={d.date} className="group relative flex h-full flex-1 flex-col justify-end">
                  <div className="rounded-t-md bg-orange-400/90 transition group-hover:bg-orange-500" style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%` }} />
                  <span className="mt-1 text-center text-[10px] text-slate-400">{new Date(d.date).getDate()}</span>
                  <span className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white group-hover:block">{tsh(d.revenue)} · {d.orders} sales</span>
                </div>
              ))}
            </div>
          ) : <div className="h-48 animate-pulse rounded-xl bg-slate-100" />}
        </Card>
      </div>
      </>}

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Products" value={data?.products.total ?? '…'} hint={data ? `${data.products.lowStock} low stock · ${data.products.hidden} hidden` : ''} icon={<Boxes className="h-4 w-4" />} href="/products" />
        <Stat label="Customers" value={data?.people.customers ?? '…'} hint={data ? `${data.people.newCustomers} new in 30 days` : ''} icon={<Users className="h-4 w-4" />} href="/customers" tone="sky" />
        <Stat label="Sellers" value={data?.people.sellers ?? '…'} icon={<Store className="h-4 w-4" />} href="/sellers" tone="sky" />
        <Stat label="Offers waiting" value={data?.offersWaiting ?? '…'} icon={<HandCoins className="h-4 w-4" />} href="/offers" tone="orange" />
      </div>

      <Card title={<span className="flex items-center gap-2"><FolderKanban className="h-4 w-4 text-orange-500" /> Honic Projects</span>} action={<Link href="/projects" className="text-sm font-semibold text-orange-600 hover:underline">Open</Link>} className="mt-5">
        {!data ? <div className="h-20 animate-pulse rounded-xl bg-slate-100" /> : (
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
            <div><dt className="text-xs text-slate-500">Open projects</dt><dd className="text-lg font-bold tabular-nums">{data.projects.open}</dd></div>
            <div><dt className="text-xs text-slate-500">Overdue</dt><dd className={`text-lg font-bold tabular-nums ${data.projects.overdue ? 'text-red-600' : ''}`}>{data.projects.overdue}</dd></div>
            {money && <>
            <div><dt className="text-xs text-slate-500">Invoiced</dt><dd className="font-bold tabular-nums">{tsh(data.projects.invoiced)}</dd></div>
            <div><dt className="text-xs text-slate-500">Received</dt><dd className="font-bold tabular-nums text-emerald-700">{tsh(data.projects.received)}</dd></div>
            <div><dt className="text-xs text-slate-500">Still owed</dt><dd className="font-bold tabular-nums text-orange-600">{tsh(data.projects.owed)}</dd></div>
            <div><dt className="text-xs text-slate-500">Margin</dt><dd className={`font-bold tabular-nums ${data.projects.margin < 0 ? 'text-red-600' : ''}`}>{tsh(data.projects.margin)}</dd><span className="text-xs text-slate-500">after {tsh(data.projects.spent)} spent</span></div>
            </>}
          </dl>
        )}
      </Card>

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

export default function OverviewPage() {
  return <Suspense fallback={null}><OverviewInner /></Suspense>
}
