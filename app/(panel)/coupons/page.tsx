"use client"

import { useEffect, useState } from 'react'
import { Plus, Search, Truck, X } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, PageHeader, Table, Tabs, Toggle, input, send, td, tsh, when, useAdmin } from '@/components/kit'

type Coupon = { id: string; code: string; name: string; description: string | null; discount_type: 'percentage' | 'fixed'; discount_value: number; min_purchase_amount: number | null; max_discount_amount: number | null; usage_limit: number | null; used_count: number | null; start_date: string; end_date: string; is_active: boolean; owner: string; isOffer: boolean; free_shipping?: boolean; applies_to_all_products?: boolean; product_ids?: string[] | null }
type Res = { coupons: Coupon[]; sellers: { id: string; name: string }[] }
const day = (d: Date) => d.toISOString().slice(0, 10)
const blank = () => ({ code: '', name: '', description: '', discount_type: 'percentage' as 'percentage' | 'fixed', discount_value: '', min_purchase_amount: '', max_discount_amount: '', usage_limit: '', start: day(new Date()), end: day(new Date(Date.now() + 30 * 864e5)), owner: '', free_shipping: false, products: [] as { id: number; name: string }[] })

function couponState(c: Coupon) {
  const now = Date.now()
  if (!c.is_active) return <Badge>Off</Badge>
  if (c.usage_limit && (c.used_count || 0) >= c.usage_limit) return <Badge tone="blue">Used up</Badge>
  if (new Date(c.end_date).getTime() < now) return <Badge>Expired</Badge>
  if (new Date(c.start_date).getTime() > now) return <Badge tone="violet">Starts later</Badge>
  return <Badge tone="green">Live</Badge>
}


