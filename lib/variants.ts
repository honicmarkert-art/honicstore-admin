/** Product options (product_variants): shared helpers for the variants API (server only). */
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from '@/lib/zod'
import { revalidateShop } from '@/lib/shop'

const https = z.string().trim().url().refine((u) => u.startsWith('https://'), 'Image must use https')
const VariantFields = z.object({
  variant_name: z.string().trim().min(1, 'Give the option a name').max(120),
  price: z.number().int().positive('Price must be more than 0').max(1_000_000_000),
  stock_quantity: z.number().int().min(0).max(1_000_000),
  sku: z.string().trim().max(60).optional().nullable(),
  image: https.optional().nullable().or(z.literal('')),
  /** "was" price shown crossed out; must be higher than the price */
  original_price: z.number().int().positive().max(1_000_000_000).optional().nullable(),
  /** this option's own specifications, shown over the product's specifications when it is chosen */
  specifications: z.record(z.string().trim().min(1).max(60), z.string().trim().max(300))
    .refine((o) => Object.keys(o).length <= 30, 'At most 30 specifications per option').optional(),
})
const wasHigher = (v: { price?: number; original_price?: number | null }) => v.original_price == null || v.price == null || v.original_price > v.price
const WAS = { message: 'The "was" price must be higher than the price', path: ['original_price'] }
export const VariantInput = VariantFields.refine(wasHigher, WAS)
/** partial update (the route also checks a new was-price against the stored price) */
export const VariantPatch = VariantFields.partial().refine(wasHigher, WAS)

/** Set the stock of a product or option to a number typed by an admin; the stock history says so. Returns the error, if any. */
export async function setStock(db: SupabaseClient, product: number, variant: number | null, qty: number, by: string) {
  const { data, error } = variant ? await db.from('product_variants').select('stock_quantity').eq('id', variant).eq('product_id', product).maybeSingle() : await db.from('products').select('stock_quantity').eq('id', product).maybeSingle()
  if (error || !data) return error || new Error('not found')
  const change = qty - (Number(data.stock_quantity) || 0)
  return change ? (await db.rpc('shop_stock_change', { p_product: product, p_variant: variant, p_change: change, p_reason: 'adjustment', p_ref: null, p_note: 'Typed in the product page', p_cost: null, p_by: by })).error : null
}

/** The shop shows a product with options using the total of their stock: keep the product row in step. */
export async function syncProductStock(db: SupabaseClient, productId: number) {
  const { data } = await db.from('product_variants').select('stock_quantity').eq('product_id', productId)
  if (!data?.length) return
  const total = data.reduce((s, r) => s + (Number(r.stock_quantity) || 0), 0)
  await db.from('products').update({ stock_quantity: total, in_stock: total > 0, updated_at: new Date().toISOString() }).eq('id', productId)
}

export async function refreshProductPages(db: SupabaseClient, productId: number) {
  const { data } = await db.from('products').select('slug').eq('id', productId).maybeSingle()
  revalidateShop(`/products/${productId}`)
  if (data?.slug) revalidateShop(`/products/${data.slug}`)
  revalidateShop('/products')
}
