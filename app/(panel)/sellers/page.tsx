"use client"

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { BadgeCheck, ExternalLink, FileText, Search } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Notice, PageHeader, Table, Tabs, Toggle, input, send, td, ago, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'

type Doc = { key: string; label: string; url: string | null; missing: boolean; error?: string; type?: 'pdf' | 'image' }

/** The seller's verification files, as links that work for 5 minutes (each opening is logged). */
function Documents({ seller, onClose }: { seller: { id: string; name: string } | null; onClose: () => void }) {
  const { data, loading, error } = useAdmin<{ tinOrNida: string | null; documents: Doc[] }>(seller ? `/api/sellers/${seller.id}/documents` : null)
  return (
    <Drawer open={!!seller} onClose={onClose} title={`Documents · ${seller?.name || ''}`}>
      {loading && !data ? <div className="h-48 animate-pulse rounded-xl bg-slate-50" /> : error ? <Notice tone="error">{error}</Notice> : data && (
        <div className="space-y-4">
          <p className="text-sm"><span className="text-slate-500">TIN / NIDA number:</span> <b className="font-mono">{data.tinOrNida || 'not given'}</b></p>
          <ul className="space-y-3">
            {data.documents.map((d) => (
              <li key={d.key} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4 text-slate-400" /> {d.label}</span>
                  {d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline">Open <ExternalLink className="h-3 w-3" /></a>
                    : <span className="text-xs text-slate-400">{d.missing ? 'Not uploaded' : d.error}</span>}
                </div>
                {d.url && d.type === 'image' && /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.url} alt={d.label} className="mt-3 max-h-64 w-full rounded-lg bg-slate-50 object-contain" />}
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Links work for 5 minutes. Opening this panel is recorded in the security log.</p>
        </div>
      )}
    </Drawer>
  )
}

type S = { id: string; full_name: string | null; email: string | null; phone: string | null; company_name: string | null; location: string | null; region: string | null; is_verified: boolean | null; is_active: boolean | null; plan: string | null; products: number; documents: number; created_at: string; tin_or_nida: string | null }
type F = 'all' | 'to_verify' | 'active' | 'inactive'

function SellersInner() {
  const isOwner = useIsOwner()
  const sp = useSearchParams()
  const [filter, setFilter] = useState<F>((sp.get('filter') as F) || 'all')
  const [q, setQ] = useState(sp.get('q') || '')
  const [term, setTerm] = useState(sp.get('q') || '')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [docsFor, setDocsFor] = useState<{ id: string; name: string } | null>(null)
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t) }, [q])
  const { data, loading, setData } = useAdmin<{ sellers: S[] }>(`/api/sellers?filter=${filter === 'all' ? '' : filter}&q=${encodeURIComponent(term)}`)

  const update = async (s: S, patch: Partial<Pick<S, 'is_verified' | 'is_active'>>, text: string) => {
    if (patch.is_active === false && !confirm(`Switch off ${s.company_name || s.full_name}? Their products are hidden from the shop.`)) return
    setBusy(s.id); setMsg(null)
    try { await send(`/api/sellers/${s.id}`, 'PATCH', patch); setData((d) => d ? { sellers: d.sellers.map((x) => (x.id === s.id ? { ...x, ...patch } : x)) } : d); setMsg({ tone: 'ok', text }) }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Sellers" text="Verify new sellers after checking their documents. Switching a seller off hides all their products." />
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Card pad={false}>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <Tabs<F> value={filter} onChange={setFilter} items={[{ id: 'all', label: 'All' }, { id: 'to_verify', label: 'To verify' }, { id: 'active', label: 'Active' }, { id: 'inactive', label: 'Switched off' }]} />
          <label className="relative block max-w-md"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Company, name or email" className={`${input} pl-10`} /></label>
        </div>
        <Table head={['Seller', 'Contact', 'Plan', 'Products', 'Joined', 'Verified', 'Active']} loading={loading && !data} empty={data && data.sellers.length === 0 ? <Empty>No sellers here.</Empty> : null}>
          {data?.sellers.map((s) => (
            <tr key={s.id} className="hover:bg-slate-50">
              <td className={td}><b>{s.company_name || s.full_name || '—'}</b>{s.is_verified && <BadgeCheck className="ml-1 inline h-4 w-4 text-sky-500" />}<span className="block text-xs text-slate-500">{[s.location, s.region].filter(Boolean).join(', ') || '—'}{s.tin_or_nida ? ' · TIN/NIDA given' : ''}</span>{s.documents && isOwner ? <button type="button" onClick={() => setDocsFor({ id: s.id, name: s.company_name || s.full_name || 'Seller' })} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"><FileText className="h-3.5 w-3.5" /> {s.documents} document{s.documents === 1 ? '' : 's'}</button> : <span className="mt-1 block text-xs text-slate-400">No documents</span>}</td>
              <td className={`${td} text-slate-600`}><span className="block">{s.email}</span><span className="block text-xs">{s.phone}</span></td>
              <td className={td}>{s.plan ? <Badge tone="violet">{s.plan}</Badge> : <span className="text-slate-400">—</span>}</td>
              <td className={`${td} tabular-nums`}>{s.products}</td>
              <td className={`${td} whitespace-nowrap text-slate-500`}>{ago(s.created_at)}</td>
              <td className={td}>{!isOwner ? (s.is_verified ? <Badge tone="blue">Verified</Badge> : <Badge>Not verified</Badge>) : s.is_verified ? <Btn small variant="ghost" busy={busy === s.id} onClick={() => update(s, { is_verified: false }, 'Verification removed.')}>Verified ✓</Btn> : <Btn small variant="primary" busy={busy === s.id} onClick={() => update(s, { is_verified: true }, 'Seller verified.')}>Verify</Btn>}</td>
              <td className={td}><Toggle label="Active" on={s.is_active !== false} disabled={busy === s.id || !isOwner} onChange={(v) => update(s, { is_active: v }, v ? 'Seller switched on.' : 'Seller switched off; their products are hidden.')} /></td>
            </tr>
          ))}
        </Table>
      </Card>
      <Documents seller={docsFor} onClose={() => setDocsFor(null)} />
    </>
  )
}

export default function SellersPage() {
  return <Suspense fallback={null}><SellersInner /></Suspense>
}
