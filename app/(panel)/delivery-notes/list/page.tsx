"use client"

import InvoicesListPage from "@/app/(panel)/invoices/list/page"

export default function DashboardDeliveryNotesListPage() {
  return (
    <InvoicesListPage
      dashboardScope="main"
      studioBasePath="/delivery-notes"
      listBasePath="/delivery-notes/list"
      documentKind="delivery_note"
      showPaymentsAction={false}
    />
  )
}

