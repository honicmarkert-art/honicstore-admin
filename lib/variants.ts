/** Product options (product_variants): shared helpers for the variants API (server only). */
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from '@/lib/zod'
import { revalidateShop } from '@/lib/shop'

const https = z.string().trim().url().refine((u) => u.startsWith('https://'), 'Image must use https')
export const VariantInput = z.object({
  variant_name: z.string().trim().min(1, 'Give the option a name').max(120),
  price: z.number().int().positive('Price must be more than 0').max(1_000_000_000),
  stock_quantity: z.number().int().min(0).max(1_000_000),
  sku: z.string().trim().max(60).optional().nullable(),
  image: https.optional().nullable().or(z.literal('')),
})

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
