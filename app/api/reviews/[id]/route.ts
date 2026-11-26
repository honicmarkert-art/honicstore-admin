import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }

/** DELETE /api/reviews/[id] -> remove a review (spam, abuse, personal data). Ratings are recounted by a database trigger. */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  if (!/^[0-9a-f-]{36}$/i.test(params.id) && !/^\d+$/.test(params.id)) return adminError('Not found', 404)
  const { data, error } = await db.from('product_reviews').delete().eq('id', params.id).select('product_id').maybeSingle()
  if (error) return adminError('Could not remove the review', 500)
  await audit('REVIEW_REMOVED', { resourceType: 'review', resourceId: params.id })
  if (data?.product_id) revalidateShop(`/products/${data.product_id}`)
  return adminJson({ ok: true })
})
