/**
 * Who may do what. Two roles (table admin_roles; an admin without a row is staff):
 *   owner: everything
 *   staff: day-to-day work: orders (not recording refunds), products, categories, reviews, offers,
 *          customers, viewing sellers, ads, documents and Honic Projects (not voiding)
 * Owner-only: money going out (payouts, refunds), seller plans and approvals, coupons, campaigns,
 * seller ID documents, security, system, the admin team, reports and money history (invoice payments,
 * sales figures, past days of shop sales). Staff sell at the counter, see today's shop sales and cash
 * count, and see and add expenses (all days; only owners cancel them).
 * Documents (invoices, quotations, delivery notes, technical reports, agreements): owners always; staff
 * only when an owner allows it for that account (admin_roles.can_documents, Admin team page).
 * Checked on the server for every API call (lib/route.ts) and every page (app/(panel)/layout.tsx);
 * the menu only hides what the server already refuses.
 */
export type AdminRole = 'owner' | 'staff'

type Rule = { path: RegExp; methods?: string[] }

const OWNER_API: Rule[] = [
  { path: /^\/api\/payouts(\/|$)/ },
  { path: /^\/api\/plans(\/|$)/ },
  { path: /^\/api\/coupons(\/|$)/ },
  { path: /^\/api\/marketing(\/|$)/ },
  { path: /^\/api\/email(\/|$)/ },
  { path: /^\/api\/whatsapp(\/|$)/ },
  { path: /^\/api\/security(\/|$)/ },
  { path: /^\/api\/system(\/|$)/ },
  { path: /^\/api\/admins(\/|$)/ },
  { path: /^\/api\/reports(\/|$)/ },
  { path: /^\/api\/project-finance(\/|$)/ }, // project finance portal: ledger, budgets, reports
  { path: /^\/api\/shop-money$/ }, // profit and cash flow
  { path: /^\/api\/shop-money\/(stock|costs)(\/|$)/ },
  { path: /^\/api\/shop-money\/expenses\/[^/]+$/, methods: ['DELETE'] }, // cancel an expense (staff may add them)
  { path: /^\/api\/shop-sales\/[^/]+$/, methods: ['DELETE'] }, // cancel a shop sale (staff may sell)
  { path: /^\/api\/import-freight(\/|$)/, methods: ['PUT', 'POST', 'PATCH', 'DELETE'] }, // shipping prices
  { path: /^\/api\/export(\/|$)/ }, // data leaving the admin (customer details, money)
  { path: /^\/api\/sellers\/[^/]+\/documents$/ },
  { path: /^\/api\/sellers\/[^/]+$/, methods: ['PATCH', 'POST', 'DELETE'] }, // approve / suspend / change plan
  { path: /^\/api\/invoices\/[^/]+$/, methods: ['DELETE'] }, // void a document
]

const OWNER_PAGES = [/^\/payouts(\/|$)/, /^\/plans(\/|$)/, /^\/coupons(\/|$)/, /^\/email(\/|$)/, /^\/whatsapp(\/|$)/, /^\/security(\/|$)/, /^\/system(\/|$)/, /^\/admins(\/|$)/, /^\/reports(\/|$)/, /^\/project-finance(\/|$)/, /^\/shop-money\/?$/, /^\/shop-money\/(stock|costs)(\/|$)/,
  /^\/invoices\/list\/[^/]+/, /^\/projects\/invoices\/list\/[^/]+/] // sales history and invoice payments

export function ownerOnlyApi(pathname: string, method: string) {
  return OWNER_API.some((r) => r.path.test(pathname) && (!r.methods || r.methods.includes(method.toUpperCase())))
}
export function ownerOnlyPage(pathname: string) {
  return OWNER_PAGES.some((r) => r.test(pathname))
}
/** The documents area: a staff account needs can_documents for these (owners always have it). */
const DOCUMENT_API = [/^\/api\/documents(\/|$)/, /^\/api\/invoices(\/|$)/]
const DOCUMENT_PAGES = [
  /^\/documents(\/|$)/, /^\/invoices(\/|$)/, /^\/delivery-notes(\/|$)/, /^\/technical-reports(\/|$)/, /^\/agreements(\/|$)/,
  /^\/projects\/(invoice|delivery-note|documents|invoices|delivery-notes)(\/|$)/,
]
export const documentsApi = (pathname: string) => DOCUMENT_API.some((r) => r.test(pathname))
export const documentsPage = (pathname: string) => DOCUMENT_PAGES.some((r) => r.test(pathname))

export const roleLabel = (r: AdminRole) => (r === 'owner' ? 'Owner' : 'Staff')
