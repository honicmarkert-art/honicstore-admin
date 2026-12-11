"use client"

import { useState } from 'react'
import { KeyRound, ShieldAlert, ShieldCheck, Trash2, UserPlus, UserRoundPlus } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Field, Notice, PageHeader, ago, input, send, useAdmin } from '@/components/kit'

type Member = { id: string; name: string; email: string; active: boolean; role: 'owner' | 'staff'; documents: boolean; finance: boolean; since: string | null; twoStep: boolean; lastSignIn: string | null; you: boolean }

const CAN = {
  owner: 'Everything, including reports, money history (sales, cash counts, expenses, invoice payments), money out (payouts, refunds), seller plans, coupons, campaigns, security and this team.',
  staff: 'Selling at the counter, today\'s shop sales and cash count, expenses, orders, products, categories, reviews, price offers, customers, ads and recording project spending, without other money amounts. Documents and project finance (Overview, Invoices) only if you allow them below. Never reports, past days of shop sales, invoice payments, sales figures, payouts, refunds, plans, coupons, campaigns, security or team changes.',
}

export default function AdminsPage() {
  const { data, error, reload } = useAdmin<{ team: Member[] }>('/api/admins')
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState(false)
  const [resetFor, setResetFor] = useState<Member | null>(null)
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
        <Btn onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> Add existing account</Btn>
        <Btn variant="primary" onClick={() => setCreating(true)}><UserRoundPlus className="h-4 w-4" /> Create staff account</Btn>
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
              {m.role === 'staff' && (
                <li>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input type="checkbox" className="h-4 w-4 accent-orange-500" checked={m.documents} disabled={busy === m.id}
                      onChange={(e) => { const on = e.target.checked; act(m, () => send(`/api/admins/${m.id}`, 'PATCH', { documents: on }), `${m.name || m.email} can ${on ? 'now' : 'no longer'} use documents.`) }} />
                    <span>May use documents (invoices, quotations, delivery notes, reports, agreements)</span>
                  </label>
                </li>
              )}
              {m.role === 'staff' && (
                <li>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input type="checkbox" className="h-4 w-4 accent-orange-500" checked={m.finance} disabled={busy === m.id}
                      onChange={(e) => { const on = e.target.checked; act(m, () => send(`/api/admins/${m.id}`, 'PATCH', { finance: on }), `${m.name || m.email} can ${on ? 'now' : 'no longer'} see project finance.`) }} />
                    <span>May see project finance: Overview and Invoices with their amounts (everyone can record Spending)</span>
                  </label>
                </li>
              )}
            </ul>
            {!m.you && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <label className="text-xs text-slate-500" htmlFor={`role-${m.id}`}>Role</label>
                <select id={`role-${m.id}`} className={`${input} w-auto py-1.5`} value={m.role} disabled={busy === m.id}
                  onChange={(e) => { const role = e.target.value as Member['role']; if (confirm(`Make ${m.name || m.email} ${role}?`)) act(m, () => send(`/api/admins/${m.id}`, 'PATCH', { role }), `${m.name || m.email} is now ${role}.`) }}>
                  <option value="owner">Owner</option><option value="staff">Staff</option>
                </select>
                {m.role === 'staff' && <Btn small busy={busy === m.id} onClick={() => setResetFor(m)}><KeyRound className="h-3.5 w-3.5" /> Set new password</Btn>}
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

      {creating && <CreateStaff onClose={() => setCreating(false)} onDone={(t) => { setCreating(false); setMsg({ tone: 'ok', text: t }); reload() }} />}
      {resetFor && <SetPassword m={resetFor} onClose={() => setResetFor(null)} onDone={(t) => { setResetFor(null); setMsg({ tone: 'ok', text: t }) }} />}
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

const weakPassword = (p: string) => p.length < 10 || !/[A-Za-z]/.test(p) || !/\d/.test(p)

/** A new staff account with a first password the owner gives them (they can change it later under Your account). */
function CreateStaff({ onClose, onDone }: { onClose: () => void; onDone: (text: string) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [documents, setDocuments] = useState(false)
  const [finance, setFinance] = useState(false)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const weak = !!password && weakPassword(password)
  const save = async () => {
    setBusy(true); setErr(null)
    try { const r = await send<{ note?: string }>('/api/admins/create', 'POST', { name, email, password, documents, finance }); onDone(`Staff account created for ${name} (${email}). ${r.note || ''}`) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } finally { setBusy(false) }
  }
  return (
    <Drawer open onClose={onClose} title="Create staff account" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" busy={busy} disabled={name.trim().length < 2 || !email.includes('@') || !password || weak} onClick={save}>Create</Btn></>}>
      <div className="space-y-4">
        {err && <Notice tone="error">{err}</Notice>}
        <p className="text-sm text-slate-600">Makes a new account with the Staff role. Give them the email and password yourself. At first sign-in they set up two-step verification on their own phone, and they can change the password later under Your account.</p>
        <Field label="Their name"><input className={input} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
        <Field label="Their email"><input className={input} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
        <Field label="First password" hint={<span className={weak ? 'text-red-600' : ''}>At least 10 characters, with letters and numbers.</span>}>
          <div className="flex gap-2">
            <input className={input} type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={72} aria-invalid={weak} />
            <Btn type="button" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</Btn>
          </div>
        </Field>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange-500" checked={documents} onChange={(e) => setDocuments(e.target.checked)} />
          <span>May use documents (invoices, quotations, delivery notes, technical reports, agreements). You can change this later.</span>
        </label>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange-500" checked={finance} onChange={(e) => setFinance(e.target.checked)} />
          <span>May see project finance: Overview and Invoices with their amounts. Everyone can record Spending. You can change this later.</span>
        </label>
        <p className="text-xs text-slate-500">{CAN.staff}</p>
      </div>
    </Drawer>
  )
}

/** A new password for a staff member who forgot theirs. */
function SetPassword({ m, onClose, onDone }: { m: Member; onClose: () => void; onDone: (text: string) => void }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const weak = !!password && weakPassword(password)
  const save = async () => {
    setBusy(true); setErr(null)
    try { await send(`/api/admins/${m.id}`, 'PATCH', { password }); onDone(`New password set for ${m.name || m.email}. Give it to them; they can change it under Your account.`) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } finally { setBusy(false) }
  }
  return (
    <Drawer open onClose={onClose} title={`New password for ${m.name || m.email}`} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" busy={busy} disabled={!password || weak} onClick={save}>Set password</Btn></>}>
      <div className="space-y-4">
        {err && <Notice tone="error">{err}</Notice>}
        <p className="text-sm text-slate-600">Their old password stops working. Their two-step verification stays as it is.</p>
        <Field label="New password" hint={<span className={weak ? 'text-red-600' : ''}>At least 10 characters, with letters and numbers.</span>}>
          <div className="flex gap-2">
            <input className={input} type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={72} aria-invalid={weak} />
            <Btn type="button" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</Btn>
          </div>
        </Field>
      </div>
    </Drawer>
  )
}
