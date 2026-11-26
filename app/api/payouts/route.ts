import { earnings, ledger } from '@/lib/payouts'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Seller payouts.
 *  GET  /api/payouts               -> every seller: sales from completed orders, commission, what Honic
 *                                     owes them, what was already paid, and their payout account
 *  GET  /api/payouts?seller=<id>   -> one seller's payout history and the completed items it is based on
 *  POST /api/payouts { supplier_id, amount, method, reference, note? } -> record a payout that was sent
 *
 * Earnings are counted only from orders the customer has received (delivered / picked up), never
 * from cancelled items. Each item keeps the seller and plan commission rate (percent) recorded when the
 * order was confirmed, so later plan changes never change past earnings; items from before that record
 * fall back to the seller's current plan rate.
 */
export const GET = withAdmin(async ({ db, request }) => {
  const sellerId = request.nextUrl.searchParams.get('seller') || undefined
  if (sellerId && !/^[0-9a-f-]{36}$/i.test(sellerId)) return adminError('Not found', 404)
  const L = await ledger(db, sellerId)

  const rows = L.sellers.map((s) => {
    const { p, currentRate: rate, mine, gross, net } = earnings(L, s)
    const paidRows = L.paid.filter((x) => x.supplier_id === s.id)
    const paidTotal = paidRows.reduce((sum, x) => sum + Number(x.amount || 0), 0)
    const acc = L.accounts.filter((a) => a.supplier_id === s.id).sort((a, b) => Number(b.is_default) - Number(a.is_default))[0] || null
    return {
      id: s.id, name: s.company_name || s.full_name || 'Seller', phone: s.phone, email: s.email,
      plan: p?.name || null, commissionRate: rate, gross, commission: gross - net, net, paid: paidTotal, due: Math.max(0, net - paidTotal),
      items: mine.length, lastPaidAt: paidRows.map((x) => x.paid_at as string).sort().pop() || null, account: acc,
      ...(sellerId ? {
        history: paidRows,
        sales: mine.map((x) => ({ order: L.orders.get(x.confirmed_order_id)?.order_number, product: x.product_name, quantity: x.quantity, total: Number(x.total_price), rate: Number(x.commission_rate ?? rate), completedAt: L.orders.get(x.confirmed_order_id)?.updated_at })),
      } : {}),
    }
  }).sort((a, b) => b.due - a.due || b.gross - a.gross)

  if (sellerId) return rows[0] ? adminJson({ seller: rows[0] }) : adminError('Seller not found', 404)
  return adminJson({ sellers: rows, totals: { due: rows.reduce((s, r) => s + r.due, 0), paid: rows.reduce((s, r) => s + r.paid, 0) } })
})

const Payout = z.object({
  supplier_id: z.string().uuid(),
  amount: z.number().int().positive().max(1_000_000_000),
  method: z.string().trim().min(2).max(60),
  reference: z.string().trim().min(4, 'Enter the transaction ID').max(80),
  note: z.string().trim().max(300).optional().nullable(),
})

export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Payout)
  if (err) return err
  const L = await ledger(db, b!.supplier_id)
  const s = L.sellers[0]
  if (!s) return adminError('Seller not found', 404)
  const { due } = earnings(L, s)
  if (b!.amount > due) return adminError(`That is more than Honic owes this seller (${Math.max(0, due).toLocaleString('en-US')} TSh).`)
  const { data, error } = await db.from('supplier_payouts').insert({ ...b!, note: b!.note || null, paid_by: user.id }).select('id').single()
  if (error || !data) return adminError('Could not record the payout', 500)
  await audit('PAYOUT_RECORDED', { resourceType: 'payout', resourceId: data.id, seller: s.id, amount: b!.amount, reference: b!.reference })
  return adminJson({ id: data.id })
})
