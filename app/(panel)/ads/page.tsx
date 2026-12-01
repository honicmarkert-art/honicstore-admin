"use client"

import { useState } from 'react'
import { ExternalLink, ImagePlus, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, PageHeader, Toggle, input, send, uploadImage, useAdmin } from '@/components/kit'

type Ad = { id: string; title: string; description: string | null; media_url: string | null; media_type: 'image' | 'video'; link_url: string | null; placement: string; display_order: number; is_active: boolean; click_count: number | null; view_count: number | null; cta_label: string | null; coupon_code: string | null; starts_at: string | null; ends_at: string | null }
const PLACE: Record<string, string> = { popup: 'Pop-up (home, marketplace, China pages)', top_bar: 'Announcement bar (top of every page)', feed: 'Inside product lists (every 12 products)', hero: 'Home page banner', china: 'Buy from China page banner' }
const SIZE: Record<string, string> = { popup: 'Square picture (about 1080 × 1080)', top_bar: 'No picture needed: text only', feed: 'Square picture (about 800 × 800)', hero: 'Wide picture (about 1600 × 500)', china: 'Wide picture (about 1600 × 500)' }
const dayIso = (d: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '')
const blank = { title: '', description: '', media_url: '', media_type: 'image' as 'image' | 'video', link_url: '', placement: 'popup', display_order: 0, is_active: true, cta_label: '', coupon_code: '', start: '', end: '' }

