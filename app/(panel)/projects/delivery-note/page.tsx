"use client"

import AdminInvoicesPage from "@/app/(panel)/invoices/page"

export default function ProjectDashboardDeliveryNotePage() {
  return (
    <AdminInvoicesPage
      dashboardScope="project"
      savedListHref="/projects/delivery-notes/list"
      initialDocumentKind="delivery_note"
      lockDocumentKind
      initialValues={{
        fromName: "Honic Company Limited",
        companyTagline: "Engineering & Technologies",
        fromDepartment: "Innovation & Research",
        companyWebsite: "share.honiccompany.com",
      }}
    />
  )
}

