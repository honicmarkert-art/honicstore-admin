"use client"

import { DocumentsList } from '@/components/documents-list'

/** Honic Projects invoices and delivery notes, for the project year picked in the portal header. */
export default function ProjectDocumentsPage() {
  return <DocumentsList scope="project" />
}
