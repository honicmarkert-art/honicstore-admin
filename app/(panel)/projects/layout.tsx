"use client"

/** Honic Projects: its own tabs and project-year picker inside the admin frame. */
import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { ProjectYearProvider, useProjectYear } from '@/contexts/project-year-context'
import { projectYearLabel, projectYearSpan } from '@/lib/project-year'
import { previousProjectPage, rememberProjectPage } from '@/lib/project-page-history'

const TABS = [
  { name: 'Overview', href: '/projects' },
  { name: 'Categories', href: '/projects/categories' },
  { name: 'Usage', href: '/projects/usage' },
  { name: 'New invoice', href: '/projects/invoice' },
  { name: 'Invoices', href: '/documents?kind=invoice&scope=project' },
  { name: 'New delivery note', href: '/projects/delivery-note' },
  { name: 'Delivery notes', href: '/documents?kind=delivery_note&scope=project' },
]

function YearSelect() {
  const y = useProjectYear()
  if (!y) return null
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-sm text-slate-600">
      <span className="hidden md:inline">Year</span>
      <select value={y.year} onChange={(e) => y.setYear(Number(e.target.value))} aria-label={projectYearSpan(y.year)} title={projectYearLabel(y.year)}
        className="h-9 min-w-[8.5rem] rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-900">
        {y.years.map((year) => <option key={year} value={year}>{projectYearSpan(year)}</option>)}
      </select>
    </label>
  )
}

export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  useEffect(() => { rememberProjectPage(`${window.location.pathname}${window.location.search}`) }, [pathname])
  const active = (href: string) => (href === '/projects' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`))

  return (
    <ProjectYearProvider>
      <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {pathname !== '/projects' && (
          <button type="button" onClick={() => router.push(previousProjectPage(`${window.location.pathname}${window.location.search}`))}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100" aria-label="Back">
            <ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Back</span>
          </button>
        )}
        <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Projects">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${active(t.href) ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{t.name}</Link>
          ))}
        </nav>
        <YearSelect />
      </div>
      {children}
    </ProjectYearProvider>
  )
}
