"use client"

import InvoicesListPage from "@/app/(panel)/invoices/list/page"

export default function ProjectDashboardDeliveryNotesListPage() {
  return (
    <InvoicesListPage
      dashboardScope="project"
      studioBasePath="/projects/delivery-note"
      listBasePath="/projects/delivery-notes/list"
      documentKind="delivery_note"
      showPaymentsAction={false}
    />
  )
}

