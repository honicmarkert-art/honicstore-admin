import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { VariantPatch, refreshProductPages, setStock, syncProductStock } from '@/lib/variants'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string; vid: string }
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : null)

/** PATCH /api/products/[id]/variants/[vid] -> change an option (partial). */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit, user }) => {
  const id = num(params.id), vid = num(params.vid)
  if (!id || !vid) return adminError('Option not found', 404)
  const [b, err] = await readBody(request, VariantPatch)
  if (err) return err
  // one of price / was-price changes alone: compare with the stored value (the database also refuses it)
  if ((b!.original_price != null) !== (b!.price != null)) {
    const { data: cur } = await db.from('product_variants').select('price, original_price').eq('id', vid).eq('product_id', id).maybeSingle()
    const price = b!.price ?? Number(cur?.price), was = b!.original_price !== undefined ? b!.original_price : cur?.original_price
    if (was != null && Number(was) <= price) return adminError('The "was" price must be higher than the price.')
  }
  const patch: Record<string, unknown> = { ...b!, updated_at: new Date().toISOString() }
  delete patch.stock_quantity // saved below, with its history
  if (typeof b!.stock_quantity === 'number') patch.in_stock = b!.stock_quantity > 0
  if (b!.image === '') patch.image = null
  if (b!.sku === '') patch.sku = null
  if (b!.variant_name) {
    const { data: same } = await db.from('product_variants').select('id').eq('product_id', id).ilike('variant_name', b!.variant_name).neq('id', vid).maybeSingle()
    if (same) return adminError('This product already has an option with that name.', 409)
  }
  const { data, error } = await db.from('product_variants').update(patch).eq('id', vid).eq('product_id', id).select('id').maybeSingle()
  if (error) return adminError('Could not save the option', 500)
  if (!data) return adminError('Option not found', 404)
  if (typeof b!.stock_quantity === 'number' && await setStock(db, id, vid, b!.stock_quantity, user.id)) return adminError('The option is saved, but not its stock. Try again.', 500)
  await syncProductStock(db, id)
  await audit('VARIANT_UPDATED', { resourceType: 'product', resourceId: id, variant: vid, fields: Object.keys(b!) })
  await refreshProductPages(db, id)
  return adminJson({ ok: true })
})

/**
 * DELETE /api/products/[id]/variants/[vid] -> remove an option. Past orders keep the option's name,
 * so order history is not affected.
 */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  const id = num(params.id), vid = num(params.vid)
  if (!id || !vid) return adminError('Option not found', 404)
  const { data, error } = await db.from('product_variants').delete().eq('id', vid).eq('product_id', id).select('variant_name').maybeSingle()
  if (error) return adminError('Could not remove the option', 500)
  if (!data) return adminError('Option not found', 404)
  await syncProductStock(db, id)
  await audit('VARIANT_DELETED', { resourceType: 'product', resourceId: id, variant: vid, name: data.variant_name })
  await refreshProductPages(db, id)
  return adminJson({ ok: true })
})
