import { withAdmin, adminJson, adminError } from '@/lib/route'
import { isKind } from '@/lib/documents'
import { inProjectYear } from '@/lib/project-year'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const PAGE = 40

/**
 * GET /api/documents?kind=&scope=main|project|all&status=all|owed|paid|hidden|void&q=&year=&page=
 * Every document in one list. Paid amounts come from document_payments. Totals leave out hidden and
 * void documents, and count money only on invoices (quotations, delivery notes and reports have none).
 * year: a project year (Sep–Oct) for Honic Projects, a calendar year for the shop.
 */
export const GET = withAdmin(async ({ db, request }) => {
  const sp = request.nextUrl.searchParams
  const kind = sp.get('kind')
  const scope = sp.get('scope') === 'project' ? 'project' : sp.get('scope') === 'main' ? 'main' : 'all'
  const status = (['owed', 'paid', 'hidden', 'void'] as const).find((s) => s === sp.get('status')) || 'all'
  const q = (sp.get('q') || '').trim().slice(0, 80)
  const year = /^\d{4}$/.test(sp.get('year') || '') ? Number(sp.get('year')) : null
  const page = Math.max(1, Number(sp.get('page')) || 1)
  if (kind && kind !== 'all' && !isKind(kind)) return adminError('Unknown document type')

  let query = db.from('invoices')
    .select('id, invoice_number, client_name, issue_date, due_date, grand_total, created_at, updated_at, document_kind, dashboard_scope, is_void, is_hidden, category:payload->>projectCategory, void_reason:payload->>voidReason')
    .eq('is_usage_record', false)
    .order('created_at', { ascending: false })
    .limit(3000)
  if (kind && kind !== 'all') query = query.eq('document_kind', kind)
  if (scope !== 'all') query = query.eq('dashboard_scope', scope)
  if (q) {
    const safe = q.replace(/[%_,()]/g, ' ')
    query = query.or(`client_name.ilike.%${safe}%,invoice_number.ilike.%${safe}%`)
  }
  const { data, error } = await query
  if (error) return adminError('Could not load documents', 500)

  const inYear = (data || []).filter((d) => !year || (d.dashboard_scope === 'project'
    ? inProjectYear(d.issue_date || d.created_at, year)
    : String(d.issue_date || d.created_at || '').startsWith(String(year))))

  // ?names=1: every client in this list (not hidden or void), for the printed sign-off sheet
  if (sp.get('names') === '1') {
    const seen = new Map<string, string>()
    for (const d of inYear) if (!d.is_void && !d.is_hidden && d.client_name?.trim()) seen.set(d.client_name.trim().toLowerCase(), d.client_name.trim())
    return adminJson({ names: [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })) })
  }

  // money paid per document
  const paid = new Map<string, number>()
  const invoiceIds = inYear.filter((r) => r.document_kind === 'invoice').map((r) => r.id as string)
  for (let i = 0; i < invoiceIds.length; i += 300) {
    const { data: pays } = await db.from('document_payments').select('invoice_id, amount').in('invoice_id', invoiceIds.slice(i, i + 300))
    for (const p of pays || []) paid.set(p.invoice_id as string, (paid.get(p.invoice_id as string) || 0) + Number(p.amount || 0))
  }
  const withMoney = inYear.map((r) => {
    const total = Number(r.grand_total || 0)
    const isInvoice = r.document_kind === 'invoice'
    const p = isInvoice ? Math.min(total, paid.get(r.id as string) || 0) : 0
    return { ...r, total, paid: p, due: isInvoice ? Math.max(0, total - p) : 0 }
  })

  const counted = withMoney.filter((r) => !r.is_void && !r.is_hidden)
  const money = counted.filter((r) => r.document_kind === 'invoice')
  const summary = {
    count: counted.length,
    total: money.reduce((s, r) => s + r.total, 0),
    paid: money.reduce((s, r) => s + r.paid, 0),
    due: money.reduce((s, r) => s + r.due, 0),
    hidden: withMoney.filter((r) => r.is_hidden && !r.is_void).length,
    void: withMoney.filter((r) => r.is_void).length,
  }

  const rows = status === 'void' ? withMoney.filter((r) => r.is_void)
    : status === 'hidden' ? withMoney.filter((r) => r.is_hidden && !r.is_void)
    : status === 'owed' ? counted.filter((r) => r.due > 0)
    : status === 'paid' ? counted.filter((r) => r.document_kind === 'invoice' && r.total > 0 && r.due === 0)
    : withMoney.filter((r) => !r.is_void && !r.is_hidden)
  const total = rows.length
  return adminJson({ documents: rows.slice((page - 1) * PAGE, page * PAGE), total, page, pageSize: PAGE, summary })
})
