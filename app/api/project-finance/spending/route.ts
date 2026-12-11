import { withAdmin, adminJson, adminError } from '@/lib/route'
import { COST_LABEL, type CostKind } from '@/lib/projects'
import { inProjectYear } from '@/lib/project-year'
import { accountNames } from '@/lib/project-cost-schema'
import type { LedgerEntry } from '@/lib/project-finance'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const GENERAL_NAME = 'Other (not for one project)'

/**
 * GET /api/project-finance/spending?year=2026|0 (every admin account)
 * The projects to record spending on, and the money spent: every cost for owners and accounts allowed
 * project finance; only the costs they recorded themselves for other staff.
 */
export const GET = withAdmin(async ({ db, request, user, profile }) => {
  const sp = request.nextUrl.searchParams
  const year = /^\d{4}$/.test(sp.get('year') || '') ? Number(sp.get('year')) : null
  const mineOnly = !profile.finance

  const { data: pr, error: pe } = await db.from('projects').select('id, client_name, title, stage, start_date, created_at').neq('stage', 'cancelled').order('created_at', { ascending: false }).limit(5000)
  if (pe) return adminError('Could not load the projects', 500)
  type Row = { id: string; client_name: string; title: string | null; stage: string; start_date: string | null; created_at: string }
  const projects = ((pr || []) as Row[]).filter((p) => !year || inProjectYear(p.start_date || p.created_at, year))
  const nameOf = new Map(projects.map((p) => [p.id, p.title ? `${p.title} (${p.client_name})` : p.client_name]))

  let q = db.from('project_costs').select('id, project_id, kind, amount, spent_on, note, supplier, paid_via, receipt_url, payee, created_by').order('spent_on').limit(20000)
  if (mineOnly) q = q.eq('created_by', user.id)
  const { data: cr, error: ce } = await q
  if (ce) return adminError('Could not load the costs', 500)
  type Cost = { id: string; project_id: string | null; kind: CostKind; amount: number; spent_on: string; note: string; supplier: string; paid_via: string | null; receipt_url: string | null; payee: string; created_by: string | null }
  // a project's costs follow the project's year; costs not for one project follow the day they were spent
  const costs = ((cr || []) as Cost[]).filter((c) => (c.project_id ? nameOf.has(c.project_id) : !year || inProjectYear(c.spent_on, year)))
  const who = await accountNames(db, costs.map((c) => c.created_by))

  let balance = 0
  const ledger: LedgerEntry[] = costs.map((c) => {
    balance -= Number(c.amount || 0)
    return {
      id: `out-${c.id}`, date: c.spent_on, direction: 'out', amount: Number(c.amount || 0), balance,
      projectId: c.project_id || '', project: c.project_id ? nameOf.get(c.project_id) || '' : GENERAL_NAME,
      ref: COST_LABEL[c.kind] || c.kind, kind: c.kind, invoiceId: null,
      supplier: c.supplier || '', payee: c.payee || '', paidVia: c.paid_via, note: c.note || '', receipt: c.receipt_url,
      by: c.created_by ? who.get(c.created_by) || 'Unknown account' : 'Before accounts were recorded',
    }
  })
  return adminJson({ projects: projects.map((p) => ({ id: p.id, client: p.client_name, title: p.title, stage: p.stage })), ledger, mineOnly })
})
