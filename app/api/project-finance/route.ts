import { withAdmin, adminJson, adminError } from '@/lib/route'
import { loadProjects } from '@/lib/projects-server'
import { COST_KINDS, COST_LABEL, noCosts, type CostKind } from '@/lib/projects'
import { projectYearOf, type FinanceData, type FinanceProject, type LedgerEntry } from '@/lib/project-finance'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/project-finance?year=2026|0&project=<id> (owners only: lib/roles.ts)
 * Every project's money (invoiced, received, owed, spent by type, budget, profit, cash) and one ledger of
 * money in (payments on project invoices) and money out (project costs) with a running balance.
 * year=0 or missing: all project years. project: one project only.
 */
export const GET = withAdmin(async ({ db, request }) => {
  const sp = request.nextUrl.searchParams
  const year = /^\d{4}$/.test(sp.get('year') || '') ? Number(sp.get('year')) : null
  const only = sp.get('project') || ''
  if (only && !/^[0-9a-f-]{36}$/i.test(only)) return adminError('Project not found', 404)

  const rows = (await loadProjects(db, { year, ...(only ? { id: only } : {}) })).filter((p) => p.stage !== 'cancelled' || only)
  if (only && !rows.length) return adminError('Project not found', 404)
  const ids = rows.map((p) => p.id)
  const nameOf = new Map(rows.map((p) => [p.id, p.title ? `${p.title} (${p.client_name})` : p.client_name]))

  // payments in, with their dates (loadProjects only gives the sums)
  const payments: { id: string; amount: number; paid_on: string | null; created_at: string; note: string | null; invoice_id: string; invoices: { project_id: string; invoice_number: string | null; is_void: boolean } }[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from('document_payments')
      .select('id, amount, paid_on, created_at, note, invoice_id, invoices!inner(project_id, invoice_number, is_void)')
      .in('invoices.project_id', ids.slice(i, i + 200)).limit(20000)
    if (error) return adminError('Could not load the payments', 500)
    payments.push(...((data || []) as unknown as typeof payments))
  }

  const entries: Omit<LedgerEntry, 'balance'>[] = [
    ...payments.filter((p) => !p.invoices.is_void).map((p) => ({
      id: `in-${p.id}`, date: (p.paid_on || p.created_at).slice(0, 10), direction: 'in' as const, amount: Number(p.amount || 0),
      projectId: p.invoices.project_id, project: nameOf.get(p.invoices.project_id) || '', ref: p.invoices.invoice_number || 'Invoice', kind: null, invoiceId: p.invoice_id,
      supplier: '', payee: '', paidVia: null, note: p.note || '', receipt: null,
    })),
    ...rows.flatMap((p) => p.costs.map((c) => ({
      id: `out-${c.id}`, date: c.spent_on, direction: 'out' as const, amount: Number(c.amount || 0),
      projectId: p.id, project: nameOf.get(p.id) || '', ref: COST_LABEL[c.kind as CostKind] || c.kind, kind: c.kind as CostKind, invoiceId: null,
      supplier: c.supplier || '', payee: c.payee || '', paidVia: c.paid_via, note: c.note || '', receipt: c.receipt_url,
    }))),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.direction === b.direction ? 0 : a.direction === 'in' ? -1 : 1))
  let balance = 0
  const ledger: LedgerEntry[] = entries.map((e) => { balance += e.direction === 'in' ? e.amount : -e.amount; return { ...e, balance: Math.round(balance) } })

  const projects: FinanceProject[] = rows.map((p) => {
    const start = (p.start_date || p.created_at).slice(0, 10)
    return {
      id: p.id, client: p.client_name, title: p.title, stage: p.stage, category: p.category, start, year: projectYearOf(start),
      invoiced: p.money.invoiced, received: p.money.received, owed: p.money.owed, spent: p.money.spentTotal,
      profit: p.money.margin, cash: p.money.cash, spentBy: p.money.spent, budget: p.money.budget, budgetTotal: p.money.budgetTotal, invoices: p.money.invoices,
      documents: p.documents,
    }
  })
  const sum = (f: (p: FinanceProject) => number) => projects.reduce((a, p) => a + f(p), 0)
  const spentBy = noCosts()
  for (const k of COST_KINDS) spentBy[k] = sum((p) => p.spentBy[k])
  const body: FinanceData = {
    year, projects, ledger,
    totals: { invoiced: sum((p) => p.invoiced), received: sum((p) => p.received), owed: sum((p) => p.owed), spent: sum((p) => p.spent), profit: sum((p) => p.profit), cash: sum((p) => p.cash), budget: sum((p) => p.budgetTotal), spentBy },
  }
  return adminJson(body)
})
