"use client"
/* eslint-disable @next/next/no-img-element -- previews of uploaded / linked images */

/**
 * Add / edit a product. Sections: basics, photos & video, description, specifications, delivery,
 * Buy from China (size, weight, live shipping estimate), web address. Right column: how the card looks
 * in the shop, a completeness check, price & stock, visibility. Save bar stays at the bottom and warns
 * about unsaved changes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, ClipboardPaste, Copy, ExternalLink, FileImage, ImagePlus, Loader2, Plane, Plus, Save, Star,
  Trash2, Truck, Video, X, Zap, Circle,
} from 'lucide-react'
import { Btn, Card, Field, Notice, Toggle, input, send, tsh, uploadImage, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { quoteFreight, type FreightSettings } from '@/lib/import-freight'

export type ProductData = {
  name: string; brand: string | null; model: string | null; sku: string | null; category_id: string | null
  price: number; original_price: number | null; stock_quantity: number; description: string | null
  specifications: Record<string, string> | null; image: string | null; gallery: string[] | null
  shipping_size: 'small' | 'medium' | 'large' | null; free_delivery: boolean; is_hidden: boolean; is_featured: boolean; is_new: boolean; return_time_value: number | null
  import_china: boolean; weight_kg: number | null; length_cm: number | null; width_cm: number | null; height_cm: number | null
  video: string | null; view360: string | null; same_day_delivery: boolean; specification_images: string[] | null; slug?: string | null
  /** buying price per piece: owners only (the server leaves it out for staff) */
  cost_price?: number | null; cost_estimated?: boolean | null; transport_cost?: number | null
  /** older extra photos the shop shows after the main one; folded into the photo list here */
  variant_images?: ({ imageUrl?: string } | string)[] | null
}
const EMPTY: ProductData = {
  name: '', brand: '', model: '', sku: '', category_id: null, price: 0, original_price: null, stock_quantity: 1, description: '', specifications: {}, image: null, gallery: [],
  shipping_size: null, free_delivery: false, is_hidden: false, is_featured: false, is_new: true, return_time_value: 7, import_china: false, weight_kg: null, length_cm: null, width_cm: null, height_cm: null,
  video: null, view360: null, same_day_delivery: false, specification_images: [],
}
/** pictures per product (each is shrunk to WebP ~100-250 KB on upload; removed ones are deleted on save) */
const MAX_PHOTOS = 10
const MAX_SPEC_PICS = 6
const SHOP_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')
const SPEC_SUGGESTIONS = ['Voltage', 'Power', 'Size', 'Weight', 'Material', 'Colour', 'Capacity', 'Warranty', 'Model', 'Package includes']
const SECTIONS = [['basics', 'Basics'], ['media', 'Photos & video'], ['description', 'Description'], ['specs', 'Specifications'], ['delivery', 'Delivery'], ['china', 'China import'], ['web', 'Web address']] as const

