import { honicSellerIds } from '@/lib/honic'
import { saveBuyingPrice } from '@/lib/shop-money'
import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { ProductInput } from '@/lib/product-schema'
import { setStock } from '@/lib/variants'
import { deleteUnusedPictures, productPictures } from '@/lib/storage-cleanup'

/** importer notes in specifications (same list as components/product-form.tsx) */
const INTERNAL_SPEC = /^(taobao|aliexpress|1688|source$|search_query$|reference_price|honic_price|price_cny|cny|cost|buying|supplier_url|listing$|language$|import_|_)/i

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const pid = (s: string) => (/^\d+$/.test(s) ? Number(s) : null)

/** GET /api/products/[id] */
export const GET = withAdmin<P>(async ({ db, params, profile }) => {
  const id = pid(params.id)
  if (!id) return adminError('Product not found', 404)
  const { data } = await db.from('products').select('id, name, brand, model, sku, category_id, price, original_price, stock_quantity, in_stock, description, specifications, image, gallery, shipping_size, free_delivery, is_hidden, is_featured, is_new, return_time_value, import_china, weight_kg, length_cm, width_cm, height_cm, video, view360, same_day_delivery, specification_images, variant_images, supplier_id, slug, sold_count, views, created_at, updated_at').eq('id', id).maybeSingle()
  if (!data) return adminError('Product not found', 404)
  // buying prices: owners only
  const { data: cost } = profile.role === 'owner' ? await db.from('product_costs').select('cost_price:buying, cost_estimated:estimated, transport_cost:transport').eq('product_id', id).maybeSingle() : { data: null }
  const { count: variants } = await db.from('product_variants').select('id', { count: 'exact', head: true }).eq('product_id', id)
  return adminJson({ product: { ...data, ...cost, isHonic: !data.supplier_id || honicSellerIds().includes(data.supplier_id) }, variants: variants || 0 })
})

/** PATCH /api/products/[id] -> update (partial). */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit, profile, user }) => {
  const id = pid(params.id)
  if (!id) return adminError('Product not found', 404)
  const [b, err] = await readBody(request, ProductInput.partial())
  if (err) return err
  const patch: Record<string, unknown> = { ...b!, updated_at: new Date().toISOString() }
  delete patch.cost_price // kept in its own private table (below)
  // no discount = old price equal to the price (the column can't be empty; the shop shows a badge only when it is higher)
  if ('original_price' in patch && !(Number(patch.original_price) > 0)) {
    patch.original_price = typeof b!.price === 'number' ? b!.price : (await db.from('products').select('price').eq('id', id).maybeSingle()).data?.price ?? 0
  }
  // a product with options shows the total of its options' stock: never overwrite that from here
  const { count: options } = await db.from('product_variants').select('id', { count: 'exact', head: true }).eq('product_id', id)
  delete patch.stock_quantity // saved below, with its history
  if (!options && typeof b!.stock_quantity === 'number') patch.in_stock = b!.stock_quantity > 0
  if (b!.category_id) patch.category = (await db.from('categories').select('name').eq('id', b!.category_id).maybeSingle()).data?.name || null
  if (b!.slug) { // web address must stay unique
    const { data: taken } = await db.from('products').select('id').eq('slug', b!.slug).neq('id', id).limit(1).maybeSingle()
    if (taken) return adminError('Another product already uses this web address. Change it a little.', 409)
  }
  const { data: old } = await db.from('products').select('slug, image, gallery, specification_images, variant_images, specifications').eq('id', id).maybeSingle()
  // importer notes (supplier links, yuan price) are not shown in the form: keep them when the specifications are saved
  if (b!.specifications && old?.specifications && typeof old.specifications === 'object' && !Array.isArray(old.specifications)) {
    const kept = Object.entries(old.specifications as Record<string, unknown>).filter(([k]) => INTERNAL_SPEC.test(k.trim()) && !(k in b!.specifications!))
    if (kept.length) patch.specifications = { ...b!.specifications, ...Object.fromEntries(kept) }
  }
  const before = b!.slug ? old?.slug : null
  const { data, error } = await db.from('products').update(patch).eq('id', id).select('id, slug, image, gallery, specification_images, variant_images').maybeSingle()
  if (error || !data) return adminError('Could not save the product', 500)
  if (!options && typeof b!.stock_quantity === 'number' && await setStock(db, id, null, b!.stock_quantity, user.id)) return adminError('The product is saved, but not its stock. Try again.', 500)
  if (profile.role === 'owner' && b!.cost_price !== undefined) {
    const { data: old } = await db.from('product_costs').select('buying').eq('product_id', id).maybeSingle()
    const same = (old?.buying == null ? null : Number(old.buying)) === (b!.cost_price ?? null) // saving something else keeps an estimate an estimate
    if (!same && (await saveBuyingPrice(db, id, b!.cost_price ?? null)).error) return adminError('The product is saved, but not its buying price. Try again.', 500)
  }
  // pictures taken off this product: delete the files nobody else uses (frees storage)
  const freed = await deleteUnusedPictures(db, productPictures(old), productPictures(data)).catch(() => 0)
  await audit('PRODUCT_UPDATED', { resourceType: 'product', resourceId: id, fields: Object.keys(b!), ...(freed ? { picturesDeleted: freed } : {}) })
  revalidateShop('/products'); revalidateShop(`/products/${data.slug || id}`); revalidateShop(`/products/${id}`); revalidateShop('/')
  revalidateShop('/buy-from-china'); revalidateShop(`/buy-from-china/${id}`)
  if (before && before !== data.slug) revalidateShop(`/products/${before}`)
  return adminJson({ ok: true, slug: data.slug })
})

/** DELETE /api/products/[id] -> hide from the shop (kept for order history). */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  const id = pid(params.id)
  if (!id) return adminError('Product not found', 404)
  const { error } = await db.from('products').update({ is_hidden: true, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return adminError('Could not hide the product', 500)
  await audit('PRODUCT_HIDDEN', { resourceType: 'product', resourceId: id })
  revalidateShop('/products'); revalidateShop('/')
  return adminJson({ ok: true })
})
