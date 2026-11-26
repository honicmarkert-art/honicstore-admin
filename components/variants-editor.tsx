"use client"

/**
 * Product options (e.g. sizes, colours, voltages): each has its own name, price, stock, SKU and picture.
 * When a product has options, its stock in the shop is the total of the options' stock.
 */
import { useState } from 'react'
import { ImagePlus, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Btn, Card, Drawer, Field, Notice, input, send, tsh, uploadImage, useAdmin } from '@/components/kit'

type V = { id: number; variant_name: string; price: number; stock_quantity: number | null; in_stock: boolean | null; sku: string | null; image: string | null }
type Form = { id?: number; variant_name: string; price: string; stock_quantity: string; sku: string; image: string }
const blank: Form = { variant_name: '', price: '', stock_quantity: '1', sku: '', image: '' }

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
    const body = { variant_name: form.variant_name.trim(), price: Number(form.price), stock_quantity: Number(form.stock_quantity) || 0, sku: form.sku.trim() || null, image: form.image || null }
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
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{v.variant_name}</span><span className="block text-xs text-slate-500">{tsh(v.price)} · {(v.stock_quantity ?? 0) > 0 ? `${v.stock_quantity} in stock` : <span className="text-red-600">out of stock</span>}{v.sku ? ` · ${v.sku}` : ''}</span></span>
                <Btn type="button" small onClick={() => setForm({ id: v.id, variant_name: v.variant_name, price: String(Math.round(v.price)), stock_quantity: String(v.stock_quantity ?? 0), sku: v.sku || '', image: v.image || '' })} aria-label={`Edit ${v.variant_name}`}><Pencil className="h-3.5 w-3.5" /></Btn>
                <Btn type="button" small variant="ghost" busy={busy === `del${v.id}`} onClick={() => remove(v)} aria-label={`Remove ${v.variant_name}`}><Trash2 className="h-4 w-4" /></Btn>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">Stock shown in the shop: <b className="tabular-nums text-slate-700">{total}</b> (total of all options)</p>
        </>
      )}
      {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      <Drawer open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit option' : 'Add option'} footer={<><Btn type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Btn><Btn type="button" variant="primary" busy={busy === 'save'} disabled={!form?.variant_name.trim() || !(Number(form?.price) > 0)} onClick={save}>Save</Btn></>}>
        {form && (
          <div className="space-y-4">
            <Field label="Option name" hint="What the shopper picks, e.g. “Size 42”, “Red”, “220 V”"><input value={form.variant_name} onChange={(e) => setForm({ ...form, variant_name: e.target.value })} maxLength={120} className={input} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Price (TSh)"><input inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, '') })} className={`${input} tabular-nums`} /></Field>
              <Field label="Stock"><input inputMode="numeric" value={form.stock_quantity} onChange={(e) => setForm({ ...form, stock_quantity: e.target.value.replace(/\D/g, '') })} className={`${input} tabular-nums`} /></Field>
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
