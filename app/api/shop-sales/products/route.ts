import { withAdmin, adminJson, adminError } from '@/lib/route'
import { honicSellerIds } from '@/lib/honic'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/shop-sales/products?q= -> Honic's own shelf products to sell at the counter (no China orders, no sellers' products). */
export const GET = withAdmin(async ({ db, request }) => {
  const q = (request.nextUrl.searchParams.get('q') || '').trim().replace(/[%,()"\\]/g, '')
  const own = honicSellerIds()
  let query = db.from('products').select('id, name, sku, price, image, stock_quantity, product_variants(id, variant_name, price, stock_quantity)')
    .not('is_hidden', 'is', true).not('import_china', 'is', true)
  query = own.length ? query.or(`supplier_id.is.null,supplier_id.in.(${own.join(',')})`) : query.is('supplier_id', null)
  if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%,brand.ilike.%${q}%`)
  // in stock first; a sale updates the product, so what sells often stays near the top
  const { data, error } = await query.order('in_stock', { ascending: false }).order('updated_at', { ascending: false }).limit(24)
  if (error) return adminError('Could not load products', 500)
  return adminJson({
    products: data.map((p) => ({
      id: p.id, name: p.name, sku: p.sku, image: p.image, price: Math.round(Number(p.price) || 0), stock: Math.max(0, Number(p.stock_quantity) || 0),
      options: (p.product_variants || []).map((v) => ({ id: v.id, name: v.variant_name || `#${v.id}`, price: Math.round(Number(v.price ?? p.price) || 0), stock: Math.max(0, Number(v.stock_quantity) || 0) })),
    })),
  })
})
