"use client"

import { useState } from 'react'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { Badge, Card, Empty, PageHeader, Table, Tabs, td, when, ago, useAdmin } from '@/components/kit'

type Res = {
  failedLast24h: number
  admins: { id: string; full_name: string | null; email: string | null; is_active: boolean | null; twoFactor: boolean; lastSignIn: string | null }[]
  events: { event_type: string; resource_type: string | null; resource_id: string | null; ip_address: string | null; success: boolean | null; details: Record<string, unknown> | null; created_at: string; who: string; role: string | null }[]
}
type F = 'all' | 'signin' | 'changes'
const SIGNIN = /^ADMIN_(LOGIN|MFA|LOGOUT|DENIED|PASSWORD|SESSION)/
const label = (t: string) => t.replace(/^ADMIN_/, '').replace(/_/g, ' ').toLowerCase()

export default function SecurityPage() {
  const { data, loading } = useAdmin<Res>('/api/security')
  const [f, setF] = useState<F>('all')
  const events = (data?.events || []).filter((e) => (f === 'all' ? true : f === 'signin' ? SIGNIN.test(e.event_type) : !SIGNIN.test(e.event_type)))
  const failed24 = data?.failedLast24h || 0

  return (
    <>
      <PageHeader title="Security" text="Who can open this dashboard, and everything admins did. Admin sessions last 8 hours and sign out after 30 minutes idle." />
      {failed24 > 0 && <div className="mb-4 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"><ShieldAlert className="h-4 w-4" /> {failed24} failed admin sign-in attempt{failed24 === 1 ? '' : 's'} in the last 24 hours.</div>}
      <Card title="Admin accounts" pad={false}>
        <Table head={['Admin', 'Two-step sign-in', 'Last sign-in', 'Status']} loading={loading && !data} empty={data && data.admins.length === 0 ? <Empty>No admins.</Empty> : null}>
          {data?.admins.map((a) => (
            <tr key={a.id}>
              <td className={td}><b>{a.full_name || '—'}</b><span className="block text-xs text-slate-500">{a.email}</span></td>
              <td className={td}>{a.twoFactor ? <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"><ShieldCheck className="h-4 w-4" /> On</span> : <Badge tone="orange">Not set up</Badge>}</td>
              <td className={`${td} text-slate-500`}>{when(a.lastSignIn)}</td>
              <td className={td}>{a.is_active === false ? <Badge tone="red">Inactive</Badge> : <Badge tone="green">Active</Badge>}</td>
            </tr>
          ))}
        </Table>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">To add or remove an admin, change <span className="font-mono">is_admin</span> on their profile in Supabase. New admins set up two-step sign-in the first time they sign in here.</p>
      </Card>

      <Card title="Activity log" className="mt-5" pad={false}>
        <div className="border-b border-slate-100 p-4"><Tabs<F> value={f} onChange={setF} items={[{ id: 'all', label: 'All' }, { id: 'signin', label: 'Sign-ins' }, { id: 'changes', label: 'Changes' }]} /></div>
        <Table head={['When', 'Who', 'What', 'Item', 'IP']} loading={loading && !data} empty={data && events.length === 0 ? <Empty>Nothing yet.</Empty> : null}>
          {events.map((e, i) => (
            <tr key={i}>
              <td className={`${td} whitespace-nowrap text-slate-500`} title={when(e.created_at)}>{ago(e.created_at)}</td>
              <td className={td}>{e.who}{e.role && <span className="block text-xs capitalize text-slate-500">{e.role}</span>}</td>
              <td className={td}><Badge tone={/FAILED|DENIED/.test(e.event_type) || e.success === false ? 'red' : /DELETED|REMOVED|BLOCK|CANCEL|DISABLED/.test(e.event_type) ? 'orange' : SIGNIN.test(e.event_type) ? 'blue' : 'slate'}>{label(e.event_type)}</Badge></td>
              <td className={`${td} text-xs text-slate-500`}>{[e.resource_type, e.resource_id].filter(Boolean).join(' ') || '—'}</td>
              <td className={`${td} font-mono text-xs text-slate-500`}>{e.ip_address || '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}
