import { honicSellerIds } from '@/lib/honic'
import { saveBuyingPrice } from '@/lib/shop-money'
import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { ProductInput, slugify } from '@/lib/product-schema'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const PAGE = 40

/** GET /api/products?q=&category=&stock=out|low|in&visibility=hidden|visible&page= */
export const GET = withAdmin(async ({ db, request, profile }) => {
  const sp = request.nextUrl.searchParams
  const q = (sp.get('q') || '').trim().replace(/[%,()]/g, '')
  const page = Math.max(1, Number(sp.get('page')) || 1)
  let query = db.from('products').select('id, name, brand, sku, price, original_price, stock_quantity, in_stock, image, category_id, is_hidden, is_featured, supplier_id, sold_count, updated_at', { count: 'exact' }).order('updated_at', { ascending: false })
  if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%,brand.ilike.%${q}%${/^\d+$/.test(q) ? `,id.eq.${q}` : ''}`)
  if (sp.get('category')) query = query.eq('category_id', sp.get('category')!)
  if (sp.get('stock') === 'out') query = query.or('in_stock.eq.false,stock_quantity.lte.0')
  if (sp.get('stock') === 'low') query = query.gt('stock_quantity', 0).lte('stock_quantity', 3)
  if (sp.get('visibility') === 'hidden') query = query.eq('is_hidden', true)
  if (sp.get('visibility') === 'visible') query = query.eq('is_hidden', false)
  // "Honic" = no seller, or one of Honic's own seller accounts (HONIC_OWN_SELLER_IDS)
  const own = honicSellerIds()
  if (sp.get('owner') === 'honic') query = own.length ? query.or(`supplier_id.is.null,supplier_id.in.(${own.join(',')})`) : query.is('supplier_id', null)
  if (sp.get('owner') === 'sellers') { query = query.not('supplier_id', 'is', null); if (own.length) query = query.not('supplier_id', 'in', `(${own.join(',')})`) }
  const { data, count, error } = await query.range((page - 1) * PAGE, page * PAGE - 1)
  if (error) return adminError('Could not load products', 500)
  // buying prices: owners only
  const { data: costs, error: costError } = profile.role === 'owner' ? await db.from('product_costs').select('product_id, buying, estimated').in('product_id', (data || []).map((x) => x.id)) : { data: [], error: null }
  if (costError) return adminError('Could not load the buying prices', 500)
  const cost = new Map((costs || []).map((c) => [c.product_id, c]))
  return adminJson({ products: (data || []).map((x) => ({ ...x, isHonic: !x.supplier_id || own.includes(x.supplier_id), buying: cost.get(x.id)?.buying ?? null, estimated: !!cost.get(x.id)?.estimated })), total: count || 0, page, pageSize: PAGE })
})

/** POST /api/products -> new product (owned by the official Honic store). */
export const POST = withAdmin(async ({ db, request, user, audit, profile }) => {
  const [b, err] = await readBody(request, ProductInput)
  if (err) return err
  const { cost_price, ...product } = b! // buying prices: owners only, in their own private table
  if (!(Number(b!.original_price) > 0)) b!.original_price = b!.price // no discount: old price = price (column can't be empty)
  let category: string | null = null
  if (b!.category_id) category = (await db.from('categories').select('name').eq('id', b!.category_id).maybeSingle()).data?.name || null
  const { data, error } = await db.from('products').insert({
    ...product, original_price: b!.original_price, category, in_stock: b!.stock_quantity > 0, slug: `${slugify(b!.name)}-${Date.now().toString(36)}`,
    user_id: user.id, supplier_id: honicSellerIds()[0] || null, is_hidden: b!.is_hidden ?? false, rating: 0, reviews: 0, sold_count: 0,
    return_time_type: 'days', return_time_value: b!.return_time_value ?? 7,
  }).select('id').single()
  if (error || !data) return adminError(`Could not create the product${error?.message ? `: ${error.message}` : ''}`, 500)
  if (profile.role === 'owner' && cost_price != null) await saveBuyingPrice(db, data.id, cost_price)
  await audit('PRODUCT_CREATED', { resourceType: 'product', resourceId: data.id, name: b!.name })
  revalidateShop('/products'); revalidateShop('/')
  return adminJson({ id: data.id })
})
