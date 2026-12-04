import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { honicSellerIds } from '@/lib/honic'
import { refreshProductPages } from '@/lib/variants'
import { tzDay, type CounterPaid, type Sale } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Row = {
  id: string; sale_no: number; total: number; paid_via: CounterPaid; sold_by: string | null; created_at: string; voided_at: string | null; void_reason: string | null
  shop_sale_items: { product_name: string; variant_name: string | null; quantity: number; price: number }[]
}

/** GET /api/shop-sales?day=YYYY-MM-DD -> the shop's sales of one day, totals by payment, and the cash count. */
export const GET = withAdmin(async ({ db, request }) => {
  const day = request.nextUrl.searchParams.get('day') || tzDay()
  const start = new Date(`${day}T00:00:00+03:00`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(start.getTime())) return adminError('Choose a date')
  const [sales, count] = await Promise.all([
    db.from('shop_sales').select('id, sale_no, total, paid_via, sold_by, created_at, voided_at, void_reason, shop_sale_items(product_name, variant_name, quantity, price)')
      .gte('created_at', start.toISOString()).lt('created_at', new Date(start.getTime() + 864e5).toISOString()).order('sale_no', { ascending: false }),
    db.from('shop_cash_counts').select('expected, counted, note, updated_at').eq('day', day).maybeSingle(),
  ])
  if (sales.error || count.error) return adminError('Could not load the shop sales', 500)
  const rows = sales.data as unknown as Row[]
  const people = [...new Set(rows.map((r) => r.sold_by).filter((x): x is string => !!x))]
  const { data: names } = people.length ? await db.from('profiles').select('id, full_name').in('id', people) : { data: [] }
  const nameOf = new Map((names || []).map((n) => [n.id as string, (n.full_name as string) || '']))
  const totals = { all: 0, cash: 0, mobile_money: 0, bank: 0 }
  for (const r of rows) if (!r.voided_at) { totals.all += Number(r.total); totals[r.paid_via] += Number(r.total) }
  return adminJson({
    day, totals, count: count.data,
    sales: rows.map((r): Sale => ({
      id: r.id, no: r.sale_no, total: Number(r.total), paidVia: r.paid_via, at: r.created_at, by: nameOf.get(r.sold_by || '') || '', voided: !!r.voided_at, voidReason: r.void_reason,
      items: r.shop_sale_items.map((i) => ({ name: i.product_name, variant: i.variant_name, quantity: i.quantity, price: Number(i.price) })),
    })),
  })
})

const Body = z.object({
  id: z.string().uuid(), // made by the till: sending the same sale again never sells twice
  paid_via: z.enum(['cash', 'mobile_money', 'bank']),
  allow_short: z.boolean().optional(),
  items: z.array(z.object({
    product_id: z.number().int().positive(), variant_id: z.number().int().positive().nullable(),
    quantity: z.number().int().min(1).max(100_000), price: z.number().int().min(0).max(1_000_000_000),
  })).min(1, 'Add a product first').max(100),
})

/** POST /api/shop-sales -> one shop sale: saved and taken from stock together. 409 + short when the count is too low. */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  const { data, error } = await db.rpc('shop_sale', { p_id: b!.id, p_items: b!.items, p_paid_via: b!.paid_via, p_allow_short: !!b!.allow_short, p_own: honicSellerIds(), p_by: user.id })
  if (error) {
    if (error.code !== 'P0001') { console.error('[shop sale]', error.message); return adminError('Could not save the sale. Nothing was sold; try again.', 500) }
    // not enough counted: the till asks "sell anyway?" (a normal answer, not an error, so it can carry the reason)
    if (error.hint === 'SHORT') return adminJson({ short: error.message })
    return adminError(error.message)
  }
  const r = data as { sale_no: number; total: number; sold_out: number[] }
  await audit('SHOP_SALE', { resourceType: 'shop_sale', resourceId: `S-${r.sale_no}`, total: r.total, paid_via: b!.paid_via })
  // sold out: the website must stop offering it straight away
  for (const id of new Set(r.sold_out)) await refreshProductPages(db, id).catch(() => null)
  return adminJson({ no: r.sale_no, total: Number(r.total) })
})
