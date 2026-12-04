import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** DELETE /api/shop-money/expenses/[id] { reason } -> cancel an expense (owners only; it stays in the list, crossed out). */
export const DELETE = withAdmin<{ id: string }>(async ({ db, params, request, user, audit }) => {
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return adminError('Expense not found', 404)
  const [b, err] = await readBody(request, z.object({ reason: z.string().trim().min(3, 'Say why it is cancelled').max(300) }))
  if (err) return err
  const { data, error } = await db.rpc('shop_expense_void', { p_id: params.id, p_reason: b!.reason, p_by: user.id })
  if (error) return adminError('Could not cancel the expense', 500)
  if (data === 'gone') return adminError('Already cancelled or not found', 404)
  await audit('SHOP_EXPENSE_CANCELLED', { resourceType: 'shop_expense', resourceId: params.id, reason: b!.reason })
  return adminJson({ ok: true, note: data === 'check' ? 'Cancelled. Some of this stock was sold or changed since: check the product\'s stock and buying price.' : 'Cancelled.' })
})
