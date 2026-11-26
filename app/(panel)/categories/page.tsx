"use client"

import { useState } from 'react'
import { ImagePlus, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, PageHeader, Table, Toggle, input, send, td, uploadImage, useAdmin } from '@/components/kit'

type Cat = { id: string; name: string; slug: string; description: string | null; parent_id: string | null; image_url: string | null; is_active: boolean; display_order: number; products: number }
const blank = { name: '', description: '', parent_id: '', image_url: '', is_active: true, display_order: 0 }

export default function CategoriesPage() {
  const { data, loading, reload } = useAdmin<{ categories: Cat[] }>('/api/categories')
  const [edit, setEdit] = useState<(typeof blank & { id?: string }) | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const cats = data?.categories || []
  const name = new Map(cats.map((c) => [c.id, c.name]))

  const save = async () => {
    if (!edit) return
    setBusy('save'); setMsg(null)
    const body = { name: edit.name, description: edit.description || null, parent_id: edit.parent_id || null, image_url: edit.image_url || null, is_active: edit.is_active, display_order: Number(edit.display_order) || 0 }
    try { edit.id ? await send(`/api/categories/${edit.id}`, 'PATCH', body) : await send('/api/categories', 'POST', body); setEdit(null); setMsg({ tone: 'ok', text: 'Saved.' }); reload() }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }
  const remove = async (c: Cat) => {
    if (!confirm(`Delete “${c.name}”?`)) return
    setBusy(c.id); setMsg(null)
    try { await send(`/api/categories/${c.id}`, 'DELETE'); reload() } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }
  const quickToggle = async (c: Cat) => {
    setBusy(c.id)
    try { await send(`/api/categories/${c.id}`, 'PATCH', { is_active: !c.is_active }); reload() } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Categories" text="How products are grouped in the shop. Switched-off categories are hidden from shoppers.">
        <Btn variant="primary" onClick={() => setEdit({ ...blank })}><Plus className="h-4 w-4" /> Add category</Btn>
      </PageHeader>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Card pad={false}>
        <Table head={['Category', 'Parent', 'Products', 'Order', 'Shown', '']} loading={loading && !data} empty={data && cats.length === 0 ? <Empty>No categories yet.</Empty> : null}>
          {cats.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className={td}><span className="flex items-center gap-3"><span className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-slate-100">{c.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.image_url} alt="" className="h-full w-full object-cover" />}</span><span><b>{c.name}</b><span className="block text-xs text-slate-500">/{c.slug}</span></span></span></td>
              <td className={`${td} text-slate-600`}>{c.parent_id ? name.get(c.parent_id) || '—' : <Badge>Top level</Badge>}</td>
              <td className={`${td} tabular-nums`}>{c.products}</td>
              <td className={`${td} tabular-nums text-slate-500`}>{c.display_order}</td>
              <td className={td}><Toggle label={`Show ${c.name}`} on={c.is_active} disabled={busy === c.id} onChange={() => quickToggle(c)} /></td>
              <td className={`${td} text-right`}><span className="inline-flex gap-1"><Btn small onClick={() => setEdit({ id: c.id, name: c.name, description: c.description || '', parent_id: c.parent_id || '', image_url: c.image_url || '', is_active: c.is_active, display_order: c.display_order || 0 })}><Pencil className="h-3.5 w-3.5" /> Edit</Btn><Btn small variant="ghost" busy={busy === c.id} onClick={() => remove(c)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Btn></span></td>
            </tr>
          ))}
        </Table>
      </Card>

      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit category' : 'Add category'} footer={<><Btn variant="ghost" onClick={() => setEdit(null)}>Cancel</Btn><Btn variant="primary" busy={busy === 'save'} disabled={!edit?.name.trim()} onClick={save}>Save</Btn></>}>
        {edit && (
          <div className="space-y-4">
            <Field label="Name"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} className={input} /></Field>
            <Field label="Parent category"><select value={edit.parent_id} onChange={(e) => setEdit({ ...edit, parent_id: e.target.value })} className={input}><option value="">None (top level)</option>{cats.filter((c) => c.id !== edit.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Description"><textarea value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} rows={3} maxLength={500} className={input} /></Field>
            <Field label="Picture">
              <div className="flex items-center gap-3">
                <span className="h-16 w-16 overflow-hidden rounded-xl bg-slate-100">{edit.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={edit.image_url} alt="" className="h-full w-full object-cover" />}</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-slate-200 hover:bg-slate-50">{busy === 'img' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Upload<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy('img'); try { const url = await uploadImage(f, 'categories'); setEdit((x) => (x ? { ...x, image_url: url } : x)) } catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Upload failed' }) } finally { setBusy(null) } }} /></label>
              </div>
            </Field>
            <Field label="Order (lower shows first)"><input inputMode="numeric" value={edit.display_order} onChange={(e) => setEdit({ ...edit, display_order: Number(e.target.value.replace(/\D/g, '')) || 0 })} className={input} /></Field>
            <div className="flex items-center justify-between"><span className="text-sm">Shown in the shop</span><Toggle label="Shown" on={edit.is_active} onChange={(v) => setEdit({ ...edit, is_active: v })} /></div>
          </div>
        )}
      </Drawer>
    </>
  )
}
