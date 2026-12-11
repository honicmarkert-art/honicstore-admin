"use client"

/**
 * Admin frame: sidebar navigation (drawer on phones), top bar, session keep-alive while active and
 * automatic sign-out after 2 hours without activity.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Toaster } from '@/components/toaster'
import { DocumentsProvider, FinanceProvider, RoleProvider } from '@/components/role'
import { GlobalSearch } from '@/components/global-search'
import { clearAdminCache } from '@/components/kit'
import { documentsPage, financePage, ownerOnlyPage, roleLabel, type AdminRole } from '@/lib/roles'
import {
  ArrowLeft, BarChart3, Boxes, Plane, ExternalLink, FileText, FolderTree, HandCoins, Image as ImageIcon, LayoutDashboard, LogOut, Mail, Menu, MessageCircle,
  MessageSquare, Package, ShieldCheck, ShoppingCart, Store, TicketPercent, UserCog, Users, Wallet, X, BadgePercent, Landmark } from 'lucide-react'

/** Back: the page you came from in the admin; opened directly, it goes one level up instead. */
function BackButton() {
  const pathname = usePathname()
  const router = useRouter()
  const steps = useRef(0) // admin pages visited in this tab since it opened
  useEffect(() => { steps.current += 1 }, [pathname])
  if (pathname === '/') return null
  const goBack = () => {
    if (steps.current > 1 && window.history.length > 1) router.back()
    else router.push(pathname.split('/').slice(0, -1).join('/') || '/')
  }
  return (
    <button type="button" onClick={goBack} aria-label="Back" title="Back"
      className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-2.5 text-sm font-semibold text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100 hover:text-slate-900">
      <ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Back</span>
    </button>
  )
}

