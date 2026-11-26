import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }

/** PATCH /api/coupons/[id] { is_active } -> switch a code on / off (codes are kept for records). */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit }) => {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return adminError('Not found', 404)
  const [b, err] = await readBody(request, z.object({ is_active: z.boolean() }))
  if (err) return err
  const { data, error } = await db.from('supplier_promotions').update({ is_active: b!.is_active, updated_at: new Date().toISOString() }).eq('id', params.id).select('code').maybeSingle()
  if (error || !data) return adminError('Could not update the coupon', 500)
  await audit(b!.is_active ? 'COUPON_ENABLED' : 'COUPON_DISABLED', { resourceType: 'coupon', resourceId: data.code })
  return adminJson({ ok: true })
})
