import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { tzDay } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/shop-sales/cash-count { counted, note } -> close today: cash counted against today's cash sales. Counting again replaces it. */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, z.object({ counted: z.number().int().min(0).max(1_000_000_000), note: z.string().trim().max(300).optional() }))
  if (err) return err
  const day = tzDay()
  const { data, error } = await db.from('shop_sales').select('total').eq('paid_via', 'cash').is('voided_at', null).gte('created_at', new Date(`${day}T00:00:00+03:00`).toISOString())
  if (error) return adminError('Could not add up the cash sales', 500)
  const expected = data.reduce((n, r) => n + Number(r.total), 0)
  const saved = await db.from('shop_cash_counts').upsert({ day, expected, counted: b!.counted, note: b!.note || null, counted_by: user.id, updated_at: new Date().toISOString() })
  if (saved.error) return adminError('Could not save the count', 500)
  await audit('SHOP_CASH_COUNTED', { resourceType: 'shop_cash_count', resourceId: day, expected, counted: b!.counted })
  return adminJson({ ok: true })
})
