"use client"

import AdminInvoicesPage from "@/app/(panel)/invoices/page"

export default function DashboardDeliveryNotesPage() {
  return (
    <AdminInvoicesPage
      dashboardScope="main"
      savedListHref="/delivery-notes/list"
      initialDocumentKind="delivery_note"
      lockDocumentKind
    />
  )
}

