"use client"

import { Suspense } from "react"
import { TechnicalReportsStudio } from "../technical-reports/page"

export default function AgreementsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-6">
          <h1 className="text-3xl font-bold tracking-tight">Agreement Studio</h1>
          <p className="text-sm text-muted-foreground">Loading studio…</p>
        </div>
      }
    >
      <TechnicalReportsStudio agreementMode />
    </Suspense>
  )
}