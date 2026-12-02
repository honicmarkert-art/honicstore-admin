"use client"

import { DocumentsList } from '@/components/documents-list'

/** Shop documents only. Honic Projects documents live in the Projects portal (/projects/documents). */
export default function DocumentsPage() {
  return <DocumentsList scope="main" />
}
