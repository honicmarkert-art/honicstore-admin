"use client"

/** Honic Projects: tabs and the project-year picker (Sep–Oct) shared by its pages. */
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCanDocuments } from '@/components/role'
import { documentsPage } from '@/lib/roles'
import { ProjectYearProvider, useProjectYear } from '@/contexts/project-year-context'
import { projectYearLabel, projectYearSpan } from '@/lib/project-year'

const TABS = [
  { name: 'Overview', href: '/projects', exact: true },
  { name: 'Projects', href: '/projects/list', match: /^\/projects\/(list|[0-9a-f-]{36})/ },
  { name: 'New invoice', href: '/projects/invoice' },
  { name: 'New delivery note', href: '/projects/delivery-note' },
  { name: 'Documents', href: '/projects/documents' },
]

function YearSelect() {
  const y = useProjectYear()
  const pathname = usePathname()
  if (!y || /^\/projects\/[0-9a-f-]{36}/.test(pathname)) return null // one project: no year filter
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-sm text-slate-600">
      <span className="hidden md:inline">Project year</span>
      <select value={y.year} onChange={(e) => y.setYear(Number(e.target.value))} aria-label="Project year" title={projectYearLabel(y.year)}
        className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-900">
        <option value={0}>All years</option>
        {y.years.map((year) => <option key={year} value={year}>{projectYearSpan(year)}</option>)}
      </select>
    </label>
  )
}

export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const docs = useCanDocuments()
  const tabs = TABS.filter((t) => docs || !documentsPage(t.href)) // document tabs only for accounts allowed documents
  const on = (t: (typeof TABS)[number]) => ('exact' in t && t.exact ? pathname === t.href : 'match' in t && t.match ? t.match.test(pathname) : pathname.startsWith(t.href))
  return (
    <ProjectYearProvider>
      <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Honic Projects">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} aria-current={on(t) ? 'page' : undefined} className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${on(t) ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t.name}</Link>
          ))}
        </nav>
        <YearSelect />
      </div>
      {children}
    </ProjectYearProvider>
  )
}
