import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { sendOrderCancellationEmail } from '@/lib/user-email-service'
import { adjustOrderStock } from '@/lib/paid-order'
import { logger } from '@/lib/logger'
import { z } from '@/lib/zod'
import { sendUtility, orderButton } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const uuid = /^[0-9a-f-]{36}$/i

/** GET /api/orders/[id] -> everything about one order. */
export const GET = withAdmin<P>(async ({ db, params, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  if (!uuid.test(params.id)) return adminError('Order not found', 404)
  const { data: o } = await db.from('orders').select('*').eq('id', params.id).maybeSingle()
  if (!o) return adminError('Order not found', 404)
  const [items, conf, history, notes] = await Promise.all([
    db.from('order_items').select('id, product_id, product_name, variant_name, quantity, price, total_price').eq('order_id', o.id),
    db.from('confirmed_orders').select('id, status, confirmed_at, confirmed_by').eq('order_id', o.id).maybeSingle(),
    db.from('order_status_history').select('status, description, created_at').eq('order_id', o.id).order('created_at', { ascending: true }),
    db.from('order_notifications').select('kind, channel, sent_at').eq('order_number', o.order_number),
  ])
  const confItems = conf.data ? (await db.from('confirmed_order_items').select('id, product_name, quantity, status, tracking_number').eq('confirmed_order_id', conf.data.id)).data || [] : []
  let accountEmail: string | null = null
  if (o.user_id) { try { accountEmail = (await db.auth.admin.getUserById(o.user_id)).data.user?.email || null } catch { /* ignore */ } }
  const phone = String((o.shipping_address as { phone?: string } | null)?.phone || '').replace(/\D/g, '')
  const wa = phone ? (await db.from('whatsapp_contacts').select('updates_opt_in, marketing_opt_in').eq('phone', phone.startsWith('255') ? phone : `255${phone.replace(/^0/, '')}`).maybeSingle()).data : null
  const body = { order: o, items: items.data || [], confirmed: conf.data, confirmedItems: confItems, history: history.data || [], messages: notes.data || [], accountEmail, whatsapp: wa }
  return adminJson(staff ? blankMoney(body) : body)
})

const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }),
  z.object({ action: z.literal('status'), status: z.enum(['shipped', 'ready_for_pickup', 'delivered', 'picked_up']), tracking: z.string().trim().max(80).optional() }),
  z.object({ action: z.literal('cancel'), reason: z.string().trim().min(3, 'Give a short reason').max(300) }),
  // Buy from China: shipping priced after weighing (pending_quote -> quoted -> paid, collected on arrival)
  z.object({ action: z.literal('freight_quote'), amount: z.number().int().min(0).max(1_000_000_000), note: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal('freight_paid'), reference: z.string().trim().min(2, 'Enter how it was paid (transaction ID or receipt)').max(80) }),
  z.object({ action: z.literal('refund'), reference: z.string().trim().min(4, 'Enter the transaction ID of the refund').max(80), amount: z.number().positive().optional() }),
])

/** Order of steps. Status may only move forward; nothing changes after a cancel. */
const RANK: Record<string, number> = { confirmed: 0, shipped: 1, ready_for_pickup: 1, delivered: 2, picked_up: 2 }
const DONE = new Set(['delivered', 'picked_up'])

