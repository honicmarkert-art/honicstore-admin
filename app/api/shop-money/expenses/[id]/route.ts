import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** DELETE /api/shop-money/expenses/[id] { reason } -> cancel an expense (owners only; it stays in the list, crossed out). */
export const DELETE = withAdmin<{ id: string }>(async ({ db, params, request, user, audit }) => {
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return adminError('Expense not found', 404)
  const [b, err] = await readBody(request, z.object({ reason: z.string().trim().min(3, 'Say why it is cancelled').max(300) }))
  if (err) return err
  const { data, error } = await db.from('shop_expenses').update({ voided_at: new Date().toISOString(), voided_by: user.id, void_reason: b!.reason }).eq('id', params.id).is('voided_at', null).select('id').maybeSingle()
  if (error) return adminError('Could not cancel the expense', 500)
  if (!data) return adminError('Already cancelled or not found', 404)
  await audit('SHOP_EXPENSE_CANCELLED', { resourceType: 'shop_expense', resourceId: params.id, reason: b!.reason })
  return adminJson({ ok: true, note: 'Stock added with this expense is not taken back automatically: adjust it in Stock if needed.' })
})
