"use client"

/**
 * Design an offer / ad email: banner, info strip, picked products, buttons. Live preview on the right,
 * test send to the team, then send to confirmed subscribers (lib/offer-email.ts renders it).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, Plus, Search, Send, Sparkles, Trash2 } from 'lucide-react'
import { Btn, Card, Field, Notice, PageHeader, input, send, tsh } from '@/components/kit'
import { ProgressBar, runCampaign, type Progress } from '@/components/campaigns'

type Theme = 'red' | 'orange' | 'dark' | 'green' | 'blue'
type Tiles = 'shop' | 'china' | 'none'
type Form = {
  subject: string; preheader: string; badge: string; headline: string; highlight: string; subtitle: string
  ctaLabel: string; ctaUrl: string; theme: Theme; tiles: Tiles; productsTitle: string; note: string
}
type Pick = { id: number; name: string; price: number; original_price: number | null; image: string | null }

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')
const PRESETS: { id: string; label: string; form: Form }[] = [
  { id: 'china', label: 'Buy from China', form: { subject: '✈️ Bidhaa za China kwa simu · Buy from China with Honic', preheader: 'Agiza kutoka China, lipa kwa simu. Ndege siku 7–14, meli siku 45–60.', badge: 'Mpya · New', headline: 'Nunua kutoka China.', highlight: 'Lipa kwa simu.', subtitle: 'Buy from China with Honic: electronics, office items, tools and more, delivered to Tanzania by air or sea.', ctaLabel: 'Anza kununua · Shop now', ctaUrl: `${SITE}/buy-from-china`, theme: 'red', tiles: 'china', productsTitle: 'Bidhaa maarufu · Popular picks', note: '' } },
  { id: 'new', label: 'New arrivals', form: { subject: '🆕 Bidhaa mpya zimefika · New arrivals at Honic', preheader: 'Angalia bidhaa mpya kwenye Honic, lipa kwa simu.', badge: 'Mpya · New', headline: 'Bidhaa mpya zimefika.', highlight: 'Angalia kwanza.', subtitle: 'New arrivals at Honic Company Store. Pay with mobile money, delivered across Tanzania.', ctaLabel: 'Ona bidhaa mpya · See what’s new', ctaUrl: `${SITE}/products`, theme: 'orange', tiles: 'shop', productsTitle: 'Zimefika sasa hivi · Just in', note: '' } },
  { id: 'offer', label: 'Offer / sale', form: { subject: '🔥 Ofa za wiki hii · This week’s offers', preheader: 'Bei nzuri kwa muda mfupi. Lipa kwa simu.', badge: 'Ofa · Offer', headline: 'Ofa za wiki hii.', highlight: 'Bei nzuri, muda mfupi.', subtitle: 'This week’s offers at Honic. Pay with mobile money, delivered across Tanzania.', ctaLabel: 'Nunua sasa · Shop the offers', ctaUrl: `${SITE}/products`, theme: 'dark', tiles: 'shop', productsTitle: 'Ofa · Offers', note: '' } },
  { id: 'blank', label: 'Blank', form: { subject: '', preheader: '', badge: '', headline: '', highlight: '', subtitle: '', ctaLabel: 'Nunua sasa · Shop now', ctaUrl: `${SITE}/products`, theme: 'red', tiles: 'shop', productsTitle: '', note: '' } },
]
const THEMES: { id: Theme; color: string; label: string }[] = [
  { id: 'red', color: '#c8102e', label: 'Red' }, { id: 'orange', color: '#ea580c', label: 'Orange' }, { id: 'dark', color: '#111827', label: 'Dark' },
  { id: 'green', color: '#047857', label: 'Green' }, { id: 'blue', color: '#1d4ed8', label: 'Blue' },
]

export default function OfferEmailPage() {
  const [form, setForm] = useState<Form>(PRESETS[0].form)
  const [picked, setPicked] = useState<Pick[]>([])
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Pick[]>([])
  const [searching, setSearching] = useState(false)
  const [html, setHtml] = useState('')
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [testEmail, setTestEmail] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null)
  const [count, setCount] = useState<number | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const payload = useMemo(() => ({ design: 'offer' as const, ...form, productIds: picked.map((p) => p.id) }), [form, picked])

  // live preview (debounced)
  const seq = useRef(0)
  useEffect(() => {
    const n = ++seq.current
    const t = setTimeout(async () => {
      if (form.headline.trim().length < 3 || form.subject.trim().length < 3 || form.ctaLabel.trim().length < 2) { setPreviewError('Fill the subject, headline and button to see the preview.'); return }
      try { const d = await send<{ html: string }>('/api/marketing/offer', 'POST', { ...payload, mode: 'preview' }); if (n === seq.current) { setHtml(d.html); setPreviewError(null) } } catch (e) { if (n === seq.current) setPreviewError(e instanceof Error ? e.message : 'Preview failed') }
    }, 600)
    return () => clearTimeout(t)
  }, [payload, form.headline, form.subject, form.ctaLabel])

  useEffect(() => { send<{ recipients: number }>('/api/marketing/offer', 'POST', { ...PRESETS[0].form, design: 'offer', productIds: [], mode: 'count' }).then((d) => setCount(d.recipients)).catch(() => null) }, [])

  // product search
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return // old results are hidden below while the box is short
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await fetch(`/api/products?q=${encodeURIComponent(term)}&visibility=visible`, { credentials: 'same-origin', cache: 'no-store' })
        const d = await res.json().catch(() => ({}))
        setResults(((d.products || []) as Pick[]).filter((p) => p.image && p.price > 0).slice(0, 12))
      } finally { setSearching(false) }
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const add = (p: Pick) => setPicked((l) => (l.some((x) => x.id === p.id) || l.length >= 8 ? l : [...l, p]))
  const move = (i: number, d: -1 | 1) => setPicked((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n })

  const test = async () => {
    setBusy('test'); setMsg(null)
    try { const d = await send<{ sent: number; error?: string }>('/api/marketing/offer', 'POST', { ...payload, mode: 'test', testEmail }); setMsg(d.sent ? { tone: 'ok', text: `Test sent to ${testEmail}. Check the inbox (and Spam / Promotions).` } : { tone: 'error', text: d.error || 'Not sent' }) } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Not sent' }) } finally { setBusy(null) }
  }
  const sendAll = async () => {
    if (!count) { setMsg({ tone: 'error', text: 'There are no confirmed subscribers yet.' }); return }
    if (!window.confirm(`Send "${form.subject}" to ${count} confirmed subscriber${count === 1 ? '' : 's'}? This can't be undone.`)) return
    setBusy('send'); setMsg(null); setProgress(null)
    try { const p = await runCampaign('/api/marketing/offer', { ...payload, mode: 'send' }, setProgress); setMsg({ tone: p.done ? 'ok' : 'info', text: p.done ? `Done: ${p.sent} sent, ${p.skipped} skipped (unsubscribed), ${p.failed} failed.` : 'Stopped before the end. Continue it from the Email page.' }) } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Sending failed' }) } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Offer email" text="Design an ad or offer with a banner and products. Prices come from the catalogue. It goes only to confirmed subscribers, with an unsubscribe link." back={{ href: '/email', label: 'Email' }} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,640px)]">
        <div className="min-w-0 space-y-5">
          <Card title="Start from">
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => <Btn key={p.id} small onClick={() => setForm(p.form)}><Sparkles className="h-4 w-4" />{p.label}</Btn>)}
            </div>
          </Card>

          <Card title="Inbox">
            <div className="grid gap-4">
              <Field label="Subject"><input className={input} value={form.subject} maxLength={120} onChange={(e) => set('subject', e.target.value)} /></Field>
              <Field label="Preview text" hint="Grey line shown after the subject in the inbox."><input className={input} value={form.preheader} maxLength={160} onChange={(e) => set('preheader', e.target.value)} /></Field>
            </div>
          </Card>

          <Card title="Banner">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Badge" hint="Short, e.g. MPYA · NEW"><input className={input} value={form.badge} maxLength={24} onChange={(e) => set('badge', e.target.value)} /></Field>
              <Field label="Colour">
                <div className="flex flex-wrap gap-2 pt-1">
                  {THEMES.map((t) => (
                    <button key={t.id} type="button" onClick={() => set('theme', t.id)} aria-label={t.label} aria-pressed={form.theme === t.id}
                      className={`h-9 w-9 rounded-full ring-offset-2 ${form.theme === t.id ? 'ring-2 ring-orange-500' : 'ring-1 ring-slate-200'}`} style={{ background: t.color }} />
                  ))}
                </div>
              </Field>
              <Field label="Headline" className="sm:col-span-2"><input className={input} value={form.headline} maxLength={70} onChange={(e) => set('headline', e.target.value)} /></Field>
              <Field label="Second line (highlighted)" className="sm:col-span-2"><input className={input} value={form.highlight} maxLength={70} onChange={(e) => set('highlight', e.target.value)} /></Field>
              <Field label="Text under the headline" className="sm:col-span-2"><textarea className={input} rows={2} value={form.subtitle} maxLength={220} onChange={(e) => set('subtitle', e.target.value)} /></Field>
              <Field label="Button text"><input className={input} value={form.ctaLabel} maxLength={40} onChange={(e) => set('ctaLabel', e.target.value)} /></Field>
              <Field label="Button link"><input className={input} value={form.ctaUrl} inputMode="url" onChange={(e) => set('ctaUrl', e.target.value)} /></Field>
            </div>
          </Card>

          <Card title="Info strip and message">
            <div className="grid gap-4">
              <Field label="Info strip">
                <select className={input} value={form.tiles} onChange={(e) => set('tiles', e.target.value as Tiles)}>
                  <option value="shop">Lipa kwa simu · delivery in Tanzania · support</option>
                  <option value="china">China: air and sea shipping · lipa kwa simu</option>
                  <option value="none">None</option>
                </select>
              </Field>
              <Field label="Message (optional)" hint="Plain text. A blank line starts a new paragraph."><textarea className={input} rows={4} value={form.note} maxLength={1200} onChange={(e) => set('note', e.target.value)} /></Field>
            </div>
          </Card>

          <Card title={`Products (${picked.length}/8)`}>
            <Field label="Section title"><input className={input} value={form.productsTitle} maxLength={60} placeholder="Bidhaa maarufu · Popular picks" onChange={(e) => set('productsTitle', e.target.value)} /></Field>
            {!!picked.length && (
              <ul className="mt-4 space-y-2">
                {picked.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.image || ''} alt="" className="h-11 w-11 shrink-0 rounded-lg bg-slate-50 object-contain" />
                    <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-semibold">{p.name}</span><span className="text-xs text-slate-500">{tsh(p.price)}{p.original_price && p.original_price > p.price ? ` · was ${tsh(p.original_price)}` : ''}</span></span>
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30" aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === picked.length - 1} className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30" aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setPicked((l) => l.filter((x) => x.id !== p.id))} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            <label className="relative mt-4 block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className={`${input} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={picked.length >= 8 ? 'Maximum 8 products' : 'Search products to add'} disabled={picked.length >= 8} aria-label="Search products" />
            </label>
            {searching && <p className="mt-2 text-xs text-slate-500">Searching…</p>}
            {q.trim().length >= 2 && !!results.length && (
              <ul className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-200">
                {results.map((p) => {
                  const on = picked.some((x) => x.id === p.id)
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={() => add(p)} disabled={on || picked.length >= 8} className="flex w-full items-center gap-3 border-b border-slate-100 p-2 text-left hover:bg-slate-50 disabled:opacity-50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.image || ''} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-slate-50 object-contain" />
                        <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm">{p.name}</span><span className="text-xs text-slate-500">{tsh(p.price)}</span></span>
                        {on ? <span className="text-xs font-semibold text-emerald-700">Added</span> : <Plus className="h-4 w-4 text-orange-600" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card title="Send">
            <div className="grid gap-4">
              <Field label="Send a test to" hint="Your own email, another admin, or a confirmed subscriber. Marked [Test].">
                <div className="flex gap-2">
                  <input className={input} type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="you@example.com" />
                  <Btn busy={busy === 'test'} disabled={!!busy || !testEmail.includes('@') || !html} onClick={test}><Eye className="h-4 w-4" /> Test</Btn>
                </div>
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
                <p className="text-sm text-slate-600">{count == null ? 'Counting subscribers…' : <><strong>{count}</strong> confirmed subscriber{count === 1 ? '' : 's'} will get it.</>}</p>
                <Btn variant="primary" busy={busy === 'send'} disabled={!!busy || !html || !count} onClick={sendAll}><Send className="h-4 w-4" /> Send to subscribers</Btn>
              </div>
              {progress && <ProgressBar p={progress} />}
              {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            </div>
          </Card>
        </div>

        <div className="min-w-0 xl:sticky xl:top-20 xl:self-start">
          <Card title="Preview" pad={false}>
            {previewError && <p className="px-5 pb-3 text-sm text-slate-500">{previewError}</p>}
            <iframe title="Email preview" sandbox="" srcDoc={html} className="h-[75vh] min-h-[520px] w-full rounded-b-2xl bg-slate-100" />
          </Card>
        </div>
      </div>
    </>
  )
}
