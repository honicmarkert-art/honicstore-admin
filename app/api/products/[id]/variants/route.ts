import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { VariantInput, refreshProductPages, syncProductStock } from '@/lib/variants'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const pid = (s: string) => (/^\d+$/.test(s) ? Number(s) : null)

/** GET /api/products/[id]/variants -> the product's options (name, price, stock, SKU, picture). */
export const GET = withAdmin<P>(async ({ db, params }) => {
  const id = pid(params.id)
  if (!id) return adminError('Product not found', 404)
  const { data } = await db.from('product_variants').select('id, variant_name, price, original_price, stock_quantity, in_stock, sku, image, specifications').eq('product_id', id).order('id')
  return adminJson({ variants: data || [] })
})

/** POST /api/products/[id]/variants -> add an option. The product's stock becomes the total of its options. */
export const POST = withAdmin<P>(async ({ db, params, request, audit }) => {
  const id = pid(params.id)
  if (!id) return adminError('Product not found', 404)
  const [b, err] = await readBody(request, VariantInput)
  if (err) return err
  const { data: product } = await db.from('products').select('id').eq('id', id).maybeSingle()
  if (!product) return adminError('Product not found', 404)
  const { data: same } = await db.from('product_variants').select('id').eq('product_id', id).ilike('variant_name', b!.variant_name).maybeSingle()
  if (same) return adminError('This product already has an option with that name.', 409)
  const { data, error } = await db.from('product_variants').insert({
    product_id: id, variant_name: b!.variant_name, price: b!.price, stock_quantity: b!.stock_quantity, in_stock: b!.stock_quantity > 0, sku: b!.sku || null, image: b!.image || null,
    original_price: b!.original_price ?? null, specifications: b!.specifications || {},
  }).select('id').single()
  if (error || !data) return adminError('Could not add the option', 500)
  await syncProductStock(db, id)
  await audit('VARIANT_CREATED', { resourceType: 'product', resourceId: id, variant: data.id, name: b!.variant_name })
  await refreshProductPages(db, id)
  return adminJson({ id: data.id })
})