/** POST /api/orders/[id] { action: confirm | status | cancel } */
export const POST = withAdmin<P>(async ({ db, params, request, user, profile, audit }) => {
  if (!uuid.test(params.id)) return adminError('Order not found', 404)
  const [body, err] = await readBody(request, Action)
  if (err) return err
  const { data: o } = await db.from('orders').select('*').eq('id', params.id).maybeSingle()
  if (!o) return adminError('Order not found', 404)
  const { data: conf } = await db.from('confirmed_orders').select('id, status').eq('order_id', o.id).maybeSingle()
  const now = new Date().toISOString()
  const fail = (what: string, e: { message?: string } | null) => {
    logger.error(`[admin order ${o.order_number}] ${what}:`, e?.message)
    return adminError(`Could not ${what}. Nothing was sent to the customer; please try again.`, 500)
  }
  const raced = () => adminError('Someone else just changed this order. Refresh and check.', 409)

  if (body!.action === 'confirm') {
    if (o.payment_status !== 'paid') return adminError('Only paid orders can be confirmed.')
    if (o.status === 'cancelled') return adminError('This order is cancelled.')
    if (conf) return adminError('Already confirmed.', 409)
    // claim the order first (compare-and-swap on its current status): a double click or a second
    // admin gets 0 rows back and stops here, so the order is never confirmed twice
    const { data: claimed, error: claimErr } = await db.from('orders')
      .update({ status: 'confirmed', confirmation_status: 'confirmed', updated_at: now })
      .eq('id', o.id).eq('status', o.status).select('id')
    if (claimErr) return fail('confirm the order', claimErr)
    if (!claimed?.length) return raced()
    const undo = () => db.from('orders').update({ status: o.status, confirmation_status: o.confirmation_status ?? null, updated_at: now }).eq('id', o.id)
    const { data: c, error } = await db.from('confirmed_orders').insert({
      order_id: o.id, order_number: o.order_number, reference_id: o.reference_id, pickup_id: o.pickup_id, user_id: o.user_id,
      shipping_address: o.shipping_address, billing_address: o.billing_address, delivery_option: o.delivery_option || 'shipping',
      total_amount: o.total_amount, payment_method: o.payment_method || 'snippe', payment_status: 'paid', status: 'confirmed',
      confirmed_by: user.id, confirmed_at: now,
    }).select('id').single()
    if (error || !c) { await undo(); return fail('confirm the order', error) }
    const { data: items, error: itemsErr } = await db.from('order_items')
      .select('product_id, product_name, variant_id, variant_name, quantity, price, total_price, tracking_number').eq('order_id', o.id)
    const ins = !itemsErr && items?.length
      ? await db.from('confirmed_order_items').insert(items.map((i) => ({ ...i, confirmed_order_id: c.id, status: 'confirmed' })))
      : { error: itemsErr }
    if (ins.error) { await db.from('confirmed_orders').delete().eq('id', c.id); await undo(); return fail('copy the order items', ins.error) }
    await audit('ORDER_CONFIRMED', { resourceType: 'order', resourceId: o.order_number })
    return adminJson({ ok: true })
  }

  if (body!.action === 'status') {
    if (o.status === 'cancelled' || conf?.status === 'cancelled') return adminError('This order is cancelled.')
    if (!conf) return adminError('Confirm the order first.')
    const pickup = o.delivery_option === 'pickup'
    const s = body!.status
    if (pickup && s === 'shipped') return adminError('Pickup orders go to "Ready for pickup", not "Shipped".')
    if (!pickup && (s === 'ready_for_pickup' || s === 'picked_up')) return adminError('Delivery orders use "Shipped" and "Delivered".')
    const current = String(conf.status || 'confirmed')
    if ((RANK[s] ?? 0) <= (RANK[current] ?? 0)) {
      return adminError(current === s ? `Already ${s.replace(/_/g, ' ')}.` : `This order is already ${current.replace(/_/g, ' ')}; status only moves forward.`, 409)
    }
    const itemStatus = s === 'ready_for_pickup' ? 'delivered' : s // a pickup item "delivered" = at our store
    const tracking = body!.tracking || null
    // items first, then the order row whose change fires the customer message (WhatsApp / SMS / email);
    // the compare-and-swap on the current status stops two clicks from sending the message twice
    const a = await db.from('confirmed_order_items').update({ status: itemStatus, ...(tracking ? { tracking_number: tracking } : {}) }).eq('confirmed_order_id', conf.id)
    if (a.error) return fail('update the items', a.error)
    const b = await db.from('confirmed_orders').update({ status: s }).eq('id', conf.id).eq('status', current).select('id')
    if (b.error) return fail('update the order', b.error)
    if (!b.data?.length) return raced()
    const c = await db.from('orders').update({ status: s, ...(tracking ? { tracking_number: tracking } : {}), updated_at: now }).eq('id', o.id)
    if (c.error) logger.error(`[admin order ${o.order_number}] orders row status:`, c.error.message)
    await audit('ORDER_STATUS', { resourceType: 'order', resourceId: o.order_number, status: s, tracking })
    return adminJson({ ok: true })
  }

  if (body!.action === 'freight_quote') {
    if (!['pending_quote', 'quoted'].includes(String(o.import_freight_status))) return adminError('This order has no China shipping waiting for a price.')
    const details = { ...(o.import_freight_details || {}), quoteNote: body!.note || null, quotedAt: now, quotedBy: user.id }
    const { data: done, error } = await db.from('orders')
      .update({ import_freight_status: 'quoted', import_freight_quote_tzs: body!.amount, import_freight_details: details, import_freight_updated_at: now, updated_at: now })
      .eq('id', o.id).in('import_freight_status', ['pending_quote', 'quoted']).select('id')
    if (error) return fail('save the shipping price', error)
    if (!done?.length) return raced()
    await audit('ORDER_FREIGHT_QUOTED', { resourceType: 'order', resourceId: o.order_number, amount: body!.amount, mode: o.import_freight_mode })
    // tell the customer the price (WhatsApp, if they ticked order updates); never blocks saving
    const addr = (o.shipping_address || o.billing_address || {}) as { phone?: string; fullName?: string; full_name?: string }
    const first = String(addr.fullName || addr.full_name || '').trim().split(/\s+/)[0] || 'Mteja'
    const mode = o.import_freight_mode === 'sea' ? 'meli / sea' : 'ndege / air'
    const wa = await sendUtility('import_shipping_price', addr.phone, {
      params: [first, String(o.order_number), `TSh ${Math.round(body!.amount).toLocaleString('en-US')}`, mode],
      button: orderButton(String(o.reference_id || '')), ref: String(o.order_number),
    }).catch(() => ({ ok: false }))
    return adminJson({ ok: true, whatsapp: wa.ok })
  }
  if (body!.action === 'freight_paid') {
    if (o.import_freight_status !== 'quoted') return adminError('Set the shipping price first.')
    const { data: done, error } = await db.from('orders')
      .update({ import_freight_status: 'paid', import_freight_reference: body!.reference, import_freight_updated_at: now, updated_at: now })
      .eq('id', o.id).eq('import_freight_status', 'quoted').select('id')
    if (error) return fail('record the shipping payment', error)
    if (!done?.length) return raced()
    await audit('ORDER_FREIGHT_PAID', { resourceType: 'order', resourceId: o.order_number, amount: o.import_freight_quote_tzs, reference: body!.reference })
    return adminJson({ ok: true })
  }

  if (body!.action === 'refund') {
    if (profile.role !== 'owner') return adminError('Only an owner can record refunds.', 403)
    if (o.status !== 'cancelled' || o.payment_status !== 'paid') return adminError('Only cancelled paid orders are refunded.')
    if (o.refund_status === 'paid') return adminError('The refund was already recorded.', 409)
    const amount = Math.round(body!.amount ?? Number(o.refund_amount ?? o.total_amount))
    if (!(amount > 0 && amount <= Number(o.total_amount))) return adminError('The refund must be between TSh 1 and the order total.')
    // the filter on refund_status makes a double click record it only once
    const { data: done, error } = await db.from('orders')
      .update({ refund_status: 'paid', refund_amount: amount, refund_reference: body!.reference, refunded_at: now, refunded_by: user.id, updated_at: now })
      .eq('id', o.id).or('refund_status.is.null,refund_status.eq.due').select('id')
    if (error) return fail('record the refund', error)
    if (!done?.length) return raced()
    await audit('ORDER_REFUNDED', { resourceType: 'order', resourceId: o.order_number, amount, reference: body!.reference })
    return adminJson({ ok: true })
  }

  // cancel
  if (o.status === 'cancelled') return adminError('Already cancelled.', 409)
  if (DONE.has(String(conf?.status || o.status))) {
    return adminError('This order was already handed to the customer. Handle it as a return instead of cancelling.', 409)
  }
  const reason = body!.reason
  const { data: claimed, error: cErr } = await db.from('orders')
    .update({ status: 'cancelled', failure_reason: reason, updated_at: now, ...(o.payment_status === 'paid' ? { refund_status: 'due', refund_amount: o.total_amount } : {}) })
    .eq('id', o.id).eq('status', o.status).select('id')
  if (cErr) return fail('cancel the order', cErr)
  if (!claimed?.length) return raced()
  if (conf) {
    await db.from('confirmed_order_items').update({ status: 'cancelled' }).eq('confirmed_order_id', conf.id)
    await db.from('confirmed_orders').update({ status: 'cancelled' }).eq('id', conf.id)
  }
  const paid = o.payment_status === 'paid'
  // stock was taken when the order was paid: put it back (exactly once, thanks to the claim above)
  if (paid) await adjustOrderStock(db, o.id, 1).catch((e) => logger.error(`[admin order ${o.order_number}] restock:`, e instanceof Error ? e.message : e))
  const ship = (o.shipping_address || {}) as { email?: string }
  let email = ship.email || ''
  if (o.user_id) { try { email = (await db.auth.admin.getUserById(o.user_id)).data.user?.email || email } catch { /* ignore */ } }
  if (email) {
    await sendOrderCancellationEmail(email, {
      orderNumber: o.order_number, cancellationReason: reason,
      refundAmount: paid ? Number(o.total_amount) : undefined, refundMethod: paid ? 'the mobile money number used to pay' : undefined,
    }).catch(() => null)
  }
  await audit('ORDER_CANCELLED', { resourceType: 'order', resourceId: o.order_number, reason, paid, restocked: paid })
  return adminJson({ ok: true, refundNeeded: paid })
})
