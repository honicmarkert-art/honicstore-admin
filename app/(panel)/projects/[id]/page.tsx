"use client"

import { use, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Eye, FilePlus2, Pencil, Trash2, Truck, Wallet } from 'lucide-react'
import { Badge, Btn, Card, Empty, Field, Notice, Stat, input, send, tsh, when, useAdmin } from '@/components/kit'
import { editorHref, paymentsHref, KIND_LABEL, isKind } from '@/lib/documents'
import { useCanDocuments, useIsOwner } from '@/components/role'
import { CATEGORIES, CATEGORY_LABEL, COST_KINDS, COST_LABEL, STAGE_BADGE, STAGE_LABEL, type Category, type CostKind, type Stage } from '@/lib/projects'

type Project = {
  id: string; client_name: string; title: string | null; category: Category | null; stage: Stage
  client_phone: string | null; client_email: string | null; institution: string | null
  start_date: string | null; due_date: string | null; delivered_on: string | null; notes: string; overdue: boolean; overBudget: boolean
  money: { planned: Record<'component' | 'prototype' | 'service' | 'other' | 'tax', number>; spent: Record<CostKind, number>; invoiced: number; received: number; owed: number; spentTotal: number; margin: number; cash: number; invoices: number }
  documents: { id: string; kind: string; number: string | null; total: number; paid: number; void: boolean; hidden: boolean; date: string; due: string | null }[]
  costs: { id: string; kind: CostKind; amount: number; spent_on: string; note: string }[]
}
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)
const FLOW: Stage[] = ['quoted', 'in_progress', 'testing', 'delivered', 'closed']

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const owner = useIsOwner()
  const docs = useCanDocuments() // documents only for accounts an owner allowed
  const router = useRouter()
  const { data, error, reload } = useAdmin<{ project: Project }>(/^[0-9a-f-]{36}$/i.test(id) ? `/api/projects/${id}` : null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [cost, setCost] = useState({ kind: 'component' as CostKind, amount: '', spent_on: today(), note: '', payee: '' })
  const p = data?.project

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key); setMsg(null)
    try { await fn(); setMsg({ tone: 'ok', text: ok }); await reload(); return true } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }); return false } finally { setBusy(null) }
  }
  if (!/^[0-9a-f-]{36}$/i.test(id) || error) return <Notice tone="error">{error || 'Project not found'}</Notice>
  if (!p) return <div className="h-96 animate-pulse rounded-2xl bg-white" />
  const m = p.money
  const setStage = (s: Stage) => run(`stage-${s}`, () => send(`/api/projects/${p.id}`, 'PATCH', { stage: s }), `Stage: ${STAGE_LABEL[s]}.`)
  const addCost = async () => {
    const amount = Number(cost.amount.replace(/[^0-9.]/g, ''))
    if (await run('cost', () => send(`/api/projects/${p.id}/costs`, 'POST', { ...cost, amount, payee: cost.kind === 'people' ? cost.payee : '' }), `${COST_LABEL[cost.kind]} cost of ${tsh(amount)} recorded.`)) setCost((c) => ({ ...c, amount: '', note: '', payee: '' }))
  }

  return (
    <>
      <Link href="/projects/list" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Projects</Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{p.title || p.client_name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {p.title && <span>{p.client_name}</span>}<Badge tone={STAGE_BADGE[p.stage]}>{STAGE_LABEL[p.stage]}</Badge>
            {p.category && <Badge tone="violet">{CATEGORY_LABEL[p.category]}</Badge>}
            {p.due_date && <span className={p.overdue ? 'font-semibold text-red-600' : ''}>due {when(p.due_date, false)}{p.overdue ? ' (overdue)' : ''}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {docs && <Link href={`/projects/invoice?clientName=${encodeURIComponent(p.client_name)}`}><Btn><FilePlus2 className="h-4 w-4" /> New invoice</Btn></Link>}
          {docs && <Link href={`/projects/delivery-note?clientName=${encodeURIComponent(p.client_name)}`}><Btn><Truck className="h-4 w-4" /> Delivery note</Btn></Link>}
        </div>
      </div>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      {/* stage steps */}
      <Card className="mb-5">
        <ol className="flex flex-wrap gap-2" aria-label="Stage">
          {FLOW.map((s, i) => {
            const at = FLOW.indexOf(p.stage)
            const done = p.stage !== 'cancelled' && at >= i
            return (
              <li key={s}><button type="button" disabled={!!busy || p.stage === s} onClick={() => setStage(s)} aria-current={p.stage === s ? 'step' : undefined}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${p.stage === s ? 'bg-slate-900 text-white' : done ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100' : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'}`}>
                {i + 1}. {STAGE_LABEL[s]}</button></li>
            )
          })}
          <li className="ml-auto"><button type="button" disabled={!!busy || p.stage === 'cancelled'} onClick={() => confirm('Mark this project as cancelled?') && setStage('cancelled')} className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-red-600 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50">{p.stage === 'cancelled' ? 'Cancelled' : 'Cancel project'}</button></li>
        </ol>
        {p.delivered_on && <p className="mt-2 text-xs text-slate-500">Delivered on {when(p.delivered_on, false)}</p>}
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Invoiced" value={tsh(m.invoiced)} hint={`${m.invoices} invoice${m.invoices === 1 ? '' : 's'}`} tone="emerald" />
        <Stat label="Received" value={tsh(m.received)} hint={m.owed > 0 ? `${tsh(m.owed)} still owed` : 'nothing owed'} tone={m.owed > 0 ? 'orange' : 'emerald'} />
        <Stat label="Spent" value={tsh(m.spentTotal)} hint={p.overBudget ? 'more than invoiced' : `${p.costs.length} cost line${p.costs.length === 1 ? '' : 's'}`} tone={p.overBudget ? 'red' : 'slate'} />
        <Stat label="Margin" value={tsh(m.margin)} hint={`cash in hand ${tsh(m.cash)}`} tone={m.margin < 0 ? 'red' : 'sky'} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card title="Costs">
            <div className="grid gap-2 sm:grid-cols-[140px_1fr_150px] sm:items-end">
              <Field label="Type"><select className={input} value={cost.kind} onChange={(e) => setCost((c) => ({ ...c, kind: e.target.value as CostKind }))}>{COST_KINDS.map((k) => <option key={k} value={k}>{COST_LABEL[k]}</option>)}</select></Field>
              <Field label="Amount (TSh)"><input className={input} inputMode="numeric" value={cost.amount} onChange={(e) => setCost((c) => ({ ...c, amount: e.target.value.replace(/[^0-9]/g, '') }))} placeholder="25000" /></Field>
              <Field label="Date"><input type="date" className={input} value={cost.spent_on} max={today()} onChange={(e) => setCost((c) => ({ ...c, spent_on: e.target.value }))} /></Field>
            </div>
            {cost.kind === 'people' && <div className="mt-2"><Field label="Who was paid"><input className={input} value={cost.payee} maxLength={160} placeholder="e.g. the technician or partner" onChange={(e) => setCost((c) => ({ ...c, payee: e.target.value }))} /></Field></div>}
            <div className="mt-2 flex gap-2">
              <input className={input} value={cost.note} maxLength={300} placeholder="What was bought / done (e.g. 2 relays + sensor from Kariakoo)" onChange={(e) => setCost((c) => ({ ...c, note: e.target.value }))} />
              <Btn variant="primary" busy={busy === 'cost'} disabled={!Number(cost.amount) || (cost.kind === 'people' && !cost.payee.trim())} onClick={addCost}>Add</Btn>
            </div>
            {p.costs.length === 0 ? <p className="mt-4 text-sm text-slate-500">No costs yet. Record each purchase or job here to see the real margin.</p> : (
              <ul className="mt-4 divide-y divide-slate-100">
                {p.costs.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                    <Badge>{COST_LABEL[c.kind]}</Badge>
                    <span className="min-w-0 flex-1"><span className="block truncate">{c.note || '—'}</span><span className="text-xs text-slate-500">{when(c.spent_on, false)}</span></span>
                    <b className="tabular-nums">{tsh(c.amount)}</b>
                    <button type="button" aria-label="Remove cost" title="Remove (kept in the security log)" disabled={busy === c.id} onClick={() => confirm(`Remove ${tsh(c.amount)} ${COST_LABEL[c.kind]}?`) && run(c.id, () => send(`/api/projects/${p.id}/costs?cost=${c.id}`, 'DELETE'), 'Cost removed.')} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {docs && <Card title="Documents" pad={false}>
            {p.documents.length === 0 ? <Empty>No documents yet. Use New invoice above: it joins this project by itself.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {p.documents.map((d) => {
                  const kind = isKind(d.kind) ? d.kind : 'invoice'
                  return (
                    <li key={d.id} className={`flex flex-wrap items-center gap-3 px-5 py-3 text-sm ${d.void ? 'opacity-60' : ''}`}>
                      <span className="min-w-0 flex-1"><b>{d.number || '—'}</b> <span className="text-slate-500">· {KIND_LABEL[kind]} · {when(d.date, false)}</span>
                        {d.void && <Badge tone="red">Void</Badge>}{d.hidden && !d.void && <> <Badge>Hidden</Badge></>}
                        {kind === 'invoice' && <span className="block text-xs tabular-nums text-slate-500">{tsh(d.total)} · paid {tsh(d.paid)}{d.total - d.paid > 0 && !d.void ? ` · ${tsh(d.total - d.paid)} owed` : ''}</span>}
                      </span>
                      <span className="flex gap-1">
                        <Link href={editorHref(kind, 'project', d.id, 'preview')}><Btn small variant="ghost" aria-label="Preview"><Eye className="h-4 w-4" /></Btn></Link>
                        {!d.void && <Link href={editorHref(kind, 'project', d.id, 'edit')}><Btn small variant="ghost" aria-label="Edit"><Pencil className="h-4 w-4" /></Btn></Link>}
                        {owner && kind === 'invoice' && <Link href={paymentsHref('project', d.id)}><Btn small><Wallet className="h-4 w-4" /> Payments</Btn></Link>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>}
        </div>

        <div className="space-y-5">
          <Card title="Planned vs spent">
            <ul className="space-y-3 text-sm">
              {(['component', 'prototype', 'service'] as const).map((k) => {
                const planned = m.planned[k], spent = m.spent[k]
                return (
                  <li key={k}>
                    <div className="flex justify-between"><span>{COST_LABEL[k]}</span><span className={`tabular-nums ${spent > planned ? 'text-red-600' : 'text-slate-600'}`}>{tsh(spent)} of {tsh(planned)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${spent > planned ? 'bg-red-500' : 'bg-orange-400'}`} style={{ width: `${planned > 0 ? Math.min(100, (spent / planned) * 100) : spent > 0 ? 100 : 0}%` }} /></div>
                  </li>
                )
              })}
              {m.spent.other > 0 && <li className="flex justify-between text-slate-600"><span>Other</span><span className="tabular-nums">{tsh(m.spent.other)}</span></li>}
              {m.planned.tax > 0 && <li className="text-xs text-slate-500">Tax on invoices: {tsh(m.planned.tax)}</li>}
            </ul>
          </Card>
          <Details p={p} onSaved={() => { setMsg({ tone: 'ok', text: 'Project saved.' }); reload() }} onDeleted={() => router.push('/projects/list')} />
        </div>
      </div>
    </>
  )
}

