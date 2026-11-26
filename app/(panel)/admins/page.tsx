"use client"

import { useState } from 'react'
import { ShieldAlert, ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Field, Notice, PageHeader, ago, input, send, useAdmin } from '@/components/kit'

type Member = { id: string; name: string; email: string; active: boolean; role: 'owner' | 'staff'; since: string | null; twoStep: boolean; lastSignIn: string | null; you: boolean }

const CAN = {
  owner: 'Everything, including money out (payouts, refunds), seller plans, coupons, campaigns, security and this team.',
  staff: 'Orders, products, categories, reviews, price offers, customers, ads, documents and Honic Projects. No payouts, refunds, plans, coupons, campaigns, security or team changes.',
}

export default function AdminsPage() {
  const { data, error, reload } = useAdmin<{ team: Member[] }>('/api/admins')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const team = data?.team || []
  const owners = team.filter((m) => m.role === 'owner').length

  const act = async (m: Member, fn: () => Promise<unknown>, ok: string) => {
    setBusy(m.id); setMsg(null)
    try { await fn(); setMsg({ tone: 'ok', text: ok }); reload() } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Admin team" text="Who can sign in to this admin, and what they may do. Every change is emailed to all owners and kept in the security log.">
        <Btn variant="primary" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> Add person</Btn>
      </PageHeader>
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      {data && owners < 2 && (
        <div className="mb-4"><Notice tone="info">Only one owner. If that phone (two-step codes) is lost, nobody can manage payouts, plans or this team. Add a second owner you trust as a backup.</Notice></div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {!data && !error && [0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-white" />)}
        {team.map((m) => (
          <Card key={m.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold">{m.name || m.email}{m.you && <span className="ml-1.5 text-xs font-normal text-slate-500">(you)</span>}</p>
                <p className="truncate text-sm text-slate-500">{m.email}</p>
              </div>
              {m.role === 'owner' ? <Badge tone="orange">Owner</Badge> : <Badge tone="blue">Staff</Badge>}
            </div>
            <ul className="mt-3 space-y-1 text-sm">
              <li className="flex items-center gap-2">{m.twoStep ? <><ShieldCheck className="h-4 w-4 text-emerald-600" /> Two-step verification on</> : <><ShieldAlert className="h-4 w-4 text-orange-500" /> Two-step not set up yet (asked at first sign-in)</>}</li>
              <li className="text-slate-500">Last sign-in: {ago(m.lastSignIn)}</li>
              {!m.active && <li className="text-red-600">Account switched off</li>}
            </ul>
            {!m.you && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <label className="text-xs text-slate-500" htmlFor={`role-${m.id}`}>Role</label>
                <select id={`role-${m.id}`} className={`${input} w-auto py-1.5`} value={m.role} disabled={busy === m.id}
                  onChange={(e) => { const role = e.target.value as Member['role']; if (confirm(`Make ${m.name || m.email} ${role}?`)) act(m, () => send(`/api/admins/${m.id}`, 'PATCH', { role }), `${m.name || m.email} is now ${role}.`) }}>
                  <option value="owner">Owner</option><option value="staff">Staff</option>
                </select>
                <Btn small variant="danger" className="ml-auto" busy={busy === m.id} onClick={() => { if (confirm(`Remove admin access for ${m.name || m.email}? Their shop account stays.`)) act(m, () => send(`/api/admins/${m.id}`, 'DELETE'), 'Access removed.') }}><Trash2 className="h-3.5 w-3.5" /> Remove</Btn>
              </div>
            )}
          </Card>
        ))}
      </div>

      <Card title="What each role can do" className="mt-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="font-semibold">Owner</dt><dd className="text-slate-600">{CAN.owner}</dd></div>
          <div><dt className="font-semibold">Staff</dt><dd className="text-slate-600">{CAN.staff}</dd></div>
        </dl>
      </Card>

      {adding && <AddPerson onClose={() => setAdding(false)} onDone={(t) => { setAdding(false); setMsg({ tone: 'ok', text: t }); reload() }} />}
    </>
  )
}

function AddPerson({ onClose, onDone }: { onClose: () => void; onDone: (text: string) => void }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'owner' | 'staff'>('staff')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    setBusy(true); setErr(null)
    try { const r = await send<{ note?: string }>('/api/admins', 'POST', { email, role }); onDone(`Added ${email} as ${role}. ${r.note || ''}`) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } finally { setBusy(false) }
  }
  return (
    <Drawer open onClose={onClose} title="Add a person" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" busy={busy} disabled={!email.includes('@')} onClick={save}>Add</Btn></>}>
      <div className="space-y-4">
        {err && <Notice tone="error">{err}</Notice>}
        <p className="text-sm text-slate-600">They need a Honic account first (signed up on the shop with this email). After you add them, they sign in here and set up two-step verification on their own phone.</p>
        <Field label="Their account email"><input className={input} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
        <Field label="Role">
          <select className={input} value={role} onChange={(e) => setRole(e.target.value as 'owner' | 'staff')}><option value="staff">Staff</option><option value="owner">Owner</option></select>
        </Field>
        <p className="text-xs text-slate-500">{CAN[role]}</p>
      </div>
    </Drawer>
  )
}
