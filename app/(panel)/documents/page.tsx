"use client"

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Ban, ChevronDown, Eye, EyeOff, FileText, Pencil, Plus, Printer, Search, Wallet } from 'lucide-react'
import { Badge, Btn, Card, Empty, Notice, PageHeader, Pager, Stat, Table, Tabs, input, send, td, tsh, when, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { KIND_LABEL, NEW_DOC, editorHref, isKind, paymentsHref, type DocKind, type DocScope } from '@/lib/documents'
import { currentProjectYear, projectYearOptions, projectYearSpan } from '@/lib/project-year'
import { printSignOffSheet } from '@/lib/signoff-sheet'

type Doc = {
  id: string; invoice_number: string | null; client_name: string | null; issue_date: string | null; created_at: string
  document_kind: DocKind; dashboard_scope: DocScope; is_void: boolean; is_hidden: boolean; void_reason: string | null
  total: number; paid: number; due: number
}
type Res = { documents: Doc[]; total: number; page: number; pageSize: number; summary: { count: number; total: number; paid: number; due: number; hidden: number; void: number } }
type Kind = 'all' | DocKind
type Status = 'all' | 'owed' | 'paid' | 'hidden' | 'void'

const KIND_TABS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'invoice', label: 'Invoices' }, { id: 'quotation', label: 'Quotations' },
  { id: 'delivery_note', label: 'Delivery notes' },
  { id: 'technical_report', label: 'Reports' },
  { id: 'agreement', label: 'Agreements' },
]

function moneyBadge(d: Doc) {
  if (d.is_void) return <Badge tone="red">Void</Badge>
  if (d.document_kind !== 'invoice') return null
  if (d.total > 0 && d.due === 0) return <Badge tone="green">Paid</Badge>
  if (d.paid > 0) return <Badge tone="orange">Part paid</Badge>
  return <Badge>Not paid</Badge>
}

