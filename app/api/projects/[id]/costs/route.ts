import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { COST_KINDS, PAID_VIA } from '@/lib/projects'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const Cost = z.object({
  kind: z.enum(COST_KINDS),
  amount: z.number().positive('Enter the amount').max(10_000_000_000),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the date'),
  note: z.string().trim().max(300).default(''),
  supplier: z.string().trim().max(160).default(''),
  paid_via: z.enum(PAID_VIA).nullable().optional(),
  /** a receipt photo uploaded through /api/upload (folder receipts) */
  receipt_url: z.string().trim().max(500).regex(/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/product-images\/admin\/receipts\//, 'Upload the receipt again').nullable().optional(),
  /** who was paid (needed for "People paid") */
  payee: z.string().trim().max(160).default(''),
}).refine((c) => c.kind !== 'people' || c.payee.length > 0, { message: 'Enter who was paid', path: ['payee'] })

/** POST /api/projects/[id]/costs -> record money spent on the project. */
export const POST = withAdmin<P>(async ({ db, params, request, user, audit }) => {
  if (!UUID.test(params.id)) return adminError('Project not found', 404)
  const [b, err] = await readBody(request, Cost)
  if (err) return err
  const { data, error } = await db.from('project_costs').insert({ ...b!, project_id: params.id, created_by: user.id }).select('id').single()
  if (error || !data) return adminError(error?.code === '23503' ? 'Project not found' : 'Could not save the cost', error?.code === '23503' ? 404 : 500)
  await audit('PROJECT_COST_ADDED', { resourceType: 'project', resourceId: params.id, cost: data.id, kind: b!.kind, amount: b!.amount })
  return adminJson({ id: data.id })
})

/** DELETE /api/projects/[id]/costs?cost=<id> -> remove a wrong cost line (kept in the security log). */
export const DELETE = withAdmin<P>(async ({ db, params, request, audit }) => {
  const cost = request.nextUrl.searchParams.get('cost') || ''
  if (!UUID.test(params.id) || !UUID.test(cost)) return adminError('Not found', 404)
  const { data } = await db.from('project_costs').delete().eq('id', cost).eq('project_id', params.id).select('kind, amount, spent_on, note').maybeSingle()
  if (!data) return adminError('Not found', 404)
  await audit('PROJECT_COST_REMOVED', { resourceType: 'project', resourceId: params.id, cost, ...data })
  return adminJson({ ok: true })
})
