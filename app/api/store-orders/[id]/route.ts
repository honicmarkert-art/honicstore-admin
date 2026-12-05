import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Body = z.object({ action: z.enum(['handed', 'remove', 'drop']), index: z.number().int().min(0).optional() })

/**
 * PATCH /api/store-orders/[id] {action}
 *   handed: paid by phone, the goods were given at the counter (it leaves the list)
 *   remove: not paid and the customer left; the order is cancelled
 *   drop:   an item the customer asked for that the shop does not have (requests[index]) leaves the order
 */
export const PATCH = withAdmin<{ id: string }>(async ({ db, params, request, user, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return adminError('Order not found', 404)
  const { data: s } = await db.from('store_orders').select('no, handed_at, removed_at, requests, orders(payment_status, order_number, clickpesa_transaction_id, created_at)').eq('order_id', params.id).maybeSingle()
  const o = s?.orders as unknown as { payment_status: string; order_number: string; clickpesa_transaction_id: string | null; created_at: string } | null
  if (!s || !o) return adminError('Order not found', 404)
  const paid = o.payment_status === 'paid'
  const now = new Date().toISOString()

  if (b!.action === 'drop') {
    const requests = (s.requests || []) as unknown[]
    if (b!.index == null || !requests[b!.index]) return adminError('Already removed. Refresh the page.', 409)
    await db.from('store_orders').update({ requests: requests.filter((_, i) => i !== b!.index) }).eq('order_id', params.id)
    return adminJson({ ok: true })
  }
  if (b!.action === 'handed') {
    if (!paid) return adminError('This order is not paid yet. Open it at the counter to take the money.')
    if (!s.handed_at) await db.from('store_orders').update({ handed_at: now, handed_by: user.id }).eq('order_id', params.id)
  } else {
    if (paid) return adminError('This order is paid: hand the goods over instead.')
    // a payment request sent in the last 10 minutes may still be approved: cancelling now would take money for nothing
    if (o.payment_status === 'pending' && o.clickpesa_transaction_id && Date.now() - new Date(o.created_at).getTime() < 10 * 60_000) return adminError('The customer is paying by phone right now. Wait a few minutes, or ask them.')
    if (!s.removed_at) {
      const { error } = await db.from('store_orders').update({ removed_at: now, removed_by: user.id }).eq('order_id', params.id)
      if (error) return adminError('Could not remove it', 500)
      await db.from('orders').update({ status: 'cancelled', failure_reason: 'Ordered in the shop, left without paying', updated_at: now }).eq('id', params.id).neq('payment_status', 'paid')
    }
  }
  await audit(b!.action === 'handed' ? 'STORE_ORDER_HANDED' : 'STORE_ORDER_REMOVED', { resourceType: 'order', resourceId: `C-${s.no} ${o.order_number}` })
  return adminJson({ ok: true })
})
