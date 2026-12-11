/** Loads projects with their documents, payments and costs in a few queries (server only). */
import type { SupabaseClient } from '@supabase/supabase-js'
import { inProjectYear } from '@/lib/project-year'
import { COST_KINDS, invoiceSections, noCosts, OPEN_STAGES, phasePlan, type CostKind, type Stage } from '@/lib/projects'

export type ProjectRow = {
  id: string; client_name: string; title: string | null; category: string | null; stage: Stage
  client_phone: string | null; client_email: string | null; institution: string | null
  start_date: string | null; due_date: string | null; delivered_on: string | null; notes: string; created_at: string; updated_at: string
}
export type Money = {
  planned: { component: number; prototype: number; service: number; other: number; tax: number }
  spent: Record<CostKind, number>
  /** budget per cost type (0 = none set) and in total */
  budget: Record<CostKind, number>; budgetTotal: number
  invoiced: number; received: number; owed: number; spentTotal: number; margin: number; cash: number
  phases: number[]; invoices: number
}

const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)

export async function loadProjects(db: SupabaseClient, opts: { id?: string; year?: number | null } = {}) {
  // all four reads at once (one round trip of waiting instead of four)
  let pq = db.from('projects').select('*').order('created_at', { ascending: false }).limit(5000)
  let dq = db.from('invoices').select('id, project_id, document_kind, invoice_number, grand_total, tax_amount, is_void, is_hidden, issue_date, due_date, created_at, tables:payload->projectTables').not('project_id', 'is', null).limit(10000)
  let cq = db.from('project_costs').select('id, project_id, kind, amount, spent_on, note, supplier, paid_via, receipt_url, payee, created_by, created_at').order('spent_on', { ascending: false }).limit(20000)
  let payq = db.from('document_payments').select('invoice_id, amount, invoices!inner(project_id)').not('invoices.project_id', 'is', null).limit(20000)
  let bq = db.from('project_budgets').select('project_id, kind, amount').limit(20000)
  if (opts.id) { bq = bq.eq('project_id', opts.id); pq = pq.eq('id', opts.id); dq = dq.eq('project_id', opts.id); cq = cq.eq('project_id', opts.id); payq = payq.eq('invoices.project_id', opts.id) }
  const [pr, dr, cr, payr, br] = await Promise.all([pq, dq, cq, payq, bq])
  if (pr.error) throw pr.error
  const list = ((pr.data || []) as ProjectRow[]).filter((p) => !opts.year || inProjectYear(p.start_date || p.created_at, opts.year))
  type Doc = { id: string; project_id: string; document_kind: string; invoice_number: string | null; grand_total: number; tax_amount: number; is_void: boolean; is_hidden: boolean; issue_date: string | null; due_date: string | null; created_at: string; tables: unknown }
  type Cost = { id: string; project_id: string; kind: CostKind; amount: number; spent_on: string; note: string; supplier: string; paid_via: string | null; receipt_url: string | null; payee: string; created_by: string | null; created_at: string }
  const docs = (dr.data || []) as Doc[]
  const costs = (cr.data || []) as Cost[]
  const paidBy = new Map<string, number>()
  for (const p of payr.data || []) paidBy.set(p.invoice_id as string, (paidBy.get(p.invoice_id as string) || 0) + Number(p.amount || 0))

  const t = today()
  const rows = list.map((p) => {
    const mine = docs.filter((d) => d.project_id === p.id)
    const invoices = mine.filter((d) => d.document_kind === 'invoice' && !d.is_void)
    const planned = { component: 0, prototype: 0, service: 0, other: 0, tax: 0 }
    let invoiced = 0, received = 0
    for (const inv of invoices) {
      const s = invoiceSections({ projectTables: inv.tables } as Record<string, unknown>)
      planned.component += s.component; planned.prototype += s.prototype; planned.service += s.service; planned.other += s.other
      planned.tax += Number(inv.tax_amount || 0)
      const total = Number(inv.grand_total || 0)
      invoiced += total
      received += Math.min(total, paidBy.get(inv.id) || 0)
    }
    const spent = noCosts()
    const myCosts = costs.filter((c) => c.project_id === p.id)
    for (const c of myCosts) if (c.kind in spent) spent[c.kind] += Number(c.amount || 0)
    const spentTotal = COST_KINDS.reduce((a, k) => a + spent[k], 0)
    const budget = noCosts()
    for (const b of br.data || []) if (b.project_id === p.id && (b.kind as CostKind) in budget) budget[b.kind as CostKind] = Number(b.amount || 0)
    const budgetTotal = COST_KINDS.reduce((a, k) => a + budget[k], 0)
    const money: Money = {
      planned, spent, budget, budgetTotal: Math.round(budgetTotal), invoiced: Math.round(invoiced), received: Math.round(received), owed: Math.round(Math.max(0, invoiced - received)),
      spentTotal: Math.round(spentTotal), margin: Math.round(invoiced - spentTotal), cash: Math.round(received - spentTotal),
      phases: phasePlan(planned.component + planned.prototype, planned.service), invoices: invoices.length,
    }
    const open = OPEN_STAGES.includes(p.stage)
    return {
      ...p, money,
      overdue: open && !!p.due_date && p.due_date < t,
      overBudget: money.invoiced > 0 && money.spentTotal > money.invoiced,
      documents: mine.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((d) => ({
        id: d.id, kind: d.document_kind, number: d.invoice_number, total: Number(d.grand_total || 0), void: d.is_void, hidden: d.is_hidden,
        date: d.issue_date || d.created_at.slice(0, 10), due: d.due_date, paid: d.document_kind === 'invoice' ? Math.min(Number(d.grand_total || 0), paidBy.get(d.id) || 0) : 0,
      })),
      costs: myCosts,
    }
  })
  return rows
}
export type ProjectWithMoney = Awaited<ReturnType<typeof loadProjects>>[number]
