/**
 * Staff never see money history: amounts in API answers are set to null for them (screens then show "—").
 * Counts, dates and words stay (only numbers under a money name are blanked, so a "due" date is kept).
 * Used by the orders, search, customers, projects and documents APIs.
 */
const EXACT = new Set([
  'amount', 'total', 'subtotal', 'price', 'paid', 'due', 'owed', 'spent', 'spentTotal', 'invoiced', 'received',
  'margin', 'revenue', 'overdue', 'valid', 'expired', 'tax', 'discount', 'budget', 'cash', 'phases',
])
const SUFFIX = /(_amount|_price|_fee|_cost|_total|_tzs|_usd|Amount|Price|Fee|Cost|Total|Tzs|Usd)$/

/** groups where every number is money (e.g. a project's money, planned and spent-by amounts) */
const MONEY_GROUPS = new Set(['money', 'planned', 'spentBy', 'spent', 'phases'])

export const isMoneyKey = (key: string) => EXACT.has(key) || SUFFIX.test(key)
const isNumber = (x: unknown) => typeof x === 'number' || (typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x.trim()))

/** A copy of value with every money amount (at any depth) set to null. Names in keep are left as they are. */
export function blankMoney<T>(value: T, keep: string[] = []): T {
  const skip = new Set(keep)
  const walk = (v: unknown, all = false): unknown => {
    if (all && isNumber(v)) return null
    if (Array.isArray(v)) return v.map((x) => walk(x, all))
    if (!v || typeof v !== 'object') return v
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => {
      if (!skip.has(k) && isMoneyKey(k)) {
        if (isNumber(x)) return [k, null]
        if (Array.isArray(x) && x.every(isNumber)) return [k, x.map(() => null)]
      }
      return [k, walk(x, all || (!skip.has(k) && MONEY_GROUPS.has(k)))]
    }))
  }
  return walk(value) as T
}
