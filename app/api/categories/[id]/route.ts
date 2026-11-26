import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { CategoryInput, slugify } from '@/lib/product-schema'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const uuid = /^[0-9a-f-]{36}$/i

/** PATCH /api/categories/[id] */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit }) => {
  if (!uuid.test(params.id)) return adminError('Not found', 404)
  const [b, err] = await readBody(request, CategoryInput.partial())
  if (err) return err
  if (b!.parent_id === params.id) return adminError('A category cannot be its own parent')
  const patch: Record<string, unknown> = { ...b!, updated_at: new Date().toISOString() }
  if (b!.name) patch.slug = slugify(b!.name)
  const { error } = await db.from('categories').update(patch).eq('id', params.id)
  if (error) return adminError('Could not save the category', 500)
  if (b!.name) await db.from('products').update({ category: b!.name }).eq('category_id', params.id) // keep the shop's category name in step
  await audit('CATEGORY_UPDATED', { resourceType: 'category', resourceId: params.id, fields: Object.keys(b!) })
  revalidateShop('/categories'); revalidateShop('/products')
  return adminJson({ ok: true })
})

/** DELETE /api/categories/[id] -> only when no products or sub-categories use it. */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  if (!uuid.test(params.id)) return adminError('Not found', 404)
  const [{ count: prods }, { count: kids }] = await Promise.all([
    db.from('products').select('id', { count: 'exact', head: true }).eq('category_id', params.id),
    db.from('categories').select('id', { count: 'exact', head: true }).eq('parent_id', params.id),
  ])
  if ((prods || 0) > 0 || (kids || 0) > 0) return adminError(`Move its ${prods || 0} products and ${kids || 0} sub-categories first, or switch it off instead.`, 409)
  const { error } = await db.from('categories').delete().eq('id', params.id)
  if (error) return adminError('Could not delete the category', 500)
  await audit('CATEGORY_DELETED', { resourceType: 'category', resourceId: params.id })
  revalidateShop('/categories')
  return adminJson({ ok: true })
})
