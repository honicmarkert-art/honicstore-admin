import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const okId = (s: string) => /^[0-9a-f-]{36}$/i.test(s) || /^\d+$/.test(s)

const Patch = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  media_url: z.string().trim().url().refine((u) => u.startsWith('https://')).optional().nullable(),
  link_url: z.string().trim().max(500).refine((u) => u === '' || /^https:\/\/[^\s]+$/.test(u) || /^\/(?!\/)[^\s]*$/.test(u), 'Use an https link or a site path').optional().nullable(),
  display_order: z.number().int().min(0).max(1000).optional(),
  is_active: z.boolean().optional(),
  placement: z.enum(['popup', 'top_bar', 'feed', 'hero', 'china']).optional(),
  cta_label: z.string().trim().max(30).optional().nullable(),
  coupon_code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/, 'Coupon code: letters, numbers or dashes').optional().nullable().or(z.literal('')),
  starts_at: z.string().datetime({ offset: true }).optional().nullable(),
  ends_at: z.string().datetime({ offset: true }).optional().nullable(),
})

/** PATCH /api/ads/[id] */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit }) => {
  if (!okId(params.id)) return adminError('Not found', 404)
  const [b, err] = await readBody(request, Patch)
  if (err) return err
  const { error } = await db.from('advertisements').update({ ...b!, ...(b!.coupon_code !== undefined ? { coupon_code: b!.coupon_code || null } : {}), updated_at: new Date().toISOString() }).eq('id', params.id)
  if (error) return adminError('Could not save the ad', 500)
  await audit('AD_UPDATED', { resourceType: 'ad', resourceId: params.id, fields: Object.keys(b!) })
  revalidateShop('/'); revalidateShop('/products')
  return adminJson({ ok: true })
})

/** DELETE /api/ads/[id] */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  if (!okId(params.id)) return adminError('Not found', 404)
  const { error } = await db.from('advertisements').delete().eq('id', params.id)
  if (error) return adminError('Could not delete the ad', 500)
  await audit('AD_DELETED', { resourceType: 'ad', resourceId: params.id })
  revalidateShop('/'); revalidateShop('/products')
  return adminJson({ ok: true })
})
