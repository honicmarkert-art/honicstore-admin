"use client"

/** Project finance portal: page title, tabs, the project-year picker (?year=, 0 = all years) and print rules. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { PageHeader } from '@/components/kit'
import Link from 'next/link'
import { useCanFinance } from '@/components/role'
import { financePage } from '@/lib/roles'
import { currentProjectYear, projectYearOptions, projectYearSpan } from '@/lib/project-year'

const TABS = [
  { href: '/project-finance', label: 'Overview', exact: true },
  { href: '/project-finance/invoices', label: 'Invoices' },
  { href: '/project-finance/spending', label: 'Spending' },
]

/** the chosen project year: a year, or null for all years */
export function useFinanceYear(): number | null {
  const raw = useSearchParams().get('year')
  if (raw === '0') return null
  return /^\d{4}$/.test(raw || '') ? Number(raw) : currentProjectYear()
}
/** API query for the chosen year (0 = all years) */
export const yearQuery = (year: number | null) => `year=${year ?? 0}`

export function FinanceHeader({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  const year = useFinanceYear()
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const pick = (v: string) => { const q = new URLSearchParams(sp.toString()); q.set('year', v); router.replace(`${pathname}?${q.toString()}`) }
  const finance = useCanFinance()
  const tabs = TABS.filter((t) => finance || !financePage(t.href)) // Overview and Invoices only for allowed accounts
  const on = (t: (typeof TABS)[number]) => (t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`))
  return (
    <>
      {/* printing: only the page itself, no menu or buttons */}
      <style>{`@media print { aside, header, nav, .no-print { display: none !important } .lg\\:pl-64 { padding-left: 0 !important } main { max-width: none !important; padding: 0 !important } body { background: #fff !important } }`}</style>
      <PageHeader title={title} text={text}>
        <label className="no-print flex items-center gap-2 text-sm text-slate-600">
          <span className="hidden sm:inline">Project year</span>
          <select value={year ?? 0} onChange={(e) => pick(e.target.value)} aria-label="Project year" className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900">
            <option value={0}>All years</option>
            {projectYearOptions().map((y) => <option key={y} value={y}>{projectYearSpan(y)}</option>)}
          </select>
        </label>
        {children}
      </PageHeader>
      {/* tabs keep the chosen year */}
      <nav aria-label="Project finance" className="no-print -mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-slate-200 px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <Link key={t.href} href={`${t.href}?${yearQuery(year)}`} aria-current={on(t) ? 'page' : undefined}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${on(t) ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</Link>
        ))}
      </nav>
    </>
  )
}

/** Download sheets as one .xlsx file (runs in the browser; nothing is sent anywhere). */
export async function downloadExcel(fileName: string, sheets: { sheet: string; rows: (string | number | null)[][] }[]) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(sheets.map((s) => ({ sheet: s.sheet.slice(0, 31), data: s.rows.map((r) => r.map((v) => (v === undefined ? null : v))) }))).toFile(fileName)
}
