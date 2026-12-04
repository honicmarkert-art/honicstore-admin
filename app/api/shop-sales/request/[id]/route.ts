import { withAdmin, adminJson, adminError } from '@/lib/route'
import { paymentStatus } from '@/lib/shop-pay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/** GET /api/shop-sales/request/[id] -> has the customer approved the payment request? */
export const GET = withAdmin<{ id: string }>(async ({ db, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return adminError('Order not found', 404)
  const { data: o } = await db.from('orders').select('reference_id, payment_status').eq('id', params.id).maybeSingle()
  if (!o) return adminError('Order not found', 404)
  const s = o.payment_status === 'paid' ? { paymentStatus: 'paid' as const } : await paymentStatus(o.reference_id)
  if (s.paymentStatus !== 'paid') return adminJson({ status: s.paymentStatus || 'pending', reason: 'failureReason' in s ? s.failureReason : undefined })
  const { data: sale } = await db.from('shop_sales').select('sale_no, total').eq('order_id', params.id).is('voided_at', null).maybeSingle()
  return adminJson({ status: 'paid', no: sale?.sale_no, total: Number(sale?.total) || 0 })
})
