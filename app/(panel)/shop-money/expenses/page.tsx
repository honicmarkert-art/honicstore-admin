"use client"

/**
 * Shop expenses (staff and owners): record what the shop spends, with a receipt photo. "Stock bought"
 * linked to a product also adds the pieces to its stock and averages its buying price
 * (/shop-money/expenses?buy=ID opens it for that product). Owners can cancel an entry (kept, crossed out).
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ImagePlus, Loader2, Plus, Receipt, Search, X } from 'lucide-react'
import { Badge, Btn, Card, Empty, Field, Notice, PageHeader, input, send, tsh, uploadImage, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { CounterTabs } from '@/components/counter-tabs'

const CATS: Record<string, string> = {
  stock: 'Stock bought', stock_transport: 'Transport of stock', china_freight: 'China freight & customs', delivery: 'Delivery & bodaboda', packaging: 'Packaging',
  ads: 'Ads & marketing', payment_fees: 'Mobile money & bank fees', salaries: 'Salaries & wages', rent: 'Rent',
  utilities: 'Electricity, water & internet', other: 'Other',
}
const VIA: Record<string, string> = { cash: 'Cash', mobile_money: 'Mobile money', bank: 'Bank', card: 'Card', other: 'Other' }
type Expense = {
  id: string; spent_on: string; category: string; amount: number; paid_via: string | null; supplier: string | null; note: string | null
  receipt_url: string | null; product_id: number | null; product_name: string | null; quantity: number | null; voided_at: string | null; void_reason: string | null
}
type Pick = { id: number; name: string; image: string | null; stock_quantity: number }
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)
const thisMonth = () => today().slice(0, 7)

export default function ExpensesPage() {
  const owner = useIsOwner()
  const buy = useSearchParams().get('buy') // a product's id, or 'new'
  const [month, setMonth] = useState(thisMonth())
  const { data, error, reload } = useAdmin<{ expenses: Expense[] }>(`/api/shop-money/expenses?month=${month}`)
  const blank = { spent_on: today(), category: buy ? 'stock' : 'other', amount: '', paid_via: 'mobile_money', supplier: '', note: '', receipt_url: '', quantity: '' }
  const [f, setF] = useState(blank)
  const [id, setId] = useState(() => crypto.randomUUID())
  const [product, setProduct] = useState<Pick | null>(null)
  const { data: asked } = useAdmin<{ product: Pick }>(buy && /^\d+$/.test(buy) ? `/api/products/${buy}` : null)
  const [opened, setOpened] = useState(false)
  if (asked && !opened) { setOpened(true); setProduct(asked.product) }
  const [option, setOption] = useState('')
  const { data: opts } = useAdmin<{ variants: { id: number; variant_name: string; stock_quantity: number }[] }>(product ? `/api/products/${product.id}/variants` : null)
  const options = (product && opts?.variants) || []
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Pick[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null)
  const set = (k: keyof typeof blank, v: string) => setF((x) => ({ ...x, [k]: v }))
  const amount = Number(f.amount.replace(/[^\d.]/g, '')) || 0
  const qty = Number(f.quantity.replace(/\D/g, '')) || 0

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return
    const t = setTimeout(async () => {
      const d = await fetch(`/api/products?owner=honic&q=${encodeURIComponent(term)}`, { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).catch(() => ({}))
      setResults(((d.products || []) as Pick[]).slice(0, 8))
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const live = useMemo(() => (data?.expenses || []).filter((e) => !e.voided_at), [data])
  const total = live.reduce((n, e) => n + Number(e.amount), 0)

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null)
    if (!(amount > 0)) { setMsg({ tone: 'error', text: 'Enter the amount.' }); return }
    if (f.category === 'stock' && product && !(qty > 0)) { setMsg({ tone: 'error', text: 'Enter how many pieces were bought.' }); return }
    if (f.category === 'stock' && options.length && !option) { setMsg({ tone: 'error', text: 'Choose the option that was bought.' }); return }
    setBusy('save')
    try {
      const d = await send<{ stockAfter?: number | null; warning?: string }>('/api/shop-money/expenses', 'POST', {
        id, spent_on: f.spent_on, category: f.category, amount, paid_via: f.paid_via || null, supplier: f.supplier || null, note: f.note || null,
        receipt_url: f.receipt_url || null, ...(f.category === 'stock' && product ? { product_id: product.id, variant_id: option ? Number(option) : null, quantity: qty } : {}),
      })
      setMsg(d.warning ? { tone: 'info', text: d.warning } : { tone: 'ok', text: d.stockAfter != null ? `Saved. ${product?.name} now has ${d.stockAfter} in stock.` : 'Saved.' })
      setId(crypto.randomUUID()); setOption('')
      setF({ ...blank, spent_on: f.spent_on, paid_via: f.paid_via }); setProduct(null); setQ('')
      reload()
    } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save' }) } finally { setBusy(null) }
  }
  const cancel = async (x: Expense) => {
    const reason = window.prompt('Why cancel this expense?')
    if (!reason) return
    try { const d = await send<{ note?: string }>(`/api/shop-money/expenses/${x.id}`, 'DELETE', { reason }); setMsg({ tone: 'info', text: x.category === 'stock' && x.product_id ? d.note || 'Cancelled.' : 'Cancelled.' }); reload() }
    catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not cancel' }) }
  }

  return (
    <>
      <PageHeader title="Shop expenses" text="Everything the shop spends: stock, freight, delivery, ads, salaries, rent… Add a photo of the receipt." />
      <CounterTabs />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <Card title="Add an expense">
          <form onSubmit={save} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date"><input type="date" max={today()} value={f.spent_on} onChange={(e) => set('spent_on', e.target.value)} className={input} required /></Field>
              <Field label="Amount (TSh)"><input inputMode="numeric" value={f.amount ? Number(f.amount).toLocaleString('en-US') : ''} onChange={(e) => set('amount', e.target.value.replace(/[^\d]/g, ''))} className={`${input} font-bold tabular-nums`} required /></Field>
            </div>
            <Field label="What for">
              <select value={f.category} onChange={(e) => set('category', e.target.value)} className={input}>
                {Object.entries(CATS).filter(([k]) => k !== 'stock_transport').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            {owner && <p className="text-xs text-slate-500">Transport of stock to the shop? Add it in <Link href="/shop-money/costs" className="font-semibold text-orange-600 hover:underline">Product costs</Link>, so it counts in each product&apos;s cost.</p>}
            {f.category === 'stock' && (
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <p className="mb-2 text-xs text-slate-600">Pick the product: the pieces are added to its stock, and its buying price becomes the average of the old and new pieces.</p>
                {product ? (
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{product.name}</span>
                    <button type="button" onClick={() => { setProduct(null); setOption('') }} aria-label="Remove product" className="rounded-lg p-1 hover:bg-white"><X className="h-4 w-4" /></button>
                  </div>
                ) : (
                  <>
                    <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product" className={`${input} pl-9`} aria-label="Search product" /></label>
                    {q.trim().length >= 2 && !!results.length && (
                      <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg bg-white ring-1 ring-slate-200">
                        {results.map((p) => <li key={p.id}><button type="button" onClick={() => { setProduct(p); setQ('') }} className="block w-full truncate px-3 py-2 text-left text-sm hover:bg-orange-50">{p.name} <span className="text-xs text-slate-400">({p.stock_quantity} in stock)</span></button></li>)}
                      </ul>
                    )}
                  </>
                )}
                {!!options.length && (
                  <Field label="Option" className="mt-2"><select value={option} onChange={(e) => setOption(e.target.value)} className={input}><option value="">Choose…</option>{options.map((o) => <option key={o.id} value={o.id}>{o.variant_name} ({o.stock_quantity} in stock)</option>)}</select></Field>
                )}
                {product && (
                  <Field label="Pieces bought" className="mt-2" hint={qty > 0 && amount > 0 ? `${tsh(amount / qty)} per piece` : undefined}>
                    <input inputMode="numeric" value={f.quantity} onChange={(e) => set('quantity', e.target.value.replace(/\D/g, ''))} className={input} />
                  </Field>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Paid with"><select value={f.paid_via} onChange={(e) => set('paid_via', e.target.value)} className={input}>{Object.entries(VIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Paid to"><input value={f.supplier} onChange={(e) => set('supplier', e.target.value)} placeholder="Supplier / person" maxLength={120} className={input} /></Field>
            </div>
            <Field label="Note"><input value={f.note} onChange={(e) => set('note', e.target.value)} maxLength={500} className={input} /></Field>
            <div className="flex items-center gap-3">
              {f.receipt_url ? (
                <span className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.receipt_url} alt="Receipt" className="h-14 w-14 rounded-lg object-cover ring-1 ring-slate-200" />
                  <button type="button" aria-label="Remove receipt" onClick={() => set('receipt_url', '')} className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-0.5 shadow ring-1 ring-slate-200"><X className="h-3 w-3" /></button>
                </span>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 ring-1 ring-dashed ring-slate-300 hover:text-orange-600">
                  {busy === 'receipt' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Receipt photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
                    const file = e.target.files?.[0]; e.target.value = ''
                    if (!file) return
                    setBusy('receipt')
                    try { set('receipt_url', await uploadImage(file, 'receipts')) } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Upload failed' }) } finally { setBusy(null) }
                  }} />
                </label>
              )}
              <Btn type="submit" variant="primary" busy={busy === 'save'} disabled={!!busy} className="ml-auto"><Plus className="h-4 w-4" /> Save</Btn>
            </div>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          </form>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Receipt className="h-4 w-4" /> {owner ? 'Expenses' : 'What you added today'}</span>} action={owner && (
          <span className="flex items-center gap-3">
            <input type="month" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value || thisMonth())} aria-label="Month" className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
          </span>
        )} pad={false}>
          <div className="flex items-baseline justify-between border-b border-slate-100 px-5 py-3 text-sm"><span className="text-slate-500">{live.length} expense{live.length === 1 ? '' : 's'}</span><span className="font-bold tabular-nums">{tsh(total)}</span></div>
          {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}
          {!data?.expenses.length ? <Empty>{owner ? 'No expenses in this month.' : 'Nothing added by you today.'}</Empty> : (
            <ul className="divide-y divide-slate-100">
              {data.expenses.map((x) => (
                <li key={x.id} className={`flex items-start gap-3 px-5 py-3 ${x.voided_at ? 'opacity-50' : ''}`}>
                  {x.receipt_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <a href={x.receipt_url} target="_blank" rel="noopener noreferrer"><img src={x.receipt_url} alt="Receipt" className="h-11 w-11 rounded-lg object-cover ring-1 ring-slate-200" /></a>
                    : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400"><Receipt className="h-5 w-5" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-semibold ${x.voided_at ? 'line-through' : ''}`}>{CATS[x.category] || x.category}{x.supplier ? ` · ${x.supplier}` : ''}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {new Date(`${x.spent_on}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}{x.paid_via ? ` · ${VIA[x.paid_via] || x.paid_via}` : ''}
                      {x.product_id ? <> · <Link href={`/products/${x.product_id}`} className="hover:text-orange-600">{x.quantity} × {x.product_name || `#${x.product_id}`}</Link></> : null}
                      {x.note ? ` · ${x.note}` : ''}
                    </span>
                    {x.voided_at && <span className="block text-xs text-red-600">Cancelled: {x.void_reason}</span>}
                  </span>
                  <span className="text-right">
                    <span className={`block text-sm font-bold tabular-nums ${x.voided_at ? 'line-through' : ''}`}>{tsh(x.amount)}</span>
                    {owner && !x.voided_at && <button type="button" onClick={() => cancel(x)} className="text-xs text-slate-400 hover:text-red-600">Cancel</button>}
                    {x.voided_at && <Badge tone="slate">cancelled</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