/** decimal size / weight field: empty = not set */
const dec = (v: string) => { const n = Number(v.replace(',', '.').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null }
const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
const videoKind = (u: string) => (/youtu\.?be/i.test(u) ? 'YouTube' : /vimeo\.com/i.test(u) ? 'Vimeo' : /\.(mp4|webm|mov)(\?|$)/i.test(u) ? 'Video file' : '')

/** Importer notes kept in specifications (supplier links, yuan price): not edited here, kept by the server on save. */
const INTERNAL_SPEC = /^(taobao|aliexpress|1688|source$|search_query$|reference_price|honic_price|price_cny|cny|cost|buying|supplier_url|listing$|language$|import_|_)/i
/** Specification rows as text (some imports saved numbers or lists), without importer notes. */
const specRows = (o: unknown): [string, string][] =>
  o && typeof o === 'object' && !Array.isArray(o)
    ? Object.entries(o as Record<string, unknown>).filter(([k, v]) => !INTERNAL_SPEC.test(k.trim()) && v != null && typeof v !== 'object').map(([k, v]) => [k, String(v)])
    : []

export function ProductForm({ id, initial, variants = 0 }: { id?: number; initial?: Partial<ProductData>; variants?: number }) {
  const router = useRouter()
  const owner = useIsOwner()
  const start = useMemo<ProductData>(() => {
    // every photo the shop shows, in the shop's order: main, older extra photos, gallery (no repeats)
    const extra = (initial?.variant_images || []).map((v) => (typeof v === 'string' ? v : v?.imageUrl || '')).filter((u) => u.startsWith('https://'))
    const all = [...new Set([initial?.image, ...extra, ...(initial?.gallery || [])].filter((u): u is string => !!u))].slice(0, 21)
    return { ...EMPTY, ...initial, image: all[0] || null, gallery: all.slice(1), variant_images: undefined, specifications: Object.fromEntries(specRows(initial?.specifications)), specification_images: initial?.specification_images || [], same_day_delivery: !!initial?.same_day_delivery }
  }, [initial])
  const hadExtraPhotos = (initial?.variant_images || []).length > 0
  const [p, setP] = useState<ProductData>(start)
  const [specs, setSpecs] = useState<[string, string][]>(Object.entries(start.specifications || {}))
  const [saved, setSaved] = useState(() => JSON.stringify({ p: start, specs: Object.entries(start.specifications || {}) }))
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [paste, setPaste] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const { data: cats } = useAdmin<{ categories: { id: string; name: string; parent_id: string | null }[] }>('/api/categories')
  const { data: freight } = useAdmin<{ settings: FreightSettings }>(p.import_china ? '/api/import-freight' : null)
  const set = <K extends keyof ProductData>(k: K, v: ProductData[K]) => setP((x) => ({ ...x, [k]: v }))

  const dirty = JSON.stringify({ p, specs }) !== saved
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => { // Ctrl/Cmd + S saves
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); formRef.current?.requestSubmit() } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  // ---- photos
  const photos = [p.image, ...(p.gallery || [])].filter(Boolean) as string[]
  const setPhotos = (list: string[]) => setP((x) => ({ ...x, image: list[0] || null, gallery: list.slice(1) }))
  const movePhoto = (i: number, d: -1 | 1) => { const l = [...photos]; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setPhotos(l) }
  const upload = async (files: FileList | File[] | null, to: 'photos' | 'specs') => {
    const have = to === 'photos' ? photos.length : (p.specification_images || []).length
    const room = (to === 'photos' ? MAX_PHOTOS : MAX_SPEC_PICS) - have
    const picked = Array.from(files || []).filter((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type))
    if (room <= 0) { setMsg({ tone: 'error', text: to === 'photos' ? `A product can have ${MAX_PHOTOS} photos. Remove one to add another.` : `Up to ${MAX_SPEC_PICS} spec pictures.` }); return }
    const list = picked.slice(0, room) // only upload what fits: nothing is stored for nothing
    if (!list.length) return
    setBusy(to); setMsg(null)
    try {
      const urls: string[] = []
      for (const f of list) urls.push(await uploadImage(f, 'products'))
      if (to === 'photos') setPhotos([...photos, ...urls])
      else set('specification_images', [...(p.specification_images || []), ...urls])
      if (picked.length > list.length) setMsg({ tone: 'error', text: `Only ${list.length} added: the limit is ${to === 'photos' ? MAX_PHOTOS : MAX_SPEC_PICS}.` })
    } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Upload failed' }) } finally { setBusy(null) }
  }

  // ---- specs
  const addSpec = (k = '') => setSpecs((s) => [...s, [k, '']])
  const importSpecs = () => {
    const rows = (paste || '').split(/\r?\n/).map((l) => l.split(/\t|:\s*|\s[-–]\s/)).filter((r) => r.length >= 2 && r[0].trim() && r.slice(1).join(':').trim())
      .map((r) => [r[0].trim().slice(0, 120), r.slice(1).join(': ').trim().slice(0, 500)] as [string, string])
    if (rows.length) setSpecs((s) => [...s.filter(([k, v]) => k.trim() || v.trim()), ...rows])
    setPaste(null)
  }

  // ---- save / duplicate
  const payload = () => {
    const specifications = Object.fromEntries(specs.filter(([k, v]) => k.trim() && v.trim()).map(([k, v]) => [k.trim(), v.trim()]))
    const { slug, variant_images: _vi, cost_estimated: _ce, transport_cost: _tc, cost_price, ...rest } = p
    void _vi; void _ce; void _tc
    return {
      ...rest, specifications, brand: p.brand || null, model: p.model || null, sku: p.sku || null, description: p.description || null, original_price: p.original_price || null,
      video: p.video?.trim() || null, view360: p.view360?.trim() || null,
      // send the web address only when it was changed: many imported products have older, longer addresses that still work
      ...(id && slug && slug !== (initial?.slug || null) ? { slug } : {}),
      ...(owner ? { cost_price: cost_price ?? null } : {}),
      ...(hadExtraPhotos ? { variant_images: [] } : {}), // now part of the gallery above
    }
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null)
    if (p.video && !/^https:\/\//.test(p.video.trim())) { setMsg({ tone: 'error', text: 'The video link must start with https://' }); return }
    setBusy('save')
    try {
      if (id) { await send(`/api/products/${id}`, 'PATCH', payload()); setSaved(JSON.stringify({ p, specs })); setMsg({ tone: 'ok', text: 'Saved. The shop shows the change now.' }) }
      else { const r = await send<{ id: number }>('/api/products', 'POST', payload()); setSaved(JSON.stringify({ p, specs })); router.replace(`/products/${r.id}?created=1`) }
    } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save' }) } finally { setBusy(null) }
  }
  const duplicate = async () => {
    if (!window.confirm('Make a copy of this product? The copy starts hidden so you can change it first.')) return
    setBusy('copy')
    try { const r = await send<{ id: number }>('/api/products', 'POST', { ...payload(), slug: undefined, name: `${p.name} (copy)`.slice(0, 200), is_hidden: true }); router.push(`/products/${r.id}?created=1`) }
    catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not copy' }) } finally { setBusy(null) }
  }

  // ---- derived
  const discount = p.original_price && p.original_price > p.price ? Math.round((1 - p.price / p.original_price) * 100) : 0
  const filledSpecs = specs.filter(([k, v]) => k.trim() && v.trim()).length
  const measured = !!(p.weight_kg && p.length_cm && p.width_cm && p.height_cm)
  const estimate = useMemo(() => {
    if (!p.import_china || !measured || !freight?.settings) return null
    const item = [{ quantity: 1, weightKg: p.weight_kg, lengthCm: p.length_cm, widthCm: p.width_cm, heightCm: p.height_cm }]
    return { air: quoteFreight(item, 'air', freight.settings), sea: quoteFreight(item, 'sea', freight.settings) }
  }, [p.import_china, measured, p.weight_kg, p.length_cm, p.width_cm, p.height_cm, freight])
  const checks: [boolean, string][] = [
    [p.name.trim().length >= 10, 'Clear name (10+ letters)'],
    [!!p.category_id, 'Category chosen'],
    [photos.length >= 3, `3+ photos (${photos.length})`],
    [(p.description || '').trim().length >= 100, 'Description (100+ letters)'],
    [filledSpecs >= 3, `3+ specifications (${filledSpecs})`],
    [p.price > 0, 'Price set'],
    p.import_china ? [measured, 'Size and weight (for the shipping price)'] : [!!p.shipping_size, 'Parcel size set'],
  ]
  const score = Math.round((checks.filter(([ok]) => ok).length / checks.length) * 100)
  const scrollTo = (k: string) => document.getElementById(`pf-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <form ref={formRef} onSubmit={save} className="pb-24">
      {/* section links */}
      <nav aria-label="Form sections" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {SECTIONS.filter(([k]) => k !== 'web' || id).map(([k, label]) => (
          <button key={k} type="button" onClick={() => scrollTo(k)} className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:text-orange-600 hover:ring-orange-300">{label}</button>
        ))}
      </nav>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <section id="pf-basics" className="scroll-mt-24"><Card title="Basics">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" className="sm:col-span-2" hint={`${p.name.length}/200 · what shoppers search for: type, model, key size or power`}><input required value={p.name} onChange={(e) => set('name', e.target.value)} maxLength={200} className={`${input} text-base font-semibold`} /></Field>
              <Field label="Category">
                <select value={p.category_id || ''} onChange={(e) => set('category_id', e.target.value || null)} className={input}>
                  <option value="">Choose…</option>
                  {cats?.categories.map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '— ' : ''}{c.name}</option>)}
                </select>
              </Field>
              <Field label="Brand"><input value={p.brand || ''} onChange={(e) => set('brand', e.target.value)} maxLength={80} className={input} /></Field>
              <Field label="Model"><input value={p.model || ''} onChange={(e) => set('model', e.target.value)} maxLength={80} className={input} /></Field>
              <Field label="SKU" hint="Your own stock code (optional)"><input value={p.sku || ''} onChange={(e) => set('sku', e.target.value)} maxLength={60} className={input} /></Field>
            </div>
          </Card></section>

          <section id="pf-media" className="scroll-mt-24"><Card title="Photos & video" action={<span className="text-xs text-slate-500">{photos.length}/{MAX_PHOTOS} · first photo is the main one · resized automatically</span>}>
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files, 'photos') }}
              className={`grid grid-cols-3 gap-3 rounded-2xl p-1 sm:grid-cols-4 xl:grid-cols-5 ${drag ? 'bg-orange-50 ring-2 ring-orange-300' : ''}`}
            >
              {photos.map((u, i) => (
                <div key={u + i} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white">
                  
                  <img src={u} alt="" className="aspect-square w-full object-contain p-1" />
                  {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold text-white">Main</span>}
                  <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-1 py-0.5">
                    <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => movePhoto(i, -1)} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-white disabled:opacity-30"><ArrowLeft className="h-3.5 w-3.5" /></button>
                    {i > 0 ? <button type="button" aria-label="Make main photo" title="Make main" onClick={() => setPhotos([u, ...photos.filter((_, j) => j !== i)])} className="grid h-7 w-7 place-items-center rounded-md text-amber-600 hover:bg-white"><Star className="h-3.5 w-3.5" /></button> : <span className="h-7 w-7" />}
                    <button type="button" aria-label="Move right" disabled={i === photos.length - 1} onClick={() => movePhoto(i, 1)} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-white disabled:opacity-30"><ArrowRight className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label="Remove photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="grid h-7 w-7 place-items-center rounded-md text-red-600 hover:bg-white"><X className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <label className="grid min-h-[120px] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-slate-300 text-slate-500 hover:border-orange-400 hover:text-orange-600">
                  {busy === 'photos' ? <Loader2 className="h-6 w-6 animate-spin" /> : <span className="flex flex-col items-center gap-1 px-2 text-center text-xs font-semibold"><ImagePlus className="h-6 w-6" /> Add photos<span className="font-normal text-slate-400">or drop them here</span></span>}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { upload(e.target.files, 'photos'); e.target.value = '' }} />
                </label>
              )}
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Video link (optional)" hint={p.video ? (videoKind(p.video) ? `✓ ${videoKind(p.video)} · shown as a Video tab on the product page` : 'Use a YouTube, Vimeo or .mp4 link (https)') : 'YouTube, Vimeo or .mp4 link'}>
                <div className="relative"><Video className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input inputMode="url" value={p.video || ''} onChange={(e) => set('video', e.target.value || null)} placeholder="https://youtube.com/watch?v=…" className={`${input} pl-9`} /></div>
              </Field>
              <Field label="360° view link (optional)" hint="Shown as a 360° tab"><input inputMode="url" value={p.view360 || ''} onChange={(e) => set('view360', e.target.value || null)} placeholder="https://…" className={input} /></Field>
            </div>
          </Card></section>

          <section id="pf-description" className="scroll-mt-24"><Card title="Description" action={<span className={`text-xs ${(p.description || '').length >= 100 ? 'text-emerald-700' : 'text-slate-500'}`}>{(p.description || '').length} letters</span>}>
            <textarea value={p.description || ''} onChange={(e) => set('description', e.target.value)} rows={8} maxLength={20000} className={`${input} leading-relaxed`}
              placeholder={'What it is and who it is for.\n\nKey features (one per line):\n• …\n\nIn the box:\n• …'} />
            <p className="mt-2 text-xs text-slate-500">Plain text. A blank line starts a new paragraph; lines starting with • or - show as a list.</p>
          </Card></section>

          <section id="pf-specs" className="scroll-mt-24"><Card title={`Specifications (${filledSpecs})`} action={<div className="flex gap-2"><Btn type="button" small onClick={() => setPaste('')}><ClipboardPaste className="h-3.5 w-3.5" /> Paste list</Btn><Btn type="button" small onClick={() => addSpec()}><Plus className="h-3.5 w-3.5" /> Add</Btn></div>}>
            {paste !== null && (
              <div className="mb-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <p className="mb-2 text-xs text-slate-600">Paste lines like <span className="font-mono">Voltage: 12 V</span> (or copied from a spreadsheet: name, tab, value).</p>
                <textarea autoFocus rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} className={`${input} font-mono text-xs`} />
                <div className="mt-2 flex gap-2"><Btn type="button" small variant="primary" onClick={importSpecs}>Add these</Btn><Btn type="button" small variant="ghost" onClick={() => setPaste(null)}>Cancel</Btn></div>
              </div>
            )}
            {specs.length > 0 && (
              <div className="space-y-2">
                {specs.map(([k, v], i) => (
                  <div key={i} className="flex gap-2">
                    <input aria-label="Name" value={k} onChange={(e) => setSpecs((s) => s.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} placeholder="Name" maxLength={120} className={`${input} w-2/5 font-medium`} />
                    <input aria-label="Value" value={v} onChange={(e) => setSpecs((s) => s.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} placeholder="Value" maxLength={500} className={input} />
                    <Btn type="button" small variant="ghost" aria-label="Remove" onClick={() => setSpecs((s) => s.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Btn>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SPEC_SUGGESTIONS.filter((s) => !specs.some(([k]) => k.trim().toLowerCase() === s.toLowerCase())).map((s) => (
                <button key={s} type="button" onClick={() => addSpec(s)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-orange-50 hover:text-orange-700">+ {s}</button>
              ))}
            </div>
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><FileImage className="h-4 w-4 text-slate-500" /> Spec sheet / datasheet pictures <span className="font-normal text-slate-500">({(p.specification_images || []).length}/{MAX_SPEC_PICS})</span></p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {(p.specification_images || []).map((u, i) => (
                  <div key={u + i} className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <img src={u} alt="" className="h-full w-full object-contain" />
                    <button type="button" aria-label="Remove picture" onClick={() => set('specification_images', (p.specification_images || []).filter((_, j) => j !== i))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md bg-white/95 text-red-600 shadow"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {(p.specification_images || []).length < MAX_SPEC_PICS && <label className="grid aspect-square cursor-pointer place-items-center rounded-lg border-2 border-dashed border-slate-300 text-slate-500 hover:border-orange-400 hover:text-orange-600">
                  {busy === 'specs' ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { upload(e.target.files, 'specs'); e.target.value = '' }} />
                </label>}
              </div>
            </div>
          </Card></section>

          <section id="pf-delivery" className="scroll-mt-24"><Card title="Delivery & returns">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Parcel size" hint="Bigger parcels cost more to deliver">
                <select value={p.shipping_size || ''} onChange={(e) => set('shipping_size', (e.target.value || null) as ProductData['shipping_size'])} className={input}><option value="">Not set (small)</option><option value="small">Small (fits in a bag)</option><option value="medium">Medium (box)</option><option value="large">Large (machine, furniture)</option></select>
              </Field>
              <Field label="Return window (days)"><input inputMode="numeric" value={p.return_time_value || ''} onChange={(e) => set('return_time_value', num(e.target.value) || null)} className={input} /></Field>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5"><span className="flex items-center gap-2 text-sm"><Truck className="h-4 w-4 text-emerald-600" />Free delivery</span><Toggle label="Free delivery" on={p.free_delivery} onChange={(v) => set('free_delivery', v)} /></div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5"><span className="flex items-center gap-2 text-sm"><Zap className="h-4 w-4 text-orange-500" />Same-day in Dar</span><Toggle label="Same-day delivery in Dar es Salaam" on={p.same_day_delivery} onChange={(v) => set('same_day_delivery', v)} /></div>
            </div>
          </Card></section>

          <section id="pf-china" className="scroll-mt-24"><Card title="Buy from China">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm"><b className="flex items-center gap-1.5"><Plane className="h-4 w-4 text-[#c8102e]" />Imported to order</b><span className="text-xs text-slate-500">Shown on the China page; shoppers choose air or sea shipping</span></span>
              <Toggle label="Buy from China item" on={p.import_china} onChange={(v) => set('import_china', v)} />
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Packed size and weight of one piece</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Length cm"><input inputMode="decimal" value={p.length_cm ?? ''} onChange={(e) => set('length_cm', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
              <Field label="Width cm"><input inputMode="decimal" value={p.width_cm ?? ''} onChange={(e) => set('width_cm', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
              <Field label="Height cm"><input inputMode="decimal" value={p.height_cm ?? ''} onChange={(e) => set('height_cm', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
              <Field label="Weight kg"><input inputMode="decimal" value={p.weight_kg ?? ''} onChange={(e) => set('weight_kg', dec(e.target.value))} className={`${input} tabular-nums`} /></Field>
            </div>
            {p.import_china && (
              estimate ? (
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-xl bg-sky-50 px-3 py-2 ring-1 ring-sky-100"><p className="text-xs text-sky-700">Air · {estimate.air.daysMin}–{estimate.air.daysMax} days</p><p className="font-bold tabular-nums">{tsh(estimate.air.tzs)}</p><p className="text-[11px] text-slate-500">{estimate.air.chargeable} kg charged</p></div>
                  <div className="rounded-xl bg-teal-50 px-3 py-2 ring-1 ring-teal-100"><p className="text-xs text-teal-700">Sea · {estimate.sea.daysMin}–{estimate.sea.daysMax} days</p><p className="font-bold tabular-nums">{tsh(estimate.sea.tzs)}</p><p className="text-[11px] text-slate-500">{estimate.sea.chargeable} CBM charged</p></div>
                  <p className="col-span-2 text-xs text-slate-500">What a shopper pays for shipping one piece (current prices in China shipping).</p>
                </div>
              ) : <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">Without all four values the shipping price is set after weighing and paid on arrival.</p>
            )}
          </Card></section>

          {id && (
            <section id="pf-web" className="scroll-mt-24"><Card title="Web address">
              <Field label="Address" hint={<span className="break-all">{SHOP_URL}/products/{id}-{p.slug || '…'}</span>}>
                <div className="flex gap-2">
                  <input value={p.slug || ''} onChange={(e) => set('slug', slugify(e.target.value))} maxLength={100} className={`${input} font-mono text-xs`} />
                  <Btn type="button" small onClick={() => set('slug', slugify(p.name))}>From name</Btn>
                </div>
              </Field>
            </Card></section>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          {/* how the card looks in the shop */}
          <Card title="In the shop">
            <div className="mx-auto w-48 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
              <div className="relative aspect-square bg-white">
                {photos[0] ? <img src={photos[0]} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <span className="absolute inset-0 grid place-items-center text-xs text-slate-400">No photo yet</span>}
                <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
                  {p.import_china && <span className="rotate-[-4deg] rounded-md border-2 border-[#c8102e] bg-white/90 px-1.5 py-0.5 text-[9px] font-black uppercase text-[#c8102e]">Import</span>}
                  {discount > 0 && <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">-{discount}%</span>}
                </div>
              </div>
              <div className="p-2.5">
                <p className="line-clamp-2 min-h-[2.1rem] text-[12px] leading-snug text-slate-800">{p.name || 'Product name'}</p>
                <p className="mt-1 text-sm font-black">{p.price ? tsh(p.price) : 'TSh —'} {discount > 0 && <span className="text-[10px] font-normal text-slate-400 line-through">{tsh(p.original_price || 0)}</span>}</p>
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-slate-500">
                  {p.same_day_delivery ? <span className="font-medium text-orange-600">⚡ Same day</span> : p.free_delivery ? <span className="font-medium text-emerald-700">Free delivery</span> : null}
                  {!p.import_china && p.stock_quantity > 0 && p.stock_quantity <= 5 && <span className="font-semibold text-amber-600">Only {p.stock_quantity} left</span>}
                </p>
              </div>
            </div>
          </Card>

          <Card title={`Listing quality · ${score}%`}>
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${score >= 85 ? 'bg-emerald-500' : score >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${score}%` }} /></div>
            <ul className="space-y-1.5 text-sm">
              {checks.map(([ok, label]) => <li key={label} className={`flex items-center gap-2 ${ok ? 'text-slate-600' : 'text-slate-900'}`}>{ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}{label}</li>)}
            </ul>
          </Card>

          <Card title="Price & stock">
            <div className="space-y-4">
              <Field label="Price (TSh)"><input required inputMode="numeric" value={p.price ? p.price.toLocaleString('en-US') : ''} onChange={(e) => set('price', num(e.target.value))} className={`${input} text-lg font-bold tabular-nums`} /></Field>
              <Field label="Old price (TSh, optional)" hint={discount ? `Shows −${discount}% in the shop` : p.original_price && p.original_price <= p.price ? 'Must be higher than the price to show a discount' : 'Leave empty if there is no discount'}><input inputMode="numeric" value={p.original_price ? p.original_price.toLocaleString('en-US') : ''} onChange={(e) => set('original_price', num(e.target.value) || null)} className={`${input} tabular-nums`} /></Field>
              {owner && (
                <Field label="Buying price (TSh, owners only)" hint={p.cost_price ? <>Profit per piece <b className={p.price - p.cost_price - (p.transport_cost || 0) >= 0 ? 'text-emerald-700' : 'text-red-600'}>{tsh(p.price - p.cost_price - (p.transport_cost || 0))}</b> ({p.price ? Math.round(((p.price - p.cost_price - (p.transport_cost || 0)) / p.price) * 100) : 0}%){p.transport_cost ? ' after transport' : ''}{p.cost_estimated ? ' · estimated from the supplier price: check it' : ''}</> : 'What one piece costs you. Never shown in the shop; used for your profit.'}>
                  <input inputMode="numeric" value={p.cost_price ? Math.round(p.cost_price).toLocaleString('en-US') : ''} onChange={(e) => setP((x) => ({ ...x, cost_price: num(e.target.value) || null, cost_estimated: false }))} className={`${input} tabular-nums ${p.cost_estimated ? 'border-amber-300 bg-amber-50' : ''}`} />
                </Field>
              )}
              <Field label="Stock" hint={variants > 0 ? `Total of the ${variants} options below. Change stock on each option.` : p.import_china ? 'Ordered from China on demand; keep above 0 to allow orders.' : undefined}><input inputMode="numeric" value={p.stock_quantity} disabled={variants > 0} onChange={(e) => set('stock_quantity', num(e.target.value))} className={`${input} tabular-nums`} /></Field>
            </div>
          </Card>

          <Card title="Visibility">
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3"><span>Shown in the shop</span><Toggle label="Shown in the shop" on={!p.is_hidden} onChange={(v) => set('is_hidden', !v)} /></div>
              <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5"><BadgeCheck className="h-4 w-4 text-sky-500" />Featured on home page</span><Toggle label="Featured" on={p.is_featured} onChange={(v) => set('is_featured', v)} /></div>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">The “New” badge shows by itself for 14 days after a product is added.</p>
            </div>
          </Card>

          {id && (
            <div className="grid grid-cols-2 gap-2">
              <a href={`${SHOP_URL}/${p.import_china ? 'buy-from-china' : 'products'}/${id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:text-orange-600"><ExternalLink className="h-4 w-4" />View in shop</a>
              <Btn type="button" busy={busy === 'copy'} disabled={!!busy} onClick={duplicate}><Copy className="h-4 w-4" /> Duplicate</Btn>
            </div>
          )}
        </aside>
      </div>

      {/* save bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <p className="min-w-0 truncate text-sm">
            {msg ? <span className={msg.tone === 'ok' ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'} role={msg.tone === 'error' ? 'alert' : undefined}>{msg.text}</span>
              : dirty ? <span className="font-semibold text-amber-700">Unsaved changes</span> : <span className="text-slate-500">{id ? 'All changes saved' : 'Fill in the details, then create'}</span>}
          </p>
          <Btn type="submit" variant="primary" busy={busy === 'save'} disabled={!!busy || (!!id && !dirty)} className="shrink-0"><Save className="h-4 w-4" /> {id ? 'Save changes' : 'Create product'}<span className="ml-1 hidden text-[11px] font-normal opacity-70 sm:inline">Ctrl S</span></Btn>
        </div>
      </div>
      {msg?.tone === 'error' && <div className="mt-4 lg:hidden"><Notice tone="error">{msg.text}</Notice></div>}
    </form>
  )
}
