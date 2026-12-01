import { honicSellerIds } from '@/lib/honic'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/coupons -> all coupon codes (offer codes included, marked). */
export const GET = withAdmin(async ({ db }) => {
  const [{ data }, { data: sellers }] = await Promise.all([
    db.from('supplier_promotions').select('*').order('created_at', { ascending: false }).limit(300),
    db.from('profiles').select('id, company_name, full_name, is_admin').or('is_supplier.eq.true,is_admin.eq.true'),
  ])
  const honic = new Set(honicSellerIds())
  const owner = new Map((sellers || []).map((s) => [s.id, s.is_admin || honic.has(s.id) ? 'Honic' : s.company_name || s.full_name || 'Seller']))
  return adminJson({ coupons: (data || []).map((c) => ({ ...c, owner: honic.has(c.supplier_id) ? 'Honic' : owner.get(c.supplier_id) || 'Seller', isOffer: String(c.code).startsWith('OFR-') })), sellers: (sellers || []).filter((s) => !s.is_admin && !honic.has(s.id)).map((s) => ({ id: s.id, name: s.company_name || s.full_name || 'Seller' })) })
})

const Coupon = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,24}$/, 'Code: 4–24 letters, numbers or dashes'),
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(300).optional().nullable(),
  discount_type: z.enum(['percentage', 'fixed']),
  discount_value: z.number().min(0),
  /** free delivery (Tanzania delivery charge) on its own or with the discount */
  free_shipping: z.boolean().optional().default(false),
  /** only these products (empty = all the owner's products) */
  product_ids: z.array(z.number().int().positive()).max(200).optional().default([]),
  min_purchase_amount: z.number().min(0).optional().nullable(),
  max_discount_amount: z.number().positive().optional().nullable(),
  usage_limit: z.number().int().positive().optional().nullable(),
  start_date: z.string().datetime({ offset: true }),
  end_date: z.string().datetime({ offset: true }),
  owner: z.string().uuid().optional().nullable(), // seller id; empty = Honic (the signed-in admin's products)
}).refine((c) => c.discount_type !== 'percentage' || c.discount_value <= 90, { message: 'Percentage must be 90 or less', path: ['discount_value'] })
  .refine((c) => c.discount_value > 0 || c.free_shipping, { message: 'Enter a discount, or switch on free delivery', path: ['discount_value'] })
  .refine((c) => new Date(c.end_date) > new Date(c.start_date), { message: 'End date must be after the start date', path: ['end_date'] })

/** POST /api/coupons -> new coupon */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Coupon)
  if (err) return err
  if (b!.code.startsWith('OFR-')) return adminError('OFR- codes are reserved for price offers')
  const { owner, product_ids, ...rest } = b!
  // Honic's own coupons belong to the Honic store account (the products' owner), not to the admin's login
  const supplierId = owner || honicSellerIds()[0] || user.id
  const { data, error } = await db.from('supplier_promotions').insert({
    ...rest, supplier_id: supplierId, used_count: 0, is_active: true,
    applies_to_all_products: !product_ids.length, product_ids: product_ids.map(String),
  }).select('id').single()
  if (error || !data) return adminError(error?.code === '23505' ? 'That code already exists' : 'Could not create the coupon', 500)
  await audit('COUPON_CREATED', { resourceType: 'coupon', resourceId: b!.code })
  return adminJson({ id: data.id })
})
