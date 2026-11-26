"use client"

import { useState } from 'react'
import { Check, Plus, Trash2, X } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, PageHeader, Toggle, input, send, useAdmin } from '@/components/kit'

type Feature = { feature_name: string; feature_description: string | null; is_included: boolean }
type Plan = {
  id: string; name: string; slug: string; description: string | null; price: number; yearly_price: number | null; currency: 'TZS' | 'USD'
  is_active: boolean; max_products: number | null; commission_rate: number; display_order: number; sellers: number; features: Feature[]
}
type Form = Omit<Plan, 'id' | 'sellers'>

const money = (n: number | null, c: string) => (n == null ? '—' : Number(n) === 0 ? 'Free' : `${c === 'USD' ? '$' : 'TSh '}${Math.round(Number(n)).toLocaleString('en-US')}`)
const blank = (order: number): Form => ({ name: '', slug: '', description: '', price: 0, yearly_price: null, currency: 'TZS', is_active: true, max_products: null, commission_rate: 10, display_order: order, features: [] })
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

export default function PlansPage() {
  const { data, error, reload } = useAdmin<{ plans: Plan[] }>('/api/plans')
  const [editing, setEditing] = useState<{ id: string | null; form: Form } | null>(null)
  const plans = data?.plans || []

  return (
    <>
      <PageHeader title="Seller plans" text="What sellers pay to list on Honic and the commission Honic keeps from each sale.">
        <Btn variant="primary" onClick={() => setEditing({ id: null, form: blank((plans.at(-1)?.display_order || 0) + 1) })}><Plus className="h-4 w-4" /> New plan</Btn>
      </PageHeader>
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
      {!data && !error && <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-64 animate-pulse rounded-2xl bg-white" />)}</div>}
      {data && plans.length === 0 && <Card><Empty>No plans yet.</Empty></Card>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id} className={p.is_active ? '' : 'opacity-70'}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold">{p.name}</h2>
                {p.description && <p className="mt-0.5 text-sm text-slate-500">{p.description}</p>}
              </div>
              {p.is_active ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-slate-500">Monthly</dt><dd className="font-semibold tabular-nums">{money(p.price, p.currency)}</dd></div>
              <div><dt className="text-xs text-slate-500">Yearly</dt><dd className="font-semibold tabular-nums">{money(p.yearly_price, p.currency)}</dd></div>
              <div><dt className="text-xs text-slate-500">Commission</dt><dd className="font-semibold tabular-nums">{Number(p.commission_rate)}%</dd></div>
              <div><dt className="text-xs text-slate-500">Products</dt><dd className="font-semibold">{p.max_products ? `Up to ${p.max_products}` : 'No limit'}</dd></div>
            </dl>
            {p.features.length > 0 && (
              <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
                {p.features.map((f, i) => (
                  <li key={i} className={`flex gap-2 ${f.is_included ? '' : 'text-slate-400 line-through'}`}>
                    {f.is_included ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 h-4 w-4 shrink-0" />}{f.feature_name}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">{p.sellers} seller{p.sellers === 1 ? '' : 's'}</span>
              <Btn small onClick={() => setEditing({ id: p.id, form: { ...p, price: Number(p.price), yearly_price: p.yearly_price == null ? null : Number(p.yearly_price), commission_rate: Number(p.commission_rate), features: p.features.map((f) => ({ ...f })) } })}>Edit</Btn>
            </div>
          </Card>
        ))}
      </div>
      {editing && <PlanEditor key={editing.id || 'new'} id={editing.id} initial={editing.form} sellers={plans.find((p) => p.id === editing.id)?.sellers || 0} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </>
  )
}

function PlanEditor({ id, initial, sellers, onClose, onSaved }: { id: string | null; initial: Form; sellers: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(initial)
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))
  const num = (s: string) => (s.trim() === '' ? null : Math.max(0, Number(s.replace(/[^0-9.]/g, '')) || 0))
  const setFeature = (i: number, patch: Partial<Feature>) => set('features', f.features.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const rateChanged = id && sellers > 0 && Number(initial.commission_rate) !== Number(f.commission_rate)

  const save = async () => {
    setBusy('save'); setErr(null)
    try {
      const body = { ...f, price: Math.round(f.price || 0), yearly_price: f.yearly_price == null ? null : Math.round(f.yearly_price), features: f.features.filter((x) => x.feature_name.trim()) }
      await send(id ? `/api/plans/${id}` : '/api/plans', id ? 'PATCH' : 'POST', body)
      onSaved()
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(null) }
  }
  const remove = async () => {
    if (!id || !confirm(`Delete the ${initial.name} plan?`)) return
    setBusy('delete'); setErr(null)
    try { await send(`/api/plans/${id}`, 'DELETE'); onSaved() } catch (e) { setErr(e instanceof Error ? e.message : 'Could not delete') } finally { setBusy(null) }
  }

  return (
    <Drawer open onClose={onClose} title={id ? `Edit ${initial.name}` : 'New plan'} footer={<>
      {id && <Btn variant="danger" busy={busy === 'delete'} disabled={!!busy} onClick={remove} className="mr-auto"><Trash2 className="h-4 w-4" /> Delete</Btn>}
      <Btn onClick={onClose}>Cancel</Btn>
      <Btn variant="primary" busy={busy === 'save'} disabled={!!busy} onClick={save}>{id ? 'Save plan' : 'Create plan'}</Btn>
    </>}>
      <div className="space-y-4">
        {err && <Notice tone="error">{err}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan name"><input className={input} value={f.name} maxLength={100} onChange={(e) => { const name = e.target.value; setF((x) => ({ ...x, name, ...(id ? {} : { slug: slugify(name) }) })) }} /></Field>
          <Field label="Short name (slug)" hint="Used in links. Lowercase, numbers, dashes."><input className={input} value={f.slug} maxLength={60} onChange={(e) => set('slug', slugify(e.target.value))} /></Field>
        </div>
        <Field label="Description"><input className={input} value={f.description || ''} maxLength={500} onChange={(e) => set('description', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency"><select className={input} value={f.currency} onChange={(e) => set('currency', e.target.value as Form['currency'])}><option value="TZS">TSh</option><option value="USD">US $</option></select></Field>
          <Field label="Monthly price" hint="0 = free"><input className={input} inputMode="numeric" value={f.price ?? 0} onChange={(e) => set('price', num(e.target.value) ?? 0)} /></Field>
          <Field label="Yearly price" hint="Empty = no yearly option"><input className={input} inputMode="numeric" value={f.yearly_price ?? ''} onChange={(e) => set('yearly_price', num(e.target.value))} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Commission %"><input className={input} inputMode="decimal" value={f.commission_rate} onChange={(e) => set('commission_rate', Math.min(100, num(e.target.value) ?? 0))} /></Field>
          <Field label="Product limit" hint="Empty = no limit"><input className={input} inputMode="numeric" value={f.max_products ?? ''} onChange={(e) => { const n = num(e.target.value); set('max_products', n ? Math.round(n) : null) }} /></Field>
          <Field label="Order on the page"><input className={input} inputMode="numeric" value={f.display_order} onChange={(e) => set('display_order', Math.round(num(e.target.value) ?? 0))} /></Field>
        </div>
        {rateChanged && <Notice tone="info">Seller payouts use each seller&apos;s current plan rate for all their completed sales, so this changes what Honic owes the {sellers} seller{sellers === 1 ? '' : 's'} on this plan, including sales not paid out yet.</Notice>}
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
          <span className="text-sm"><b className="block">Open to new sellers</b><span className="text-slate-500">Turn off to stop new sign-ups. Sellers already on it stay.</span></span>
          <Toggle on={f.is_active} onChange={(v) => set('is_active', v)} label="Open to new sellers" />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-bold">Features shown to sellers</h3><Btn small onClick={() => set('features', [...f.features, { feature_name: '', feature_description: null, is_included: true }])} disabled={f.features.length >= 30}><Plus className="h-3.5 w-3.5" /> Add</Btn></div>
          {f.features.length === 0 && <p className="text-sm text-slate-500">No features listed.</p>}
          <ul className="space-y-2">
            {f.features.map((x, i) => (
              <li key={i} className="flex items-center gap-2">
                <button type="button" onClick={() => setFeature(i, { is_included: !x.is_included })} aria-label={x.is_included ? 'Included (click to mark not included)' : 'Not included (click to mark included)'} title={x.is_included ? 'Included' : 'Not included'}
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${x.is_included ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-slate-50 text-slate-400 ring-slate-200'}`}>
                  {x.is_included ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                </button>
                <input className={`${input} py-2`} value={x.feature_name} maxLength={120} placeholder="e.g. Up to 30 products" onChange={(e) => setFeature(i, { feature_name: e.target.value })} />
                <button type="button" onClick={() => set('features', f.features.filter((_, j) => j !== i))} aria-label="Remove feature" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-slate-500">The shop&apos;s Become a seller page can take up to 5 minutes to show changes.</p>
      </div>
    </Drawer>
  )
}
