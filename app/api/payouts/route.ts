import { honicSellerIds } from '@/lib/honic'
import { decryptPayoutAccount } from '@/lib/payout-encryption'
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
 * from cancelled items. Commission is the seller's plan rate (percent).
 */
type Item = { product_id: number; total_price: number; status: string; confirmed_order_id: string; product_name: string; quantity: number }

async function ledger(db: Parameters<Parameters<typeof withAdmin>[0]>[0]['db'], sellerId?: string) {
  const { data: done } = await db.from('confirmed_orders').select('id, order_number, status, updated_at, confirmed_at').in('status', ['delivered', 'picked_up'])
  const orders = new Map((done || []).map((o) => [o.id as string, o]))
  const items: Item[] = []
  const ids = [...orders.keys()]
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from('confirmed_order_items').select('product_id, total_price, status, confirmed_order_id, product_name, quantity').in('confirmed_order_id', ids.slice(i, i + 200))
    items.push(...((data || []) as Item[]).filter((x) => x.status !== 'cancelled'))
  }
  const pids = [...new Set(items.map((x) => x.product_id))]
  const owner = new Map<number, string>()
  for (let i = 0; i < pids.length; i += 300) {
    const { data } = await db.from('products').select('id, supplier_id').in('id', pids.slice(i, i + 300))
    for (const p of data || []) if (p.supplier_id) owner.set(p.id as number, p.supplier_id as string)
  }
  let q = db.from('profiles').select('id, company_name, full_name, phone, email, supplier_plan_id, is_admin').eq('is_supplier', true)
  if (sellerId) q = q.eq('id', sellerId)
  const [{ data: sellers }, { data: plans }, { data: paid }, { data: accounts }] = await Promise.all([
    q,
    db.from('supplier_plans').select('id, name, commission_rate'),
    sellerId ? db.from('supplier_payouts').select('*').eq('supplier_id', sellerId).order('paid_at', { ascending: false }) : db.from('supplier_payouts').select('supplier_id, amount, paid_at'),
    db.from('supplier_payout_accounts').select('supplier_id, account_type, account_name, account_number, bank_name, mobile_provider, mobile_number, is_default, is_verified'),
  ])
  const plan = new Map((plans || []).map((p) => [p.id as string, p]))
  // Honic's own seller accounts are the store itself: Honic never owes itself a payout
  const own = honicSellerIds()
  return { orders, items, owner, sellers: (sellers || []).filter((s) => !s.is_admin && !own.includes(s.id)), plan, paid: paid || [], accounts: (accounts || []).map((a) => decryptPayoutAccount(a)) } // the shop stores account details encrypted
}

export const GET = withAdmin(async ({ db, request }) => {
  const sellerId = request.nextUrl.searchParams.get('seller') || undefined
  if (sellerId && !/^[0-9a-f-]{36}$/i.test(sellerId)) return adminError('Not found', 404)
  const L = await ledger(db, sellerId)

  const rows = L.sellers.map((s) => {
    const mine = L.items.filter((x) => L.owner.get(x.product_id) === s.id)
    const gross = mine.reduce((sum, x) => sum + Number(x.total_price || 0), 0)
    const p = s.supplier_plan_id ? L.plan.get(s.supplier_plan_id) : null
    const rate = Number(p?.commission_rate ?? 0)
    const net = Math.round(gross * (1 - rate / 100))
    const paidRows = L.paid.filter((x) => x.supplier_id === s.id)
    const paidTotal = paidRows.reduce((sum, x) => sum + Number(x.amount || 0), 0)
    const acc = L.accounts.filter((a) => a.supplier_id === s.id).sort((a, b) => Number(b.is_default) - Number(a.is_default))[0] || null
    return {
      id: s.id, name: s.company_name || s.full_name || 'Seller', phone: s.phone, email: s.email,
      plan: p?.name || null, commissionRate: rate, gross, commission: gross - net, net, paid: paidTotal, due: Math.max(0, net - paidTotal),
      items: mine.length, lastPaidAt: paidRows.map((x) => x.paid_at as string).sort().pop() || null, account: acc,
      ...(sellerId ? {
        history: paidRows,
        sales: mine.map((x) => ({ order: L.orders.get(x.confirmed_order_id)?.order_number, product: x.product_name, quantity: x.quantity, total: Number(x.total_price), completedAt: L.orders.get(x.confirmed_order_id)?.updated_at })),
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
  const gross = L.items.filter((x) => L.owner.get(x.product_id) === s.id).reduce((sum, x) => sum + Number(x.total_price || 0), 0)
  const rate = Number((s.supplier_plan_id ? L.plan.get(s.supplier_plan_id) : null)?.commission_rate ?? 0)
  const due = Math.round(gross * (1 - rate / 100)) - L.paid.reduce((sum, x) => sum + Number(x.amount || 0), 0)
  if (b!.amount > due) return adminError(`That is more than Honic owes this seller (${Math.max(0, due).toLocaleString('en-US')} TSh).`)
  const { data, error } = await db.from('supplier_payouts').insert({ ...b!, note: b!.note || null, paid_by: user.id }).select('id').single()
  if (error || !data) return adminError('Could not record the payout', 500)
  await audit('PAYOUT_RECORDED', { resourceType: 'payout', resourceId: data.id, seller: s.id, amount: b!.amount, reference: b!.reference })
  return adminJson({ id: data.id })
})
