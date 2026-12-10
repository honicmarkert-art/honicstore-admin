"use client"

/** Project finance (owners only): money of every project, spending by type and budget against actual. */
import { Suspense } from 'react'
import Link from 'next/link'
import { AlertTriangle, Banknote, HandCoins, PiggyBank, Receipt, Scale, Wallet } from 'lucide-react'
import { Badge, Card, Empty, Stat, Table, td, tsh, useAdmin } from '@/components/kit'
import { FinanceHeader, useFinanceYear, yearQuery } from '@/components/finance-header'
import { COST_KINDS, COST_LABEL, STAGE_LABEL, type Stage } from '@/lib/projects'
import { budgetState, type FinanceData } from '@/lib/project-finance'

export default function ProjectFinancePage() {
  return <Suspense fallback={null}><Overview /></Suspense>
}

const STATE_TONE = { over: 'red', near: 'orange', ok: 'green', none: 'slate' } as const

function Overview() {
  const year = useFinanceYear()
  const { data, error, loading } = useAdmin<FinanceData>(`/api/project-finance?${yearQuery(year)}`)
  const t = data?.totals
  const over = (data?.projects || []).flatMap((p) => COST_KINDS.filter((k) => budgetState(p.spentBy[k], p.budget[k]) === 'over').map((k) => ({ p, k })))
  const maxKind = Math.max(1, ...COST_KINDS.map((k) => Math.max(t?.spentBy[k] || 0, (data?.projects || []).reduce((a, p) => a + p.budget[k], 0))))

  return (
    <>
      <FinanceHeader title="Project finance" text="Money in and out of Honic Projects: what was invoiced and received, what was spent, budgets and profit." />
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Invoiced" value={t ? tsh(t.invoiced) : '…'} icon={<Receipt className="h-4 w-4" />} />
        <Stat label="Received" value={t ? tsh(t.received) : '…'} icon={<HandCoins className="h-4 w-4" />} tone="emerald" />
        <Stat label="Still owed" value={t ? tsh(t.owed) : '…'} icon={<Wallet className="h-4 w-4" />} tone="orange" />
        <Stat label="Spent" value={t ? tsh(t.spent) : '…'} hint={t?.budget ? `of ${tsh(t.budget)} budget` : undefined} icon={<Banknote className="h-4 w-4" />} tone="red" />
        <Stat label="Profit" value={t ? tsh(t.profit) : '…'} hint="invoiced − spent" icon={<Scale className="h-4 w-4" />} tone={t && t.profit < 0 ? 'red' : 'emerald'} />
        <Stat label="Cash in hand" value={t ? tsh(t.cash) : '…'} hint="received − spent" icon={<PiggyBank className="h-4 w-4" />} tone={t && t.cash < 0 ? 'red' : 'sky'} />
        <Stat label="Projects" value={data ? data.projects.length : '…'} hint={data ? `${data.projects.filter((p) => p.budgetTotal > 0).length} with a budget` : undefined} />
        <Stat label="Over budget" value={data ? over.length : '…'} hint="cost types above their budget" icon={<AlertTriangle className="h-4 w-4" />} tone={over.length ? 'red' : 'slate'} />
      </div>

      {over.length > 0 && (
        <Card title={<span className="flex items-center gap-2 text-red-700"><AlertTriangle className="h-4 w-4" /> Over budget</span>} className="mt-5">
          <ul className="divide-y divide-slate-100 text-sm">
            {over.map(({ p, k }) => (
              <li key={`${p.id}-${k}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/project-finance/${p.id}?${yearQuery(year)}`} className="font-semibold hover:text-orange-600">{p.title || p.client}</Link>
                <span className="tabular-nums text-slate-600">{COST_LABEL[k]}: {tsh(p.spentBy[k])} spent of {tsh(p.budget[k])} <b className="text-red-600">({tsh(p.spentBy[k] - p.budget[k])} over)</b></span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Spending by type" className="mt-5">
        {!data ? <div className="h-32 animate-pulse rounded-xl bg-slate-100" /> : (
          <ul className="space-y-3">
            {COST_KINDS.map((k) => {
              const spent = data.totals.spentBy[k]
              const budget = data.projects.reduce((a, p) => a + p.budget[k], 0)
              return (
                <li key={k} className="text-sm">
                  <div className="mb-1 flex flex-wrap justify-between gap-2"><span className="font-semibold">{COST_LABEL[k]}</span><span className="tabular-nums text-slate-600">{tsh(spent)}{budget ? ` of ${tsh(budget)} budget` : ''}</span></div>
                  <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${COST_LABEL[k]}: ${tsh(spent)} spent${budget ? ` of ${tsh(budget)}` : ''}`}>
                    {budget > 0 && <div className="absolute inset-y-0 left-0 bg-slate-300" style={{ width: `${(budget / maxKind) * 100}%` }} />}
                    <div className={`absolute inset-y-0 left-0 ${budget && spent > budget ? 'bg-red-500' : 'bg-orange-500'}`} style={{ width: `${(spent / maxKind) * 100}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Orange: spent. Grey: budget set on the projects. Red: spent more than the budget.</p>
      </Card>

      <Card title="Projects" className="mt-5" pad={false}>
        <Table head={['Project', 'Invoiced', 'Received', 'Owed', 'Spent / budget', 'Profit', 'Cash']} loading={!data && loading}
          empty={data && !data.projects.length ? <Empty>No projects in this project year.</Empty> : undefined}>
          {data?.projects.map((p) => {
            const st = budgetState(p.spent, p.budgetTotal)
            return (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className={td}>
                  <Link href={`/project-finance/${p.id}?${yearQuery(year)}`} className="font-semibold text-slate-900 hover:text-orange-600">{p.title || p.client}</Link>
                  <span className="block text-xs text-slate-500">{p.title ? `${p.client} · ` : ''}{STAGE_LABEL[p.stage as Stage] || p.stage}</span>
                </td>
                <td className={`${td} tabular-nums`}>{tsh(p.invoiced)}</td>
                <td className={`${td} tabular-nums text-emerald-700`}>{tsh(p.received)}</td>
                <td className={`${td} tabular-nums ${p.owed ? 'text-orange-600' : 'text-slate-400'}`}>{tsh(p.owed)}</td>
                <td className={`${td} tabular-nums`}>{tsh(p.spent)}{p.budgetTotal ? <span className="block"><Badge tone={STATE_TONE[st]}>{st === 'over' ? 'over' : st === 'near' ? '90%+' : 'within'} {tsh(p.budgetTotal)}</Badge></span> : <span className="block text-xs text-slate-400">no budget</span>}</td>
                <td className={`${td} tabular-nums font-semibold ${p.profit < 0 ? 'text-red-600' : ''}`}>{tsh(p.profit)}</td>
                <td className={`${td} tabular-nums ${p.cash < 0 ? 'text-red-600' : ''}`}>{tsh(p.cash)}</td>
              </tr>
            )
          })}
        </Table>
      </Card>
    </>
  )
}