// `also`: other paths that light up the same menu entry (sections with tabs)
const NAV: { group: string; items: { href: string; label: string; icon: React.ElementType; also?: string[] }[] }[] = [
  { group: '', items: [{ href: '/', label: 'Overview', icon: LayoutDashboard }] },
  { group: 'Sales', items: [
    { href: '/counter', label: 'Shop counter', icon: ShoppingCart, also: ['/shop-money'] },
    { href: '/orders', label: 'Orders', icon: Package },
    { href: '/inbox', label: 'WhatsApp inbox', icon: MessageSquare },
    { href: '/offers', label: 'Price offers', icon: HandCoins },
    { href: '/coupons', label: 'Coupons', icon: TicketPercent },
    { href: '/reports', label: 'Reports', icon: BarChart3 },
  ] },
  { group: 'Catalogue', items: [
    { href: '/products', label: 'Products', icon: Boxes },
    { href: '/categories', label: 'Categories', icon: FolderTree },
    { href: '/import-freight', label: 'China shipping', icon: Plane },
  ] },
  { group: 'People', items: [
    { href: '/customers', label: 'Customers', icon: Users },
    { href: '/sellers', label: 'Sellers', icon: Store },
    { href: '/payouts', label: 'Seller payouts', icon: Wallet },
    { href: '/plans', label: 'Seller plans', icon: BadgePercent },
  ] },
  { group: 'Documents', items: [
    { href: '/documents', label: 'Documents', icon: FileText, also: ['/invoices', '/delivery-notes', '/technical-reports'] },
    { href: '/project-finance', label: 'Project finance', icon: Landmark, also: ['/projects/'] },
  ] },
  { group: 'Marketing', items: [
    { href: '/ads', label: 'Ads & banners', icon: ImageIcon },
    { href: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { href: '/email', label: 'Email', icon: Mail },
  ] },
  { group: 'Settings', items: [
    { href: '/security', label: 'Security & system', icon: ShieldCheck, also: ['/system'] },
    { href: '/admins', label: 'Admin team', icon: UserCog },
  ] },
]

const IDLE_MS = 2 * 60 * 60 * 1000
const ACTIVE_KEY = 'honic_admin_active' // shared by all open admin tabs, so one idle tab never signs out a busy one
const SHOP_URL = (process.env.NEXT_PUBLIC_SITE_URL || '/').replace(/\/$/, '') || '/'
const readShared = () => { try { return Number(localStorage.getItem(ACTIVE_KEY)) || 0 } catch { return 0 } }
const writeShared = (t: number) => { try { localStorage.setItem(ACTIVE_KEY, String(t)) } catch { /* private mode */ } }

export function AdminShell({ name, email, role, documents, finance, children }: { name: string; email: string; role: AdminRole; documents: boolean; finance: boolean; children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const lastActive = useRef(0)
  const [unread, setUnread] = useState(0)

  // unread WhatsApp messages for the menu badge (every minute while the tab is visible)
  useEffect(() => {
    const load = () => { if (document.visibilityState === 'visible') fetch('/api/inbox?count=1', { credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setUnread(Number(d.unread) || 0) }).catch(() => null) }
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [pathname])

  const signOut = useCallback(async (reason?: string) => {
    clearAdminCache()
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => null)
    router.replace(`/login${reason ? `?reason=${reason}` : ''}`)
  }, [router])

  // activity tracking: idle sign-out + keep the session fresh while working
  useEffect(() => {
    lastActive.current = Date.now()
    writeShared(lastActive.current)
    let lastWrite = 0
    const touch = () => {
      const now = Date.now()
      lastActive.current = now
      if (now - lastWrite > 15_000) { lastWrite = now; writeShared(now) } // throttled
    }
    const latest = () => Math.max(lastActive.current, readShared())
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const tick = setInterval(() => {
      if (Date.now() - latest() > IDLE_MS) signOut('idle')
    }, 30_000)
    const keepAlive = setInterval(() => {
      if (Date.now() - latest() < 10 * 60 * 1000) fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' }).then((r) => { if (r.status === 401 || r.status === 403) signOut('expired') }).catch(() => null)
    }, 5 * 60 * 1000)
    return () => { events.forEach((e) => window.removeEventListener(e, touch)); clearInterval(tick); clearInterval(keepAlive) }
  }, [signOut])

  useEffect(() => { setOpen(false) }, [pathname]) // eslint-disable-line react-hooks/set-state-in-effect -- close the phone menu after navigating

  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`)
  const active = (href: string) => (href === '/' ? pathname === '/' : under(href) || !!NAV.flatMap((g) => g.items).find((i) => i.href === href)?.also?.some(under))
  const initials = (name || email || 'A').split(/[\s@]+/).filter(Boolean).map((s) => s[0]).join('').slice(0, 2).toUpperCase()

  const sidebar = (
    <nav className="flex h-full flex-col" aria-label="Admin">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <img src="/brand/honic-mark.png" alt="" width={159} height={132} className="h-9 w-9 shrink-0 object-contain" />
        <span className="leading-tight"><span className="block font-black tracking-tight text-white">Honic</span><span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-orange-300">Admin</span></span>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {NAV.map((g) => ({ ...g, items: g.items.map((i) => (!finance && financePage(i.href) ? { ...i, href: '/project-finance/spending' } : i)).filter((i) => (role === 'owner' || !ownerOnlyPage(i.href)) && (documents || !documentsPage(i.href))) })).filter((g) => g.items.length).map((g) => (
          <div key={g.group || 'home'}>
            {g.group && <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{g.group}</p>}
            <ul className="space-y-0.5">
              {g.items.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link href={href} aria-current={active(href) ? 'page' : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${active(href) ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
                    <Icon className={`h-[18px] w-[18px] ${active(href) ? 'text-orange-400' : 'text-slate-400'}`} /><span className="flex-1">{label}</span>
                    {href === '/inbox' && unread > 0 && <span className="rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-white" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-700 text-xs font-bold text-white">{initials}</span>
          <Link href="/account" title="Your account and password" className="min-w-0 flex-1 rounded-lg hover:bg-white/5"><span className="block truncate text-sm font-semibold text-white">{name || 'Admin'}</span><span className="block truncate text-xs text-slate-400">{roleLabel(role)} · {email}</span><span className="block text-[11px] font-semibold text-orange-400">Your account · password</span></Link>
          <button onClick={() => signOut()} aria-label="Sign out" title="Sign out" className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </nav>
  )

  return (
    <RoleProvider value={role}>
    <DocumentsProvider value={documents}>
    <FinanceProvider value={finance}>
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 bg-slate-900 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-slate-900/50" />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-slate-900 shadow-2xl">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 grid h-9 w-9 place-items-center rounded-lg text-slate-300 hover:bg-white/10"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur sm:px-6">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-slate-100 lg:hidden"><Menu className="h-5 w-5" /></button>
          <BackButton />
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2">
            <a href={SHOP_URL} target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:inline-flex">View shop <ExternalLink className="h-3.5 w-3.5" /></a>
            <button onClick={() => signOut()} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span></button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
        <Toaster />
      </div>
    </div>
    </FinanceProvider>
    </DocumentsProvider>
    </RoleProvider>
  )
}
