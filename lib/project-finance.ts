/**
 * Project finance portal (owners only): types and report helpers shared by its API and pages.
 *
 *   Money in   payments recorded on project invoices (document_payments)
 *   Money out  project cost lines (project_costs): components, prototype, service, people paid, other
 *   Balance    running total of money in minus money out, in date order
 *   Profit     invoiced - spent (what the work earns); Cash = received - spent (money in hand)
 */
import type { CostKind } from '@/lib/projects'
import { COST_KINDS } from '@/lib/projects'
import { currentProjectYear } from '@/lib/project-year'

export type FinanceProject = {
  id: string; client: string; title: string | null; stage: string; category: string | null; start: string; year: number
  invoiced: number; received: number; owed: number; spent: number; profit: number; cash: number
  spentBy: Record<CostKind, number>; budget: Record<CostKind, number>; budgetTotal: number; invoices: number
  /** every document of the project (invoices, quotations, delivery notes…), newest first; void ones included */
  documents: FinanceDoc[]
}

export type FinanceDoc = { id: string; kind: string; number: string | null; total: number; paid: number; void: boolean; hidden: boolean; date: string; due: string | null }

export type LedgerEntry = {
  id: string; date: string; direction: 'in' | 'out'; amount: number; balance: number
  projectId: string; project: string
  /** in: invoice number; out: cost type */
  ref: string; kind: CostKind | null
  /** in: the invoice the payment was made on */
  invoiceId: string | null
  /** out: the account that recorded the cost */
  by: string
  supplier: string; payee: string; paidVia: string | null; note: string; receipt: string | null
}

export type FinanceData = {
  year: number | null
  projects: FinanceProject[]
  ledger: LedgerEntry[]
  /** spent / profit / cash include general costs (not for one project); general shows those alone */
  totals: { invoiced: number; received: number; owed: number; spent: number; profit: number; cash: number; budget: number; spentBy: Record<CostKind, number>; general: { spent: number; spentBy: Record<CostKind, number> } }
}

/** project year of a date (Sep 1 – Oct 31 of the next year; see lib/project-year.ts) */
export function projectYearOf(date: string): number {
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(d.getTime()) ? currentProjectYear() : currentProjectYear(d)
}

/** budget use of one cost type: none set, fine, close (90%+) or over */
export function budgetState(spent: number, budget: number): 'none' | 'ok' | 'near' | 'over' {
  if (!budget) return 'none'
  return spent > budget ? 'over' : spent >= budget * 0.9 ? 'near' : 'ok'
}

/** money in / out / net per month (YYYY-MM), oldest first */
export function byMonth(ledger: LedgerEntry[]) {
  const m = new Map<string, { month: string; moneyIn: number; moneyOut: number; net: number }>()
  for (const e of ledger) {
    const k = e.date.slice(0, 7)
    const row = m.get(k) || { month: k, moneyIn: 0, moneyOut: 0, net: 0 }
    if (e.direction === 'in') row.moneyIn += e.amount; else row.moneyOut += e.amount
    row.net = row.moneyIn - row.moneyOut
    m.set(k, row)
  }
  return [...m.values()].sort((a, b) => a.month.localeCompare(b.month))
}

/** totals per project year (by each project's start date), newest first */
export function byProjectYear(projects: FinanceProject[]) {
  const m = new Map<number, { year: number; projects: number; invoiced: number; received: number; spent: number; profit: number; cash: number }>()
  for (const p of projects) {
    const row = m.get(p.year) || { year: p.year, projects: 0, invoiced: 0, received: 0, spent: 0, profit: 0, cash: 0 }
    row.projects += 1; row.invoiced += p.invoiced; row.received += p.received; row.spent += p.spent; row.profit += p.profit; row.cash += p.cash
    m.set(p.year, row)
  }
  return [...m.values()].sort((a, b) => b.year - a.year)
}

export const monthLabel = (ym: string) => new Date(`${ym}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
export const sumKinds = (r: Record<CostKind, number>) => COST_KINDS.reduce((a, k) => a + (r[k] || 0), 0)