export default function AdsPage() {
  const { data, loading, reload, setData } = useAdmin<{ ads: Ad[]; placements: string[] }>('/api/ads')
  const [edit, setEdit] = useState<(typeof blank & { id?: string }) | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const ads = data?.ads || []
  const groups = (data?.placements || Object.keys(PLACE)).map((p) => ({ p, items: ads.filter((a) => a.placement === p) })).filter((g) => g.items.length)
  const fail = (e: unknown) => setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' })

  const save = async () => {
    if (!edit) return
    setBusy('save'); setMsg(null)
    const body = {
      title: edit.title, description: edit.description || null, media_url: edit.media_url || null, media_type: edit.media_type, link_url: edit.link_url || null, placement: edit.placement, display_order: Number(edit.display_order) || 0, is_active: edit.is_active,
      cta_label: edit.cta_label || null, coupon_code: edit.coupon_code || null,
      starts_at: edit.start ? new Date(`${edit.start}T00:00:00+03:00`).toISOString() : null, ends_at: edit.end ? new Date(`${edit.end}T23:59:59+03:00`).toISOString() : null,
    }
    try { edit.id ? await send(`/api/ads/${edit.id}`, 'PATCH', { ...body, media_type: undefined }) : await send('/api/ads', 'POST', body); setEdit(null); setMsg({ tone: 'ok', text: 'Saved. The shop shows it now.' }); reload() }
    catch (e) { fail(e) } finally { setBusy(null) }
  }
  const toggle = async (a: Ad, v: boolean) => {
    setBusy(a.id)
    try { await send(`/api/ads/${a.id}`, 'PATCH', { is_active: v }); setData((d) => d ? { ...d, ads: d.ads.map((x) => (x.id === a.id ? { ...x, is_active: v } : x)) } : d) } catch (e) { fail(e) } finally { setBusy(null) }
  }
  const remove = async (a: Ad) => {
    if (!confirm(`Delete “${a.title}”?`)) return
    setBusy(a.id)
    try { await send(`/api/ads/${a.id}`, 'DELETE'); setData((d) => d ? { ...d, ads: d.ads.filter((x) => x.id !== a.id) } : d) } catch (e) { fail(e) } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Ads & banners" text="Offers shown around the shop: pop-up, announcement bar, cards inside product lists and banners. Add a coupon code and shoppers can copy it in one tap. Lower order numbers show first.">
        <Btn variant="primary" onClick={() => setEdit({ ...blank })}><Plus className="h-4 w-4" /> New ad</Btn>
      </PageHeader>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      {loading && !data ? <div className="h-48 animate-pulse rounded-2xl bg-white" /> : groups.length === 0 ? <Card><Empty>No ads yet. Create a pop-up or an announcement bar for your next offer.</Empty></Card> : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.p}>
              <h2 className="mb-2 text-sm font-bold text-slate-600">{PLACE[g.p] || g.p} <span className="font-normal text-slate-400">· {g.items.length}</span></h2>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {g.items.map((a) => (
                  <Card key={a.id} pad={false} className="overflow-hidden">
                    <div className="relative aspect-[16/7] bg-slate-100">
                      {!a.media_url ? <span className="grid h-full place-items-center bg-gradient-to-r from-[#c8102e] via-orange-600 to-amber-500 px-4 text-center text-sm font-bold text-white">{a.title}</span> : a.media_type === 'video' ? <video src={a.media_url} muted playsInline preload="metadata" className="h-full w-full object-cover" /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={a.media_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                      {!a.is_active && <span className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-bold text-slate-600">Hidden</span>}
                    </div>
                    <div className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2"><p className="line-clamp-1 font-semibold">{a.title}</p><Toggle label="Shown" on={a.is_active} disabled={busy === a.id} onChange={(v) => toggle(a, v)} /></div>
                      <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><Badge>#{a.display_order}</Badge>{a.media_type === 'video' && <Badge tone="violet">video</Badge>}<span>{a.view_count || 0} views · {a.click_count || 0} taps</span>{a.coupon_code && <Badge tone="orange">{a.coupon_code}</Badge>}{(a.starts_at || a.ends_at) && <span>{a.starts_at ? dayIso(a.starts_at) : '…'} → {a.ends_at ? dayIso(a.ends_at) : '…'}</span>}{a.link_url && <a href={a.link_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 hover:text-orange-600">link <ExternalLink className="h-3 w-3" /></a>}</p>
                      <div className="flex gap-1 pt-1">
                        <Btn small onClick={() => setEdit({ id: a.id, title: a.title, description: a.description || '', media_url: a.media_url || '', media_type: a.media_type, link_url: a.link_url || '', placement: a.placement, display_order: a.display_order || 0, is_active: a.is_active, cta_label: a.cta_label || '', coupon_code: a.coupon_code || '', start: dayIso(a.starts_at), end: dayIso(a.ends_at) })}><Pencil className="h-3.5 w-3.5" /> Edit</Btn>
                        <Btn small variant="ghost" busy={busy === a.id} aria-label="Delete" onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Btn>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit ad' : 'New ad'} footer={<><Btn variant="ghost" onClick={() => setEdit(null)}>Cancel</Btn><Btn variant="primary" busy={busy === 'save'} disabled={!edit?.title.trim() || (!edit?.media_url && edit?.placement !== 'top_bar')} onClick={save}>Save</Btn></>}>
        {edit && (
          <div className="space-y-4">
            <Field label="Title"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} maxLength={120} className={input} /></Field>
            <Field label="Where it shows"><select value={edit.placement} onChange={(e) => setEdit({ ...edit, placement: e.target.value })} className={input}>{(data?.placements || Object.keys(PLACE)).map((p) => <option key={p} value={p}>{PLACE[p] || p}</option>)}</select></Field>
            {!edit.id && <Field label="Type"><select value={edit.media_type} onChange={(e) => setEdit({ ...edit, media_type: e.target.value as 'image' | 'video', media_url: '' })} className={input}><option value="image">Picture</option><option value="video">Video (https link)</option></select></Field>}
            {edit.media_type === 'image' ? (
              <Field label={edit.placement === 'top_bar' ? 'Picture (not used in the bar)' : 'Picture'} hint={SIZE[edit.placement] || 'Wide pictures work best.'}>
                <div className="space-y-2">
                  {edit.media_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={edit.media_url} alt="" className="aspect-[16/7] w-full rounded-xl object-cover" />}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-slate-200 hover:bg-slate-50">{busy === 'img' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} {edit.media_url ? 'Replace picture' : 'Upload picture'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy('img'); try { const url = await uploadImage(f, 'ads'); setEdit((x) => (x ? { ...x, media_url: url } : x)) } catch (err) { fail(err) } finally { setBusy(null) } }} /></label>
                </div>
              </Field>
            ) : <Field label="Video link (https)"><input value={edit.media_url} onChange={(e) => setEdit({ ...edit, media_url: e.target.value.trim() })} placeholder="https://…/video.mp4" className={input} /></Field>}
            <Field label="Opens when tapped (optional)" hint="A shop path like /products?category=tools or an https link"><input value={edit.link_url} onChange={(e) => setEdit({ ...edit, link_url: e.target.value.trim() })} className={input} /></Field>
            <Field label="Short text (optional)"><textarea value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} rows={2} maxLength={300} className={input} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Button text" hint="e.g. Nunua sasa"><input value={edit.cta_label} onChange={(e) => setEdit({ ...edit, cta_label: e.target.value })} maxLength={30} placeholder="Nunua sasa · Shop now" className={input} /></Field>
              <Field label="Coupon code (optional)" hint="Create it in Coupons first"><input value={edit.coupon_code} onChange={(e) => setEdit({ ...edit, coupon_code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) })} placeholder="SIKUKUU70" className={`${input} font-mono`} /></Field>
              <Field label="Starts (optional)"><input type="date" value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} className={input} /></Field>
              <Field label="Ends (optional)"><input type="date" value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} className={input} /></Field>
            </div>
            <Field label="Order"><input inputMode="numeric" value={edit.display_order} onChange={(e) => setEdit({ ...edit, display_order: Number(e.target.value.replace(/\D/g, '')) || 0 })} className={input} /></Field>
            <div className="flex items-center justify-between"><span className="text-sm">Shown in the shop</span><Toggle label="Shown" on={edit.is_active} onChange={(v) => setEdit({ ...edit, is_active: v })} /></div>
          </div>
        )}
      </Drawer>
    </>
  )
}
