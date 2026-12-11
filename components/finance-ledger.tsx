"use client"

/** Money in and out as one statement: filters, running balance (of what is shown), receipts and Excel download. */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowUpRight, FileSpreadsheet, Receipt, Search, Trash2, X } from 'lucide-react'
import { Btn, Card, Empty, Notice, Table, input, send, td, tsh } from '@/components/kit'
import { downloadExcel } from '@/components/finance-header'
import { COST_KINDS, COST_LABEL, PAID_VIA_LABEL, type CostKind, type PaidVia } from '@/lib/projects'
import { monthLabel, type LedgerEntry } from '@/lib/project-finance'
import { editorHref } from '@/lib/documents'
import { useIsOwner } from '@/components/role'

const date = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** spendingOnly: money used only (projects and Other): one Amount column, no money in and no balance */
export function FinanceLedger({ entries, title = 'Money in & out', showProject = true, spendingOnly = false, fileName, onChanged }: { entries: LedgerEntry[]; title?: string; showProject?: boolean; spendingOnly?: boolean; fileName: string; onChanged: () => void }) {
  const [dir, setDir] = useState<'all' | 'in' | 'out'>('all')
  const [kind, setKind] = useState<'all' | CostKind>('all')
  const [month, setMonth] = useState('all')
  const [project, setProject] = useState('all')
  const [q, setQ] = useState('')
  const owner = useIsOwner() // only owners remove costs
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const months = useMemo(() => [...new Set(entries.map((e) => e.date.slice(0, 7)))].sort().reverse(), [entries])
  const projects = useMemo(() => [...new Map(entries.map((e) => [e.projectId, e.project])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [entries])

  // every filter but the type (the type pills show how many each would give)
  const term = q.trim().toLowerCase()
  const pass = (e: LedgerEntry) => (spendingOnly ? e.direction === 'out' : dir === 'all' || e.direction === dir)
    && (month === 'all' || e.date.startsWith(month)) && (project === 'all' || e.projectId === project)
    && (!term || [e.ref, e.project, e.payee, e.supplier, e.note, e.by].some((x) => x && x.toLowerCase().includes(term)))
  const typeCount = (k: 'all' | CostKind) => entries.filter((e) => pass(e) && (k === 'all' || e.kind === k)).length
  const filtered = kind !== 'all' || month !== 'all' || project !== 'all' || dir !== 'all' || !!term
  const clear = () => { setKind('all'); setMonth('all'); setProject('all'); setDir('all'); setQ('') }

  // the balance is counted again for what is shown, oldest first; the list shows newest first
  const shown = useMemo(() => {
    const out: LedgerEntry[] = []
    let bal = 0
    for (const e of entries) {
      if (!(pass(e) && (kind === 'all' || e.kind === kind))) continue
      bal += e.direction === 'in' ? e.amount : -e.amount
      out.push({ ...e, balance: bal })
    }
    return out.reverse()
  }, [entries, dir, kind, month, project, term, spendingOnly]) // eslint-disable-line react-hooks/exhaustive-deps
  const moneyIn = shown.filter((e) => e.direction === 'in').reduce((a, e) => a + e.amount, 0)
  const moneyOut = shown.filter((e) => e.direction === 'out').reduce((a, e) => a + e.amount, 0)

  const what = (e: LedgerEntry) => [e.direction === 'in' ? `Payment on ${e.ref}` : e.ref, e.payee && `paid to ${e.payee}`, e.supplier, e.note].filter(Boolean).join(' · ')
  const remove = async (e: LedgerEntry) => {
    if (!confirm(`Remove this ${e.ref.toLowerCase()} cost of ${tsh(e.amount)}? It stays in the security log.`)) return
    setBusy(e.id); setMsg(null)
    try { await send(e.projectId ? `/api/projects/${e.projectId}/costs?cost=${e.id.replace(/^out-/, '')}` : `/api/project-finance/costs?cost=${e.id.replace(/^out-/, '')}`, 'DELETE'); setMsg({ tone: 'ok', text: 'Cost removed.' }); onChanged() }
    catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not remove' }) } finally { setBusy(null) }
  }
  const excel = () => downloadExcel(fileName, [spendingOnly ? {
    sheet: 'Spending',
    rows: [
      ['Date', 'Project', 'Type', 'Paid to / supplier', 'Paid by', 'Note', 'Recorded by', 'Amount (TSh)'],
      ...[...shown].reverse().map((e) => [e.date, e.project, e.ref, e.payee || e.supplier, e.paidVia ? PAID_VIA_LABEL[e.paidVia as PaidVia] || e.paidVia : '', e.note, e.by, e.amount]),
      [], ['Total', '', '', '', '', '', '', moneyOut],
    ],
  } : {
    sheet: 'Money in & out',
    rows: [
      ['Date', 'Project', 'In / out', 'Type / invoice', 'Paid to / supplier', 'Paid by', 'Note', 'Recorded by', 'Money in (TSh)', 'Money out (TSh)', 'Balance (TSh)'],
      ...[...shown].reverse().map((e) => [e.date, e.project, e.direction === 'in' ? 'In' : 'Out', e.ref, e.payee || e.supplier, e.paidVia ? PAID_VIA_LABEL[e.paidVia as PaidVia] || e.paidVia : '', e.note, e.by, e.direction === 'in' ? e.amount : null, e.direction === 'out' ? e.amount : null, e.balance]),
      [], ['Total', '', '', '', '', '', '', '', moneyIn, moneyOut, moneyIn - moneyOut],
    ],
  }]).catch((err) => setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not make the file' }))

  return (
    <Card title={title} pad={false} action={<Btn small onClick={excel} disabled={!shown.length} className="no-print"><FileSpreadsheet className="h-4 w-4" /> Excel</Btn>}>
      {/* filters */}
      <div className="no-print space-y-3 border-b border-slate-100 bg-slate-50/60 p-4">
        {(spendingOnly || dir !== 'in') && (
          <div role="group" aria-label="Cost type" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
            {(['all', ...COST_KINDS] as const).map((k) => {
              const on = kind === k, n = typeCount(k)
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => setKind(k)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition ${on ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50 hover:text-slate-900'}`}>
                  {k === 'all' ? 'All types' : COST_LABEL[k]}
                  <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${on ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{n}</span>
                </button>
              )
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search supplier, person, note…" className={`${input} py-2 pl-10`} />
          </label>
          {!spendingOnly && <select className={`${input} w-auto py-2`} value={dir} onChange={(e) => setDir(e.target.value as typeof dir)} aria-label="Money in or out"><option value="all">In and out</option><option value="in">Money in</option><option value="out">Money out</option></select>}
          <select className={`${input} w-auto py-2`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month"><option value="all">All months</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
          {showProject && projects.length > 1 && <select className={`${input} w-auto py-2 max-w-[16rem]`} value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project"><option value="all">All projects</option>{projects.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
          {filtered && <button type="button" onClick={clear} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-500 hover:bg-white hover:text-slate-900"><X className="h-4 w-4" /> Clear</button>}
        </div>
      </div>
      {/* summary of what is shown */}
      {spendingOnly ? (
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <span><span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Total spent</span><b className="text-xl tabular-nums text-red-600">{tsh(moneyOut)}</b></span>
          <span className="text-sm text-slate-500">{shown.length} cost{shown.length === 1 ? '' : 's'}{filtered ? ' match the filters' : ''}</span>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 border-b border-slate-100 px-5 py-3 text-sm">
          <span><span className="block text-xs text-slate-500">Money in</span><b className="tabular-nums text-emerald-700">{tsh(moneyIn)}</b></span>
          <span><span className="block text-xs text-slate-500">Money out</span><b className="tabular-nums text-red-600">{tsh(moneyOut)}</b></span>
          <span><span className="block text-xs text-slate-500">Balance</span><b className={`tabular-nums ${moneyIn - moneyOut < 0 ? 'text-red-600' : ''}`}>{tsh(moneyIn - moneyOut)}</b></span>
        </div>
      )}
      {msg && <div className="px-5 pt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Table head={['Date', ...(showProject ? ['Project'] : []), 'What', ...(spendingOnly ? ['Amount'] : ['In', 'Out', 'Balance']), '']} empty={!shown.length ? <Empty>{filtered ? 'Nothing matches these filters.' : 'Nothing recorded yet.'}</Empty> : undefined}>
        {shown.map((e) => (
          <tr key={e.id}>
            <td className={`${td} whitespace-nowrap text-slate-600`}>{date(e.date)}</td>
            {showProject && <td className={`${td} max-w-[14rem] truncate`} title={e.project}>{e.project}</td>}
            <td className={td}>
              <span className="flex items-start gap-2">
                {e.direction === 'in' ? <ArrowDownLeft className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />}
                <span className="min-w-0">{e.invoiceId
                  ? <>Payment on <Link href={editorHref('invoice', 'project', e.invoiceId, 'preview')} className="font-semibold text-sky-700 underline-offset-2 hover:underline">{e.ref}</Link>{[e.note].filter(Boolean).map((n) => ` · ${n}`)}</>
                  : what(e)}{(e.paidVia || e.by) && <span className="block text-xs text-slate-500">{[e.paidVia && (PAID_VIA_LABEL[e.paidVia as PaidVia] || e.paidVia), e.by && `recorded by ${e.by}`].filter(Boolean).join(' · ')}</span>}</span>
              </span>
            </td>
            {spendingOnly ? <td className={`${td} whitespace-nowrap tabular-nums font-semibold text-red-600`}>{tsh(e.amount)}</td> : <>
              <td className={`${td} whitespace-nowrap tabular-nums text-emerald-700`}>{e.direction === 'in' ? tsh(e.amount) : ''}</td>
              <td className={`${td} whitespace-nowrap tabular-nums text-red-600`}>{e.direction === 'out' ? tsh(e.amount) : ''}</td>
              <td className={`${td} whitespace-nowrap tabular-nums font-semibold ${e.balance < 0 ? 'text-red-600' : ''}`}>{tsh(e.balance)}</td>
            </>}
            <td className={`${td} whitespace-nowrap text-right`}>
              <span className="no-print inline-flex items-center gap-1">
                {e.receipt && <a href={e.receipt} target="_blank" rel="noopener noreferrer" aria-label="Open receipt" title="Receipt" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><Receipt className="h-4 w-4" /></a>}
                {owner && e.direction === 'out' && <button type="button" onClick={() => remove(e)} disabled={busy === e.id} aria-label="Remove cost" title="Remove (kept in the security log)" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
              </span>
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