function DocumentsInner() {
  const sp = useSearchParams()
  const isOwner = useIsOwner()
  const [kind, setKind] = useState<Kind>(isKind(sp.get('kind')) ? (sp.get('kind') as DocKind) : 'all')
  const [scope, setScope] = useState<'all' | DocScope>(sp.get('scope') === 'project' ? 'project' : sp.get('scope') === 'main' ? 'main' : 'all')
  const initialStatus = (['owed', 'paid', 'hidden', 'void'] as const).find((x) => x === sp.get('status'))
  const [status, setStatus] = useState<Status>(initialStatus || 'all')
  // projects open on the current project year, unless a link asked for a status (e.g. everything still owed)
  const [year, setYear] = useState<string>(sp.get('scope') === 'project' && !initialStatus ? String(currentProjectYear()) : '')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 300); return () => clearTimeout(t) }, [q])

  const qs = `kind=${kind}&scope=${scope}&status=${status}&year=${year}&q=${encodeURIComponent(term)}`
  const { data, loading, error, reload } = useAdmin<Res>(`/api/documents?${qs}&page=${page}`)
  const s = data?.summary
  const calendarYears = Array.from({ length: new Date().getFullYear() - 2019 }, (_, i) => String(new Date().getFullYear() - i))
  const sel = `${input} w-auto py-2`

  const run = async (d: Doc, fn: () => Promise<unknown>, ok: string) => {
    setBusy(d.id); setMsg(null)
    try { await fn(); setMsg({ tone: 'ok', text: ok }); reload() } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }
  const toggleHidden = (d: Doc) => run(d, () => send(`/api/invoices/${d.id}`, 'PATCH', { hiddenFromList: !d.is_hidden }), d.is_hidden ? 'Shown in the list again.' : 'Hidden. It no longer counts in totals; find it under "Hidden".')
  const voidDoc = (d: Doc) => {
    const reason = window.prompt(`Void ${d.invoice_number || 'this document'}?\n\nIt stays in your records marked VOID, keeps its number, stops counting in totals and can no longer be edited. This cannot be undone.\n\nReason (optional):`, '')
    if (reason === null) return
    run(d, () => send(`/api/invoices/${d.id}?reason=${encodeURIComponent(reason.slice(0, 200))}`, 'DELETE'), `${d.invoice_number || 'Document'} is void.`)
  }
  const signOff = async () => {
    try {
      const r = await fetch(`/api/documents?${qs}&names=1`, { credentials: 'same-origin' }).then((x) => x.json())
      if (Array.isArray(r.names) && r.names.length) printSignOffSheet(r.names)
      else setMsg({ tone: 'error', text: 'No clients in this list to print.' })
    } catch { setMsg({ tone: 'error', text: 'Could not load the client list.' }) }
  }

  const actions = (d: Doc) => (
    <span className="flex flex-wrap items-center justify-end gap-1">
      <Link href={editorHref(d.document_kind, d.dashboard_scope, d.id, 'preview')}><Btn small variant="ghost" aria-label="Preview" title="Preview / print"><Eye className="h-4 w-4" /></Btn></Link>
      {!d.is_void && <Link href={editorHref(d.document_kind, d.dashboard_scope, d.id, 'edit')}><Btn small variant="ghost" aria-label="Edit" title="Edit"><Pencil className="h-4 w-4" /></Btn></Link>}
      {d.document_kind === 'invoice' && <Link href={paymentsHref(d.dashboard_scope, d.id)}><Btn small aria-label="Payments"><Wallet className="h-4 w-4" /> Payments</Btn></Link>}
      {!d.is_void && <Btn small variant="ghost" busy={busy === d.id} onClick={() => toggleHidden(d)} title={d.is_hidden ? 'Show in list' : 'Hide from list'} aria-label={d.is_hidden ? 'Show in list' : 'Hide from list'}>{d.is_hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</Btn>}
      {isOwner && !d.is_void && <Btn small variant="danger" busy={busy === d.id} onClick={() => voidDoc(d)} title="Void: keep it and its number, stop counting it"><Ban className="h-3.5 w-3.5" /> Void</Btn>}
    </span>
  )
  const label = (d: Doc) => (
    <>
      <span className="font-semibold text-slate-900">{d.invoice_number || '—'}</span>
      <span className="mt-0.5 flex flex-wrap gap-1">
        <Badge tone="slate">{KIND_LABEL[d.document_kind]}</Badge>
        {d.dashboard_scope === 'project' && <Badge tone="violet">Project</Badge>}
        {d.is_hidden && !d.is_void && <Badge>Hidden</Badge>}
        {moneyBadge(d)}
      </span>
      {d.is_void && d.void_reason && <span className="mt-0.5 block text-xs text-red-600">{d.void_reason}</span>}
    </>
  )

  return (
    <>
      <PageHeader title="Documents" text="Invoices, quotations, delivery notes and technical reports for the shop and Honic Projects. Void documents keep their number.">
        <details className="relative">
          <summary className="list-none"><span className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"><Plus className="h-4 w-4" /> New <ChevronDown className="h-4 w-4" /></span></summary>
          <ul className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
            {NEW_DOC.map((n) => <li key={n.href}><Link href={n.href} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50"><FileText className="h-4 w-4 text-slate-400" />{n.label}</Link></li>)}
          </ul>
        </details>
      </PageHeader>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Documents" value={s ? s.count : '…'} hint={s ? `${s.hidden} hidden · ${s.void} void` : ''} icon={<FileText className="h-4 w-4" />} />
        <Stat label="Invoiced" value={s ? tsh(s.total) : '…'} icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Paid" value={s ? tsh(s.paid) : '…'} tone="emerald" icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Still owed" value={s ? tsh(s.due) : '…'} tone="orange" icon={<Wallet className="h-4 w-4" />} />
      </div>

      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Card pad={false}>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <Tabs<Kind> value={kind} onChange={(k) => { setKind(k); setPage(1) }} items={KIND_TABS} />
          <div className="flex flex-wrap gap-2">
            <label className="relative min-w-[200px] flex-1"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Client or number" className={`${input} pl-10`} /></label>
            <select aria-label="Shop or projects" className={sel} value={scope} onChange={(e) => { const v = e.target.value as 'all' | DocScope; setScope(v); setYear(v === 'project' ? String(currentProjectYear()) : ''); setPage(1) }}>
              <option value="all">Shop & projects</option><option value="main">Shop</option><option value="project">Honic Projects</option>
            </select>
            <select aria-label="Year" className={sel} value={year} onChange={(e) => { setYear(e.target.value); setPage(1) }}>
              <option value="">All years</option>
              {scope === 'project' ? projectYearOptions().map((y) => <option key={y} value={y}>{projectYearSpan(y)}</option>) : calendarYears.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select aria-label="Status" className={sel} value={status} onChange={(e) => { setStatus(e.target.value as Status); setPage(1) }}>
              <option value="all">In the list</option><option value="owed">Still owed</option><option value="paid">Fully paid</option><option value="hidden">Hidden</option><option value="void">Void</option>
            </select>
            {scope === 'project' && <Btn onClick={signOff} title="Printable completion sign-off sheet of these clients"><Printer className="h-4 w-4" /> Sign-off sheet</Btn>}
          </div>
        </div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}

        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && data.documents.length === 0 && <li><Empty>No documents match.</Empty></li>}
          {data?.documents.map((d) => (
            <li key={d.id} className={`space-y-2 px-4 py-3 ${d.is_void ? 'opacity-70' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">{label(d)}<span className="mt-1 block truncate text-sm text-slate-600">{d.client_name || '—'}</span><span className="block text-xs text-slate-500">{when(d.issue_date || d.created_at, false)}</span></div>
                {d.document_kind === 'invoice' && <span className="shrink-0 text-right text-sm tabular-nums"><b>{tsh(d.total)}</b>{d.due > 0 && !d.is_void && <span className="block text-xs text-orange-600">{tsh(d.due)} owed</span>}</span>}
              </div>
              {actions(d)}
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table head={['Document', 'Client', 'Date', 'Total', 'Paid', 'Owed', '']} loading={loading && !data} empty={data && data.documents.length === 0 ? <Empty>No documents match.</Empty> : null}>
            {data?.documents.map((d) => (
              <tr key={d.id} className={`hover:bg-slate-50 ${d.is_void ? 'opacity-70' : ''}`}>
                <td className={td}>{label(d)}</td>
                <td className={`${td} max-w-[220px] truncate`}>{d.client_name || '—'}</td>
                <td className={`${td} whitespace-nowrap text-slate-500`}>{when(d.issue_date || d.created_at, false)}</td>
                <td className={`${td} tabular-nums`}>{d.document_kind === 'invoice' ? tsh(d.total) : '—'}</td>
                <td className={`${td} tabular-nums text-slate-600`}>{d.document_kind === 'invoice' ? tsh(d.paid) : '—'}</td>
                <td className={`${td} tabular-nums ${d.due > 0 && !d.is_void ? 'font-semibold text-orange-600' : 'text-slate-400'}`}>{d.document_kind === 'invoice' ? tsh(d.due) : '—'}</td>
                <td className={`${td} text-right`}>{actions(d)}</td>
              </tr>
            ))}
          </Table>
        </div>
        {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </Card>
    </>
  )
}

export default function DocumentsPage() {
  return <Suspense fallback={null}><DocumentsInner /></Suspense>
}
