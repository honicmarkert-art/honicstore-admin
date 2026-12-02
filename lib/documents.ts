/** Documents (table invoices): kinds, where each kind is edited, and where its payments are kept. */
export type DocKind = 'invoice' | 'quotation' | 'delivery_note' | 'technical_report' | 'agreement'
export type DocScope = 'main' | 'project'

export const KIND_LABEL: Record<DocKind, string> = {
  invoice: 'Invoice',
  quotation: 'Quotation',
  delivery_note: 'Delivery note',
  technical_report: 'Technical report',
  agreement: 'Agreement',
}
export const isKind = (v: unknown): v is DocKind =>
  v === 'invoice' || v === 'quotation' || v === 'delivery_note' || v === 'technical_report' || v === 'agreement'

/** The editor that opens this document (the same editors as before, unchanged print layout). */
export function editorHref(kind: DocKind, scope: DocScope, id: string, mode: 'edit' | 'preview') {
  const base = kind === 'agreement' ? '/agreements'
    : kind === 'technical_report' ? '/technical-reports'
    : kind === 'delivery_note' ? (scope === 'project' ? '/projects/delivery-note' : '/delivery-notes')
    : scope === 'project' ? '/projects/invoice' : '/invoices'
  return `${base}?invoiceId=${encodeURIComponent(id)}&mode=${mode}`
}

/** Payments and payment schedule page (invoices only). */
export function paymentsHref(scope: DocScope, id: string) {
  return scope === 'project' ? `/projects/invoices/list/${id}?scope=project` : `/invoices/list/${id}?scope=main`
}

/** New-document editors. */
export const NEW_DOC: { href: string; label: string }[] = [
  { href: '/invoices', label: 'Invoice or quotation' },
  { href: '/delivery-notes', label: 'Delivery note' },
  { href: '/technical-reports', label: 'Technical report' },
  { href: '/agreements', label: 'Agreement / contract' },
  { href: '/invoices/packages', label: 'Package invoice' },
  { href: '/projects/invoice', label: 'Project invoice' },
  { href: '/projects/delivery-note', label: 'Project delivery note' },
]
