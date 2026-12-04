import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { EXPENSE_CATEGORIES, PAID_VIA } from '@/lib/shop-money'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Expense = z.object({
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date'),
  // transport of stock is saved with its products, from Product costs
  category: z.enum(Object.keys(EXPENSE_CATEGORIES).filter((k) => k !== 'stock_transport') as [string, ...string[]]),
  amount: z.number().positive('Enter the amount').max(10_000_000_000),
  paid_via: z.enum(Object.keys(PAID_VIA) as [string, ...string[]]).optional().nullable(),
  supplier: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  receipt_url: z.string().trim().url().refine((u) => u.startsWith('https://'), 'Use an https link').optional().nullable(),
  /** stock bought: which product (and option) and how many pieces; the stock goes up by that many */
  product_id: z.number().int().positive().optional().nullable(),
  variant_id: z.number().int().positive().optional().nullable(),
  quantity: z.number().int().positive().max(1_000_000).optional().nullable(),
})

/** GET /api/shop-money/expenses?month=2026-11 -> expenses (staff and owners). */
export const GET = withAdmin(async ({ db, request }) => {
  const month = request.nextUrl.searchParams.get('month') || ''
  let q = db.from('shop_expenses').select('id, spent_on, category, amount, paid_via, supplier, note, receipt_url, product_id, variant_id, quantity, created_at, voided_at, void_reason').order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(300)
  if (/^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number)
    q = q.gte('spent_on', `${month}-01`).lt('spent_on', new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10))
  }
  const { data, error } = await q
  if (error) return adminError('Could not load expenses', 500)
  const pids = [...new Set((data || []).map((e) => e.product_id).filter(Boolean))] as number[]
  const { data: ps } = pids.length ? await db.from('products').select('id, name').in('id', pids) : { data: [] }
  const names = new Map((ps || []).map((p) => [Number(p.id), p.name as string]))
  return adminJson({ expenses: (data || []).map((e) => ({ ...e, product_name: e.product_id ? names.get(Number(e.product_id)) || null : null })) })
})

/** POST /api/shop-money/expenses -> record an expense (stock bought also adds the pieces to stock). */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Expense)
  if (err) return err
  if (b!.category === 'stock' && b!.product_id && !b!.quantity) return adminError('Enter how many pieces were bought.')
  if (b!.spent_on > new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)) return adminError('The date cannot be in the future.')
  const { data, error } = await db.from('shop_expenses').insert({ ...b!, created_by: user.id }).select('id').single()
  if (error || !data) return adminError('Could not save the expense', 500)
  let stockAfter: number | null = null
  if (b!.category === 'stock' && b!.product_id && b!.quantity) {
    const unitCost = Math.round((b!.amount / b!.quantity) * 100) / 100
    const r = await db.rpc('shop_stock_change', { p_product: b!.product_id, p_variant: b!.variant_id || null, p_change: b!.quantity, p_reason: 'purchase', p_ref: `EXP-${String(data.id).slice(0, 8)}`, p_note: b!.supplier || b!.note || null, p_cost: unitCost, p_by: user.id })
    if (r.error) return adminJson({ id: data.id, warning: 'Expense saved, but the stock could not be updated. Update it in the product.' })
    stockAfter = r.data as number
  }
  await audit('SHOP_EXPENSE_ADDED', { resourceType: 'shop_expense', resourceId: data.id, category: b!.category, amount: b!.amount })
  return adminJson({ id: data.id, stockAfter })
})
