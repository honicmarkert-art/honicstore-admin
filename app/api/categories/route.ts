import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { CategoryInput, slugify } from '@/lib/product-schema'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/categories -> all categories with product counts. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: cats }, { data: prods }] = await Promise.all([
    db.from('categories').select('id, name, slug, description, parent_id, image_url, is_active, display_order').order('display_order', { ascending: true }).order('name'),
    db.from('products').select('category_id').eq('is_hidden', false),
  ])
  const counts = new Map<string, number>()
  for (const p of prods || []) if (p.category_id) counts.set(p.category_id, (counts.get(p.category_id) || 0) + 1)
  return adminJson({ categories: (cats || []).map((c) => ({ ...c, products: counts.get(c.id) || 0 })) })
})


/** POST /api/categories -> new category */
export const POST = withAdmin(async ({ db, request, audit }) => {
  const [b, err] = await readBody(request, CategoryInput)
  if (err) return err
  const { data, error } = await db.from('categories').insert({ ...b!, slug: slugify(b!.name), is_active: b!.is_active ?? true }).select('id').single()
  if (error || !data) return adminError(error?.code === '23505' ? 'A category with this name already exists' : 'Could not create the category', 500)
  await audit('CATEGORY_CREATED', { resourceType: 'category', resourceId: data.id, name: b!.name })
  revalidateShop('/categories'); revalidateShop('/products')
  return adminJson({ id: data.id })
})
