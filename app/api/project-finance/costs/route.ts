import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { CostInput } from '@/lib/project-cost-schema'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** POST /api/project-finance/costs -> money spent that is not for one project ("Other"). Owners only (lib/roles.ts). */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, CostInput)
  if (err) return err
  const { data, error } = await db.from('project_costs').insert({ ...b!, project_id: null, created_by: user.id }).select('id').single()
  if (error || !data) return adminError('Could not save the cost', 500)
  await audit('PROJECT_COST_ADDED', { resourceType: 'project_cost', resourceId: data.id, general: true, kind: b!.kind, amount: b!.amount })
  return adminJson({ id: data.id })
})

/** DELETE /api/project-finance/costs?cost=<id> -> remove a wrong general cost line (kept in the security log). */
export const DELETE = withAdmin(async ({ db, request, audit }) => {
  const cost = request.nextUrl.searchParams.get('cost') || ''
  if (!UUID.test(cost)) return adminError('Not found', 404)
  const { data } = await db.from('project_costs').delete().eq('id', cost).is('project_id', null).select('kind, amount, spent_on, note').maybeSingle()
  if (!data) return adminError('Not found', 404)
  await audit('PROJECT_COST_REMOVED', { resourceType: 'project_cost', resourceId: cost, general: true, ...data })
  return adminJson({ ok: true })
})
