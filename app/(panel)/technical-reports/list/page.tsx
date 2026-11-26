"use client"

import InvoicesListPage from "@/app/(panel)/invoices/list/page"

export default function TechnicalReportsListPage() {
  return (
    <InvoicesListPage
      dashboardScope="main"
      studioBasePath="/technical-reports"
      listBasePath="/technical-reports/list"
      documentKind="technical_report"
      showPaymentsAction={false}
    />
  )
}
