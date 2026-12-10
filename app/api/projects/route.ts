import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { loadProjects } from '@/lib/projects-server'
import { CATEGORIES, OPEN_STAGES, PHASE_LABEL, STAGES } from '@/lib/projects'
import { ProjectInput, clean } from '@/lib/project-input'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/projects?year=&view=list|overview
 *  list:     every project with its money (filters are applied on the page, the list is small)
 *  overview: totals, stages, categories, payment plan, what needs attention and recent costs
 */
export const GET = withAdmin(async ({ db, request, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  const reply = (body: Record<string, unknown>) => adminJson(staff ? blankMoney(body) : body)
  const sp = request.nextUrl.searchParams
  const year = /^\d{4}$/.test(sp.get('year') || '') ? Number(sp.get('year')) : null
  const rows = await loadProjects(db, { year })
  const slim = rows.map(({ documents, costs, ...p }) => ({ ...p, documentCount: documents.length, costCount: costs.length }))
  if (sp.get('view') !== 'overview') return reply({ projects: slim })

  const live = rows.filter((p) => p.stage !== 'cancelled')
  const sum = (f: (p: (typeof rows)[number]) => number, list = live) => list.reduce((a, p) => a + f(p), 0)
  const plan = [0, 1, 2, 3].map((i) => sum((p) => p.money.phases[i]))
  // payments received are spread over the plan in order (materials first, then service)
  let left = sum((p) => p.money.received)
  const phases = plan.map((amount, i) => { const paid = Math.max(0, Math.min(amount, left)); left -= paid; return { phase: i + 1, label: PHASE_LABEL[i], amount, paid, due: amount - paid } })
  const pick = (p: (typeof rows)[number]) => ({ id: p.id, client: p.client_name, title: p.title, stage: p.stage, due: p.due_date, owed: p.money.owed, spent: p.money.spentTotal, invoiced: p.money.invoiced })

  return reply({
    totals: {
      projects: live.length, open: live.filter((p) => OPEN_STAGES.includes(p.stage)).length,
      invoiced: sum((p) => p.money.invoiced), received: sum((p) => p.money.received), owed: sum((p) => p.money.owed),
      spent: sum((p) => p.money.spentTotal), margin: sum((p) => p.money.margin), cash: sum((p) => p.money.cash),
      planned: { component: sum((p) => p.money.planned.component), prototype: sum((p) => p.money.planned.prototype), service: sum((p) => p.money.planned.service) },
      spentBy: { component: sum((p) => p.money.spent.component), prototype: sum((p) => p.money.spent.prototype), service: sum((p) => p.money.spent.service), people: sum((p) => p.money.spent.people), other: sum((p) => p.money.spent.other) },
    },
    stages: STAGES.map((s) => ({ stage: s, count: rows.filter((p) => p.stage === s).length })),
    categories: [...CATEGORIES, null].map((c) => {
      const list = live.filter((p) => (p.category || null) === c)
      return { category: c, count: list.length, invoiced: sum((p) => p.money.invoiced, list), received: sum((p) => p.money.received, list) }
    }),
    phases,
    attention: {
      overdue: rows.filter((p) => p.overdue).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))).slice(0, 8).map(pick),
      overBudget: rows.filter((p) => p.overBudget).slice(0, 8).map(pick),
      owedDelivered: rows.filter((p) => ['delivered', 'closed'].includes(p.stage) && p.money.owed > 0).sort((a, b) => b.money.owed - a.money.owed).slice(0, 8).map(pick),
      dueSoon: rows.filter((p) => OPEN_STAGES.includes(p.stage) && p.due_date && !p.overdue).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))).slice(0, 6).map(pick),
    },
    recentCosts: rows.flatMap((p) => p.costs.map((c) => ({ ...c, client: p.client_name, title: p.title }))).sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at)).slice(0, 8),
  })
})

/** POST /api/projects -> new project (before or without an invoice). */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, ProjectInput)
  if (err) return err
  const { data, error } = await db.from('projects').insert({ ...clean(b!), stage: b!.stage || 'quoted', start_date: b!.start_date || new Date().toISOString().slice(0, 10), created_by: user.id }).select('id').single()
  if (error || !data) return adminError('Could not create the project', 500)
  await audit('PROJECT_CREATED', { resourceType: 'project', resourceId: data.id, client: b!.client_name })
  return adminJson({ id: data.id })
})
