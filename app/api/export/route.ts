import { NextResponse } from 'next/server'
import { withAdmin, adminError } from '@/lib/route'
import { monthlySummary, toCsv } from '@/lib/reports'
import { KIND_LABEL, isKind } from '@/lib/documents'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * GET /api/export?type=orders|documents|payouts|monthly&from=YYYY-MM-DD&to=YYYY-MM-DD -> CSV file for
 * Excel / accounting (owners only; every download is in the security log).
 */
const day = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null)
const date = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10) : '')

export const GET = withAdmin(async ({ db, request, audit }) => {
  const sp = request.nextUrl.searchParams
  const type = sp.get('type') || ''
  const from = day(sp.get('from'))
  const to = day(sp.get('to'))
  const fromIso = from ? new Date(`${from}T00:00:00+03:00`).toISOString() : null
  const toIso = to ? new Date(`${to}T23:59:59.999+03:00`).toISOString() : null
  let csv = ''

  if (type === 'orders') {
    let q = db.from('orders').select('order_number, created_at, payment_timestamp, shipping_address, delivery_option, total_amount, payment_status, status, refund_status, refund_amount, refund_reference, refunded_at, promotion_code').order('created_at', { ascending: true }).limit(20000)
    if (fromIso) q = q.gte('created_at', fromIso)
    if (toIso) q = q.lte('created_at', toIso)
    const { data, error } = await q
    if (error) return adminError('Could not export orders', 500)
    csv = toCsv(
      ['Order', 'Placed', 'Paid on', 'Customer', 'Phone', 'Email', 'TIN', 'Delivery', 'Total (TSh)', 'Payment', 'Status', 'Coupon', 'Refund', 'Refund (TSh)', 'Refund transaction', 'Refunded on'],
      (data || []).map((o) => {
        const a = (o.shipping_address || {}) as Record<string, string>
        return [o.order_number, date(o.created_at), o.payment_status === 'paid' ? date(o.payment_timestamp || o.created_at) : '', a.fullName, a.phone, a.email, a.tin, o.delivery_option === 'pickup' ? 'Pickup' : 'Delivery', Number(o.total_amount) || 0, o.payment_status, o.status, o.promotion_code, o.refund_status, o.refund_amount, o.refund_reference, date(o.refunded_at)]
      }),
    )
  } else if (type === 'documents') {
    let q = db.from('invoices').select('id, invoice_number, document_kind, dashboard_scope, client_name, issue_date, due_date, grand_total, is_void, is_hidden, created_at').eq('is_usage_record', false).order('created_at', { ascending: true }).limit(20000)
    if (from) q = q.gte('created_at', fromIso!)
    if (to) q = q.lte('created_at', toIso!)
    const kind = sp.get('kind')
    if (kind && isKind(kind)) q = q.eq('document_kind', kind)
    const { data, error } = await q
    if (error) return adminError('Could not export documents', 500)
    const ids = (data || []).map((d) => d.id as string)
    const paid = new Map<string, number>()
    for (let i = 0; i < ids.length; i += 300) {
      const { data: p } = await db.from('document_payments').select('invoice_id, amount').in('invoice_id', ids.slice(i, i + 300))
      for (const x of p || []) paid.set(x.invoice_id as string, (paid.get(x.invoice_id as string) || 0) + Number(x.amount || 0))
    }
    csv = toCsv(
      ['Number', 'Type', 'Shop or projects', 'Client', 'Issue date', 'Due date', 'Total (TSh)', 'Paid (TSh)', 'Owed (TSh)', 'State'],
      (data || []).map((d) => {
        const total = Number(d.grand_total) || 0
        const isInv = d.document_kind === 'invoice'
        const p = isInv ? Math.min(total, paid.get(d.id as string) || 0) : 0
        return [d.invoice_number, isKind(d.document_kind) ? KIND_LABEL[d.document_kind] : d.document_kind, d.dashboard_scope === 'project' ? 'Honic Projects' : 'Shop', d.client_name, d.issue_date || date(d.created_at), d.due_date, isInv ? total : '', isInv ? p : '', isInv && !d.is_void ? Math.max(0, total - p) : '', d.is_void ? 'Void' : d.is_hidden ? 'Hidden' : 'Active']
      }),
    )
  } else if (type === 'payouts') {
    let q = db.from('supplier_payouts').select('paid_at, supplier_id, amount, method, reference, note').order('paid_at', { ascending: true }).limit(20000)
    if (fromIso) q = q.gte('paid_at', fromIso)
    if (toIso) q = q.lte('paid_at', toIso)
    const { data, error } = await q
    if (error) return adminError('Could not export payouts', 500)
    const sellerIds = [...new Set((data || []).map((p) => p.supplier_id as string))]
    const { data: people } = sellerIds.length ? await db.from('profiles').select('id, company_name, full_name').in('id', sellerIds) : { data: [] }
    const name = new Map((people || []).map((p) => [p.id as string, p.company_name || p.full_name || 'Seller']))
    csv = toCsv(['Sent on', 'Seller', 'Amount (TSh)', 'Method', 'Transaction', 'Note'],
      (data || []).map((p) => [date(p.paid_at), name.get(p.supplier_id as string) || p.supplier_id, Number(p.amount) || 0, p.method, p.reference, p.note]))
  } else if (type === 'monthly') {
    const rows = await monthlySummary(db, Math.min(36, Math.max(1, Number(sp.get('months')) || 12)))
    csv = toCsv(['Month', 'Paid orders', 'Shop sales (TSh)', 'Refunds sent (TSh)', 'Sales after refunds (TSh)', 'Commission earned (TSh)', 'Payouts sent (TSh)', 'Invoiced (TSh)', 'Invoice payments received (TSh)'],
      rows.map((r) => [r.month, r.orders, r.sales, r.refunds, r.net, r.commission, r.payouts, r.invoiced, r.received]))
  } else {
    return adminError('Choose orders, documents, payouts or monthly')
  }

  await audit('DATA_EXPORTED', { resourceType: 'export', resourceId: type, from, to })
  const name = `honic-${type}${from ? `-${from}` : ''}${to ? `-to-${to}` : ''}.csv`
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } })
})
