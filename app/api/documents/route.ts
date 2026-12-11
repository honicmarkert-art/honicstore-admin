import { withAdmin, adminJson, adminError } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { isKind } from '@/lib/documents'
import { inProjectYear } from '@/lib/project-year'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const PAGE = 40

/**
 * GET /api/documents?kind=&scope=main|project|all&status=all|owed|paid|valid|expired|hidden|void&confirm=all|confirmed|prepared&q=&year=&page=
 * confirm: invoices the client confirmed, or only prepared and waiting for confirmation (invoices only).
 * Every document in one list. Paid amounts come from document_payments. Totals leave out hidden and
 * void documents, and count money only on invoices (quotations, delivery notes and reports have none).
 * year: a project year (Sep–Oct) for Honic Projects, a calendar year for the shop.
 * byKind: count and money per document type (the overview); each row also carries its line and piece
 * counts, and quotations their validity (valid until = due date).
 */
type Item = { quantity?: unknown }
/** items are stored as a list, or (older documents) as JSON text */
function itemList(v: unknown): Item[] {
  if (Array.isArray(v)) return v as Item[]
  if (typeof v === 'string') { try { const x = JSON.parse(v); return Array.isArray(x) ? x : [] } catch { return [] } }
  return []
}
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10) // Tanzania date
export const GET = withAdmin(async ({ db, request, profile }) => {
  // staff never see money amounts (lib/hide-money.ts), except project documents for accounts allowed project finance
  const staff = profile.role !== 'owner' && !(profile.finance && request.nextUrl.searchParams.get('scope') === 'project')
  const sp = request.nextUrl.searchParams
  const kind = sp.get('kind')
  const scope = sp.get('scope') === 'project' ? 'project' : sp.get('scope') === 'main' ? 'main' : 'all'
  // staff cannot filter by paid / owed (that would show who still owes money)
  const status = (['owed', 'paid', 'valid', 'expired', 'hidden', 'void'] as const).find((s) => s === sp.get('status') && !(staff && (s === 'owed' || s === 'paid'))) || 'all'
  const confirm = sp.get('confirm') === 'confirmed' ? 'confirmed' : sp.get('confirm') === 'prepared' ? 'prepared' : 'all'
  const q = (sp.get('q') || '').trim().slice(0, 80)
  const year = /^\d{4}$/.test(sp.get('year') || '') ? Number(sp.get('year')) : null
  const page = Math.max(1, Number(sp.get('page')) || 1)
  if (kind && kind !== 'all' && !isKind(kind)) return adminError('Unknown document type')

  let query = db.from('invoices')
    .select('id, invoice_number, client_name, issue_date, due_date, grand_total, created_at, updated_at, document_kind, dashboard_scope, is_void, is_hidden, category:payload->>projectCategory, void_reason:payload->>voidReason, confirmed_flag:payload->>confirmed, confirmed_at:payload->>confirmedAt, items:payload->items')
    .eq('is_usage_record', false)
    .order('created_at', { ascending: false })
    .limit(3000)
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
    for (const d of inYear) if ((!kind || kind === 'all' || d.document_kind === kind) && !d.is_void && !d.is_hidden && d.client_name?.trim()) seen.set(d.client_name.trim().toLowerCase(), d.client_name.trim())
    return adminJson({ names: [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })) })
  }

  // money paid per document
  const paid = new Map<string, number>()
  const invoiceIds = inYear.filter((r) => r.document_kind === 'invoice').map((r) => r.id as string)
  for (let i = 0; i < invoiceIds.length; i += 300) {
    const { data: pays } = await db.from('document_payments').select('invoice_id, amount').in('invoice_id', invoiceIds.slice(i, i + 300))
    for (const p of pays || []) paid.set(p.invoice_id as string, (paid.get(p.invoice_id as string) || 0) + Number(p.amount || 0))
  }
  const day = today()
  const everyKind = inYear.map(({ items, confirmed_flag, ...r }) => {
    const total = Number(r.grand_total || 0)
    const isInvoice = r.document_kind === 'invoice'
    const p = isInvoice ? Math.min(total, paid.get(r.id as string) || 0) : 0
    const list = itemList(items)
    const pieces = list.reduce((n, it) => n + (Number(it.quantity) || 0), 0)
    const validUntil = r.document_kind === 'quotation' ? (r.due_date ? String(r.due_date).slice(0, 10) : null) : null
    return {
      ...r, total, paid: p, due: isInvoice ? Math.max(0, total - p) : 0,
      lines: list.length, pieces,
      confirmed: isInvoice && String(confirmed_flag) === 'true',
      valid_until: validUntil,
      expired: r.document_kind === 'quotation' && !!validUntil && validUntil < day,
    }
  })

  // counts per type for the tabs and the overview (before the type filter)
  const monthStart = day.slice(0, 7)
  const everyCounted = everyKind.filter((r) => !r.is_void && !r.is_hidden)
  const byKind = Object.fromEntries((['invoice', 'quotation', 'delivery_note', 'technical_report', 'agreement'] as const).map((k) => {
    const list = everyCounted.filter((r) => r.document_kind === k)
    return [k, {
      count: list.length,
      total: list.reduce((n, r) => n + r.total, 0),
      due: list.reduce((n, r) => n + r.due, 0),
      thisMonth: list.filter((r) => String(r.issue_date || r.created_at || '').startsWith(monthStart)).length,
    }]
  }))
  const ofKind = kind && kind !== 'all' ? everyKind.filter((r) => r.document_kind === kind) : everyKind
  // confirmed / prepared narrows the list to invoices; the invoice summary counts both before it
  const invoicesOfKind = ofKind.filter((r) => r.document_kind === 'invoice' && !r.is_void && !r.is_hidden)
  const confirmation = {
    confirmedCount: invoicesOfKind.filter((r) => r.confirmed).length,
    confirmed: invoicesOfKind.filter((r) => r.confirmed).reduce((n, r) => n + r.total, 0),
    preparedCount: invoicesOfKind.filter((r) => !r.confirmed).length,
    prepared: invoicesOfKind.filter((r) => !r.confirmed).reduce((n, r) => n + r.total, 0),
  }
  const withMoney = confirm === 'all' ? ofKind : ofKind.filter((r) => r.document_kind === 'invoice' && (confirm === 'confirmed' ? r.confirmed : !r.confirmed))
  const counted = withMoney.filter((r) => !r.is_void && !r.is_hidden)
  const money = counted.filter((r) => r.document_kind === 'invoice')
  const sum = (list: typeof counted, k: 'total' | 'paid' | 'due' | 'pieces' | 'lines') => list.reduce((n, r) => n + r[k], 0)
  const quotes = counted.filter((r) => r.document_kind === 'quotation')
  const valid = quotes.filter((r) => !r.expired)
  const notes = counted.filter((r) => r.document_kind === 'delivery_note')
  const summary = {
    count: counted.length,
    total: sum(money, 'total'),
    paid: sum(money, 'paid'),
    due: sum(money, 'due'),
    hidden: withMoney.filter((r) => r.is_hidden && !r.is_void).length,
    void: withMoney.filter((r) => r.is_void).length,
    clients: new Set(counted.map((r) => (r.client_name || '').trim().toLowerCase()).filter(Boolean)).size,
    invoices: {
      paidCount: money.filter((r) => r.total > 0 && r.due === 0).length,
      partCount: money.filter((r) => r.paid > 0 && r.due > 0).length,
      unpaidCount: money.filter((r) => r.paid === 0 && r.due > 0).length,
      overdueCount: money.filter((r) => r.due > 0 && r.due_date && String(r.due_date).slice(0, 10) < day).length,
      overdue: money.filter((r) => r.due > 0 && r.due_date && String(r.due_date).slice(0, 10) < day).reduce((n, r) => n + r.due, 0),
    },
    quotations: {
      total: sum(quotes, 'total'),
      validCount: valid.length, valid: sum(valid, 'total'),
      expiredCount: quotes.length - valid.length, expired: sum(quotes, 'total') - sum(valid, 'total'),
      expiringSoon: valid.filter((r) => r.valid_until && r.valid_until <= new Date(Date.now() + 7 * 86400_000 + 3 * 3600_000).toISOString().slice(0, 10)).length,
    },
    deliveryNotes: { total: sum(notes, 'total'), lines: sum(notes, 'lines'), pieces: sum(notes, 'pieces') },
    byKind,
    confirmation,
  }

  const rows = status === 'void' ? withMoney.filter((r) => r.is_void)
    : status === 'hidden' ? withMoney.filter((r) => r.is_hidden && !r.is_void)
    : status === 'owed' ? counted.filter((r) => r.due > 0)
    : status === 'paid' ? counted.filter((r) => r.document_kind === 'invoice' && r.total > 0 && r.due === 0)
    : status === 'valid' ? counted.filter((r) => r.document_kind === 'quotation' && !r.expired)
    : status === 'expired' ? counted.filter((r) => r.document_kind === 'quotation' && r.expired)
    : withMoney.filter((r) => !r.is_void && !r.is_hidden)
  const total = rows.length
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE)
  // staff keep each document's own total (they make documents) but never paid / owed amounts or the money summary
  return adminJson({ documents: staff ? blankMoney(pageRows, ['total', 'grand_total', 'tax_amount', 'subtotal']) : pageRows, total, page, pageSize: PAGE, summary: staff ? blankMoney(summary) : summary })
})