function Details({ p, onSaved, onDeleted }: { p: Project; onSaved: () => void; onDeleted: () => void }) {
  const [f, setF] = useState({ title: p.title || '', client_name: p.client_name, category: p.category || '', client_phone: p.client_phone || '', client_email: p.client_email || '', institution: p.institution || '', start_date: p.start_date || '', due_date: p.due_date || '', delivered_on: p.delivered_on || '', notes: p.notes || '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    setBusy(true); setErr(null)
    try { await send(`/api/projects/${p.id}`, 'PATCH', { ...f, category: f.category || null }); onSaved() } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!confirm('Delete this empty project?')) return
    try { await send(`/api/projects/${p.id}`, 'DELETE'); onDeleted() } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') }
  }
  return (
    <Card title="Details">
      <div className="space-y-3">
        {err && <Notice tone="error">{err}</Notice>}
        <Field label="Project title"><input className={input} value={f.title} maxLength={200} placeholder="e.g. Smart irrigation system" onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="Client name" hint="New invoices with this exact client name join this project."><input className={input} value={f.client_name} maxLength={200} onChange={(e) => set('client_name', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category" hint="Also sets the reference on its invoices."><select className={input} value={f.category} onChange={(e) => set('category', e.target.value)}><option value="">—</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></Field>
          <Field label="Institution"><input className={input} value={f.institution} maxLength={200} onChange={(e) => set('institution', e.target.value)} /></Field>
          <Field label="Phone"><input className={input} inputMode="tel" value={f.client_phone} maxLength={40} onChange={(e) => set('client_phone', e.target.value)} /></Field>
          <Field label="Email"><input className={input} type="email" value={f.client_email} maxLength={200} onChange={(e) => set('client_email', e.target.value)} /></Field>
          <Field label="Started"><input type="date" className={input} value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
          <Field label="Due"><input type="date" className={input} value={f.due_date} onChange={(e) => set('due_date', e.target.value)} /></Field>
          <Field label="Delivered on"><input type="date" className={input} value={f.delivered_on} onChange={(e) => set('delivered_on', e.target.value)} /></Field>
        </div>
        <Field label="Notes"><textarea className={`${input} min-h-[90px]`} value={f.notes} maxLength={4000} onChange={(e) => set('notes', e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2">
          <Btn variant="primary" busy={busy} onClick={save}>Save details</Btn>
          {p.documents.length === 0 && p.costs.length === 0 && <Btn variant="danger" className="ml-auto" onClick={remove}><Trash2 className="h-4 w-4" /> Delete</Btn>}
        </div>
      </div>
    </Card>
  )
}

