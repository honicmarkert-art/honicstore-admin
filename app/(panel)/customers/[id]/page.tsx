"use client"

import { use, useState } from 'react'
import Link from 'next/link'
import { Ban, CheckCircle2 } from 'lucide-react'
import { Badge, Btn, Card, Empty, Notice, PageHeader, Table, send, td, tsh, when, useAdmin } from '@/components/kit'
import { stageBadge } from '@/components/order-stage'

type Res = {
  customer: { id: string; full_name: string | null; email: string | null; phone: string | null; is_active: boolean | null; is_admin: boolean; created_at: string }
  orders: { id: string; order_number: string; created_at: string; total_amount: number; payment_status: string; status: string }[]
  account: { lastSignIn: string | null; emailConfirmed: boolean; provider: string; banned: boolean } | null
  newsletter: string
}

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data, error, reload } = useAdmin<Res>(`/api/customers/${id}`)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  if (error) return <Notice tone="error">{error}</Notice>
  if (!data) return <div className="h-96 animate-pulse rounded-2xl bg-white" />
  const c = data.customer
  const blocked = data.account?.banned || c.is_active === false
  const spent = data.orders.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled').reduce((s, o) => s + Number(o.total_amount || 0), 0)

  const setBlocked = async (v: boolean) => {
    if (v && !confirm(`Block ${c.full_name || c.email}? They will not be able to sign in.`)) return
    setBusy(true); setMsg(null)
    try { await send(`/api/customers/${id}`, 'PATCH', { blocked: v }); setMsg({ tone: 'ok', text: v ? 'Account blocked.' : 'Account unblocked.' }); reload() }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader back={{ href: '/customers', label: 'Customers' }} title={c.full_name || c.email || 'Customer'} text={`Joined ${when(c.created_at, false)}`}>
        {!c.is_admin && (blocked ? <Btn busy={busy} onClick={() => setBlocked(false)}><CheckCircle2 className="h-4 w-4" /> Unblock</Btn> : <Btn variant="danger" busy={busy} onClick={() => setBlocked(true)}><Ban className="h-4 w-4" /> Block sign-in</Btn>)}
      </PageHeader>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card title="Details">
          <dl className="space-y-2.5 text-sm">
            <div><dt className="text-xs text-slate-500">Email</dt><dd className="break-all font-medium">{c.email || '—'} {data.account?.emailConfirmed && <Badge tone="green">verified</Badge>}</dd></div>
            <div><dt className="text-xs text-slate-500">Phone</dt><dd className="font-medium">{c.phone || '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Sign-in</dt><dd className="font-medium capitalize">{data.account?.provider || '—'} · last {when(data.account?.lastSignIn)}</dd></div>
            <div><dt className="text-xs text-slate-500">Newsletter</dt><dd className="font-medium capitalize">{data.newsletter}</dd></div>
            <div><dt className="text-xs text-slate-500">Status</dt><dd>{c.is_admin ? <Badge tone="violet">Admin</Badge> : blocked ? <Badge tone="red">Blocked</Badge> : <Badge tone="green">Active</Badge>}</dd></div>
            <div><dt className="text-xs text-slate-500">Total spent</dt><dd className="text-lg font-black tabular-nums">{tsh(spent)}</dd></div>
          </dl>
        </Card>
        <Card title={`Orders (${data.orders.length})`} pad={false}>
          <Table head={['Order', 'Placed', 'Total', 'Status']} empty={data.orders.length === 0 ? <Empty>No orders yet.</Empty> : null}>
            {data.orders.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className={td}><Link href={`/orders/${o.id}`} className="font-semibold hover:text-orange-600">{o.order_number}</Link></td>
                <td className={`${td} text-slate-500`}>{when(o.created_at)}</td>
                <td className={`${td} font-semibold tabular-nums`}>{tsh(o.total_amount)}</td>
                <td className={td}>{stageBadge({ paymentStatus: o.payment_status, status: o.status })}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  )
}
