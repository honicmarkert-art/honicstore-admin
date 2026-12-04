import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { DeskItems, Extra } from '@/lib/desk-items'
import { paymentStatus, requestPayment } from '@/lib/shop-pay'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const Body = z.object({
  order_id: z.string().uuid(), items: DeskItems, extra: Extra, take_now: z.boolean(),
  phone: z.string().trim().regex(/^(\+?255|0)[67]\d{8}$/, 'Enter the customer\'s mobile money number, like 0712345678'), name: z.string().trim().max(120).optional(),
})

/** POST /api/shop-sales/request -> ask the customer's phone to pay. The payment webhook marks it paid. */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  const { data: old } = await db.from('orders').select('reference_id, clickpesa_transaction_id').eq('id', b!.order_id).maybeSingle()
  if (old?.clickpesa_transaction_id && (await paymentStatus(old.reference_id)).paymentStatus === 'paid') return adminError('The customer already paid this order by phone.', 409)
  const { data, error } = await db.rpc('desk_order', { p_order: b!.order_id, p_items: b!.items, p_extra: b!.extra, p_name: b!.name || '', p_phone: b!.phone, p_take_now: b!.take_now, p_by: user.id })
  if (error) { if (error.code === 'P0001') return adminError(error.message); console.error('[desk order]', error.message); return adminError('Could not prepare the payment. Try again.', 500) }
  const r = data as { reference: string; total: number }
  const sent = await requestPayment(r.reference, Number(r.total), b!.phone)
  if (!sent.success) return adminError(sent.error || 'Could not send the payment request.', 502)
  await audit('PAYMENT_REQUESTED', { resourceType: 'order', resourceId: b!.order_id, total: r.total })
  return adminJson({ ok: true })
})
