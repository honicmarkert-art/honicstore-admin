import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const AD_PLACEMENTS = ['popup', 'top_bar', 'feed', 'hero', 'china'] as const

/** GET /api/ads -> all banners / ads */
export const GET = withAdmin(async ({ db }) => {
  const { data } = await db.from('advertisements').select('*').order('placement').order('display_order', { ascending: true })
  return adminJson({ ads: data || [], placements: AD_PLACEMENTS })
})

const https = z.string().trim().max(500).refine((u) => /^https:\/\/[^\s]+$/.test(u) || /^\/(?!\/)[^\s]*$/.test(u), 'Use an https link or a site path')
const Ad = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().nullable(),
  media_url: z.string().trim().url().refine((u) => u.startsWith('https://'), 'Image/video must use https').optional().nullable(),
  media_type: z.enum(['image', 'video']),
  link_url: https.optional().nullable(),
  placement: z.enum(AD_PLACEMENTS),
  display_order: z.number().int().min(0).max(1000).optional(),
  is_active: z.boolean().optional(),
  cta_label: z.string().trim().max(30).optional().nullable(),
  coupon_code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/, 'Coupon code: letters, numbers or dashes').optional().nullable().or(z.literal('')),
  starts_at: z.string().datetime({ offset: true }).optional().nullable(),
  ends_at: z.string().datetime({ offset: true }).optional().nullable(),
}).refine((a) => a.placement === 'top_bar' || !!a.media_url, { message: 'Add a picture (only the announcement bar can be text only)', path: ['media_url'] })

/** POST /api/ads -> new banner */
export const POST = withAdmin(async ({ db, request, audit }) => {
  const [b, err] = await readBody(request, Ad)
  if (err) return err
  const { data, error } = await db.from('advertisements').insert({ ...b!, coupon_code: b!.coupon_code || null, is_active: b!.is_active ?? true, display_order: b!.display_order ?? 0, click_count: 0 }).select('id').single()
  if (error || !data) return adminError('Could not create the ad', 500)
  await audit('AD_CREATED', { resourceType: 'ad', resourceId: data.id, title: b!.title })
  revalidateShop('/'); revalidateShop('/products'); revalidateShop('/buy-from-china')
  return adminJson({ id: data.id })
})
