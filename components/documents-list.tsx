"use client"

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useProjectYear } from '@/contexts/project-year-context'
import { AlarmClock, Ban, BadgeCheck, CheckCircle2, ChevronDown, CircleDashed, ClipboardList, Eye, FileSignature, FileText, Layers, Package, Pencil, Plus, Printer, Search, Trash2, Truck, Users, Wallet, Wrench, X } from 'lucide-react'
import { Badge, Empty, Notice, Pager, Stat, input, send, tsh, when, useAdmin } from '@/components/kit'
import { useCanFinance, useIsOwner } from '@/components/role'
import { KIND_LABEL, editorHref, isKind, paymentsHref, type DocKind, type DocScope } from '@/lib/documents'
import { printSignOffSheet } from '@/lib/signoff-sheet'

type Doc = {
  id: string; invoice_number: string | null; client_name: string | null; issue_date: string | null; due_date: string | null; created_at: string
  document_kind: DocKind; dashboard_scope: DocScope; is_void: boolean; is_hidden: boolean; void_reason: string | null; category: string | null
  total: number; paid: number; due: number; lines: number; pieces: number; valid_until: string | null; expired: boolean
  confirmed: boolean; confirmed_at: string | null
}
type KindSum = { count: number; total: number; due: number; thisMonth: number }
type Summary = {
  count: number; total: number; paid: number; due: number; hidden: number; void: number; clients: number
  invoices: { paidCount: number; partCount: number; unpaidCount: number; overdueCount: number; overdue: number }
  quotations: { total: number; validCount: number; valid: number; expiredCount: number; expired: number; expiringSoon: number }
  deliveryNotes: { total: number; lines: number; pieces: number }
  byKind: Record<DocKind, KindSum>
  confirmation: { confirmedCount: number; confirmed: number; preparedCount: number; prepared: number }
}
type Res = { documents: Doc[]; total: number; page: number; pageSize: number; summary: Summary }
type Kind = 'all' | DocKind
type Status = 'all' | 'owed' | 'paid' | 'valid' | 'expired' | 'hidden' | 'void'
type Confirm = 'all' | 'confirmed' | 'prepared'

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
  invoice: [{ id: 'all', label: 'Any payment' }, { id: 'owed', label: 'Still owed' }, { id: 'paid', label: 'Fully paid' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  quotation: [{ id: 'all', label: 'All' }, { id: 'valid', label: 'Still valid' }, { id: 'expired', label: 'Expired' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  delivery_note: [{ id: 'all', label: 'All' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  technical_report: [{ id: 'all', label: 'All' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
  agreement: [{ id: 'all', label: 'All' }, { id: 'hidden', label: 'Hidden' }, { id: 'void', label: 'Void' }],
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

function stateBadge(d: Doc) {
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

/** Small pill switch: one choice of a few, with optional counts. */
function Segmented<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number; icon?: React.ReactNode }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none]">
      {items.map((it) => (
        <button key={it.id} type="button" aria-pressed={value === it.id} onClick={() => onChange(it.id)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${value === it.id ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'}`}>
          {it.icon}{it.label}
          {it.count != null && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${value === it.id ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-600'}`}>{it.count}</span>}
        </button>
      ))}
    </div>
  )
}

/** The summary cards for the open tab: each type shows only what belongs to it. */
function SummaryCards({ kinds, kind, s, onKind, seeMoney }: { kinds: DocKind[]; kind: Kind; s: Summary | undefined; onKind: (k: Kind) => void; seeMoney: boolean }) {
  const v = (x: React.ReactNode) => (s ? x : '…')
  // staff never see money totals (the API sends them none): show a dash
  const money = (n: number) => (seeMoney ? tsh(n) : '—')
  const extra = s ? `${s.hidden} hidden · ${s.void} void` : ''
  if (kind === 'all') {
    return (
      <div className={`grid grid-cols-2 gap-3 ${kinds.length > 2 ? 'md:grid-cols-3 xl:grid-cols-5' : 'md:grid-cols-2'}`}>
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
    const c = s?.confirmation
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Invoiced" value={v(money(s?.total || 0))} hint={s ? `${s.count} invoices · ${s.clients} clients` : ''} icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Confirmed" value={v(money(c?.confirmed || 0))} hint={c ? `${c.confirmedCount} confirmed by the client` : ''} tone="emerald" icon={<BadgeCheck className="h-4 w-4" />} />
        <Stat label="Prepared" value={v(money(c?.prepared || 0))} hint={c ? `${c.preparedCount} waiting for confirmation` : ''} tone="sky" icon={<CircleDashed className="h-4 w-4" />} />
        <Stat label="Paid" value={v(money(s?.paid || 0))} hint={i ? `${i.paidCount} fully paid · ${i.partCount} part paid` : ''} tone="emerald" icon={<CheckCircle2 className="h-4 w-4" />} />
        <Stat label="Still owed" value={v(money(s?.due || 0))} hint={i ? `${i.unpaidCount + i.partCount} invoices` : ''} tone="orange" icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Overdue" value={v(money(i?.overdue || 0))} hint={i ? `${i.overdueCount} past the due date` : ''} tone="red" icon={<AlarmClock className="h-4 w-4" />} />
      </div>
    )
  }
  if (kind === 'quotation') {
    const q = s?.quotations
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Quoted" value={v(money(q?.total || 0))} hint={s ? `${s.count} quotations · ${s.clients} clients` : ''} icon={<ClipboardList className="h-4 w-4" />} />
        <Stat label="Still valid" value={v(money(q?.valid || 0))} hint={q ? `${q.validCount} quotations` : ''} tone="emerald" icon={<CheckCircle2 className="h-4 w-4" />} />
        <Stat label="Expiring in 7 days" value={v(q?.expiringSoon ?? 0)} hint="Follow up with the client" tone="orange" icon={<AlarmClock className="h-4 w-4" />} />
        <Stat label="Expired" value={v(money(q?.expired || 0))} hint={q ? `${q.expiredCount} quotations` : ''} tone="red" icon={<Ban className="h-4 w-4" />} />
      </div>
    )
  }
  if (kind === 'delivery_note') {
    const d = s?.deliveryNotes
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Delivery notes" value={v(s?.count ?? 0)} hint={extra} icon={<Truck className="h-4 w-4" />} />
        <Stat label="Goods value" value={v(money(d?.total || 0))} tone="sky" icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Pieces delivered" value={v((d?.pieces || 0).toLocaleString())} hint={d ? `${d.lines} item lines` : ''} tone="emerald" icon={<Package className="h-4 w-4" />} />
        <Stat label="Clients" value={v(s?.clients ?? 0)} icon={<Users className="h-4 w-4" />} />
      </div>
    )
  }
  const b = s?.byKind?.[kind]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      <Stat label={KIND_PLURAL[kind]} value={v(s?.count ?? 0)} hint={extra} icon={KIND_ICON[kind]} />
      <Stat label="This month" value={v(b?.thisMonth ?? 0)} tone="sky" icon={<FileText className="h-4 w-4" />} />
      <Stat label="Clients" value={v(s?.clients ?? 0)} icon={<Users className="h-4 w-4" />} />
    </div>
  )
}

const iconBtn = 'grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40'

type ListOpts = {
  /** a project year chosen outside the projects portal (Project finance): null = all years */
  financeYear?: number | null
  /** type to open on first */
  startKind?: DocKind
  /** leave out the page title (the page shows its own) */
  noTitle?: boolean
}

function DocumentsInner({ scope, financeYear, startKind, noTitle }: { scope: DocScope } & ListOpts) {
  const sp = useSearchParams()
  const isOwner = useIsOwner()
  const finance = useCanFinance()
  const kinds = KINDS_FOR[scope]
  const askedKind = sp.get('kind')
  const [kind, setKind] = useState<Kind>(isKind(askedKind) && kinds.includes(askedKind as DocKind) ? (askedKind as DocKind) : startKind || 'all')
  const initialStatus = (['owed', 'paid', 'valid', 'expired', 'hidden', 'void'] as const).find((x) => x === sp.get('status'))
  const [status, setStatus] = useState<Status>(initialStatus || 'all')
  const [confirm, setConfirm] = useState<Confirm>(sp.get('confirm') === 'confirmed' ? 'confirmed' : sp.get('confirm') === 'prepared' ? 'prepared' : 'all')
  // the shop picks a calendar year here; Honic Projects uses the project year picked at the top of the portal
  const projectYear = useProjectYear()
  const [shopYear, setShopYear] = useState('')
  const wantsAllYears = scope === 'project' && sp.get('year') === 'all'
  useEffect(() => { if (wantsAllYears) projectYear?.setYear(0) }, [wantsAllYears]) // eslint-disable-line react-hooks/exhaustive-deps
  const year = financeYear !== undefined ? (financeYear ? String(financeYear) : '')
    : scope === 'project' ? (projectYear?.year ? String(projectYear.year) : '') : shopYear
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  // a new year starts again on page 1
  const [paging, setPaging] = useState({ year, page: 1 })
  const page = paging.year === year ? paging.page : 1
  const setPage = (p: number) => setPaging({ year, page: p })
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPaging((x) => ({ ...x, page: 1 })) }, 300); return () => clearTimeout(t) }, [q])

  // confirmed / prepared only applies to invoices
  const showConfirm = kind === 'all' || kind === 'invoice'
  const confirmOn = showConfirm ? confirm : 'all'
  const pickKind = (k: Kind) => {
    setKind(k); setPage(1)
    if (!STATUS_FOR[k].some((x) => x.id === status)) setStatus('all')
  }

  const qs = `kind=${kind}&scope=${scope}&status=${status}&confirm=${confirmOn}&year=${year}&q=${encodeURIComponent(term)}`
  const { data, loading, error, reload } = useAdmin<Res>(`/api/documents?${qs}&page=${page}`)
  const s = data?.summary
  const calendarYears = Array.from({ length: new Date().getFullYear() - 2019 }, (_, i) => String(new Date().getFullYear() - i))
  const tabs = [{ id: 'all' as Kind, label: 'All', icon: <Layers className="h-4 w-4" />, count: s ? kinds.reduce((n, k) => n + (s.byKind?.[k]?.count || 0), 0) : undefined },
    ...kinds.map((k) => ({ id: k as Kind, label: KIND_PLURAL[k], icon: KIND_ICON[k], count: s?.byKind?.[k]?.count }))]
  const filtered = status !== 'all' || confirmOn !== 'all' || !!term || !!shopYear

  const run = async (d: Doc, fn: () => Promise<unknown>, ok: string) => {
    setBusy(d.id); setMsg(null)
    try { await fn(); setMsg({ tone: 'ok', text: ok }); reload() } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }
  const name = (d: Doc) => d.invoice_number || 'this document'
  const showAgain = (d: Doc) => run(d, () => send(`/api/invoices/${d.id}`, 'PATCH', { hiddenFromList: false }), 'Shown in the list again.')
  const toggleConfirmed = (d: Doc) => {
    if (d.confirmed && !window.confirm(`Mark ${name(d)} as not confirmed? It goes back to Prepared.`)) return
    run(d, () => send(`/api/invoices/${d.id}`, 'PATCH', { confirmed: !d.confirmed }), d.confirmed ? `${name(d)} is back to Prepared.` : `${name(d)} is confirmed.`)
  }
  const voidDoc = (d: Doc) => {
    const reason = window.prompt(`Void ${name(d)}?\n\nIt stays in your records marked VOID, keeps its number, stops counting in totals and can no longer be edited. This cannot be undone.\n\nReason (optional):`, '')
    if (reason === null) return
    run(d, () => send(`/api/invoices/${d.id}?reason=${encodeURIComponent(reason.trim().slice(0, 200))}`, 'DELETE'), `${name(d)} is void. Find it under the Void filter.`)
  }
  const deleteDoc = (d: Doc) => {
    if (!window.confirm(`Delete ${name(d)}${d.client_name ? ` for ${d.client_name}` : ''} permanently?\n\nIt is removed from the records and cannot be brought back. An invoice with payments recorded cannot be deleted until its payments are removed.`)) return
    run(d, () => send(`/api/invoices/${d.id}?erase=1`, 'DELETE'), `${name(d)} was deleted.`)
  }
  const signOff = async () => {
    try {
      const r = await fetch(`/api/documents?${qs}&names=1`, { credentials: 'same-origin' }).then((x) => x.json())
      if (Array.isArray(r.names) && r.names.length) printSignOffSheet(r.names)
      else setMsg({ tone: 'error', text: 'No clients in this list to print.' })
    } catch { setMsg({ tone: 'error', text: 'Could not load the client list.' }) }
  }
  const clearFilters = () => { setStatus('all'); setConfirm('all'); setQ(''); setShopYear(''); setPage(1) }

  const confirmCell = (d: Doc) => {
    if (d.document_kind !== 'invoice') return <span className="text-slate-300">—</span>
    if (d.confirmed) {
      return (
        <button type="button" disabled={d.is_void || busy === d.id} onClick={() => toggleConfirmed(d)} title={d.confirmed_at ? `Confirmed ${when(d.confirmed_at, false)} · tap to undo` : 'Confirmed · tap to undo'}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100 disabled:cursor-default disabled:hover:bg-emerald-50">
          <BadgeCheck className="h-3.5 w-3.5" /> Confirmed
        </button>
      )
    }
    if (d.is_void) return <span className="text-xs text-slate-400">—</span>
    return (
      <button type="button" disabled={busy === d.id} onClick={() => toggleConfirmed(d)} title="Mark as confirmed by the client"
        className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700">
        <CircleDashed className="h-3.5 w-3.5" /> Prepared
      </button>
    )
  }

  const actions = (d: Doc) => (
    <span className="flex items-center justify-end gap-0.5">
      <Link href={editorHref(d.document_kind, d.dashboard_scope, d.id, 'preview')} className={iconBtn} aria-label="Preview" title="Preview / print"><Eye className="h-4 w-4" /></Link>
      {!d.is_void && <Link href={editorHref(d.document_kind, d.dashboard_scope, d.id, 'edit')} className={iconBtn} aria-label="Edit" title="Edit"><Pencil className="h-4 w-4" /></Link>}
      {isOwner && d.document_kind === 'invoice' && <Link href={paymentsHref(d.dashboard_scope, d.id)} className={iconBtn} aria-label="Payments" title="Payments"><Wallet className="h-4 w-4" /></Link>}
      {d.is_hidden && !d.is_void && <button type="button" disabled={busy === d.id} onClick={() => showAgain(d)} className="ml-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50">Show</button>}
      {isOwner && !d.is_void && <button type="button" disabled={busy === d.id} onClick={() => voidDoc(d)} className={`${iconBtn} hover:!bg-orange-50 hover:!text-orange-600`} aria-label="Void" title="Void: keep it and its number, stop counting it"><Ban className="h-4 w-4" /></button>}
      {isOwner && <button type="button" disabled={busy === d.id} onClick={() => deleteDoc(d)} className={`${iconBtn} hover:!bg-red-50 hover:!text-red-600`} aria-label="Delete" title="Delete permanently"><Trash2 className="h-4 w-4" /></button>}
    </span>
  )
  const label = (d: Doc) => (
    <>
      <span className="flex items-center gap-1.5 font-bold text-slate-900">
        {d.invoice_number || '—'}
        {d.confirmed && <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Confirmed" />}
      </span>
      <span className="mt-1 flex flex-wrap gap-1">
        {kind === 'all' && <Badge tone="slate">{KIND_LABEL[d.document_kind]}</Badge>}
        {d.is_hidden && !d.is_void && <Badge>Hidden</Badge>}
        {stateBadge(d)}
      </span>
      {d.is_void && d.void_reason && <span className="mt-0.5 block text-xs text-red-600">{d.void_reason}</span>}
    </>
  )
  const date = (d: Doc) => when(d.issue_date || d.created_at, false)
  const num = 'tabular-nums'

  // columns per type: [heading, cell, class]
  type Col = [string, (d: Doc) => React.ReactNode, string?]
  const cols: Col[] = kind === 'invoice' ? [
    ['Total', (d) => <b>{tsh(d.total)}</b>, num],
    ['Paid', (d) => tsh(d.paid), `${num} text-slate-600`],
    ['Owed', (d) => <span className={d.due > 0 && !d.is_void ? 'font-semibold text-orange-600' : 'text-slate-400'}>{tsh(d.due)}</span>, num],
    ['Due date', (d) => (d.due_date ? when(d.due_date, false) : '—'), 'whitespace-nowrap text-slate-500'],
    ['Confirmed', confirmCell],
  ] : kind === 'quotation' ? [
    ['Items', (d) => `${d.lines} · ${d.pieces.toLocaleString()} pcs`, `${num} text-slate-600`],
    ['Amount', (d) => <b>{tsh(d.total)}</b>, num],
    ['Valid until', (d) => (d.valid_until ? <span className={d.expired ? 'text-red-600' : ''}>{when(d.valid_until, false)}</span> : '—'), 'whitespace-nowrap text-slate-500'],
  ] : kind === 'delivery_note' ? [
    ['Item lines', (d) => d.lines, num],
    ['Pieces', (d) => d.pieces.toLocaleString(), num],
    ['Goods value', (d) => (d.total ? tsh(d.total) : '—'), num],
  ] : kind === 'technical_report' ? [
    ['Category', (d) => d.category || '—', 'text-slate-600'],
  ] : kind === 'agreement' ? [] : [
    ['Amount', (d) => (d.document_kind === 'invoice' || d.document_kind === 'quotation' || (d.document_kind === 'delivery_note' && d.total) ? <b>{tsh(d.total)}</b> : '—'), num],
    ['Confirmed', confirmCell],
  ]
  // the figure shown on the right of a phone card
  const phoneFigure = (d: Doc) => {
    if (d.document_kind === 'invoice') return <><b className="text-slate-900">{tsh(d.total)}</b>{d.due > 0 && !d.is_void && <span className="block text-xs text-orange-600">{tsh(d.due)} owed</span>}</>
    if (d.document_kind === 'quotation') return <><b className="text-slate-900">{tsh(d.total)}</b>{d.valid_until && <span className={`block text-xs ${d.expired ? 'text-red-600' : 'text-slate-500'}`}>until {when(d.valid_until, false)}</span>}</>
    if (d.document_kind === 'delivery_note') return <><b className="text-slate-900">{d.pieces.toLocaleString()} pcs</b><span className="block text-xs text-slate-500">{d.lines} lines</span></>
    return null
  }
  const newDoc = kind !== 'all' ? NEW_FOR[scope][kind] : undefined
  const what = scope === 'project' ? 'project ' : ''
  const c = s?.confirmation
  const noMatch = <Empty>No {what}{kind === 'all' ? 'documents' : KIND_PLURAL[kind].toLowerCase()} match{filtered ? ' these filters' : ''}.</Empty>

  return (
    <div className="space-y-5">
      {/* header */}
      <header className={`flex flex-wrap items-end gap-3 ${noTitle ? 'justify-end' : 'justify-between'}`}>
        {!noTitle && <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-orange-600">{scope === 'project' ? 'Honic Projects' : 'Shop'}</p>
          <h1 className="mt-0.5 text-2xl font-black tracking-tight text-slate-900">{scope === 'project' ? (kind === 'all' ? 'Project documents' : `Project ${KIND_PLURAL[kind].toLowerCase()}`) : kind === 'all' ? 'Documents' : KIND_PLURAL[kind]}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            {kind === 'all' ? (scope === 'project'
                ? 'Invoices and delivery notes for the project year picked above. Shop documents are under Documents.'
                : 'Invoices, quotations, delivery notes, reports and agreements. Honic Projects documents are in the Projects portal.')
              : kind === 'invoice' ? 'Prepared invoices wait for the client to confirm; tap Prepared to mark one confirmed. Hidden and void invoices do not count.'
              : kind === 'quotation' ? 'Quotations with their amount and how long each stays valid.'
              : kind === 'delivery_note' ? 'Delivery notes with the items and pieces handed over.'
              : kind === 'technical_report' ? 'Technical reports by client and category.'
              : 'Signed agreements.'}
          </p>
        </div>}
        {newDoc ? (
          <Link href={newDoc.href} className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"><Plus className="h-4 w-4" /> {newDoc.label}</Link>
        ) : (
          <details className="relative">
            <summary className="list-none"><span className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"><Plus className="h-4 w-4" /> New <ChevronDown className="h-4 w-4" /></span></summary>
            <ul className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
              {NEW_MENU[scope].map((n) => <li key={n.href}><Link href={n.href} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50"><FileText className="h-4 w-4 text-slate-400" />{n.label}</Link></li>)}
            </ul>
          </details>
        )}
      </header>

      {/* document types */}
      <nav aria-label="Document type" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => pickKind(t.id)} aria-pressed={kind === t.id}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${kind === t.id ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50 hover:text-slate-900'}`}>
            {t.icon}{t.label}
            {t.count != null && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${kind === t.id ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{t.count}</span>}
          </button>
        ))}
      </nav>

      <SummaryCards kinds={kinds} kind={kind} s={s} onKind={pickKind} seeMoney={isOwner || (scope === 'project' && finance)} />

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* filters */}
        <div className="space-y-3 border-b border-slate-100 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Search</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client or number" className={`${input} pl-10`} />
            </label>
            {scope === 'main' && (
              <select aria-label="Year" className={`${input} w-auto py-2.5`} value={shopYear} onChange={(e) => setShopYear(e.target.value)}>
                <option value="">All years</option>
                {calendarYears.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
            {scope === 'project' && (
              <button type="button" onClick={signOff} title="Printable completion sign-off sheet of these clients"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50"><Printer className="h-4 w-4" /> Sign-off sheet</button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {showConfirm && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Invoices</span>
                <Segmented<Confirm> label="Confirmation" value={confirm} onChange={(v) => { setConfirm(v); setPage(1) }} items={[
                  { id: 'all', label: 'All' },
                  { id: 'confirmed', label: 'Confirmed', count: c?.confirmedCount, icon: <BadgeCheck className="h-4 w-4 text-emerald-600" /> },
                  { id: 'prepared', label: 'Prepared', count: c?.preparedCount, icon: <CircleDashed className="h-4 w-4 text-sky-600" /> },
                ]} />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Show</span>
              <Segmented<Status> label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1) }} items={STATUS_FOR[kind].map((o) => ({ id: o.id, label: o.label }))} />
            </div>
            {filtered && <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-900"><X className="h-4 w-4" /> Clear filters</button>}
          </div>
          {showConfirm && confirm !== 'all' && c && (
            <p className="text-xs text-slate-500">{confirm === 'confirmed'
              ? <>{c.confirmedCount} confirmed invoice{c.confirmedCount === 1 ? '' : 's'} worth <b className="text-emerald-700">{tsh(c.confirmed)}</b></>
              : <>{c.preparedCount} prepared invoice{c.preparedCount === 1 ? '' : 's'} worth <b className="text-sky-700">{tsh(c.prepared)}</b> waiting for the client to confirm</>}</p>
          )}
        </div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}

        {/* phone: cards */}
        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && data.documents.length === 0 && <li>{noMatch}</li>}
          {data?.documents.map((d) => (
            <li key={d.id} className={`space-y-2.5 px-4 py-3.5 ${d.is_void ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">{label(d)}<span className="mt-1 block truncate text-sm text-slate-700">{d.client_name || '—'}</span><span className="block text-xs text-slate-500">{date(d)}</span></div>
                <span className="shrink-0 text-right text-sm tabular-nums">{phoneFigure(d)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                {d.document_kind === 'invoice' ? confirmCell(d) : <span />}
                {actions(d)}
              </div>
            </li>
          ))}
        </ul>

        {/* larger screens: table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {['Document', 'Client', 'Date', ...cols.map((x) => x[0])].map((h) => <th key={h} className="px-4 py-3 first:pl-5">{h}</th>)}
                <th className="px-4 py-3 pr-5 text-right"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !data && <tr><td colSpan={cols.length + 4} className="h-40 animate-pulse bg-slate-50" /></tr>}
              {data && data.documents.length === 0 && <tr><td colSpan={cols.length + 4}>{noMatch}</td></tr>}
              {data?.documents.map((d) => (
                <tr key={d.id} className={`transition hover:bg-orange-50/40 ${d.is_void ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3 pl-5 align-middle">{label(d)}</td>
                  <td className="max-w-[240px] truncate px-4 py-3 align-middle font-medium text-slate-700">{d.client_name || '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 align-middle text-slate-500">{date(d)}</td>
                  {cols.map(([h, cell, cls]) => <td key={h} className={`px-4 py-3 align-middle ${cls || ''}`}>{cell(d)}</td>)}
                  <td className="px-4 py-3 pr-5 text-right align-middle">{actions(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </section>
    </div>
  )
}

/** The document list for one side of the business: the shop (/documents) or Honic Projects (/projects/documents). */
export function DocumentsList({ scope, ...opts }: { scope: DocScope } & ListOpts) {
  return <Suspense fallback={null}><DocumentsInner scope={scope} {...opts} /></Suspense>
}
