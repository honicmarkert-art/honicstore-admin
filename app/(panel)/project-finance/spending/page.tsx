"use client"

/** Project finance: record money spent on a project (with receipt, supplier or person paid) and see the latest. */
import { Suspense, useMemo } from 'react'
import { Card, useAdmin } from '@/components/kit'
import { FinanceHeader, useFinanceYear, yearQuery } from '@/components/finance-header'
import { FinanceLedger } from '@/components/finance-ledger'
import { ProjectSpendingForm } from '@/components/project-spending-form'
import { OPEN_STAGES, type Stage } from '@/lib/projects'
import type { FinanceData } from '@/lib/project-finance'

export default function SpendingPage() {
  return <Suspense fallback={null}><Spending /></Suspense>
}

function Spending() {
  const year = useFinanceYear()
  const { data, error, reload } = useAdmin<FinanceData>(`/api/project-finance?${yearQuery(year)}`)
  // open projects first, then the rest, by name
  const projects = useMemo(() => (data?.projects || [])
    .map((p) => ({ id: p.id, name: p.title ? `${p.title} (${p.client})` : p.client, open: OPEN_STAGES.includes(p.stage as Stage) }))
    .sort((a, b) => Number(b.open) - Number(a.open) || a.name.localeCompare(b.name)), [data])
  const out = useMemo(() => (data?.ledger || []).filter((e) => e.direction === 'out'), [data])
  return (
    <>
      <FinanceHeader title="Project spending" text="Money paid out for projects: components, prototype, service, people paid and other costs, with the receipt." />
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Card title="Record spending" className="self-start">
          {!data ? <div className="h-72 animate-pulse rounded-xl bg-slate-100" /> : projects.length === 0
            ? <p className="text-sm text-slate-500">No projects in this project year. Choose another year above, or create the project in Honic Projects first.</p>
            : <ProjectSpendingForm projects={projects} onSaved={reload} />}
        </Card>
        {data && <FinanceLedger entries={out} title="Spending" fileName="honic-projects-spending.xlsx" onChanged={reload} />}
      </div>
    </>
  )
}
