"use client"

/** Tabs across the top of a section whose pages share one menu entry (Documents, Security & system). */
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function SectionTabs({ tabs, label }: { tabs: { href: string; label: string; exact?: boolean }[]; label: string }) {
  const pathname = usePathname()
  const on = (t: { href: string; exact?: boolean }) => (t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`))
  // the most specific matching tab wins (e.g. /invoices/list over /invoices)
  const current = tabs.filter(on).sort((a, b) => b.href.length - a.href.length)[0]?.href
  return (
    <nav aria-label={label} className="-mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-slate-200 px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={current === t.href ? 'page' : undefined}
          className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${current === t.href ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  )
}

export const DOCUMENT_TABS = [
  { href: '/documents', label: 'All documents' },
  { href: '/invoices', label: 'New invoice / quote', exact: true },
  { href: '/invoices/packages', label: 'Package invoice' },
  { href: '/delivery-notes', label: 'New delivery note', exact: true },
  { href: '/technical-reports', label: 'New report', exact: true },
  { href: '/agreements', label: 'New agreement', exact: true },
]

export const SETTINGS_TABS = [
  { href: '/security', label: 'Security' },
  { href: '/system', label: 'System status' },
]
