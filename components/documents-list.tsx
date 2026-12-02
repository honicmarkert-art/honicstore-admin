"use client"

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useProjectYear } from '@/contexts/project-year-context'
import { AlarmClock, Ban, CheckCircle2, ChevronDown, ClipboardList, Eye, EyeOff, FileSignature, FileText, Package, Pencil, Plus, Printer, Search, Truck, Users, Wallet, Wrench } from 'lucide-react'
import { Badge, Btn, Card, Empty, Notice, PageHeader, Pager, Stat, Table, Tabs, input, send, td, tsh, when, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { KIND_LABEL, editorHref, isKind, paymentsHref, type DocKind, type DocScope } from '@/lib/documents'
import { printSignOffSheet } from '@/lib/signoff-sheet'

type Doc = {
  id: string; invoice_number: string | null; client_name: string | null; issue_date: string | null; due_date: string | null; created_at: string
  document_kind: DocKind; dashboard_scope: DocScope; is_void: boolean; is_hidden: boolean; void_reason: string | null; category: string | null
  total: number; paid: number; due: number; lines: number; pieces: number; valid_until: string | null; expired: boolean
}
type KindSum = { count: number; total: number; due: number; thisMonth: number }
type Summary = {
  count: number; total: number; paid: number; due: number; hidden: number; void: number; clients: number
  invoices: { paidCount: number; partCount: number; unpaidCount: number; overdueCount: number; overdue: number }
  quotations: { total: number; validCount: number; valid: number; expiredCount: number; expired: number; expiringSoon: number }
  deliveryNotes: { total: number; lines: number; pieces: number }
  byKind: Record<DocKind, KindSum>
}
type Res = { documents: Doc[]; total: number; page: number; pageSize: number; summary: Summary }
type Kind = 'all' | DocKind
type Status = 'all' | 'owed' | 'paid' | 'valid' | 'expired' | 'hidden' | 'void'

/** The shop keeps every type; Honic Projects has its own invoices and delivery notes. */
const KINDS_FOR: Record<DocScope, DocKind[]> = {
  main: ['invoice', 'quotation', 'delivery_note', 'technical_report', 'agreement'],
  project: ['invoice', 'delivery_note'],
}
const NEW_MENU: Record<DocScope, { href: string; label: string }[]> = {
  main: [
    { href: '/invoices', label: 'Invoice or quotation' },
    { href: '/delivery-notes', label: 'Delivery note' },
    { href: '/technical-reports', label: 'Technical report' },
    { href: '/invoices/packages', label: 'Package invoice' },
  ],
  project: [
    { href: '/projects/invoice', label: 'Project invoice' },
    { href: '/projects/delivery-note', label: 'Project delivery note' },
  ],
}
const KIND_PLURAL: Record<DocKind, string> = { invoice: 'Invoices', quotation: 'Quotations', delivery_note: 'Delivery notes', technical_report: 'Reports', agreement: 'Agreements' }
const KIND_ICON: Record<DocKind, React.ReactNode> = {
  invoice: <Wallet className="h-4 w-4" />, quotation: <ClipboardList className="h-4 w-4" />, delivery_note: <Truck className="h-4 w-4" />,
  technical_report: <Wrench className="h-4 w-4" />, agreement: <FileSignature className="h-4 w-4" />,
}
/** which list filters make sense for each type */
const STATUS_FOR: Record<Kind, { id: Status; label: string }[]> = {
  all: [{ id: 'all', label: 'In the list' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  invoice: [{ id: 'all', label: 'All invoices' }, { id: 'owed', label: 'Still owed' }, { id: 'paid', label: 'Fully paid' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  quotation: [{ id: 'all', label: 'All quotations' }, { id: 'valid', label: 'Still valid' }, { id: 'expired', label: 'Expired' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  delivery_note: [{ id: 'all', label: 'All delivery notes' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  technical_report: [{ id: 'all', label: 'All reports' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  agreement: [{ id: 'all', label: 'All agreements' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
}
const NEW_FOR: Record<DocScope, Partial<Record<DocKind, { href: string; label: string }>>> = {
  main: {
    invoice: { href: '/invoices', label: 'New invoice' },
    quotation: { href: '/invoices', label: 'New quotation' },
    delivery_note: { href: '/delivery-notes', label: 'New delivery note' },
    technical_report: { href: '/technical-reports', label: 'New report' },
  },
  project: {
    invoice: { href: '/projects/invoice', label: 'New project invoice' },
    delivery_note: { href: '/projects/delivery-note', label: 'New project delivery note' },
  },
}

const daysLeft = (iso: string | null) => (iso ? Math.round((new Date(`${iso}T23:59:59+03:00`).getTime() - Date.now()) / 86_400_000) : null)

function moneyBadge(d: Doc) {
  if (d.is_void) return <Badge tone="red">Void</Badge>
  if (d.document_kind === 'quotation') {
    if (!d.valid_until) return null
    if (d.expired) return <Badge tone="red">Expired</Badge>
    const left = daysLeft(d.valid_until)
    return left != null && left <= 7 ? <Badge tone="orange">{left <= 0 ? 'Expires today' : `${left} day${left === 1 ? '' : 's'} left`}</Badge> : <Badge tone="green">Valid</Badge>
  }
  if (d.document_kind !== 'invoice') return null
  if (d.total > 0 && d.due === 0) return <Badge tone="green">Paid</Badge>
  if (d.paid > 0) return <Badge tone="orange">Part paid</Badge>
  return <Badge>Not paid</Badge>
}

/** The summary cards for the open tab: each type shows only what belongs to it. */
function SummaryCards({ kinds, kind, s, onKind }: { kinds: DocKind[]; kind: Kind; s: Summary | undefined; onKind: (k: Kind) => void }) {
  const v = (x: React.ReactNode) => (s ? x : '…')
  const extra = s ? `${s.hidden} hidden · ${s.void} void` : ''
  if (kind === 'all') {
    return (
      <div className={`mb-5 grid grid-cols-2 gap-3 ${kinds.length > 2 ? 'md:grid-cols-3 xl:grid-cols-5' : ''}`}>
        {kinds.map((k) => {
          const b = s?.byKind?.[k]
          const hint = !b ? '' : k === 'invoice' ? `${tsh(b.total)} · ${tsh(b.due)} owed`
            : k === 'quotation' ? `${tsh(b.total)} quoted`
            : k === 'delivery_note' ? (b.total ? `${tsh(b.total)} of goods` : `${b.thisMonth} this month`)
            : `${b.thisMonth} this month`
          return (
            <button key={k} type="button" onClick={() => onKind(k)} className="text-left">
              <Stat label={KIND_PLURAL[k]} value={b ? b.count : '…'} hint={hint} icon={KIND_ICON[k]} tone={k === 'invoice' ? 'emerald' : k === 'quotation' ? 'sky' : k === 'delivery_note' ? 'orange' : 'slate'} />
            </button>
          )
        })}
      </div>
    )
  }
  if (kind === 'invoice') {
    const i = s?.invoices
    return (
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Invoiced" value={v(tsh(s!.total))} hint={s ? `${s.count} invoices · ${s.clients} clients` : ''} icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Paid" value={v(tsh(s!.paid))} hint={i ? `${i.paidCount} fully paid · ${i.partCount} part paid` : ''} tone="emerald" icon={<CheckCircle2 className="h-4 w-4" />} />
        <Stat label="Still owed" value={v(tsh(s!.due))} hint={i ? `${i.unpaidCount + i.partCount} invoices` : ''} tone="orange" icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Overdue" value={v(tsh(i?.overdue || 0))} hint={i ? `${i.overdueCount} past the due date` : ''} tone="red" icon={<AlarmClock className="h-4 w-4" />} />
      </div>
    )
  }
  if (kind === 'quotation') {
    const q = s?.quotations
    return (
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Quoted" value={v(tsh(q?.total || 0))} hint={s ? `${s.count} quotations · ${s.clients} clients` : ''} icon={<ClipboardList className="h-4 w-4" />} />
        <Stat label="Still valid" value={v(tsh(q?.valid || 0))} hint={q ? `${q.validCount} quotations` : ''} tone="emerald" icon={<CheckCircle2 className="h-4 w-4" />} />
        <Stat label="Expiring in 7 days" value={v(q?.expiringSoon ?? 0)} hint="Follow up with the client" tone="orange" icon={<AlarmClock className="h-4 w-4" />} />
        <Stat label="Expired" value={v(tsh(q?.expired || 0))} hint={q ? `${q.expiredCount} quotations` : ''} tone="red" icon={<Ban className="h-4 w-4" />} />
      </div>
    )
  }
  if (kind === 'delivery_note') {
    const d = s?.deliveryNotes
    return (
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Delivery notes" value={v(s?.count ?? 0)} hint={extra} icon={<Truck className="h-4 w-4" />} />
        <Stat label="Goods value" value={v(tsh(d?.total || 0))} tone="sky" icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Pieces delivered" value={v((d?.pieces || 0).toLocaleString())} hint={d ? `${d.lines} item lines` : ''} tone="emerald" icon={<Package className="h-4 w-4" />} />
        <Stat label="Clients" value={v(s?.clients ?? 0)} icon={<Users className="h-4 w-4" />} />
      </div>
    )
  }
  const b = s?.byKind?.[kind]
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
      <Stat label={KIND_PLURAL[kind]} value={v(s?.count ?? 0)} hint={extra} icon={KIND_ICON[kind]} />
      <Stat label="This month" value={v(b?.thisMonth ?? 0)} tone="sky" icon={<FileText className="h-4 w-4" />} />
      <Stat label="Clients" value={v(s?.clients ?? 0)} icon={<Users className="h-4 w-4" />} />
    </div>
  )
}

function DocumentsInner({ scope }: { scope: DocScope }) {
  const sp = useSearchParams()
  const isOwner = useIsOwner()
  const kinds = KINDS_FOR[scope]
  const askedKind = sp.get('kind')
  const [kind, setKind] = useState<Kind>(isKind(askedKind) && kinds.includes(askedKind as DocKind) ? (askedKind as DocKind) : 'all')
  const initialStatus = (['owed', 'paid', 'valid', 'expired', 'hidden', 'void'] as const).find((x) => x === sp.get('status'))
  const [status, setStatus] = useState<Status>(initialStatus || 'all')
  // the shop picks a calendar year here; Honic Projects uses the project year picked at the top of the portal
  const projectYear = useProjectYear()
  const [shopYear, setShopYear] = useState('')
  const wantsAllYears = scope === 'project' && sp.get('year') === 'all'
  useEffect(() => { if (wantsAllYears) projectYear?.setYear(0) }, [wantsAllYears]) // eslint-disable-line react-hooks/exhaustive-deps
  const year = scope === 'project' ? (projectYear?.year ? String(projectYear.year) : '') : shopYear
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  // a new year starts again on page 1
  const [paging, setPaging] = useState({ year, page: 1 })
  const page = paging.year === year ? paging.page : 1
  const setPage = (p: number) => setPaging({ year, page: p })
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPaging((x) => ({ ...x, page: 1 })) }, 300); return () => clearTimeout(t) }, [q])

  const pickKind = (k: Kind) => {
    setKind(k); setPage(1)
    if (!STATUS_FOR[k].some((x) => x.id === status)) setStatus('all')
  }

  const qs = `kind=${kind}&scope=${scope}&status=${status}&year=${year}&q=${encodeURIComponent(term)}`
  const { data, loading, error, reload } = useAdmin<Res>(`/api/documents?${qs}&page=${page}`)
  const s = data?.summary
  const calendarYears = Array.from({ length: new Date().getFullYear() - 2019 }, (_, i) => String(new Date().getFullYear() - i))
  const sel = `${input} w-auto py-2`
  const tabs = [{ id: 'all' as Kind, label: 'All', count: s ? kinds.reduce((n, k) => n + (s.byKind?.[k]?.count || 0), 0) : undefined },
    ...kinds.map((k) => ({ id: k as Kind, label: KIND_PLURAL[k], count: s?.byKind?.[k]?.count }))]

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
        {kind === 'all' && <Badge tone="slate">{KIND_LABEL[d.document_kind]}</Badge>}
        {d.is_hidden && !d.is_void && <Badge>Hidden</Badge>}
        {moneyBadge(d)}
      </span>
      {d.is_void && d.void_reason && <span className="mt-0.5 block text-xs text-red-600">{d.void_reason}</span>}
    </>
  )
  const date = (d: Doc) => when(d.issue_date || d.created_at, false)
  const num = 'tabular-nums'

  // columns per type: [heading, cell]
  type Col = [string, (d: Doc) => React.ReactNode, string?]
  const cols: Col[] = kind === 'invoice' ? [
    ['Total', (d) => tsh(d.total), num],
    ['Paid', (d) => tsh(d.paid), `${num} text-slate-600`],
    ['Owed', (d) => <span className={d.due > 0 && !d.is_void ? 'font-semibold text-orange-600' : 'text-slate-400'}>{tsh(d.due)}</span>, num],
    ['Due date', (d) => (d.due_date ? when(d.due_date, false) : '—'), 'whitespace-nowrap text-slate-500'],
  ] : kind === 'quotation' ? [
    ['Items', (d) => `${d.lines} · ${d.pieces.toLocaleString()} pcs`, `${num} text-slate-600`],
    ['Amount', (d) => tsh(d.total), `${num} font-semibold`],
    ['Valid until', (d) => (d.valid_until ? <span className={d.expired ? 'text-red-600' : ''}>{when(d.valid_until, false)}</span> : '—'), 'whitespace-nowrap text-slate-500'],
  ] : kind === 'delivery_note' ? [
    ['Item lines', (d) => d.lines, num],
    ['Pieces', (d) => d.pieces.toLocaleString(), num],
    ['Goods value', (d) => (d.total ? tsh(d.total) : '—'), num],
  ] : kind === 'technical_report' ? [
    ['Category', (d) => d.category || '—', 'text-slate-600'],
  ] : kind === 'agreement' ? [] : [
    ['Type', (d) => KIND_LABEL[d.document_kind], 'text-slate-600'],
    ['Amount', (d) => (d.document_kind === 'invoice' || d.document_kind === 'quotation' || (d.document_kind === 'delivery_note' && d.total) ? tsh(d.total) : '—'), num],
  ]
  // the one figure shown on the right of a phone row
  const phoneFigure = (d: Doc) => {
    if (d.document_kind === 'invoice') return <><b>{tsh(d.total)}</b>{d.due > 0 && !d.is_void && <span className="block text-xs text-orange-600">{tsh(d.due)} owed</span>}</>
    if (d.document_kind === 'quotation') return <><b>{tsh(d.total)}</b>{d.valid_until && <span className={`block text-xs ${d.expired ? 'text-red-600' : 'text-slate-500'}`}>until {when(d.valid_until, false)}</span>}</>
    if (d.document_kind === 'delivery_note') return <><b>{d.pieces.toLocaleString()} pcs</b><span className="block text-xs text-slate-500">{d.lines} lines</span></>
    return null
  }
  const statusOptions = STATUS_FOR[kind]
  const newDoc = kind !== 'all' ? NEW_FOR[scope][kind] : undefined
  const what = scope === 'project' ? 'project ' : ''

  return (
    <>
      <PageHeader
        title={scope === 'project' ? (kind === 'all' ? 'Project documents' : `Project ${KIND_PLURAL[kind].toLowerCase()}`) : kind === 'all' ? 'Documents' : KIND_PLURAL[kind]}
        text={kind === 'all' ? (scope === 'project'
            ? 'Honic Projects invoices and delivery notes for the project year picked above. Shop documents are under Documents.'
            : 'Shop invoices, quotations, delivery notes, reports and agreements. Honic Projects documents are in the Projects portal.')
          : kind === 'invoice' ? `${scope === 'project' ? 'Project invoices' : 'Invoices'} with what was paid and what is still owed. Hidden and void invoices do not count.`
          : kind === 'quotation' ? 'Quotations with their amount and how long each stays valid.'
          : kind === 'delivery_note' ? `${scope === 'project' ? 'Project delivery notes' : 'Delivery notes'} with the items and pieces handed over.`
          : kind === 'technical_report' ? 'Technical reports by client and category.'
          : 'Signed agreements.'}
      >
        {newDoc ? (
          <Link href={newDoc.href}><span className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"><Plus className="h-4 w-4" /> {newDoc.label}</span></Link>
        ) : (
          <details className="relative">
            <summary className="list-none"><span className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"><Plus className="h-4 w-4" /> New <ChevronDown className="h-4 w-4" /></span></summary>
            <ul className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
              {NEW_MENU[scope].map((n) => <li key={n.href}><Link href={n.href} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50"><FileText className="h-4 w-4 text-slate-400" />{n.label}</Link></li>)}
            </ul>
          </details>
        )}
      </PageHeader>

      <div className="mb-4"><Tabs<Kind> value={kind} onChange={pickKind} items={tabs} /></div>

      <SummaryCards kinds={kinds} kind={kind} s={s} onKind={pickKind} />

      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <label className="relative min-w-[200px] flex-1"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Client or number" className={`${input} pl-10`} /></label>
          {scope === 'main' && (
            <select aria-label="Year" className={sel} value={shopYear} onChange={(e) => setShopYear(e.target.value)}>
              <option value="">All years</option>
              {calendarYears.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          <select aria-label="Status" className={sel} value={status} onChange={(e) => { setStatus(e.target.value as Status); setPage(1) }}>
            {statusOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {scope === 'project' && <Btn onClick={signOff} title="Printable completion sign-off sheet of these clients"><Printer className="h-4 w-4" /> Sign-off sheet</Btn>}
        </div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}

        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && data.documents.length === 0 && <li><Empty>No {what}{kind === 'all' ? 'documents' : KIND_PLURAL[kind].toLowerCase()} match.</Empty></li>}
          {data?.documents.map((d) => (
            <li key={d.id} className={`space-y-2 px-4 py-3 ${d.is_void ? 'opacity-70' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">{label(d)}<span className="mt-1 block truncate text-sm text-slate-600">{d.client_name || '—'}</span><span className="block text-xs text-slate-500">{date(d)}</span></div>
                <span className="shrink-0 text-right text-sm tabular-nums">{phoneFigure(d)}</span>
              </div>
              {actions(d)}
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table head={['Document', 'Client', 'Date', ...cols.map((c) => c[0]), '']} loading={loading && !data} empty={data && data.documents.length === 0 ? <Empty>No {what}{kind === 'all' ? 'documents' : KIND_PLURAL[kind].toLowerCase()} match.</Empty> : null}>
            {data?.documents.map((d) => (
              <tr key={d.id} className={`hover:bg-slate-50 ${d.is_void ? 'opacity-70' : ''}`}>
                <td className={td}>{label(d)}</td>
                <td className={`${td} max-w-[220px] truncate`}>{d.client_name || '—'}</td>
                <td className={`${td} whitespace-nowrap text-slate-500`}>{date(d)}</td>
                {cols.map(([h, cell, cls]) => <td key={h} className={`${td} ${cls || ''}`}>{cell(d)}</td>)}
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

/** The document list for one side of the business: the shop (/documents) or Honic Projects (/projects/documents). */
export function DocumentsList({ scope }: { scope: DocScope }) {
  return <Suspense fallback={null}><DocumentsInner scope={scope} /></Suspense>
}