export default function CouponsPage() {
  const { data, loading, reload, setData } = useAdmin<Res>('/api/coupons')
  const [tab, setTab] = useState<'codes' | 'offers'>('codes')
  const [form, setForm] = useState<ReturnType<typeof blank> | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const list = (data?.coupons || []).filter((c) => (tab === 'offers' ? c.isOffer : !c.isOffer))
  const n = (v: string) => (v.trim() ? Number(v.replace(/[^\d.]/g, '')) : null)
  const [pickMode, setPickMode] = useState<'all' | 'some'>('all')
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ id: number; name: string; price: number }[]>([])
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    const t = setTimeout(async () => {
      const d = await fetch(`/api/products?q=${encodeURIComponent(term)}&visibility=visible`, { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).catch(() => ({}))
      setFound(((d.products || []) as { id: number; name: string; price: number }[]).slice(0, 10))
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const create = async () => {
    if (!form) return
    setBusy('save'); setMsg(null)
    try {
      await send('/api/coupons', 'POST', {
        code: form.code, name: form.name, description: form.description || null, discount_type: form.discount_type, discount_value: n(form.discount_value) || 0,
        free_shipping: form.free_shipping, product_ids: pickMode === 'some' ? form.products.map((p) => p.id) : [],
        min_purchase_amount: n(form.min_purchase_amount), max_discount_amount: n(form.max_discount_amount), usage_limit: n(form.usage_limit),
        start_date: new Date(`${form.start}T00:00:00+03:00`).toISOString(), end_date: new Date(`${form.end}T23:59:59+03:00`).toISOString(), owner: form.owner || null,
      })
      setForm(null); setMsg({ tone: 'ok', text: 'Coupon created.' }); reload()
    } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }
  const toggle = async (c: Coupon, v: boolean) => {
    setBusy(c.id)
    try { await send(`/api/coupons/${c.id}`, 'PATCH', { is_active: v }); setData((d) => d ? { ...d, coupons: d.coupons.map((x) => (x.id === c.id ? { ...x, is_active: v } : x)) } : d) }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }
  return (
    <>
      <PageHeader title="Coupons" text="Discount codes shoppers type at checkout. Offer codes (OFR-) are made automatically when you accept a price offer.">
        <Btn variant="primary" onClick={() => { setForm(blank()); setPickMode('all'); setQ('') }}><Plus className="h-4 w-4" /> New coupon</Btn>
      </PageHeader>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Card pad={false}>
        <div className="border-b border-slate-100 p-4"><Tabs value={tab} onChange={setTab} items={[{ id: 'codes', label: 'Discount codes', count: data?.coupons.filter((c) => !c.isOffer).length }, { id: 'offers', label: 'Offer codes', count: data?.coupons.filter((c) => c.isOffer).length }]} /></div>
        <Table head={['Code', 'Discount', 'Used', 'Valid', 'Owner', 'Status', 'On']} loading={loading && !data} empty={data && list.length === 0 ? <Empty>No codes here.</Empty> : null}>
          {list.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className={td}><span className="font-mono font-bold">{c.code}</span><span className="block max-w-[260px] truncate text-xs text-slate-500">{c.description || c.name}</span></td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{Number(c.discount_value) > 0 ? (c.discount_type === 'percentage' ? `${c.discount_value}%` : tsh(c.discount_value)) : null}{c.free_shipping ? <span className="ml-1 inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-700"><Truck className="h-3 w-3" />Free delivery</span> : null}{c.applies_to_all_products === false && c.product_ids?.length ? <span className="block text-xs font-normal text-slate-500">{c.product_ids.length} selected product{c.product_ids.length === 1 ? '' : 's'}</span> : null}{c.min_purchase_amount ? <span className="block text-xs font-normal text-slate-500">min {tsh(c.min_purchase_amount)}</span> : null}</td>
              <td className={`${td} tabular-nums`}>{c.used_count || 0}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
              <td className={`${td} whitespace-nowrap text-xs text-slate-500`}>{when(c.start_date, false)} –<br />{when(c.end_date, false)}</td>
              <td className={`${td} text-slate-600`}>{c.owner}</td>
              <td className={td}>{couponState(c)}</td>
              <td className={td}><Toggle label={`Switch ${c.code}`} on={c.is_active} disabled={busy === c.id} onChange={(v) => toggle(c, v)} /></td>
            </tr>
          ))}
        </Table>
      </Card>

      <Drawer open={!!form} onClose={() => setForm(null)} title="New coupon" footer={<><Btn variant="ghost" onClick={() => setForm(null)}>Cancel</Btn><Btn variant="primary" busy={busy === 'save'} disabled={!form?.code || !form?.name || (!form?.discount_value && !form?.free_shipping) || (pickMode === 'some' && !form?.products.length)} onClick={create}>Create</Btn></>}>
        {form && (
          <div className="space-y-4">
            <Field label="Code" hint="4–24 letters, numbers or dashes. Shoppers type this."><input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) })} placeholder="KARIBU10" className={`${input} font-mono`} /></Field>
            <Field label="Name (for you)"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} placeholder="Welcome discount" className={input} /></Field>
            <Field label="Note (optional)"><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={300} className={input} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type"><select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value as 'percentage' | 'fixed' })} className={input}><option value="percentage">Percent off</option><option value="fixed">TSh off</option></select></Field>
              <Field label={form.discount_type === 'percentage' ? `Percent (max 90)${form.free_shipping ? ', optional' : ''}` : `Amount (TSh)${form.free_shipping ? ', optional' : ''}`}><input inputMode="numeric" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value.replace(/\D/g, '') })} className={input} /></Field>
              <Field label="Minimum order (TSh)"><input inputMode="numeric" value={form.min_purchase_amount} onChange={(e) => setForm({ ...form, min_purchase_amount: e.target.value.replace(/\D/g, '') })} placeholder="none" className={input} /></Field>
              <Field label="Max discount (TSh)"><input inputMode="numeric" value={form.max_discount_amount} onChange={(e) => setForm({ ...form, max_discount_amount: e.target.value.replace(/\D/g, '') })} placeholder="none" className={input} /></Field>
              <Field label="Starts"><input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className={input} /></Field>
              <Field label="Ends"><input type="date" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className={input} /></Field>
            </div>
            <Field label="How many times it can be used" hint="Leave empty for no limit"><input inputMode="numeric" value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: e.target.value.replace(/\D/g, '') })} placeholder="no limit" className={input} /></Field>
            <label className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-3 py-2.5 ring-1 ring-emerald-100">
              <span className="text-sm"><b className="flex items-center gap-1.5"><Truck className="h-4 w-4 text-emerald-700" />Free delivery</b><span className="text-xs text-slate-600">Takes the delivery charge off (within Tanzania, not China freight). Alone or with the discount.</span></span>
              <Toggle label="Free delivery" on={form.free_shipping} onChange={(v) => setForm({ ...form, free_shipping: v })} />
            </label>
            <Field label="Applies to">
              <div className="flex gap-2">
                <button type="button" onClick={() => setPickMode('all')} className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${pickMode === 'all' ? 'bg-slate-900 text-white ring-slate-900' : 'ring-slate-200'}`}>All products</button>
                <button type="button" onClick={() => setPickMode('some')} className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${pickMode === 'some' ? 'bg-slate-900 text-white ring-slate-900' : 'ring-slate-200'}`}>Selected products</button>
              </div>
            </Field>
            {pickMode === 'some' && (
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                {!!form.products.length && (
                  <ul className="mb-2 flex flex-wrap gap-1.5">
                    {form.products.map((p) => (
                      <li key={p.id} className="flex items-center gap-1 rounded-full bg-white py-1 pl-2.5 pr-1 text-xs ring-1 ring-slate-200">
                        <span className="max-w-[180px] truncate">{p.name}</span>
                        <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setForm({ ...form, products: form.products.filter((x) => x.id !== p.id) })} className="rounded-full p-0.5 hover:bg-slate-100"><X className="h-3 w-3" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products to add" aria-label="Search products" className={`${input} pl-9`} /></label>
                {q.trim().length >= 2 && !!found.length && (
                  <ul className="mt-1 max-h-52 overflow-y-auto rounded-lg bg-white ring-1 ring-slate-200">
                    {found.map((p) => {
                      const on = form.products.some((x) => x.id === p.id)
                      return <li key={p.id}><button type="button" disabled={on} onClick={() => setForm({ ...form, products: [...form.products, { id: p.id, name: p.name }] })} className="block w-full truncate px-3 py-2 text-left text-sm hover:bg-orange-50 disabled:opacity-50">{p.name} <span className="text-xs text-slate-400">{tsh(p.price)}</span>{on ? ' · added' : ''}</button></li>
                    })}
                  </ul>
                )}
                <p className="mt-2 text-xs text-slate-500">The discount is counted only on these products.</p>
              </div>
            )}
            <Field label="Whose products" hint="A seller's code only discounts that seller's products."><select value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} className={input}><option value="">Honic (store products)</option>{data?.sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          </div>
        )}
      </Drawer>
    </>
  )
}
