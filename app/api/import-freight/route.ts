import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { revalidateShop } from '@/lib/shop'
import { settingsFromRow } from '@/lib/import-freight'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Buy-from-China shipping prices (one row: import_freight_settings).
 *  GET -> current prices (everyone on the team)      POST -> change them (owners only, lib/roles.ts)
 */
export const GET = withAdmin(async ({ db }) => {
  const { data } = await db.from('import_freight_settings').select('usd_tzs, air, sea, updated_at, updated_by').eq('id', 1).maybeSingle()
  const settings = settingsFromRow(data)
  if (!settings) return adminError('Shipping prices are not set up', 500)
  return adminJson({ settings, updatedAt: data?.updated_at || null })
})

const Tiers = z.array(z.object({ from: z.number().min(0).max(100_000), usd: z.number().positive().max(100_000) })).min(1).max(8)
  .refine((t) => t[0].from === 0, 'The first break must start at 0')
  .refine((t) => t.every((x, i) => i === 0 || x.from > t[i - 1].from), 'Breaks must go up in order')
const Days = { daysMin: z.number().int().min(1).max(365), daysMax: z.number().int().min(1).max(365) }
const Input = z.object({
  usdTzs: z.number().min(100).max(100_000),
  air: z.object({ tiers: Tiers, divisor: z.number().int().min(1000).max(10_000), minKg: z.number().min(0).max(1000), stepKg: z.number().positive().max(10), ...Days }),
  sea: z.object({ tiers: Tiers, minCbm: z.number().min(0).max(100), ...Days }),
}).refine((s) => s.air.daysMin <= s.air.daysMax && s.sea.daysMin <= s.sea.daysMax, 'The shortest time must not be longer than the longest')

export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Input)
  if (err) return err
  const { data: before } = await db.from('import_freight_settings').select('usd_tzs, air, sea').eq('id', 1).maybeSingle()
  const { error } = await db.from('import_freight_settings').upsert({ id: 1, usd_tzs: b!.usdTzs, air: b!.air, sea: b!.sea, updated_by: user.id, updated_at: new Date().toISOString() })
  if (error) return adminError('Could not save the prices', 500)
  await audit('IMPORT_FREIGHT_PRICES_CHANGED', { resourceType: 'import_freight', resourceId: 1, before, after: b })
  revalidateShop('/buy-from-china')
  return adminJson({ ok: true })
})
