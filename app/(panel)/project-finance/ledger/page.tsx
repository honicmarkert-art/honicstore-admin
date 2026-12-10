"use client"

/** Project finance: every payment in and every cost out, with a running balance (owners only). */
import { Suspense } from 'react'
import { FinanceHeader, useFinanceYear, yearQuery } from '@/components/finance-header'
import { FinanceLedger } from '@/components/finance-ledger'
import { useAdmin } from '@/components/kit'
import { projectYearSpan } from '@/lib/project-year'
import type { FinanceData } from '@/lib/project-finance'

export default function LedgerPage() {
  return <Suspense fallback={null}><Ledger /></Suspense>
}

function Ledger() {
  const year = useFinanceYear()
  const { data, error, reload } = useAdmin<FinanceData>(`/api/project-finance?${yearQuery(year)}`)
  return (
    <>
      <FinanceHeader title="Money in & out" text="Payments received on project invoices and money spent on projects, oldest to newest, with the balance after each." />
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!data ? <div className="h-64 animate-pulse rounded-2xl bg-white" /> : (
        <FinanceLedger entries={data.ledger} fileName={`honic-projects-money-${year ? projectYearSpan(year).replace(/\s/g, '') : 'all-years'}.xlsx`} onChanged={reload} />
      )}
    </>
  )
}
