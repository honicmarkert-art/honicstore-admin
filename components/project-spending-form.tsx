"use client"

/** Record money spent on a project: type, amount, date, supplier or person paid, how it was paid, receipt photo. */
import { useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Btn, Field, Notice, input, send, uploadImage } from '@/components/kit'
import { COST_KINDS, COST_LABEL, PAID_VIA, PAID_VIA_LABEL, type CostKind, type PaidVia } from '@/lib/projects'

/** project choice for money not spent on one project */
const GENERAL = 'general'

const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)

export function ProjectSpendingForm({ projects, projectId, onSaved }: { projects?: { id: string; name: string }[]; projectId?: string; onSaved: () => void }) {
  const blank = { project: projectId || '', kind: 'component' as CostKind, amount: '', spent_on: today(), supplier: '', payee: '', paid_via: 'mobile_money' as PaidVia, note: '', receipt_url: '' }
  const [f, setF] = useState(blank)
  const [busy, setBusy] = useState<'save' | 'photo' | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const people = f.kind === 'people'
  const amount = Number(f.amount)

  const photo = async (file: File | undefined) => {
    if (!file) return
    setBusy('photo'); setMsg(null)
    try { set('receipt_url', await uploadImage(file, 'receipts')) } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Upload failed' }) } finally { setBusy(null) }
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!f.project) return setMsg({ tone: 'error', text: 'Choose the project, or Other.' })
    if (f.project === GENERAL && !f.note.trim()) return setMsg({ tone: 'error', text: 'Write what it was for in the note.' })
    if (!(amount > 0)) return setMsg({ tone: 'error', text: 'Enter the amount.' })
    if (people && !f.payee.trim()) return setMsg({ tone: 'error', text: 'Enter who was paid.' })
    setBusy('save'); setMsg(null)
    try {
      await send(f.project === GENERAL ? '/api/project-finance/costs' : `/api/projects/${f.project}/costs`, 'POST', {
        kind: f.kind, amount, spent_on: f.spent_on, note: f.note, supplier: people ? '' : f.supplier, payee: people ? f.payee : '',
        paid_via: f.paid_via, receipt_url: f.receipt_url || null,
      })
      setF({ ...blank, project: f.project, kind: f.kind, paid_via: f.paid_via })
      setMsg({ tone: 'ok', text: `${COST_LABEL[f.kind]} of TSh ${Math.round(amount).toLocaleString('en-US')} saved.` })
      onSaved()
    } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save' }) } finally { setBusy(null) }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      {projects && (
        <Field label="Project">
          <select className={input} value={f.project} onChange={(e) => set('project', e.target.value)} required>
            <option value="">Choose a project…</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value={GENERAL}>Other (not for one project): office, transport, tools…</option>
          </select>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type"><select className={input} value={f.kind} onChange={(e) => set('kind', e.target.value as CostKind)}>{COST_KINDS.map((k) => <option key={k} value={k}>{COST_LABEL[k]}</option>)}</select></Field>
        <Field label="Amount (TSh)"><input className={input} inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" required /></Field>
        <Field label="Date"><input className={input} type="date" value={f.spent_on} max={today()} onChange={(e) => set('spent_on', e.target.value || today())} /></Field>
        <Field label="Paid by"><select className={input} value={f.paid_via} onChange={(e) => set('paid_via', e.target.value as PaidVia)}>{PAID_VIA.map((v) => <option key={v} value={v}>{PAID_VIA_LABEL[v]}</option>)}</select></Field>
        {people
          ? <Field label="Who was paid" className="sm:col-span-2" hint="e.g. the technician or partner, and their part of the work in the note"><input className={input} value={f.payee} maxLength={160} onChange={(e) => set('payee', e.target.value)} required /></Field>
          : <Field label="Supplier / shop" className="sm:col-span-2"><input className={input} value={f.supplier} maxLength={160} onChange={(e) => set('supplier', e.target.value)} placeholder="optional" /></Field>}
        <Field label="Note" className="sm:col-span-2"><input className={input} value={f.note} maxLength={300} onChange={(e) => set('note', e.target.value)} placeholder={f.project === GENERAL ? 'what it was for (needed)' : 'what it was for (optional)'} required={f.project === GENERAL} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {f.receipt_url ? (
          <span className="relative inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <a href={f.receipt_url} target="_blank" rel="noopener noreferrer"><img src={f.receipt_url} alt="Receipt" className="h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200" /></a>
            <button type="button" onClick={() => set('receipt_url', '')} aria-label="Remove receipt photo" className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-slate-900 text-white"><X className="h-3.5 w-3.5" /></button>
          </span>
        ) : (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
            <ImagePlus className="h-4 w-4" /> {busy === 'photo' ? 'Uploading…' : 'Receipt photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy === 'photo'} onChange={(e) => photo(e.target.files?.[0])} />
          </label>
        )}
        <Btn type="submit" variant="primary" busy={busy === 'save'} disabled={busy === 'photo'} className="ml-auto">Save spending</Btn>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </form>
  )
}
