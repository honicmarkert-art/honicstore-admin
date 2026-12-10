import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { COST_KINDS } from '@/lib/projects'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const amount = z.number().min(0, 'A budget cannot be below 0').max(10_000_000_000)
const Body = z.object({
  project_id: z.string().uuid(),
  /** budget per cost type; 0 removes that budget */
  budgets: z.object(Object.fromEntries(COST_KINDS.map((k) => [k, amount])) as Record<(typeof COST_KINDS)[number], typeof amount>),
})

/** POST /api/project-finance/budgets { project_id, budgets } -> set a project's budget per cost type (owners only). */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  const { data: p } = await db.from('projects').select('id').eq('id', b!.project_id).maybeSingle()
  if (!p) return adminError('Project not found', 404)
  const now = new Date().toISOString()
  const keep = COST_KINDS.filter((k) => b!.budgets[k] > 0)
  const drop = COST_KINDS.filter((k) => !(b!.budgets[k] > 0))
  if (keep.length) {
    const { error } = await db.from('project_budgets').upsert(keep.map((k) => ({ project_id: b!.project_id, kind: k, amount: Math.round(b!.budgets[k]), updated_by: user.id, updated_at: now })))
    if (error) return adminError('Could not save the budget', 500)
  }
  if (drop.length) await db.from('project_budgets').delete().eq('project_id', b!.project_id).in('kind', drop)
  await audit('PROJECT_BUDGET_SET', { resourceType: 'project', resourceId: b!.project_id, ...b!.budgets })
  return adminJson({ ok: true })
})
