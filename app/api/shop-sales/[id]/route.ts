import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** DELETE /api/shop-sales/[id] { reason } -> cancel a shop sale; its pieces go back to stock (owners only). */
export const DELETE = withAdmin<{ id: string }>(async ({ db, params, request, user, audit }) => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(params.id)) return adminError('Sale not found', 404)
  const [b, err] = await readBody(request, z.object({ reason: z.string().trim().min(3, 'Say why it is cancelled').max(300) }))
  if (err) return err
  const { data, error } = await db.rpc('shop_sale_void', { p_id: params.id, p_reason: b!.reason, p_by: user.id })
  if (error) return error.code === 'P0001' ? adminError(error.message, 409) : adminError('Could not cancel the sale', 500)
  if (!data) return adminError('Already cancelled or not found', 404)
  await audit('SHOP_SALE_CANCELLED', { resourceType: 'shop_sale', resourceId: params.id, reason: b!.reason })
  return adminJson({ ok: true })
})
