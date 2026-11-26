import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const uuid = /^[0-9a-f-]{36}$/i

/** PATCH /api/sellers/[id] { is_verified?, is_active? } -> verify a seller / switch their shop on or off. */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit }) => {
  if (!uuid.test(params.id)) return adminError('Not found', 404)
  const [b, err] = await readBody(request, z.object({ is_verified: z.boolean().optional(), is_active: z.boolean().optional() }))
  if (err) return err
  if (b!.is_verified === undefined && b!.is_active === undefined) return adminError('Nothing to change')
  const { data: s } = await db.from('profiles').select('is_supplier').eq('id', params.id).maybeSingle()
  if (!s?.is_supplier) return adminError('Seller not found', 404)
  // a database trigger hides / shows the seller's products when is_active changes
  const { error } = await db.from('profiles').update({ ...b!, updated_at: new Date().toISOString() }).eq('id', params.id)
  if (error) return adminError('Could not update the seller', 500)
  if (b!.is_verified !== undefined) await db.from('products').update({ supplier_verified: b!.is_verified }).eq('supplier_id', params.id)
  await audit('SELLER_UPDATED', { resourceType: 'profile', resourceId: params.id, ...b! })
  return adminJson({ ok: true })
})
