"use client"

import InvoicesListPage from "@/app/(panel)/invoices/list/page"

export default function ProjectDashboardInvoicesListPage() {
  return (
    <InvoicesListPage
      dashboardScope="project"
      studioBasePath="/projects/invoice"
      listBasePath="/projects/invoices/list"
    />
  )
}
