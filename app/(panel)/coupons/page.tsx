"use client"

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, PageHeader, Table, Tabs, Toggle, input, send, td, tsh, when, useAdmin } from '@/components/kit'

type Coupon = { id: string; code: string; name: string; description: string | null; discount_type: 'percentage' | 'fixed'; discount_value: number; min_purchase_amount: number | null; max_discount_amount: number | null; usage_limit: number | null; used_count: number | null; start_date: string; end_date: string; is_active: boolean; owner: string; isOffer: boolean }
type Res = { coupons: Coupon[]; sellers: { id: string; name: string }[] }
const day = (d: Date) => d.toISOString().slice(0, 10)
const blank = () => ({ code: '', name: '', description: '', discount_type: 'percentage' as 'percentage' | 'fixed', discount_value: '', min_purchase_amount: '', max_discount_amount: '', usage_limit: '', start: day(new Date()), end: day(new Date(Date.now() + 30 * 864e5)), owner: '' })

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

  const create = async () => {
    if (!form) return
    setBusy('save'); setMsg(null)
    try {
      await send('/api/coupons', 'POST', {
        code: form.code, name: form.name, description: form.description || null, discount_type: form.discount_type, discount_value: n(form.discount_value) || 0,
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
        <Btn variant="primary" onClick={() => setForm(blank())}><Plus className="h-4 w-4" /> New coupon</Btn>
      </PageHeader>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Card pad={false}>
        <div className="border-b border-slate-100 p-4"><Tabs value={tab} onChange={setTab} items={[{ id: 'codes', label: 'Discount codes', count: data?.coupons.filter((c) => !c.isOffer).length }, { id: 'offers', label: 'Offer codes', count: data?.coupons.filter((c) => c.isOffer).length }]} /></div>
        <Table head={['Code', 'Discount', 'Used', 'Valid', 'Owner', 'Status', 'On']} loading={loading && !data} empty={data && list.length === 0 ? <Empty>No codes here.</Empty> : null}>
          {list.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className={td}><span className="font-mono font-bold">{c.code}</span><span className="block max-w-[260px] truncate text-xs text-slate-500">{c.description || c.name}</span></td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{c.discount_type === 'percentage' ? `${c.discount_value}%` : tsh(c.discount_value)}{c.min_purchase_amount ? <span className="block text-xs font-normal text-slate-500">min {tsh(c.min_purchase_amount)}</span> : null}</td>
              <td className={`${td} tabular-nums`}>{c.used_count || 0}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</td>
              <td className={`${td} whitespace-nowrap text-xs text-slate-500`}>{when(c.start_date, false)} –<br />{when(c.end_date, false)}</td>
              <td className={`${td} text-slate-600`}>{c.owner}</td>
              <td className={td}>{couponState(c)}</td>
              <td className={td}><Toggle label={`Switch ${c.code}`} on={c.is_active} disabled={busy === c.id} onChange={(v) => toggle(c, v)} /></td>
            </tr>
          ))}
        </Table>
      </Card>

      <Drawer open={!!form} onClose={() => setForm(null)} title="New coupon" footer={<><Btn variant="ghost" onClick={() => setForm(null)}>Cancel</Btn><Btn variant="primary" busy={busy === 'save'} disabled={!form?.code || !form?.name || !form?.discount_value} onClick={create}>Create</Btn></>}>
        {form && (
          <div className="space-y-4">
            <Field label="Code" hint="4–24 letters, numbers or dashes. Shoppers type this."><input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) })} placeholder="KARIBU10" className={`${input} font-mono`} /></Field>
            <Field label="Name (for you)"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} placeholder="Welcome discount" className={input} /></Field>
            <Field label="Note (optional)"><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={300} className={input} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type"><select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value as 'percentage' | 'fixed' })} className={input}><option value="percentage">Percent off</option><option value="fixed">TSh off</option></select></Field>
              <Field label={form.discount_type === 'percentage' ? 'Percent (max 90)' : 'Amount (TSh)'}><input inputMode="numeric" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value.replace(/\D/g, '') })} className={input} /></Field>
              <Field label="Minimum order (TSh)"><input inputMode="numeric" value={form.min_purchase_amount} onChange={(e) => setForm({ ...form, min_purchase_amount: e.target.value.replace(/\D/g, '') })} placeholder="none" className={input} /></Field>
              <Field label="Max discount (TSh)"><input inputMode="numeric" value={form.max_discount_amount} onChange={(e) => setForm({ ...form, max_discount_amount: e.target.value.replace(/\D/g, '') })} placeholder="none" className={input} /></Field>
              <Field label="Starts"><input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className={input} /></Field>
              <Field label="Ends"><input type="date" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className={input} /></Field>
            </div>
            <Field label="How many times it can be used" hint="Leave empty for no limit"><input inputMode="numeric" value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: e.target.value.replace(/\D/g, '') })} placeholder="no limit" className={input} /></Field>
            <Field label="Whose products" hint="A seller's code only discounts that seller's products."><select value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} className={input}><option value="">Honic (store products)</option>{data?.sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          </div>
        )}
      </Drawer>
    </>
  )
}
