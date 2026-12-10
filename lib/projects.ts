/**
 * Honic Projects: stages, categories and money per project. Server and screens share the labels;
 * the money helpers run on the server only.
 *
 * Money per project:
 *   Planned   the three sections of its invoices: electrical components, prototype, service (+ tax)
 *   Invoiced  total of its invoices (not void)        Received  payments on those invoices
 *   Owed      invoiced - received                     Spent     its cost lines (project_costs)
 *   Margin    invoiced - spent                        Cash      received - spent (money in hand)
 */
export const STAGES = ['quoted', 'in_progress', 'testing', 'delivered', 'closed', 'cancelled'] as const
export type Stage = (typeof STAGES)[number]
export const STAGE_LABEL: Record<Stage, string> = { quoted: 'Quoted', in_progress: 'In progress', testing: 'Testing', delivered: 'Delivered', closed: 'Closed', cancelled: 'Cancelled' }
export const OPEN_STAGES: Stage[] = ['quoted', 'in_progress', 'testing']

export const CATEGORIES = ['fyp', 'side', 'research'] as const
export type Category = (typeof CATEGORIES)[number]
export const CATEGORY_LABEL: Record<Category, string> = { fyp: 'FYP', side: 'Side project', research: 'Research' }

export const COST_KINDS = ['component', 'prototype', 'service', 'people', 'other'] as const
export type CostKind = (typeof COST_KINDS)[number]
export const COST_LABEL: Record<CostKind, string> = { component: 'Components', prototype: 'Prototype', service: 'Service', people: 'People paid', other: 'Other' }

/** How money for a project cost was paid out. */
export const PAID_VIA = ['cash', 'mobile_money', 'bank', 'card', 'other'] as const
export type PaidVia = (typeof PAID_VIA)[number]
export const PAID_VIA_LABEL: Record<PaidVia, string> = { cash: 'Cash', mobile_money: 'Mobile money', bank: 'Bank', card: 'Card', other: 'Other' }
export const noCosts = (): Record<CostKind, number> => ({ component: 0, prototype: 0, service: 0, people: 0, other: 0 })

const money = (v: unknown) => { const n = Number(String(v ?? '').replace(/[^0-9.-]/g, '')); return Number.isFinite(n) ? n : 0 }
const example = (v: unknown) => /^\s*e\.g\./i.test(String(v ?? ''))

/** Section totals of one invoice payload (same reading as the old financial summary). */
export function invoiceSections(payload: Record<string, unknown> | null | undefined) {
  const out = { component: 0, prototype: 0, service: 0, other: 0 }
  const sections = (payload as { projectTables?: { sections?: unknown[] } } | null)?.projectTables?.sections
  if (!Array.isArray(sections)) return out
  sections.forEach((raw, index) => {
    const s = raw as { title?: string; hidden?: boolean; columns?: { key?: string }[]; rows?: Record<string, unknown>[] }
    if (s?.hidden === true) return
    const cols = Array.isArray(s?.columns) ? s.columns : []
    const key = cols.find((c) => /total|amount/i.test(String(c?.key || '')))?.key ?? cols[cols.length - 1]?.key
    if (!key) return
    const sum = (Array.isArray(s?.rows) ? s.rows : []).reduce((a, r) => (!r || example(r.item) || example(r[key]) ? a : a + money(r[key])), 0)
    const t = String(s?.title || '').toLowerCase()
    const kind = t.includes('service') ? 'service' : t.includes('prototype') ? 'prototype' : t.includes('electric') || t.includes('component') ? 'component'
      : index === 0 ? 'component' : index === 1 ? 'prototype' : index === 2 ? 'service' : 'other'
    out[kind] += sum
  })
  return out
}

/** The 4-phase payment plan used on project invoices: materials 50/50, then service 50/50. */
export function phasePlan(material: number, service: number) {
  return [Math.floor(material / 2), material - Math.floor(material / 2), Math.floor(service / 2), service - Math.floor(service / 2)]
}
export const PHASE_LABEL = ['Materials, first 50%', 'Materials, second 50%', 'Service, first 50%', 'Service, final 50%']
export const STAGE_BADGE: Record<Stage, 'slate' | 'blue' | 'violet' | 'green' | 'red'> = { quoted: 'slate', in_progress: 'blue', testing: 'violet', delivered: 'green', closed: 'slate', cancelled: 'red' }
