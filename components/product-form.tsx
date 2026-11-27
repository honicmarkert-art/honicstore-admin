"use client"

/** Add / edit a product: photos (upload), price, stock, category, delivery size, description, specs, visibility. */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ImagePlus, Loader2, Plus, Save, Trash2, X } from 'lucide-react'
import { Btn, Card, Field, Notice, Toggle, input, send, uploadImage, useAdmin } from '@/components/kit'

export type ProductData = {
  name: string; brand: string | null; model: string | null; sku: string | null; category_id: string | null
  price: number; original_price: number | null; stock_quantity: number; description: string | null
  specifications: Record<string, string> | null; image: string | null; gallery: string[] | null
  shipping_size: 'small' | 'medium' | 'large' | null; free_delivery: boolean; is_hidden: boolean; is_featured: boolean; is_new: boolean; return_time_value: number | null
  import_china: boolean; weight_kg: number | null; length_cm: number | null; width_cm: number | null; height_cm: number | null
}
const EMPTY: ProductData = { name: '', brand: '', model: '', sku: '', category_id: null, price: 0, original_price: null, stock_quantity: 1, description: '', specifications: {}, image: null, gallery: [], shipping_size: null, free_delivery: false, is_hidden: false, is_featured: false, is_new: true, return_time_value: 7, import_china: false, weight_kg: null, length_cm: null, width_cm: null, height_cm: null }
/** decimal size / weight field: empty = not set */
const dec = (v: string) => { const n = Number(v.replace(',', '.').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null }

export function ProductForm({ id, initial, variants = 0 }: { id?: number; initial?: Partial<ProductData>; variants?: number }) {
  const router = useRouter()
  const [p, setP] = useState<ProductData>({ ...EMPTY, ...initial, specifications: initial?.specifications || {}, gallery: initial?.gallery || [] })
  const [specs, setSpecs] = useState<[string, string][]>(Object.entries(initial?.specifications || {}))
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const { data: cats } = useAdmin<{ categories: { id: string; name: string; parent_id: string | null }[] }>('/api/categories')
  const set = <K extends keyof ProductData>(k: K, v: ProductData[K]) => setP((x) => ({ ...x, [k]: v }))
  const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0

  const photos = [p.image, ...(p.gallery || [])].filter(Boolean) as string[]
  const setPhotos = (list: string[]) => setP((x) => ({ ...x, image: list[0] || null, gallery: list.slice(1) }))

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy('upload'); setMsg(null)
    try {
      const urls: string[] = []
      for (const f of Array.from(files).slice(0, 10)) urls.push(await uploadImage(f, 'products'))
      setPhotos([...photos, ...urls].slice(0, 21))
    } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Upload failed' }) } finally { setBusy(null) }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null)
    const specifications = Object.fromEntries(specs.filter(([k, v]) => k.trim() && v.trim()).map(([k, v]) => [k.trim(), v.trim()]))
    const body = { ...p, specifications, brand: p.brand || null, model: p.model || null, sku: p.sku || null, description: p.description || null, original_price: p.original_price || null }
    setBusy('save')
    try {
      if (id) { await send(`/api/products/${id}`, 'PATCH', body); setMsg({ tone: 'ok', text: 'Saved. The shop shows the change now.' }) }
      else { const r = await send<{ id: number }>('/api/products', 'POST', body); router.replace(`/products/${r.id}?created=1`) }
    } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save' }) } finally { setBusy(null) }
  }

  const discount = p.original_price && p.original_price > p.price ? Math.round((1 - p.price / p.original_price) * 100) : 0

  return (
    <form onSubmit={save} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        <Card title="Basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2"><input required value={p.name} onChange={(e) => set('name', e.target.value)} maxLength={200} className={input} /></Field>
            <Field label="Brand"><input value={p.brand || ''} onChange={(e) => set('brand', e.target.value)} maxLength={80} className={input} /></Field>
            <Field label="Model"><input value={p.model || ''} onChange={(e) => set('model', e.target.value)} maxLength={80} className={input} /></Field>
            <Field label="SKU"><input value={p.sku || ''} onChange={(e) => set('sku', e.target.value)} maxLength={60} className={input} /></Field>
            <Field label="Category">
              <select value={p.category_id || ''} onChange={(e) => set('category_id', e.target.value || null)} className={input}>
                <option value="">Choose…</option>
                {cats?.categories.map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '— ' : ''}{c.name}</option>)}
              </select>
            </Field>
            <Field label="Description" className="sm:col-span-2"><textarea value={p.description || ''} onChange={(e) => set('description', e.target.value)} rows={6} maxLength={20000} className={input} /></Field>
          </div>
        </Card>

        <Card title="Photos" action={<span className="text-xs text-slate-500">First photo is the main one</span>}>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {photos.map((u, i) => (
              <div key={u + i} className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt="" className="h-full w-full object-contain p-1" />
                {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold text-white">Main</span>}
                <div className="absolute inset-x-1 bottom-1 hidden justify-between gap-1 group-hover:flex">
                  {i > 0 ? <button type="button" onClick={() => setPhotos([u, ...photos.filter((_, j) => j !== i)])} className="rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold shadow">Make main</button> : <span />}
                  <button type="button" aria-label="Remove photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="grid h-6 w-6 place-items-center rounded-md bg-white/95 text-red-600 shadow"><X className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
            <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-slate-300 text-slate-500 hover:border-orange-400 hover:text-orange-600">
              {busy === 'upload' ? <Loader2 className="h-6 w-6 animate-spin" /> : <span className="flex flex-col items-center gap-1 text-xs font-semibold"><ImagePlus className="h-6 w-6" /> Add photos</span>}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
            </label>
          </div>
        </Card>

        <Card title="Specifications" action={<Btn type="button" small onClick={() => setSpecs((s) => [...s, ['', '']])}><Plus className="h-3.5 w-3.5" /> Add</Btn>}>
          {specs.length === 0 ? <p className="text-sm text-slate-500">e.g. Voltage → 12 V, Weight → 2 kg</p> : (
            <div className="space-y-2">
              {specs.map(([k, v], i) => (
                <div key={i} className="flex gap-2">
                  <input aria-label="Name" value={k} onChange={(e) => setSpecs((s) => s.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} placeholder="Name" maxLength={120} className={`${input} w-2/5`} />
                  <input aria-label="Value" value={v} onChange={(e) => setSpecs((s) => s.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} placeholder="Value" maxLength={500} className={input} />
                  <Btn type="button" small variant="ghost" aria-label="Remove" onClick={() => setSpecs((s) => s.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Btn>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <aside className="space-y-5">
        <Card title="Price & stock">
          <div className="space-y-4">
            <Field label="Price (TSh)"><input required inputMode="numeric" value={p.price || ''} onChange={(e) => set('price', num(e.target.value))} className={`${input} text-lg font-bold tabular-nums`} /></Field>
            <Field label="Old price (TSh, optional)" hint={discount ? `Shows −${discount}% in the shop` : 'Leave empty if there is no discount'}><input inputMode="numeric" value={p.original_price || ''} onChange={(e) => set('original_price', num(e.target.value) || null)} className={`${input} tabular-nums`} /></Field>
            <Field label="Stock" hint={variants > 0 ? `Total of the ${variants} options below. Change stock on each option.` : undefined}><input inputMode="numeric" value={p.stock_quantity} disabled={variants > 0} onChange={(e) => set('stock_quantity', num(e.target.value))} className={`${input} tabular-nums`} /></Field>
          </div>
        </Card>
        <Card title="Delivery & returns">
          <div className="space-y-4">
            <Field label="Parcel size" hint="Bigger parcels cost more to deliver">
              <select value={p.shipping_size || ''} onChange={(e) => set('shipping_size', (e.target.value || null) as ProductData['shipping_size'])} className={input}><option value="">Not set (small)</option><option value="small">Small (fits in a bag)</option><option value="medium">Medium (box)</option><option value="large">Large (machine, furniture)</option></select>
            </Field>
            <Field label="Return window (days)"><input inputMode="numeric" value={p.return_time_value || ''} onChange={(e) => set('return_time_value', num(e.target.value) || null)} className={input} /></Field>
            <div className="flex items-center justify-between gap-3"><span className="text-sm">Free delivery</span><Toggle label="Free delivery" on={p.free_delivery} onChange={(v) => set('free_delivery', v)} /></div>
          </div>
        </Card>
        <Card title="Size & weight (packed, one piece)">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3"><span className="text-sm"><b className="block">Buy from China item</b><span className="text-xs text-slate-500">Imported to order; shoppers choose air or sea</span></span><Toggle label="Buy from China item" on={p.import_china} onChange={(v) => set('import_china', v)} /></div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Length cm"><input inputMode="decimal" value={p.length_cm ?? ''} onChange={(e) => set('length_cm', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
              <Field label="Width cm"><input inputMode="decimal" value={p.width_cm ?? ''} onChange={(e) => set('width_cm', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
              <Field label="Height cm"><input inputMode="decimal" value={p.height_cm ?? ''} onChange={(e) => set('height_cm', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
            </div>
            <Field label="Weight kg" hint={p.import_china ? (p.weight_kg && p.length_cm && p.width_cm && p.height_cm ? 'Shoppers see the air and sea shipping price.' : 'Without all four, shipping is priced after weighing and paid on arrival.') : 'Optional for local items.'}>
              <input inputMode="decimal" value={p.weight_kg ?? ''} onChange={(e) => set('weight_kg', dec(e.target.value))} className={`${input} tabular-nums`} />
            </Field>
          </div>
        </Card>
        <Card title="Visibility">
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3"><span>Shown in the shop</span><Toggle label="Shown in the shop" on={!p.is_hidden} onChange={(v) => set('is_hidden', !v)} /></div>
            <div className="flex items-center justify-between gap-3"><span>Featured on home page</span><Toggle label="Featured" on={p.is_featured} onChange={(v) => set('is_featured', v)} /></div>
            <div className="flex items-center justify-between gap-3"><span>“New” label</span><Toggle label="New" on={p.is_new} onChange={(v) => set('is_new', v)} /></div>
          </div>
        </Card>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <Btn type="submit" variant="primary" busy={busy === 'save'} className="w-full"><Save className="h-4 w-4" /> {id ? 'Save changes' : 'Create product'}</Btn>
      </aside>
    </form>
  )
}
