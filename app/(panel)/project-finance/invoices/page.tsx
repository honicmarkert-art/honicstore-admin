"use client"

/** Project finance: every project invoice, the same list as Documents (owners only), for the project year picked above. */
import { Suspense } from 'react'
import { FinanceHeader, useFinanceYear } from '@/components/finance-header'
import { DocumentsList } from '@/components/documents-list'

export default function FinanceInvoicesPage() {
  return <Suspense fallback={null}><Invoices /></Suspense>
}

function Invoices() {
  const year = useFinanceYear()
  return (
    <>
      <FinanceHeader title="Project invoices" text="Every Honic Projects invoice for the project year picked: open, edit, record payments or confirm. Delivery notes are on the second tab." />
      <DocumentsList scope="project" financeYear={year} startKind="invoice" noTitle />
    </>
  )
}
