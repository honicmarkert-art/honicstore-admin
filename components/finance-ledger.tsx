"use client"

/** Money in and out as one statement: filters, running balance (of what is shown), receipts and Excel download. */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowUpRight, FileSpreadsheet, Receipt, Trash2 } from 'lucide-react'
import { Btn, Card, Empty, Notice, Table, input, send, td, tsh } from '@/components/kit'
import { downloadExcel } from '@/components/finance-header'
import { COST_KINDS, COST_LABEL, PAID_VIA_LABEL, type CostKind, type PaidVia } from '@/lib/projects'
import { monthLabel, type LedgerEntry } from '@/lib/project-finance'
import { editorHref } from '@/lib/documents'

const date = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** spendingOnly: money used only (projects and Other): one Amount column, no money in and no balance */
export function FinanceLedger({ entries, title = 'Money in & out', showProject = true, spendingOnly = false, fileName, onChanged }: { entries: LedgerEntry[]; title?: string; showProject?: boolean; spendingOnly?: boolean; fileName: string; onChanged: () => void }) {
  const [dir, setDir] = useState<'all' | 'in' | 'out'>('all')
  const [kind, setKind] = useState<'all' | CostKind>('all')
  const [month, setMonth] = useState('all')
  const [project, setProject] = useState('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const months = useMemo(() => [...new Set(entries.map((e) => e.date.slice(0, 7)))].sort().reverse(), [entries])
  const projects = useMemo(() => [...new Map(entries.map((e) => [e.projectId, e.project])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [entries])

  // the balance is counted again for what is shown, oldest first; the list shows newest first
  const shown = useMemo(() => {
    const out: LedgerEntry[] = []
    let bal = 0
    for (const e of entries) {
      if (!((dir === 'all' || e.direction === dir) && (kind === 'all' || e.kind === kind) && (month === 'all' || e.date.startsWith(month)) && (project === 'all' || e.projectId === project))) continue
      bal += e.direction === 'in' ? e.amount : -e.amount
      out.push({ ...e, balance: bal })
    }
    return out.reverse()
  }, [entries, dir, kind, month, project])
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
      <div className="no-print flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
        {!spendingOnly && <select className={`${input} w-auto py-1.5`} value={dir} onChange={(e) => setDir(e.target.value as typeof dir)} aria-label="Money in or out"><option value="all">In and out</option><option value="in">Money in</option><option value="out">Money out</option></select>}
        <select className={`${input} w-auto py-1.5`} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Cost type"><option value="all">All types</option>{COST_KINDS.map((k) => <option key={k} value={k}>{COST_LABEL[k]}</option>)}</select>
        <select className={`${input} w-auto py-1.5`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month"><option value="all">All months</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
        {showProject && projects.length > 1 && <select className={`${input} w-auto max-w-[16rem] py-1.5`} value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project"><option value="all">All projects</option>{projects.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
      </div>
      {spendingOnly ? (
        <div className="border-b border-slate-100 px-5 py-3 text-sm">
          <span className="block text-xs text-slate-500">Total spent{shown.length ? ` · ${shown.length} cost${shown.length === 1 ? '' : 's'}` : ''}</span><b className="tabular-nums text-red-600">{tsh(moneyOut)}</b>
        </div>
      ) : <div className="grid grid-cols-3 gap-2 border-b border-slate-100 px-5 py-3 text-sm">
        <span><span className="block text-xs text-slate-500">Money in</span><b className="tabular-nums text-emerald-700">{tsh(moneyIn)}</b></span>
        <span><span className="block text-xs text-slate-500">Money out</span><b className="tabular-nums text-red-600">{tsh(moneyOut)}</b></span>
        <span><span className="block text-xs text-slate-500">Balance</span><b className={`tabular-nums ${moneyIn - moneyOut < 0 ? 'text-red-600' : ''}`}>{tsh(moneyIn - moneyOut)}</b></span>
      </div>}
      {msg && <div className="px-5 pt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <Table head={['Date', ...(showProject ? ['Project'] : []), 'What', ...(spendingOnly ? ['Amount'] : ['In', 'Out', 'Balance']), '']} empty={!shown.length ? <Empty>Nothing recorded for this choice.</Empty> : undefined}>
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
                {e.direction === 'out' && <button type="button" onClick={() => remove(e)} disabled={busy === e.id} aria-label="Remove cost" title="Remove (kept in the security log)" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
              </span>
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
