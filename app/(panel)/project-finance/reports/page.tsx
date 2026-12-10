"use client"

/** Project finance reports (owners only): profit per project, money in and out per month, totals per project year. Excel or print / PDF. */
import { Suspense, useMemo } from 'react'
import { FileSpreadsheet, Printer } from 'lucide-react'
import { Btn, Card, Empty, Table, td, tsh, useAdmin } from '@/components/kit'
import { FinanceHeader, downloadExcel, useFinanceYear, yearQuery } from '@/components/finance-header'
import { COST_KINDS, COST_LABEL, STAGE_LABEL, type Stage } from '@/lib/projects'
import { projectYearSpan } from '@/lib/project-year'
import { byMonth, byProjectYear, monthLabel, type FinanceData } from '@/lib/project-finance'

export default function ReportsPage() {
  return <Suspense fallback={null}><Reports /></Suspense>
}

const money = (n: number, minusRed = true) => <span className={`tabular-nums ${minusRed && n < 0 ? 'text-red-600' : ''}`}>{tsh(n)}</span>

function Reports() {
  const year = useFinanceYear()
  const { data, error, loading } = useAdmin<FinanceData>(`/api/project-finance?${yearQuery(year)}`)
  const months = useMemo(() => byMonth(data?.ledger || []), [data])
  const years = useMemo(() => byProjectYear(data?.projects || []), [data])
  const projects = useMemo(() => [...(data?.projects || [])].sort((a, b) => b.profit - a.profit), [data])
  const t = data?.totals
  const period = year ? `project year ${projectYearSpan(year)}` : 'all project years'

  const excel = () => data && downloadExcel(`honic-projects-report-${year ? projectYearSpan(year).replace(/\s/g, '') : 'all-years'}.xlsx`, [
    { sheet: 'By project', rows: [
      ['Project', 'Client', 'Stage', 'Started', 'Invoiced', 'Received', 'Still owed', ...COST_KINDS.map((k) => `Spent: ${COST_LABEL[k]}`), 'Spent total', 'Budget', 'Profit (invoiced - spent)', 'Cash (received - spent)'],
      ...projects.map((p) => [p.title || p.client, p.client, STAGE_LABEL[p.stage as Stage] || p.stage, p.start, p.invoiced, p.received, p.owed, ...COST_KINDS.map((k) => p.spentBy[k]), p.spent, p.budgetTotal || null, p.profit, p.cash]),
      [], ['Total', '', '', '', t!.invoiced, t!.received, t!.owed, ...COST_KINDS.map((k) => t!.spentBy[k]), t!.spent, t!.budget || null, t!.profit, t!.cash],
    ] },
    { sheet: 'By month', rows: [['Month', 'Money in', 'Money out', 'Net'], ...months.map((m) => [monthLabel(m.month), m.moneyIn, m.moneyOut, m.net])] },
    { sheet: 'By project year', rows: [['Project year', 'Projects', 'Invoiced', 'Received', 'Spent', 'Profit', 'Cash'], ...years.map((y) => [projectYearSpan(y.year), y.projects, y.invoiced, y.received, y.spent, y.profit, y.cash])] },
  ])

  return (
    <>
      <FinanceHeader title="Project finance reports" text={`Profit of each project, money in and out per month and totals per project year (${period}).`}>
        <Btn onClick={excel} disabled={!data} className="no-print"><FileSpreadsheet className="h-4 w-4" /> Excel</Btn>
        <Btn onClick={() => window.print()} disabled={!data} className="no-print"><Printer className="h-4 w-4" /> Print / PDF</Btn>
      </FinanceHeader>
      <p className="mb-4 hidden text-sm text-slate-600 print:block">Honic Company Limited · Honic Projects finance report · {period} · printed {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <Card title="Profit by project" pad={false}>
        <Table head={['Project', 'Invoiced', 'Received', 'Spent', 'Profit', 'Cash']} loading={!data && loading} empty={data && !projects.length ? <Empty>No projects for this choice.</Empty> : undefined}>
          {projects.map((p) => (
            <tr key={p.id} className="break-inside-avoid">
              <td className={td}><b>{p.title || p.client}</b><span className="block text-xs text-slate-500">{p.title ? `${p.client} · ` : ''}{STAGE_LABEL[p.stage as Stage] || p.stage}</span></td>
              <td className={td}>{money(p.invoiced, false)}</td>
              <td className={td}>{money(p.received, false)}</td>
              <td className={td}>{money(p.spent, false)}</td>
              <td className={`${td} font-semibold`}>{money(p.profit)}</td>
              <td className={td}>{money(p.cash)}</td>
            </tr>
          ))}
          {t && projects.length > 0 && (
            <tr className="bg-slate-50 font-bold">
              <td className={td}>Total</td><td className={td}>{money(t.invoiced, false)}</td><td className={td}>{money(t.received, false)}</td><td className={td}>{money(t.spent, false)}</td><td className={td}>{money(t.profit)}</td><td className={td}>{money(t.cash)}</td>
            </tr>
          )}
        </Table>
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Money in & out by month" pad={false}>
          <Table head={['Month', 'In', 'Out', 'Net']} loading={!data && loading} empty={data && !months.length ? <Empty>No money recorded yet.</Empty> : undefined}>
            {[...months].reverse().map((m) => (
              <tr key={m.month}>
                <td className={td}>{monthLabel(m.month)}</td>
                <td className={`${td} text-emerald-700`}>{money(m.moneyIn, false)}</td>
                <td className={`${td} text-red-600`}>{money(m.moneyOut, false)}</td>
                <td className={`${td} font-semibold`}>{money(m.net)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="By project year" pad={false}>
          <Table head={['Year', 'Projects', 'Invoiced', 'Spent', 'Profit', 'Cash']} loading={!data && loading} empty={data && !years.length ? <Empty>No projects yet.</Empty> : undefined}>
            {years.map((y) => (
              <tr key={y.year}>
                <td className={`${td} whitespace-nowrap`}>{projectYearSpan(y.year)}</td>
                <td className={`${td} tabular-nums`}>{y.projects}</td>
                <td className={td}>{money(y.invoiced, false)}</td>
                <td className={td}>{money(y.spent, false)}</td>
                <td className={`${td} font-semibold`}>{money(y.profit)}</td>
                <td className={td}>{money(y.cash)}</td>
              </tr>
            ))}
          </Table>
          <p className="px-5 pb-4 text-xs text-slate-500">A project counts in the project year (1 Sep – 31 Oct of the next year) it started in. Choose &quot;All years&quot; above to compare years.</p>
        </Card>
      </div>
    </>
  )
}
