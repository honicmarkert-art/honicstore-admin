"use client"

/**
 * Product options (e.g. sizes, colours, voltages): each has its own name, price, "was" price, stock, SKU,
 * picture and specifications (shown over the product's own specifications when the shopper picks it).
 * When a product has options, its stock in the shop is the total of the options' stock.
 */
import { useState } from 'react'
import { ImagePlus, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Btn, Card, Drawer, Field, Notice, input, send, tsh, uploadImage, useAdmin } from '@/components/kit'

type V = { id: number; variant_name: string; price: number; original_price: number | null; stock_quantity: number | null; in_stock: boolean | null; sku: string | null; image: string | null; specifications: Record<string, string> | null }
type Spec = { key: string; value: string }
type Form = { id?: number; variant_name: string; price: string; original_price: string; stock_quantity: string; sku: string; image: string; specs: Spec[] }
const blank: Form = { variant_name: '', price: '', original_price: '', stock_quantity: '1', sku: '', image: '', specs: [] }
const toSpecs = (o: Record<string, string> | null | undefined): Spec[] => Object.entries(o || {}).map(([key, value]) => ({ key, value: String(value) }))

export function VariantsEditor({ productId, basePrice, onChange }: { productId: number; basePrice: number; onChange?: () => void }) {
  const { data, reload } = useAdmin<{ variants: V[] }>(`/api/products/${productId}/variants`)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const list = data?.variants || []
  const total = list.reduce((s, v) => s + (Number(v.stock_quantity) || 0), 0)
  const done = (text: string) => { setMsg({ tone: 'ok', text }); reload(); onChange?.() }
  const fail = (e: unknown) => setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' })

  const save = async () => {
    if (!form) return
    setBusy('save'); setMsg(null)
    const specifications: Record<string, string> = {}
    for (const r of form.specs) if (r.key.trim() && r.value.trim()) specifications[r.key.trim().slice(0, 60)] = r.value.trim().slice(0, 300)
    const body = { variant_name: form.variant_name.trim(), price: Number(form.price), original_price: Number(form.original_price) > 0 ? Number(form.original_price) : null, stock_quantity: Number(form.stock_quantity) || 0, sku: form.sku.trim() || null, image: form.image || null, specifications }
    try {
      if (form.id) await send(`/api/products/${productId}/variants/${form.id}`, 'PATCH', body)
      else await send(`/api/products/${productId}/variants`, 'POST', body)
      setForm(null); done('Option saved. The shop shows it now.')
    } catch (e) { fail(e) } finally { setBusy(null) }
  }
  const remove = async (v: V) => {
    if (!confirm(`Remove the option “${v.variant_name}”? Past orders keep its name.`)) return
    setBusy(`del${v.id}`); setMsg(null)
    try { await send(`/api/products/${productId}/variants/${v.id}`, 'DELETE'); done('Option removed.') } catch (e) { fail(e) } finally { setBusy(null) }
  }

  return (
    <Card title={`Options${list.length ? ` (${list.length})` : ''}`} action={<Btn type="button" small onClick={() => setForm({ ...blank, price: basePrice ? String(basePrice) : '' })}><Plus className="h-3.5 w-3.5" /> Add option</Btn>}>
      {list.length === 0 ? (
        <p className="text-sm text-slate-500">No options. Add them when the product comes in sizes, colours or models with their own price or stock.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {list.map((v) => (
              <li key={v.id} className="flex items-center gap-3 py-2.5">
                <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50">{v.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={v.image} alt="" className="h-full w-full object-contain" />}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{v.variant_name}</span><span className="block text-xs text-slate-500">{tsh(v.price)}{v.original_price ? <> <s className="text-slate-400">{tsh(v.original_price)}</s></> : null} · {(v.stock_quantity ?? 0) > 0 ? `${v.stock_quantity} in stock` : <span className="text-red-600">out of stock</span>}{v.sku ? ` · ${v.sku}` : ''}{Object.keys(v.specifications || {}).length ? ` · ${Object.keys(v.specifications || {}).length} specs` : ''}</span></span>
                <Btn type="button" small onClick={() => setForm({ id: v.id, variant_name: v.variant_name, price: String(Math.round(v.price)), original_price: v.original_price ? String(Math.round(v.original_price)) : '', stock_quantity: String(v.stock_quantity ?? 0), sku: v.sku || '', image: v.image || '', specs: toSpecs(v.specifications) })} aria-label={`Edit ${v.variant_name}`}><Pencil className="h-3.5 w-3.5" /></Btn>
                <Btn type="button" small variant="ghost" busy={busy === `del${v.id}`} onClick={() => remove(v)} aria-label={`Remove ${v.variant_name}`}><Trash2 className="h-4 w-4" /></Btn>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">Stock shown in the shop: <b className="tabular-nums text-slate-700">{total}</b> (total of all options)</p>
        </>
      )}
      {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      <Drawer open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit option' : 'Add option'} footer={<><Btn type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Btn><Btn type="button" variant="primary" busy={busy === 'save'} disabled={!form?.variant_name.trim() || !(Number(form?.price) > 0) || (Number(form?.original_price) > 0 && Number(form?.original_price) <= Number(form?.price))} onClick={save}>Save</Btn></>}>
        {form && (
          <div className="space-y-4">
            <Field label="Option name" hint="What the shopper picks, e.g. “Size 42”, “Red”, “220 V”"><input value={form.variant_name} onChange={(e) => setForm({ ...form, variant_name: e.target.value })} maxLength={120} className={input} /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Price (TSh)"><input inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, '') })} className={`${input} tabular-nums`} /></Field>
              <Field label="Was (optional)" hint="Shown crossed out"><input inputMode="numeric" value={form.original_price} onChange={(e) => setForm({ ...form, original_price: e.target.value.replace(/\D/g, '') })} className={`${input} tabular-nums`} /></Field>
              <Field label="Stock"><input inputMode="numeric" value={form.stock_quantity} onChange={(e) => setForm({ ...form, stock_quantity: e.target.value.replace(/\D/g, '') })} className={`${input} tabular-nums`} /></Field>
            </div>
            {Number(form.original_price) > 0 && Number(form.original_price) <= Number(form.price) && <Notice tone="error">The &quot;was&quot; price must be higher than the price.</Notice>}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Specifications of this option</span>
                <Btn type="button" small onClick={() => setForm({ ...form, specs: [...form.specs, { key: '', value: '' }] })} disabled={form.specs.length >= 30}><Plus className="h-3.5 w-3.5" /> Add</Btn>
              </div>
              <p className="mb-2 text-xs text-slate-500">Only what is different for this option, e.g. Screen size: 55 inch, Resolution: 4K, Power: 120 W. The shop shows the product&apos;s specifications with these on top.</p>
              {form.specs.length === 0 && <p className="text-sm text-slate-400">None. The product&apos;s specifications are shown.</p>}
              <ul className="space-y-2">
                {form.specs.map((r, i) => (
                  <li key={i} className="flex gap-2">
                    <input aria-label="Specification name" placeholder="Name, e.g. Screen size" value={r.key} maxLength={60} onChange={(e) => setForm({ ...form, specs: form.specs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })} className={`${input} py-2`} />
                    <input aria-label="Specification value" placeholder="Value, e.g. 55 inch" value={r.value} maxLength={300} onChange={(e) => setForm({ ...form, specs: form.specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} className={`${input} py-2`} />
                    <button type="button" aria-label="Remove specification" onClick={() => setForm({ ...form, specs: form.specs.filter((_, j) => j !== i) })} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            </div>
            <Field label="SKU (optional)"><input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} maxLength={60} className={input} /></Field>
            <Field label="Picture (optional)">
              <div className="flex items-center gap-3">
                <span className="h-16 w-16 overflow-hidden rounded-xl border border-slate-100 bg-slate-50">{form.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={form.image} alt="" className="h-full w-full object-contain" />}</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-slate-200 hover:bg-slate-50">
                  {busy === 'img' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} {form.image ? 'Replace' : 'Upload'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy('img'); try { const url = await uploadImage(f, 'products'); setForm((x) => (x ? { ...x, image: url } : x)) } catch (err) { fail(err) } finally { setBusy(null) } }} />
                </label>
                {form.image && <Btn type="button" small variant="ghost" onClick={() => setForm({ ...form, image: '' })}>Remove</Btn>}
              </div>
            </Field>
          </div>
        )}
      </Drawer>
    </Card>
  )
}
